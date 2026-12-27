import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { KeyInput, SERVICES } from '@beamodel/shared';
import { activity, all } from '../db.ts';
import { confirmPass } from '../auth.ts';
import { changed } from '../events.ts';
import { SERVICE, recheck, removeKey, saveKey } from '../keys.ts';
import { admin } from './auth.ts';

/** Las claves son de todo el servidor, así que solo las toca quien lo administra. */
export async function keyRoutes(app: FastifyInstance) {
  const slow = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, of = (q: { params: unknown }) => z.object({ service: z.enum(SERVICES) }).parse(q.params).service, tell = () => all('SELECT id FROM users').forEach((u) => changed(u.id, { entity: 'settings', id: 'claves' }));
  app.put('/keys/:service', slow, async (q) => { admin(q.user.role); const s = of(q), b = KeyInput.parse(q.body); await confirmPass(q.user.id, b.password); const state = await saveKey(s, b.value, b.account); activity(q.user.id, 'claves', `Clave de ${SERVICE[s].name} guardada`, q.ip); tell(); return { state }; });
  app.post('/keys/:service/check', slow, async (q) => { admin(q.user.role); const state = await recheck(of(q)); tell(); return { state }; });
  app.delete('/keys/:service', slow, async (q) => { admin(q.user.role); const s = of(q); try { removeKey(s); } finally { tell(); } activity(q.user.id, 'claves', `Clave de ${SERVICE[s].name} quitada`, q.ip); return { ok: true }; });
}
