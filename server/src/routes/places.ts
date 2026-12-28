import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PlaceEdit, PlaceInput } from '@beamodel/shared';
import { activity, all, newId, one, run, type Row } from '../db.ts';
import { AppError, need } from '../errors.ts';
import { changed } from '../events.ts';
import { cancelByRef, enqueue } from '../jobs.ts';
import { exportImage, readAsset, saveImage } from '../storage.ts';
import { guard, requireExternal, settingsOf } from '../tasks.ts';
import { pickModel } from '../providers/index.ts';
import { promptFrom } from '../style.ts';
import { folderState, pickFolder, setFolder, showFolder } from '../folder.ts';
import { admin } from './auth.ts';
import { files, param } from './library.ts';

const Name = z.string().trim().min(1).max(60);
/** Ambientaciones: lugares sin nadie, creados con IA o importados. Y la carpeta donde se dejan las fotos. */
export async function placeRoutes(app: FastifyInstance) {
  const slow = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, own = (u: string, id: string) => need(one('SELECT * FROM backdrops WHERE id=? AND user_id=?', id, u)), tell = (u: string, id: string) => changed(u, { entity: 'place', id });
  const start = (u: string, id: string, name: string) => enqueue(u, 'ambiente', `Ambientación: ${name}`, { id }, id);
  app.get('/places', async (q) => all('SELECT b.*,a.w,a.h FROM backdrops b LEFT JOIN assets a ON a.id=b.asset WHERE b.user_id=? ORDER BY b.created DESC LIMIT 300', q.user.id).map((x: Row) => ({ id: x.id, name: x.name, text: x.text, asset: x.asset, source: x.source, status: x.status, error: x.error, created: x.created, w: x.w ?? null, h: x.h ?? null })));
  app.post('/places', slow, async (q) => {
    const b = PlaceInput.parse(q.body), u = q.user.id; guard(b.text, b.name); requireExternal(u); pickModel(b.model, 'image', settingsOf(u).engine); const base = b.name || b.text.split(/\s+/).slice(0, 5).join(' ').replace(/[.,;:]+$/, '').slice(0, 50), ids: string[] = [];
    for (let i = 0; i < b.count; i++) { const id = newId(), name = b.count > 1 ? `${base} ${i + 1}` : base; run("INSERT INTO backdrops(id,user_id,name,text,cfg,source,status,created) VALUES(?,?,?,?,?,'ia','en_cola',?)", id, u, name, b.text, JSON.stringify({ aspect: b.aspect, real: b.real, model: b.model }), Date.now() + i); start(u, id, name); tell(u, id); ids.push(id); } return { ids };
  });
  app.post('/places/import', async (q) => { const f = await files(q), out: { id: string; asset: string }[] = []; for (const [i, x] of f.slice(0, 12).entries()) { const a = await saveImage(q.user.id, 'ambiente', x.buf), id = newId(), name = x.name.replace(/\.\w{2,5}$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'Ambientación'; run("INSERT INTO backdrops(id,user_id,name,asset,source,status,created) VALUES(?,?,?,?,'importada','lista',?)", id, q.user.id, name, a.id, Date.now() + i); tell(q.user.id, id); out.push({ id, asset: a.id }); } return out; });
  app.patch('/places/:id', async (q) => { const x = own(q.user.id, param(q)), { name } = z.object({ name: Name }).strict().parse(q.body); guard(name); run('UPDATE backdrops SET name=? WHERE id=?', name, x.id); tell(q.user.id, x.id); return { ok: true }; });
  /** Editar con palabras crea otra ambientación; la de partida no se toca. */
  app.post('/places/:id/edit', slow, async (q) => {
    const x = own(q.user.id, param(q)), b = PlaceEdit.parse(q.body), u = q.user.id; if (!x.asset) throw new AppError(409, 'La ambientación aún no está lista.'); guard(b.prompt); requireExternal(u); pickModel(b.model, 'image', settingsOf(u).engine);
    const id = newId(), root = (x.name as string).replace(/ \(retoque \d+\)$/, '').slice(0, 45), n = all('SELECT name FROM backdrops WHERE user_id=?', u).filter((y) => y.name.startsWith(root + ' (retoque ')).length + 1, name = `${root} (retoque ${n})`; run("INSERT INTO backdrops(id,user_id,name,cfg,source,status,created) VALUES(?,?,?,?,'ia','en_cola',?)", id, u, name, JSON.stringify({ from: x.asset, edit: b.prompt, model: b.model }), Date.now()); start(u, id, name); tell(u, id); return { id };
  });
  app.post('/places/:id/retry', slow, async (q) => { const x = own(q.user.id, param(q)); if (x.status !== 'error' || x.source !== 'ia') throw new AppError(409, 'Esta ambientación no se puede repetir.'); requireExternal(q.user.id); run("UPDATE backdrops SET status='en_cola',error=NULL WHERE id=?", x.id); start(q.user.id, x.id, x.name); tell(q.user.id, x.id); return { ok: true }; });
  // Las sesiones que la usan siguen teniéndola para «más fotos»: su archivo pasa a ser suelto y se limpia cuando ya no lo use nadie
  app.delete('/places/:id', async (q) => { const x = own(q.user.id, param(q)); cancelByRef(q.user.id, x.id); run('DELETE FROM backdrops WHERE id=?', x.id); if (x.asset) run("UPDATE assets SET kind='suelta',created=? WHERE id=? AND user_id=?", Date.now(), x.asset, q.user.id); tell(q.user.id, x.id); return { ok: true }; });
  app.post('/places/:id/prompt', slow, async (q) => { const x = own(q.user.id, param(q)); if (!x.asset) throw new AppError(409, 'La ambientación aún no está lista.'); requireExternal(q.user.id); const m = pickModel('', 'text', settingsOf(q.user.id).engine); activity(q.user.id, 'envio_externo', `${m.name}: una ambientación para sacar su prompt`); return promptFrom(await readAsset(x.asset), m.id, 'ambiente'); });
  app.get('/places/:id/file', async (q, r) => { const x = own(q.user.id, param(q)); if (!x.asset) throw new AppError(409, 'La ambientación aún no está lista.'); const st = settingsOf(q.user.id), f = st.output.format; return r.type('image/' + f).header('cache-control', 'no-store').header('content-disposition', `attachment; filename="BeAModel-ambiente-${x.id.slice(0, 6)}.${f === 'jpeg' ? 'jpg' : f}"`).send(await exportImage(x.asset, f, st.output.exportQuality, x.source === 'ia' ? 'ai' : 'camera', st.privacy.aiLabel)); });

  /* ── Carpeta de las fotos (solo app de Windows, solo quien administra) ── */
  app.get('/folder', async (q) => (q.user.role === 'admin' ? folderState(q.user.id) : { available: false, path: '', ok: true, inner: '' }));
  app.put('/folder', slow, async (q) => { admin(q.user.role); const { path } = z.object({ path: z.string().trim().max(400) }).strict().parse(q.body); await setFolder(q.user.id, path); activity(q.user.id, 'carpeta', path ? 'Carpeta de fotos cambiada' : 'Carpeta de fotos quitada', q.ip); return folderState(q.user.id); });
  app.post('/folder/pick', slow, async (q) => { admin(q.user.role); return { path: await pickFolder(q.user.id) }; });
  app.post('/folder/open', slow, async (q) => { admin(q.user.role); showFolder(q.user.id); return { ok: true }; });
  app.post('/folder/sync', slow, async (q) => { admin(q.user.role); const s = folderState(q.user.id); if (!s.path || !s.ok) throw new AppError(409, 'Elige antes una carpeta disponible.'); enqueue(q.user.id, 'carpeta', 'Copiar las fotos a tu carpeta', {}); return { ok: true }; });
}
