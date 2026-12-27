import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { KeyInput, PROVIDERS, SERVICES } from '@beamodel/shared';
import { AppError } from '../errors.ts';
import { activity, all, run } from '../db.ts';
import { confirmPass } from '../auth.ts';
import { changed } from '../events.ts';
import { SERVICE, addable, recheck, removeKey, saveKey } from '../keys.ts';
import { admin } from './auth.ts';

/** Las claves son de todo el servidor, así que solo las toca quien lo administra. */
export async function keyRoutes(app: FastifyInstance) {
  const slow = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, of = (q: { params: unknown }) => z.object({ service: z.enum(SERVICES) }).parse(q.params).service, tell = () => all('SELECT id FROM users').forEach((u) => changed(u.id, { entity: 'settings', id: 'claves' }));
  app.put('/keys/:service', slow, async (q) => { admin(q.user.role); const s = of(q), b = KeyInput.parse(q.body); await confirmPass(q.user.id, b.password); const state = await saveKey(s, b.value, b.account); activity(q.user.id, 'claves', `Clave de ${SERVICE[s].name} guardada`, q.ip); tell(); return { state }; });
  app.post('/keys/:service/check', slow, async (q) => { admin(q.user.role); const state = await recheck(of(q)); tell(); return { state }; });
  app.delete('/keys/:service', slow, async (q) => { admin(q.user.role); const s = of(q); try { removeKey(s); } finally { tell(); } activity(q.user.id, 'claves', `Clave de ${SERVICE[s].name} quitada`, q.ip); return { ok: true }; });
  /* Modelos nuevos de una IA que ya está: se eligen de la lista que da la propia clave, no se escriben */
  const Prov = z.enum(PROVIDERS), offer = async (p: z.infer<typeof Prov>) => { const s = await recheck(p); if (s !== 'ok') throw new AppError(502, `${SERVICE[p].name} no ha dado la lista de modelos. Comprueba la clave.`); const have = new Set(all('SELECT id FROM extra_models').map((x) => x.id)); return addable(p).filter((x) => !have.has(x.id)); };
  app.get('/models/:service', slow, async (q) => { admin(q.user.role); return offer(Prov.parse(of(q))); });
  app.post('/models/:service', slow, async (q) => { admin(q.user.role); const p = Prov.parse(of(q)), { id } = z.object({ id: z.string().max(80) }).strict().parse(q.body), m = (await offer(p)).find((x) => x.id === id); if (!m) throw new AppError(404, 'Tu clave no ofrece ese modelo.'); run('INSERT INTO extra_models VALUES(?,?,?,?)', m.id, p, m.kind, Date.now()); activity(q.user.id, 'claves', `Añadido el modelo ${m.id}`, q.ip); tell(); return { ok: true }; });
  app.delete('/models/:service', slow, async (q) => { admin(q.user.role); const { id } = z.object({ id: z.string().max(80) }).strict().parse(q.body); run('DELETE FROM extra_models WHERE id=? AND provider=?', id, Prov.parse(of(q))); tell(); return { ok: true }; });
}
