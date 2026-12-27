/** Lo que se hace en segundo plano. Cada trabajo es independiente: si uno falla, los demás siguen. */
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AvatarData, EditDoc, MODELS, ShootCfg, VideoCfg, buildPrompt, checkPrompt, emptyEdit, parseLook, parseSettings, SAFETY_LINE, label as lab } from '@beamodel/shared';
import { activity, all, newId, one, run } from './db.ts';
import { changed } from './events.ts';
import { define, enqueue, type Ctx } from './jobs.ts';
import { compute, computeImage } from './compute.ts';
import { AppError, need } from './errors.ts';
import { dropAssets, pathOf, readAsset, saveImage, saveRaw, type Asset } from './storage.ts';
import { generateImage, generateVideo, pickModel } from './providers/index.ts';
import { analyze } from './style.ts';
import { fetchPublic, imagesFrom } from './links.ts';
import { dims, encodeFrames, ffmpeg, montage, poster, workdir, X264 } from './video.ts';

const J = JSON.parse;
export const settingsOf = (user: string) => parseSettings(J(one('SELECT settings FROM users WHERE id=?', user)?.settings ?? '{}'));
export function requireExternal(user: string) { if (!settingsOf(user).privacy.externalAllowed) throw new AppError(403, 'Esta acción enviaría fotos a un servicio externo y lo tienes desactivado. Actívalo en Ajustes, Privacidad.', 'externo_desactivado'); }
export const guard = (...t: (string | undefined | null)[]) => { const g = checkPrompt(...t); if (!g.ok) throw new AppError(422, g.message, g.code); };
const mimeOf = (id: string) => one('SELECT mime FROM assets WHERE id=?', id)?.mime as string;
const small = async (id: string, max = 1536) => ({ data: await sharp(await readAsset(id)).resize(max, max, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer(), mime: 'image/jpeg' });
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
    run("UPDATE people SET avatar=?,look=?,status='listo',updated=? WHERE id=?", JSON.stringify({ ...d, texture: tex.id }), JSON.stringify(look), Date.now(), p.person); if (old) dropAssets([old]);
    c.progress(0.7); const cfg = ShootCfg.parse({ scene: { color: '#cfcac2' }, light: {}, camera: { framing: 'busto', aspect: '1:1', orbit: 14 }, acting: {}, style: {}, engine: {}, output: { count: 1 } }), b = await computeImage('shot', (io) => ({ cfg, data: { ...d, texture: io.file(pathOf(tex.id)) }, look, index: 0, size: 640, samples: 12, background: null, develop: false }), c.signal), cover = await saveImage(c.user, 'portada', b, '3d'); dropAssets([person.cover]); run('UPDATE people SET cover=? WHERE id=?', cover.id, p.person); changed(c.user, { entity: 'person', id: p.person });
  },
  fail(p, user) { run("UPDATE people SET status=CASE WHEN avatar IS NULL THEN 'error' ELSE 'listo' END WHERE id=?", p.person); changed(user, { entity: 'person', id: p.person }); },
});
define('portada', { lane: 'local', async run(p: { person: string }, c) { const x = need(one('SELECT * FROM people WHERE id=? AND user_id=?', p.person, c.user)); if (!x.avatar) return; const d = J(x.avatar), cfg = ShootCfg.parse({ scene: { color: '#cfcac2' }, light: {}, camera: { framing: 'busto', aspect: '1:1', orbit: 14 }, acting: {}, style: {}, engine: {}, output: { count: 1 } }), b = await computeImage('shot', (io) => ({ cfg, data: { ...d, texture: io.file(pathOf(d.texture)) }, look: parseLook(J(x.look)), index: 0, size: 640, samples: 12, background: null, develop: false }), c.signal), a = await saveImage(c.user, 'portada', b, '3d'); dropAssets([x.cover]); run('UPDATE people SET cover=? WHERE id=?', a.id, p.person); changed(c.user, { entity: 'person', id: p.person }); } });

