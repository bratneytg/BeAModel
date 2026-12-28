/** Lo que se hace en segundo plano. Cada trabajo es independiente: si uno falla, los demás siguen. */
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ANGLES, ANGLE_IDS, AvatarData, EditDoc, ShootCfg, angleLabel, buildViewPrompt, chooseModel, effective, textRules, useGuide, uses, viewsFor, VideoCfg, buildEditPrompt, buildPlaceEdit, buildPlacePrompt, buildPrompt, checkPrompt, emptyEdit, parseLook, parseSettings, SAFETY_LINE, label as lab } from '@beamodel/shared';
import { activity, all, newId, one, run } from './db.ts';
import { changed } from './events.ts';
import { define, enqueue, type Ctx } from './jobs.ts';
import { compute, computeImage } from './compute.ts';
import { AppError, need } from './errors.ts';
import { dropAssets, pathOf, readAsset, saveImage, saveRaw, type Asset } from './storage.ts';
import { allModels, generateImage, generateVideo, pickModel } from './providers/index.ts';
import { analyze } from './style.ts';
import { syncFolder, toFolder } from './folder.ts';
import { fetchPublic, fullSize, imagesFrom } from './links.ts';
import { dims, ffmpeg, montage, poster, workdir, X264 } from './video.ts';

const J = JSON.parse;
export const settingsOf = (user: string) => parseSettings(J(one('SELECT settings FROM users WHERE id=?', user)?.settings ?? '{}'));
export function requireExternal(user: string) { if (!settingsOf(user).privacy.externalAllowed) throw new AppError(403, 'Esta acción enviaría fotos a un servicio externo y lo tienes desactivado. Actívalo en Ajustes, Privacidad.', 'externo_desactivado'); }
export const guard = (...t: (string | undefined | null)[]) => { const g = checkPrompt(...t); if (!g.ok) throw new AppError(422, g.message, g.code); };
const mimeOf = (id: string) => one('SELECT mime FROM assets WHERE id=?', id)?.mime as string;
const small = async (id: string, max = 1536) => ({ data: await sharp(await readAsset(id)).resize(max, max, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer(), mime: 'image/jpeg' });
/** La proporción admitida más parecida a la de una foto. */
const nearAspect = (r: number) => ['1:1', '4:5', '3:4', '2:3', '9:16', '3:2', '16:9', '4:3', '5:4'].reduce((a, b) => { const k = (x: string) => { const [p, q] = x.split(':').map(Number) as [number, number]; return Math.abs(Math.log(p / q / r)); }; return k(b) < k(a) ? b : a; });
const SAMPLES = { borrador: 12, normal: 36, alta: 72 } as const;

/* ── Avatar ── */
define('avatar', {
  lane: 'local',
  async run(p: { person: string }, c: Ctx) {
    const person = need(one('SELECT * FROM people WHERE id=? AND user_id=?', p.person, c.user)), ph = all('SELECT * FROM person_photos WHERE person_id=? ORDER BY created', p.person); if (!ph.length) throw new AppError(400, 'Añade al menos una foto.');
    run("UPDATE people SET status='creando' WHERE id=?", p.person); changed(c.user, { entity: 'person', id: p.person }); c.progress(0.15);
    const r = await compute<{ data: unknown; photos: { ok: boolean; reason: string }[] }>('avatar', (io) => ({ photos: ph.map((x) => io.file(pathOf(x.asset_id), mimeOf(x.asset_id))) }), c.signal);
    ph.forEach((x, i) => run('UPDATE person_photos SET ok=?,reason=? WHERE id=?', r.photos[i]!.ok ? 1 : 0, r.photos[i]!.reason, x.id)); if (!r.data) throw new AppError(422, 'No se encontró una cara clara en ninguna foto. Mira el aviso de cada una.');
    const d = AvatarData.parse(r.data), look = parseLook(J(person.look)); if (!person.avatar) { look.hair.color = d.hair; look.beard.color = d.hair; }
    const m = /^data:image\/jpeg;base64,(.+)$/.exec(d.texture); if (!m) throw new Error('textura'); const tex = await saveRaw(c.user, 'textura', 'image/jpeg', Buffer.from(m[1]!, 'base64'), 1024, 1024), old = person.avatar ? J(person.avatar).texture : null;
    if (!one('SELECT 1 FROM people WHERE id=?', p.person)) { dropAssets([tex.id]); return; }
    run("UPDATE people SET avatar=?,look=?,status='listo' WHERE id=?", JSON.stringify({ ...d, texture: tex.id }), JSON.stringify(look), p.person); if (old) dropAssets([old]);
    if (viewOf(p.person, 'frente')) { changed(c.user, { entity: 'person', id: p.person }); return; } // la portada ya es la foto hecha con IA
    c.progress(0.7); const cfg = ShootCfg.parse({ scene: { color: '#cfcac2' }, light: {}, camera: { framing: 'busto', aspect: '1:1', orbit: 14 }, acting: {}, style: {}, engine: {}, output: { count: 1 } }), b = await computeImage('shot', (io) => ({ cfg, data: { ...d, texture: io.file(pathOf(tex.id)) }, look, index: 0, size: 640, samples: 12, background: null, develop: false }), c.signal), cover = await saveImage(c.user, 'portada', b, '3d'); if (viewOf(p.person, 'frente')) dropAssets([cover.id]); else { dropAssets([person.cover]); run('UPDATE people SET cover=? WHERE id=?', cover.id, p.person); } changed(c.user, { entity: 'person', id: p.person });
  },
  fail(p, user) { run("UPDATE people SET status=CASE WHEN avatar IS NULL THEN 'error' ELSE 'listo' END WHERE id=?", p.person); changed(user, { entity: 'person', id: p.person }); },
});
define('portada', { lane: 'local', async run(p: { person: string }, c) { const x = need(one('SELECT * FROM people WHERE id=? AND user_id=?', p.person, c.user)); if (!x.avatar || viewOf(p.person, 'frente')) return; const d = J(x.avatar), cfg = ShootCfg.parse({ scene: { color: '#cfcac2' }, light: {}, camera: { framing: 'busto', aspect: '1:1', orbit: 14 }, acting: {}, style: {}, engine: {}, output: { count: 1 } }), b = await computeImage('shot', (io) => ({ cfg, data: { ...d, texture: io.file(pathOf(d.texture)) }, look: parseLook(J(x.look)), index: 0, size: 640, samples: 12, background: null, develop: false }), c.signal), a = await saveImage(c.user, 'portada', b, '3d'); if (viewOf(p.person, 'frente')) { dropAssets([a.id]); return; } dropAssets([x.cover]); run('UPDATE people SET cover=? WHERE id=?', a.id, p.person); changed(c.user, { entity: 'person', id: p.person }); } });

/* ── Fotos de una sesión ── */
type PhotoJob = { photo: string };
const tellPhoto = (user: string, id: string) => { changed(user, { entity: 'photo', id }); const p = one('SELECT person_id FROM photos WHERE id=?', id)?.person_id; if (p) changed(user, { entity: 'person', id: p }); };
const photoFail = (p: PhotoJob, user: string, m: string) => { const x = one('SELECT asset FROM photos WHERE id=?', p.photo); if (!x) return; run('UPDATE photos SET status=?,error=? WHERE id=?', x.asset ? 'lista' : 'error', m, p.photo); changed(user, { entity: 'photo', id: p.photo }); };
const setPhoto = async (user: string, id: string, a: Asset, engine: string, ai: boolean) => { if (!one('SELECT 1 FROM photos WHERE id=?', id)) { dropAssets([a.id]); return; } run("UPDATE photos SET original=?,asset=?,status='lista',error=NULL,engine=?,ai=? WHERE id=?", a.id, a.id, engine, ai ? 1 : 0, id); tellPhoto(user, id); await toFolder(user, 'photo', id); };
function shootOf(p: PhotoJob, user: string, with3d: boolean) { const ph = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', p.photo, user)), s = need(one('SELECT * FROM shoots WHERE id=?', ph.shoot_id)), person = need(one('SELECT * FROM people WHERE id=?', s.person_id)); if (with3d && !person.avatar) throw new AppError(409, 'El boceto 3D de esta persona no está listo.'); const av = person.avatar ? J(person.avatar) : null; run("UPDATE photos SET status='creando' WHERE id=?", p.photo); changed(user, { entity: 'photo', id: p.photo }); return { ph, cfg: ShootCfg.parse(J(s.cfg)), look: parseLook(J(s.look)), person, av }; }
const stamp = async (b: Buffer, signal: AbortSignal) => { const e = emptyEdit(); e.layers.push({ kind: 'text', id: 'ia', text: 'Imagen creada con IA', font: 'Archivo', size: 0.016, color: '#ffffff', x: 0.5, y: 0.975, rot: 0, opacity: 0.85, shadow: true }); return computeImage('edit', (io) => ({ url: io.data(b), doc: e, mask: null, background: null, max: 4096, type: 'image/jpeg', quality: 0.95 }), signal); };
const shot = (x: ReturnType<typeof shootOf>, size: number, samples: number, develop: boolean, signal: AbortSignal) => computeImage('shot', (io) => ({ cfg: x.cfg, data: { ...x.av, texture: io.file(pathOf(x.av.texture)) }, look: x.look, index: x.ph.idx, size, samples, background: x.cfg.scene.image ? io.file(pathOf(x.cfg.scene.image), mimeOf(x.cfg.scene.image)) : null, develop }), signal);
define('foto.local', { lane: 'local', async run(p: PhotoJob, c) { const x = shootOf(p, c.user, true); c.progress(0.2); let b = await shot(x, x.cfg.output.size, SAMPLES[x.cfg.engine.quality], true, c.signal); if (x.cfg.output.label) b = await stamp(b, c.signal); await setPhoto(c.user, p.photo, await saveImage(c.user, 'foto', b, '3d'), 'Boceto 3D', false); }, fail: photoFail });
define('foto.ia', {
  lane: 'ia',
  async run(p: PhotoJob, c) {
    requireExternal(c.user); const x = shootOf(p, c.user, false), m = pickModel(x.cfg.engine.model, 'image', settingsOf(c.user).engine); guard(x.cfg.prompt, x.cfg.style.descriptor);
    const eff = effective(x.cfg), bg = !!eff.scene.image && eff.scene.set === 'foto', guide = useGuide(x.cfg) && !!x.av, room = Math.min(4, Math.max(1, m.refs - (bg ? 1 : 0) - (guide ? 1 : 0)));
    // Primero fotos de verdad, que mandan en el parecido; luego las vistas del modelo que más se acercan a esta toma
    // Si se eligió una foto de partida, esa va delante de todas
    const base = baseOf(x.person.id, x.cfg.base), left = room - (base ? 1 : 0), other = (a: string | null) => !!a && a !== base, views = viewsFor(eff, eff.acting.poses[x.ph.idx % eff.acting.poses.length]!).map((a) => viewOf(x.person.id, a)).filter(other) as string[], real = refPhotos(x.person.id, 12).filter(other).slice(0, Math.max(1, left - Math.min(views.length, left > 3 ? 3 : 2)));
    const images: { data: Buffer; mime: string }[] = await Promise.all([...(base ? [base] : []), ...[...real, ...views].slice(0, left)].map((a) => small(a, 1280))), n = images.length; if (!n) throw new AppError(409, 'Esta persona no tiene fotos.'); c.progress(0.08);
    // El escenario va el primero: es la foto que se edita
    if (guide) images.push({ data: await shot({ ...x, cfg: eff }, 1024, 8, false, c.signal), mime: 'image/jpeg' }); if (bg) images.unshift(await small(eff.scene.image!, 2048)); c.progress(0.25); activity(c.user, 'envio_externo', `${m.name}: ${n} foto(s) de ${x.person.name} para una sesión`);
    let b = await generateImage({ model: m.id, prompt: buildPrompt(x.cfg, x.look, x.ph.idx, { guide, background: bg, refs: n, base: !!base }), images, aspect: x.cfg.camera.aspect, size: x.cfg.output.size, quality: x.cfg.engine.quality, signal: c.signal }); if (x.cfg.output.label) b = await stamp(b, c.signal); await setPhoto(c.user, p.photo, await saveImage(c.user, 'foto', b, 'ai'), m.name, true);
  }, fail: photoFail,
});

/* ── Modelo de la persona: vistas hechas con IA ── */
export const VIEW = `SELECT v.id,v.angle,v.note,v.status,v.error,v.engine,v.created,(SELECT x.id FROM photos x WHERE (x.id=v.id OR x.parent_id=v.id) AND x.asset IS NOT NULL ORDER BY x.created DESC,x.rowid DESC LIMIT 1) shown FROM photos v WHERE v.person_id=? AND v.parent_id IS NULL`;
/** Lo que se ve de cada vista es su versión más reciente: si la retocas, las sesiones usan el retoque. */
export const viewsOf = (person: string) => all(VIEW + ' ORDER BY v.created', person).map((v) => ({ id: v.id, angle: v.angle, note: v.note, status: v.status, error: v.error, engine: v.engine, created: v.created, photo: v.shown ?? v.id, asset: v.shown ? (one('SELECT asset FROM photos WHERE id=?', v.shown)!.asset as string) : null }));
const viewOf = (person: string, angle: string) => viewsOf(person).find((v) => v.angle === angle)?.asset ?? null;
const refPhotos = (person: string, n: number): string[] => { const a = all('SELECT asset_id a,ok FROM person_photos WHERE person_id=? ORDER BY created', person), good = a.filter((x) => x.ok !== 0); return (good.length ? good : a).slice(0, n).map((x) => x.a); };
/** Archivo de la foto de partida: la versión actual de una vista, o una foto real. null si no se eligió o ya se borró. */
const baseOf = (person: string, id: string | null): string | null => (!id ? null : viewsOf(person).find((v) => v.id === id)?.asset ?? (one('SELECT asset_id a FROM person_photos WHERE id=? AND person_id=?', id, person)?.a as string | undefined) ?? null);
type ViewJob = { photo: string; then?: string[] };
export const startView = (user: string, person: { id: string; name: string }, photo: string, angle: string, note: string, then?: string[]) => enqueue(user, 'perfil', `Modelo de ${person.name}: ${angleLabel(angle, note).toLowerCase()}`, { photo, ...(then?.length ? { then } : {}) }, photo);
/** Crea o rehace vistas. La de frente va primero y sirve de referencia a las demás, para que todas sean la misma persona. */
export function createModel(user: string, person: { id: string; name: string }, angles: readonly string[] = ANGLE_IDS): number {
  requireExternal(user); pickModel('', 'image', settingsOf(user).engine); if (!refPhotos(person.id, 1).length) throw new AppError(409, 'Añade antes alguna foto de esta persona.');
  const have = new Map(viewsOf(person.id).map((v) => [v.angle, v])), todo = angles.filter((a) => !['en_cola', 'creando'].includes(have.get(a)?.status ?? '')); if (!todo.length) return 0;
  const id = new Map(todo.map((a, i) => { const old = have.get(a); if (old) { run("UPDATE photos SET status='en_cola',error=NULL WHERE id=?", old.id); return [a, old.id as string]; } const n = newId(); run("INSERT INTO photos(id,user_id,person_id,angle,idx,status,ai,created) VALUES(?,?,?,?,?,'en_cola',1,?)", n, user, person.id, a, i, Date.now() + i); return [a, n]; }));
  const rest = todo.filter((a) => a !== 'frente'); if (id.has('frente')) startView(user, person, id.get('frente')!, 'frente', '', rest.map((a) => id.get(a)!)); else for (const a of rest) startView(user, person, id.get(a)!, a, ''); changed(user, { entity: 'person', id: person.id }); return todo.length;
}
define('perfil', {
  lane: 'ia',
  async run(p: ViewJob, c) {
    requireExternal(c.user); const v = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', p.photo, c.user)), person = need(one('SELECT * FROM people WHERE id=? AND user_id=?', v.person_id, c.user)), m = pickModel('', 'image', settingsOf(c.user).engine); guard(v.note); run("UPDATE photos SET status='creando' WHERE id=?", v.id); changed(c.user, { entity: 'person', id: person.id });
    const front = v.angle === 'frente' ? null : viewOf(person.id, 'frente'), refs = refPhotos(person.id, Math.min(4, m.refs - 1)); if (!refs.length) throw new AppError(409, 'Esta persona ya no tiene fotos.'); const images = await Promise.all([...refs, ...(front ? [front] : [])].map((a) => small(a, 1536))); c.progress(0.15);
    activity(c.user, 'envio_externo', `${m.name}: ${refs.length} foto(s) de ${person.name} para su modelo`); const b = await generateImage({ model: m.id, prompt: buildViewPrompt(v.angle, v.note, parseLook(J(person.look)), { refs: refs.length, front: !!front }), images, aspect: ANGLES[v.angle as keyof typeof ANGLES]?.aspect ?? '3:4', size: 1536, quality: 'alta', signal: c.signal }), a = await saveImage(c.user, 'foto', b, 'ai');
    if (!one('SELECT 1 FROM photos WHERE id=?', v.id)) { dropAssets([a.id]); return; }
    // La vista nueva sustituye a la anterior y a sus retoques
    const old = all('SELECT id,original,asset,mask FROM photos WHERE id=? OR parent_id=?', v.id, v.id); run('DELETE FROM photos WHERE parent_id=?', v.id); run("UPDATE photos SET original=?,asset=?,mask=NULL,edit=NULL,status='lista',error=NULL,engine=?,ai=1,created=? WHERE id=?", a.id, a.id, m.name, Date.now(), v.id); dropAssets(old.flatMap((x) => [x.original, x.asset, x.mask]));
    if (v.angle === 'frente') { const f = await sharp(await readAsset(a.id)).metadata(), w = f.width!, cover = await saveImage(c.user, 'portada', await sharp(await readAsset(a.id)).extract({ left: 0, top: 0, width: w, height: Math.min(w, f.height!) }).resize(640, 640, { fit: 'cover' }).jpeg({ quality: 92 }).toBuffer(), 'ai'), was = one('SELECT cover FROM people WHERE id=?', person.id)?.cover; run('UPDATE people SET cover=? WHERE id=?', cover.id, person.id); dropAssets([was]); }
    changed(c.user, { entity: 'photo', id: v.id }); changed(c.user, { entity: 'person', id: person.id });
    for (const i of p.then ?? []) { const t = one('SELECT angle,note FROM photos WHERE id=?', i); if (t) startView(c.user, { id: person.id, name: person.name }, i, t.angle, t.note); }
  },
  fail(p: ViewJob, user, m) { for (const i of [p.photo, ...(p.then ?? [])]) photoFail({ photo: i }, user, m); const x = one('SELECT person_id FROM photos WHERE id=?', p.photo); if (x) changed(user, { entity: 'person', id: x.person_id }); },
});

/* ── Edición ── */
/** De las imágenes de apoyo, las que son de la misma persona que sale en la foto: sus fotos y las vistas de su modelo. */
const ownRefs = (photo: { person_id?: string; shoot_id?: string }, refs: string[]): string[] => { const id = photo.person_id ?? one('SELECT person_id FROM shoots WHERE id=?', photo.shoot_id ?? '')?.person_id; if (!id) return []; const have = new Set([...refPhotos(id, 99), ...all('SELECT asset_id a FROM person_photos WHERE person_id=?', id).map((x) => x.a), ...viewsOf(id).map((v) => v.asset)]); return refs.filter((a) => have.has(a)); };

export async function ensureMask(user: string, photo: string, signal?: AbortSignal): Promise<string> { const x = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', photo, user)); if (x.mask) return x.mask; const b = await computeImage('mask', (io) => ({ url: io.file(pathOf(x.original), mimeOf(x.original)) }), signal), a = await saveImage(user, 'mascara', b); run('UPDATE photos SET mask=? WHERE id=?', a.id, photo); return a.id; }
define('foto.edicion', { lane: 'local', async run(p: PhotoJob & { doc: unknown }, c) { const x = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', p.photo, c.user)), doc = EditDoc.parse(p.doc), needs = doc.background.mode !== 'original', mask = needs ? await ensureMask(c.user, p.photo, c.signal) : null, bg = doc.background.mode === 'imagen' ? doc.background.image : null, png = doc.background.mode === 'transparente'; const b = await computeImage('edit', (io) => ({ url: io.file(pathOf(x.original), mimeOf(x.original)), doc, mask: mask ? io.file(pathOf(mask), mimeOf(mask)) : null, background: bg ? io.file(pathOf(bg), mimeOf(bg)) : null, max: 4096, type: png ? 'image/png' : 'image/jpeg', quality: 0.95 }), c.signal), a = await saveImage(c.user, 'foto', b, x.ai ? 'ai' : x.engine ? '3d' : 'camera'); if (!one('SELECT 1 FROM photos WHERE id=?', p.photo)) { dropAssets([a.id]); return; } if (x.asset !== x.original) dropAssets([x.asset]); run("UPDATE photos SET asset=?,edit=?,status='lista',error=NULL WHERE id=?", a.id, JSON.stringify(doc), p.photo); tellPhoto(c.user, p.photo); await toFolder(c.user, 'photo', p.photo); }, fail: photoFail });
define('foto.prompt', {
  lane: 'ia',
  async run(p: PhotoJob & { from: string; prompt: string; model: string; mask: string | null; refs?: string[] }, c) {
    requireExternal(c.user); guard(p.prompt); const src = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', p.from, c.user)), m = pickModel(p.model, 'image', settingsOf(c.user).engine), a = need(one('SELECT * FROM assets WHERE id=?', src.asset)), W = Math.min(2048, a.w), k = W / a.w, w = Math.round((a.w * k) / 16) * 16, h = Math.round((a.h * k) / 16) * 16, img = await sharp(await readAsset(a.id)).resize(w, h, { fit: 'fill' }).png().toBuffer(); run("UPDATE photos SET status='creando' WHERE id=?", p.photo); changed(c.user, { entity: 'photo', id: p.photo }); c.progress(0.2); let mask: Buffer<ArrayBufferLike> | null = null;
    if (p.mask) { const g = await sharp(await readAsset(p.mask)).resize(w, h, { fit: 'fill' }).greyscale().raw().toBuffer(); if (m.provider === 'openai') { const rgba = Buffer.alloc(w * h * 4, 255); for (let i = 0; i < w * h; i++) rgba[i * 4 + 3] = 255 - g[i]!; mask = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(); } else mask = await sharp(g, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer(); }
    activity(c.user, 'envio_externo', `${m.name}: una foto${p.refs?.length ? ` y ${p.refs.length} de apoyo` : ''} para editarla con texto`); const mine = ownRefs(src, p.refs ?? []), more = (p.refs ?? []).filter((a) => !mine.includes(a)), extra = await Promise.all([...mine, ...more].map((a) => small(a, 1280))); const r = a.w / a.h, asp = [['1:1', 1], ['4:5', 0.8], ['3:4', 0.75], ['2:3', 0.667], ['9:16', 0.5625], ['3:2', 1.5], ['16:9', 1.778], ['4:3', 1.333], ['5:4', 1.25]].reduce((b, x) => (Math.abs(Math.log((x[1] as number) / r)) < Math.abs(Math.log((b[1] as number) / r)) ? x : b))[0] as string;
    const b = await generateImage({ model: m.id, prompt: buildEditPrompt(p.prompt, mine.length, more.length), images: [{ data: img, mime: 'image/png' }, ...extra], mask, aspect: asp, size: Math.max(a.w, a.h) > 1700 ? 2048 : 1536, quality: 'alta', signal: c.signal });
    let out: Buffer = b; if (mask && p.mask) { const om = (await sharp(b).metadata()), W2 = om.width!, H2 = om.height!, base = await sharp(img).resize(W2, H2, { fit: 'fill' }).toBuffer(), alpha = await sharp(await readAsset(p.mask)).resize(W2, H2, { fit: 'fill' }).greyscale().blur(Math.max(1, W2 / 160)).raw().toBuffer(), over = await sharp(b).removeAlpha().joinChannel(alpha, { raw: { width: W2, height: H2, channels: 1 } }).png().toBuffer(); out = await sharp(base).composite([{ input: over }]).removeAlpha().jpeg({ quality: 96 }).toBuffer(); } // fuera de la máscara queda la foto original, intacta
    await setPhoto(c.user, p.photo, await saveImage(c.user, 'foto', out, 'ai'), m.name, true);
  }, fail: photoFail,
});

/* ── Ambientaciones: el lugar, sin nadie. Solo sale el texto ── */
define('ambiente', {
  lane: 'ia',
  async run(p: { id: string }, c) {
    requireExternal(c.user); const x = need(one('SELECT * FROM backdrops WHERE id=? AND user_id=?', p.id, c.user)), cfg = J(x.cfg), m = pickModel(cfg.model, 'image', settingsOf(c.user).engine); guard(x.text, cfg.edit); run("UPDATE backdrops SET status='creando' WHERE id=?", x.id); changed(c.user, { entity: 'place', id: x.id }); c.progress(0.15);
    activity(c.user, 'envio_externo', cfg.from ? `${m.name}: una ambientación para editarla con texto` : `${m.name}: un texto para crear una ambientación`); const from = cfg.from ? need(one('SELECT id,w,h FROM assets WHERE id=? AND user_id=?', cfg.from, c.user)) : null; const b = await generateImage({ model: m.id, prompt: from ? buildPlaceEdit(cfg.edit) : buildPlacePrompt({ text: x.text, aspect: cfg.aspect, real: cfg.real }), images: from ? [await small(from.id, 2048)] : [], aspect: from ? nearAspect(from.w / from.h) : cfg.aspect, size: 2048, quality: 'alta', signal: c.signal }), a = await saveImage(c.user, 'ambiente', b, 'ai');
    if (!run("UPDATE backdrops SET asset=?,status='lista',error=NULL WHERE id=?", a.id, x.id).changes) { dropAssets([a.id]); return; } changed(c.user, { entity: 'place', id: x.id }); await toFolder(c.user, 'place', x.id);
  },
  fail(p, user, m) { run("UPDATE backdrops SET status='error',error=? WHERE id=?", m, p.id); changed(user, { entity: 'place', id: p.id }); },
});
define('carpeta', { lane: 'local', run: (_p, c) => syncFolder(c.user, c.signal, c.progress) });

/* ── Inspiración ── */
define('inspiracion', {
  lane: 'ia',
  async run(p: { id: string; url?: string }, c) {
    const x = need(one('SELECT * FROM inspirations WHERE id=? AND user_id=?', p.id, c.user)), st = settingsOf(c.user); let imgs: Buffer[] = [], name = x.name as string; const kept: string[] = []; try {
    if (p.url) { const l = await imagesFrom(p.url); name = l.name; const keep = async (b: Buffer) => { const a = await saveImage(c.user, 'inspiracion', b); kept.push(a.id); imgs.push(await readAsset(a.id)); }; if (l.direct) await keep(l.direct); for (const [i, u] of l.urls.entries()) { c.signal.throwIfAborted(); for (const v of fullSize(u)) try { await keep((await fetchPublic(v)).body); break; } catch { /* se prueba la siguiente versión; una foto suelta puede fallar */ } c.progress(0.1 + (0.6 * i) / l.urls.length); } if (!imgs.length) throw new AppError(422, 'No se pudo descargar ninguna foto de ese enlace.'); } else imgs = await Promise.all((J(x.assets) as string[]).map(readAsset));
    // Las fotos de un enlace se guardan con la inspiración, pero no salen a ninguna IA salvo que se pida un prompt de una de ellas
    const m = st.privacy.externalAllowed && !p.url ? chooseModel(allModels(), st.engine, 'text') : undefined; if (m) activity(c.user, 'envio_externo', `${m.name}: fotos de inspiración para describir su estilo`); const a = await analyze(imgs, m?.id ?? null, c.signal); c.signal.throwIfAborted(); if (!run("UPDATE inspirations SET name=?,assets=?,analysis=?,status='lista',error=NULL WHERE id=?", name, p.url ? JSON.stringify(kept) : x.assets, JSON.stringify({ palette: a.palette, summary: a.summary, preset: a.preset }), p.id).changes) dropAssets(kept); changed(c.user, { entity: 'inspiration', id: p.id });
    } catch (e) { dropAssets(kept); throw e; }
  },
  fail(p, user, m) { run("UPDATE inspirations SET status='error',error=? WHERE id=?", m, p.id); changed(user, { entity: 'inspiration', id: p.id }); },
});

/* ── Vídeo ── */
const music = async (d: string, id: string | null) => { if (!id) return null; const f = join(d, 'm.m4a'); await fs.copyFile(pathOf(id), f); return f; };
define('video', {
  lane: 'video',
  async run(p: { id: string }, c) {
    const v = need(one('SELECT * FROM videos WHERE id=? AND user_id=?', p.id, c.user)), cfg = VideoCfg.parse(J(v.cfg)); run("UPDATE videos SET status='creando' WHERE id=?", p.id); changed(c.user, { entity: 'video', id: p.id });
    await workdir(async (d) => {
      const out = join(d, 'o.mp4'), [W, H] = dims(cfg); let ai = false;
      if (cfg.kind === 'montaje') {
        const files: string[] = []; for (const [i, id] of cfg.photos.entries()) { const ph = one('SELECT asset,ai FROM photos WHERE id=? AND user_id=? AND asset IS NOT NULL', id, c.user); if (!ph) continue; ai ||= !!ph.ai; const f = join(d, `p${i}.jpg`); await sharp(await readAsset(ph.asset)).flatten({ background: '#ffffff' }).jpeg({ quality: 95 }).toFile(f); files.push(f); } if (!files.length) throw new AppError(400, 'Elige al menos una foto.');
        let title: string | null = null; if (cfg.title.trim()) { const blank = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer(), e = emptyEdit(), size = Math.min(0.07, 1.35 / Math.max(8, cfg.title.length)); e.layers.push({ kind: 'text', id: 't', text: cfg.title, font: 'Unbounded', size: size * Math.min(1, W / H), color: '#ffffff', x: 0.5, y: 0.8, rot: 0, opacity: 1, shadow: true }); title = join(d, 't.png'); await fs.writeFile(title, await computeImage('edit', (io) => ({ url: io.data(blank, 'image/png'), doc: e, mask: null, background: null, max: 4096, type: 'image/png', quality: 1 }), c.signal)); }
        await montage(cfg, files, title, await music(d, cfg.music), out, c.signal, c.progress);
      } else {
        requireExternal(c.user); guard(cfg.prompt); ai = true; const m = pickModel(cfg.aiModel, 'video', settingsOf(c.user).engine), ph = need(one('SELECT asset FROM photos WHERE id=? AND user_id=? AND asset IS NOT NULL', cfg.photos[0] ?? '', c.user)); activity(c.user, 'envio_externo', `${m.name}: una foto para animarla`); c.progress(0.1); const raw = join(d, 'r.mp4'); await fs.writeFile(raw, await generateVideo({ model: m.id, image: await small(ph.asset, 1920), aspect: cfg.aspect === '16:9' ? '16:9' : '9:16', hd: cfg.height === 1080, signal: c.signal, prompt: `Animate this photograph as one short continuous shot with natural, subtle movement. Keep the person's identity, clothing and setting exactly as in the photo. ${cfg.prompt}\n${SAFETY_LINE}` })); c.progress(0.9); await ffmpeg(['-i', raw, ...X264, '-c:a', 'aac', out], c.signal);
      }
      const pf = join(d, 'poster.jpg'); await poster(out, pf, c.signal); const a = await saveRaw(c.user, 'video', 'video/mp4', await fs.readFile(out), W, H), po = await saveImage(c.user, 'poster', await fs.readFile(pf)); if (!one('SELECT 1 FROM videos WHERE id=?', p.id)) { dropAssets([a.id, po.id]); return; } dropAssets([v.asset, v.poster]); run("UPDATE videos SET asset=?,poster=?,status='listo',error=NULL,ai=? WHERE id=?", a.id, po.id, ai ? 1 : 0, p.id); changed(c.user, { entity: 'video', id: p.id });
    });
  },
  fail(p, user, m) { run("UPDATE videos SET status='error',error=? WHERE id=?", m, p.id); changed(user, { entity: 'video', id: p.id }); },
});

export function startPhoto(user: string, photo: string, mode: string, name: string) { enqueue(user, mode === 'ia' ? 'foto.ia' : 'foto.local', name, { photo }, photo); }
export function createShoot(user: string, person: string, name: string, cfg: ShootCfg, look: unknown): string {
  guard(name, cfg.prompt, cfg.style.descriptor); if (cfg.engine.mode === 'ia') { requireExternal(user); if (!refPhotos(person, 1).length) throw new AppError(409, 'Esta persona no tiene fotos.'); pickModel(cfg.engine.model, 'image', settingsOf(user).engine); } if (cfg.base && !baseOf(person, cfg.base)) throw new AppError(404, 'La foto de partida ya no está. Elige otra.'); if (cfg.scene.image && !one('SELECT 1 FROM assets WHERE id=? AND user_id=?', cfg.scene.image, user)) throw new AppError(404, 'La ambientación elegida ya no existe. Elige otra.');
  const id = newId(), t = Date.now(), title = name || `${!uses(cfg, 'scene') ? cfg.prompt.trim().split(/\s+/).slice(0, 6).join(' ').slice(0, 50) : (cfg.scene.image && one('SELECT name FROM backdrops WHERE asset=? AND user_id=?', cfg.scene.image, user)?.name) || lab('set', cfg.scene.set)}, ${new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'long' })}`; run('INSERT INTO shoots VALUES(?,?,?,?,?,?,?)', id, user, person, title, JSON.stringify(cfg), JSON.stringify(look), t);
  for (let i = 0; i < cfg.output.count; i++) { const ph = newId(); run("INSERT INTO photos(id,user_id,shoot_id,idx,status,created) VALUES(?,?,?,?,'en_cola',?)", ph, user, id, i, t + i); startPhoto(user, ph, cfg.engine.mode, `${title}: foto ${i + 1} de ${cfg.output.count}`); } changed(user, { entity: 'shoot', id }); return id;
}

/** Limpieza diaria: archivos sueltos (fondos, zonas pintadas, música) que ya no usa nadie. */
export function sweep() { for (const a of all("SELECT id FROM assets WHERE kind IN('suelta','audio') AND created<?", Date.now() - 90 * 864e5)) { const k = `%${a.id}%`; if (!one('SELECT 1 FROM shoots WHERE cfg LIKE ? UNION SELECT 1 FROM backdrops WHERE cfg LIKE ? AND asset IS NULL UNION SELECT 1 FROM photos WHERE edit LIKE ? UNION SELECT 1 FROM videos WHERE cfg LIKE ? UNION SELECT 1 FROM jobs WHERE payload LIKE ? AND finished IS NULL', k, k, k, k, k)) dropAssets([a.id]); } }