/* ── Fotos de una sesión ── */
type PhotoJob = { photo: string };
const photoFail = (p: PhotoJob, user: string, m: string) => { const x = one('SELECT asset FROM photos WHERE id=?', p.photo); if (!x) return; run('UPDATE photos SET status=?,error=? WHERE id=?', x.asset ? 'lista' : 'error', m, p.photo); changed(user, { entity: 'photo', id: p.photo }); };
const setPhoto = (user: string, id: string, a: Asset, engine: string, ai: boolean) => { if (!one('SELECT 1 FROM photos WHERE id=?', id)) { dropAssets([a.id]); return; } run("UPDATE photos SET original=?,asset=?,status='lista',error=NULL,engine=?,ai=? WHERE id=?", a.id, a.id, engine, ai ? 1 : 0, id); changed(user, { entity: 'photo', id }); };
function shootOf(p: PhotoJob, user: string) { const ph = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', p.photo, user)), s = need(one('SELECT * FROM shoots WHERE id=?', ph.shoot_id)), person = need(one('SELECT * FROM people WHERE id=?', s.person_id)); if (!person.avatar) throw new AppError(409, 'Primero crea el avatar de esta persona.'); const av = J(person.avatar); run("UPDATE photos SET status='creando' WHERE id=?", p.photo); changed(user, { entity: 'photo', id: p.photo }); return { ph, cfg: ShootCfg.parse(J(s.cfg)), look: parseLook(J(s.look)), person, av }; }
const stamp = async (b: Buffer, signal: AbortSignal) => { const e = emptyEdit(); e.layers.push({ kind: 'text', id: 'ia', text: 'Imagen creada con IA', font: 'Archivo', size: 0.016, color: '#ffffff', x: 0.5, y: 0.975, rot: 0, opacity: 0.85, shadow: true }); return computeImage('edit', (io) => ({ url: io.data(b), doc: e, mask: null, background: null, max: 4096, type: 'image/jpeg', quality: 0.95 }), signal); };
const shot = (x: ReturnType<typeof shootOf>, size: number, samples: number, develop: boolean, signal: AbortSignal) => computeImage('shot', (io) => ({ cfg: x.cfg, data: { ...x.av, texture: io.file(pathOf(x.av.texture)) }, look: x.look, index: x.ph.idx, size, samples, background: x.cfg.scene.image ? io.file(pathOf(x.cfg.scene.image), mimeOf(x.cfg.scene.image)) : null, develop }), signal);
define('foto.local', { lane: 'local', async run(p: PhotoJob, c) { const x = shootOf(p, c.user); c.progress(0.2); let b = await shot(x, x.cfg.output.size, SAMPLES[x.cfg.engine.quality], true, c.signal); if (x.cfg.output.label) b = await stamp(b, c.signal); setPhoto(c.user, p.photo, await saveImage(c.user, 'foto', b, '3d'), 'Motor local', false); }, fail: photoFail });
define('foto.ia', {
  lane: 'ia',
  async run(p: PhotoJob, c) {
    requireExternal(c.user); const x = shootOf(p, c.user), m = pickModel(x.cfg.engine.model, 'image'); guard(x.cfg.prompt, x.cfg.style.descriptor);
    const refs = all('SELECT asset_id FROM person_photos WHERE person_id=? AND ok=1 ORDER BY created LIMIT ?', x.person.id, Math.min(4, Math.max(1, m.refs - 3))), images: { data: Buffer; mime: string }[] = await Promise.all(refs.map((r) => small(r.asset_id, 1280))), n = images.length; c.progress(0.08);
    if (x.cfg.engine.guide) images.push({ data: await shot(x, 1024, 8, false, c.signal), mime: 'image/jpeg' }); const bg = !!x.cfg.scene.image && x.cfg.scene.set === 'foto'; if (bg) images.push(await small(x.cfg.scene.image!)); c.progress(0.25); activity(c.user, 'envio_externo', `${m.name}: ${n} foto(s) de ${x.person.name} para una sesión`);
    let b = await generateImage({ model: m.id, prompt: buildPrompt(x.cfg, x.look, x.ph.idx, { guide: x.cfg.engine.guide, background: bg, refs: n }), images, aspect: x.cfg.camera.aspect, size: x.cfg.output.size, quality: x.cfg.engine.quality, signal: c.signal }); if (x.cfg.output.label) b = await stamp(b, c.signal); setPhoto(c.user, p.photo, await saveImage(c.user, 'foto', b, 'ai'), m.name, true);
  }, fail: photoFail,
});

/* ── Edición ── */
export async function ensureMask(user: string, photo: string, signal?: AbortSignal): Promise<string> { const x = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', photo, user)); if (x.mask) return x.mask; const b = await computeImage('mask', (io) => ({ url: io.file(pathOf(x.original), mimeOf(x.original)) }), signal), a = await saveImage(user, 'mascara', b); run('UPDATE photos SET mask=? WHERE id=?', a.id, photo); return a.id; }
define('foto.edicion', { lane: 'local', async run(p: PhotoJob & { doc: unknown }, c) { const x = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', p.photo, c.user)), doc = EditDoc.parse(p.doc), needs = doc.background.mode !== 'original', mask = needs ? await ensureMask(c.user, p.photo, c.signal) : null, bg = doc.background.mode === 'imagen' ? doc.background.image : null, png = doc.background.mode === 'transparente'; const b = await computeImage('edit', (io) => ({ url: io.file(pathOf(x.original), mimeOf(x.original)), doc, mask: mask ? io.file(pathOf(mask), mimeOf(mask)) : null, background: bg ? io.file(pathOf(bg), mimeOf(bg)) : null, max: 4096, type: png ? 'image/png' : 'image/jpeg', quality: 0.95 }), c.signal), a = await saveImage(c.user, 'foto', b, x.ai ? 'ai' : x.engine ? '3d' : 'camera'); if (!one('SELECT 1 FROM photos WHERE id=?', p.photo)) { dropAssets([a.id]); return; } if (x.asset !== x.original) dropAssets([x.asset]); run("UPDATE photos SET asset=?,edit=?,status='lista',error=NULL WHERE id=?", a.id, JSON.stringify(doc), p.photo); changed(c.user, { entity: 'photo', id: p.photo }); }, fail: photoFail });
define('foto.prompt', {
  lane: 'ia',
  async run(p: PhotoJob & { from: string; prompt: string; model: string; mask: string | null }, c) {
    requireExternal(c.user); guard(p.prompt); const src = need(one('SELECT * FROM photos WHERE id=? AND user_id=?', p.from, c.user)), m = pickModel(p.model, 'image'), a = need(one('SELECT * FROM assets WHERE id=?', src.asset)), W = Math.min(2048, a.w), k = W / a.w, w = Math.round((a.w * k) / 16) * 16, h = Math.round((a.h * k) / 16) * 16, img = await sharp(await readAsset(a.id)).resize(w, h, { fit: 'fill' }).png().toBuffer(); run("UPDATE photos SET status='creando' WHERE id=?", p.photo); changed(c.user, { entity: 'photo', id: p.photo }); c.progress(0.2); let mask: Buffer<ArrayBufferLike> | null = null;
    if (p.mask) { const g = await sharp(await readAsset(p.mask)).resize(w, h, { fit: 'fill' }).greyscale().raw().toBuffer(); if (m.provider === 'openai') { const rgba = Buffer.alloc(w * h * 4, 255); for (let i = 0; i < w * h; i++) rgba[i * 4 + 3] = 255 - g[i]!; mask = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(); } else mask = await sharp(g, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer(); }
    activity(c.user, 'envio_externo', `${m.name}: una foto para editarla con texto`); const r = a.w / a.h, asp = [['1:1', 1], ['4:5', 0.8], ['3:4', 0.75], ['2:3', 0.667], ['9:16', 0.5625], ['3:2', 1.5], ['16:9', 1.778], ['4:3', 1.333], ['5:4', 1.25]].reduce((b, x) => (Math.abs(Math.log((x[1] as number) / r)) < Math.abs(Math.log((b[1] as number) / r)) ? x : b))[0] as string;
    const b = await generateImage({ model: m.id, prompt: `Edit the first image as requested, changing only what is asked and keeping the person's identity, face and proportions.\nRequest: ${p.prompt}\n${SAFETY_LINE}`, images: [{ data: img, mime: 'image/png' }], mask, aspect: asp, size: Math.max(a.w, a.h) > 1700 ? 2048 : 1536, quality: 'alta', signal: c.signal });
    let out: Buffer = b; if (mask && p.mask) { const om = (await sharp(b).metadata()), W2 = om.width!, H2 = om.height!, base = await sharp(img).resize(W2, H2, { fit: 'fill' }).toBuffer(), alpha = await sharp(await readAsset(p.mask)).resize(W2, H2, { fit: 'fill' }).greyscale().blur(Math.max(1, W2 / 160)).raw().toBuffer(), over = await sharp(b).removeAlpha().joinChannel(alpha, { raw: { width: W2, height: H2, channels: 1 } }).png().toBuffer(); out = await sharp(base).composite([{ input: over }]).removeAlpha().jpeg({ quality: 96 }).toBuffer(); } // fuera de la máscara queda la foto original, intacta
    setPhoto(c.user, p.photo, await saveImage(c.user, 'foto', out, 'ai'), m.name, true);
  }, fail: photoFail,
});

/* ── Inspiración ── */
define('inspiracion', {
  lane: 'ia',
  async run(p: { id: string; url?: string }, c) {
    const x = need(one('SELECT * FROM inspirations WHERE id=? AND user_id=?', p.id, c.user)), st = settingsOf(c.user); let imgs: Buffer[] = [], name = x.name as string;
    if (p.url) { const l = await imagesFrom(p.url); name = l.name; if (l.direct) imgs = [l.direct]; for (const [i, u] of l.urls.entries()) { c.signal.throwIfAborted(); try { const r = await fetchPublic(u); await sharp(r.body, { limitInputPixels: 6e7 }).metadata(); imgs.push(r.body); } catch { /* una foto suelta puede fallar */ } c.progress(0.1 + (0.6 * i) / l.urls.length); } if (!imgs.length) throw new AppError(422, 'No se pudo descargar ninguna foto de ese enlace.'); } else imgs = await Promise.all((J(x.assets) as string[]).map(readAsset));
    // De un enlace solo se guarda el estilo: las fotos ajenas se descartan aquí mismo
    if (st.privacy.externalAllowed && !p.url) activity(c.user, 'envio_externo', 'Gemini: fotos de inspiración para describir su estilo'); const a = await analyze(imgs, st.privacy.externalAllowed && !p.url, MODELS.find((m) => m.kind === 'text' && m.id === st.engine.textModel)?.id ?? 'gemini-flash-latest', c.signal); run("UPDATE inspirations SET name=?,analysis=?,status='lista',error=NULL WHERE id=?", name, JSON.stringify({ palette: a.palette, summary: a.summary, preset: a.preset }), p.id); changed(c.user, { entity: 'inspiration', id: p.id });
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
      } else if (cfg.kind === 'giro') {
        const person = need(one('SELECT * FROM people WHERE id=? AND user_id=?', cfg.model, c.user)); if (!person.avatar) throw new AppError(409, 'Primero crea el avatar de esta persona.'); const av = J(person.avatar), sc = ShootCfg.parse(cfg.shoot), fps = 24, secs = Math.max(3, Math.min(8, cfg.seconds)), frames = Math.round(secs * fps), k = Math.min(1, 1280 / Math.max(W, H)), w = Math.round((W * k) / 2) * 2, h = Math.round((H * k) / 2) * 2, step = 12;
        for (let a = 0; a < frames; a += step) { await compute('spin', (io) => ({ cfg: sc, data: { ...av, texture: io.file(pathOf(av.texture)) }, look: parseLook(cfg.look ?? J(person.look)), from: a, to: Math.min(frames, a + step), frames, w, h, samples: 4, background: sc.scene.image ? io.file(pathOf(sc.scene.image), mimeOf(sc.scene.image)) : null, out: io.out((b, q) => { const n = Number(q.get('frame')); if (!Number.isInteger(n) || n < 0 || n >= frames) return; return fs.writeFile(join(d, `f${String(n).padStart(5, '0')}.jpg`), b); }) }), c.signal, 600_000); c.progress(((a + step) / frames) * 0.9); }
        await encodeFrames(d, fps, await music(d, cfg.music), secs, out, c.signal, () => {});
      } else {
        requireExternal(c.user); guard(cfg.prompt); ai = true; const m = pickModel(cfg.aiModel, 'video'), ph = need(one('SELECT asset FROM photos WHERE id=? AND user_id=? AND asset IS NOT NULL', cfg.photos[0] ?? '', c.user)); activity(c.user, 'envio_externo', `${m.name}: una foto para animarla`); c.progress(0.1); const raw = join(d, 'r.mp4'); await fs.writeFile(raw, await generateVideo({ model: m.id, image: await small(ph.asset, 1920), aspect: cfg.aspect === '16:9' ? '16:9' : '9:16', hd: cfg.height === 1080, signal: c.signal, prompt: `Animate this photograph as one short continuous shot with natural, subtle movement. Keep the person's identity, clothing and setting exactly as in the photo. ${cfg.prompt}\n${SAFETY_LINE}` })); c.progress(0.9); await ffmpeg(['-i', raw, ...X264, '-c:a', 'aac', out], c.signal);
      }
      const pf = join(d, 'poster.jpg'); await poster(out, pf, c.signal); const a = await saveRaw(c.user, 'video', 'video/mp4', await fs.readFile(out), W, H), po = await saveImage(c.user, 'poster', await fs.readFile(pf)); if (!one('SELECT 1 FROM videos WHERE id=?', p.id)) { dropAssets([a.id, po.id]); return; } dropAssets([v.asset, v.poster]); run("UPDATE videos SET asset=?,poster=?,status='listo',error=NULL,ai=? WHERE id=?", a.id, po.id, ai ? 1 : 0, p.id); changed(c.user, { entity: 'video', id: p.id });
    });
  },
  fail(p, user, m) { run("UPDATE videos SET status='error',error=? WHERE id=?", m, p.id); changed(user, { entity: 'video', id: p.id }); },
});

export function startPhoto(user: string, photo: string, mode: string, name: string) { enqueue(user, mode === 'ia' ? 'foto.ia' : 'foto.local', name, { photo }, photo); }
export function createShoot(user: string, person: string, name: string, cfg: ShootCfg, look: unknown): string {
  guard(name, cfg.prompt, cfg.style.descriptor); if (cfg.engine.mode === 'ia') { requireExternal(user); pickModel(cfg.engine.model, 'image'); } if (cfg.scene.image && !one('SELECT 1 FROM assets WHERE id=? AND user_id=?', cfg.scene.image, user)) throw new AppError(404, 'La foto de fondo ya no existe.');
  const id = newId(), t = Date.now(), title = name || `${lab('set', cfg.scene.set)}, ${new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'long' })}`; run('INSERT INTO shoots VALUES(?,?,?,?,?,?,?)', id, user, person, title, JSON.stringify(cfg), JSON.stringify(look), t);
  for (let i = 0; i < cfg.output.count; i++) { const ph = newId(); run("INSERT INTO photos(id,user_id,shoot_id,idx,status,created) VALUES(?,?,?,?,'en_cola',?)", ph, user, id, i, t + i); startPhoto(user, ph, cfg.engine.mode, `${title}: foto ${i + 1} de ${cfg.output.count}`); } changed(user, { entity: 'shoot', id }); return id;
}

/** Limpieza diaria: archivos sueltos (fondos, zonas pintadas, música) que ya no usa nadie. */
export function sweep() { for (const a of all("SELECT id FROM assets WHERE kind IN('suelta','audio') AND created<?", Date.now() - 7 * 864e5)) { const k = `%${a.id}%`; if (!one('SELECT 1 FROM shoots WHERE cfg LIKE ? UNION SELECT 1 FROM photos WHERE edit LIKE ? UNION SELECT 1 FROM videos WHERE cfg LIKE ? UNION SELECT 1 FROM jobs WHERE payload LIKE ? AND finished IS NULL', k, k, k, k)) dropAssets([a.id]); } }
