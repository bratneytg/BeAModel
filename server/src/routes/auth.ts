import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { UserSettings, parseSettings } from '@beamodel/shared';
import { activity, all, one, run } from '../db.ts';
import { checkPass, closeSession, createUser, current, endSetup, failed, gate, hashPass, login, needsSetup, openSession, setupOk, strongEnough } from '../auth.ts';
import { AppError } from '../errors.ts';
import { bus, changed, type Change } from '../events.ts';
import { providerStatus } from '../providers/index.ts';
import { dropAssets, usage } from '../storage.ts';

const Cred = z.object({ username: z.string().trim().regex(/^[\p{L}\p{N}._-]{2,32}$/u), password: z.string().min(1).max(200) }).strict();
export async function authRoutes(app: FastifyInstance) {
  const slow = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  app.get('/auth/state', async (q) => { const u = current(q); return { setup: needsSetup(), user: u ? { name: u.username, role: u.role } : null }; });
  app.post('/auth/setup', slow, async (q, r) => { const b = Cred.extend({ code: z.string().max(40) }).parse(q.body); if (!needsSetup()) throw new AppError(409, 'Este servidor ya tiene una cuenta.'); const k = 'setup:' + q.ip; gate(k); if (!setupOk(b.code)) { failed(k); throw new AppError(403, 'El código no es correcto. Míralo en el servidor, en data/codigo-inicial.txt.'); } const id = await createUser(b.username, b.password, 'admin'); endSetup(); openSession(id, q, r); activity(id, 'cuenta', 'Cuenta creada', q.ip); return { ok: true }; });
  app.post('/auth/login', slow, async (q, r) => { const b = Cred.parse(q.body); await login(b.username, b.password, q, r); return { ok: true }; });
  app.post('/auth/logout', async (q, r) => { closeSession(q, r); return { ok: true }; });
  app.post('/auth/password', slow, async (q) => { const b = z.object({ current: z.string().max(200), next: z.string().max(200) }).strict().parse(q.body), k = 'pw:' + q.user.id; gate(k); if (!(await checkPass(b.current, one('SELECT pass FROM users WHERE id=?', q.user.id)!.pass))) { failed(k); throw new AppError(403, 'La contraseña actual no es correcta.'); } strongEnough(b.next, q.user.username); run('UPDATE users SET pass=? WHERE id=?', await hashPass(b.next), q.user.id); run('DELETE FROM sessions WHERE user_id=? AND id<>?', q.user.id, q.user.session); activity(q.user.id, 'cuenta', 'Contraseña cambiada; se cerraron los demás dispositivos', q.ip); return { ok: true }; });
  app.get('/devices', async (q) => all('SELECT substr(id,1,12) id,device,ip,created,seen,id=? AS mine FROM sessions WHERE user_id=? ORDER BY seen DESC', q.user.session, q.user.id));
  app.delete<{ Params: { id: string } }>('/devices/:id', async (q) => { const p = z.string().regex(/^[\w-]{12}$/).parse(q.params.id); run('DELETE FROM sessions WHERE user_id=? AND substr(id,1,12)=? AND id<>?', q.user.id, p, q.user.session); return { ok: true }; });
  app.get('/activity', async (q) => all('SELECT kind,detail,ip,at FROM activity WHERE user_id=? ORDER BY at DESC LIMIT 120', q.user.id));
  app.get('/settings', async (q) => ({ settings: parseSettings(JSON.parse(q.user.settings)), providers: providerStatus(), usage: usage(q.user.id) }));
  app.put('/settings', async (q) => { const s = UserSettings.parse(q.body), before = parseSettings(JSON.parse(q.user.settings)); run('UPDATE users SET settings=? WHERE id=?', JSON.stringify(s), q.user.id); if (before.privacy.externalAllowed !== s.privacy.externalAllowed) activity(q.user.id, 'privacidad', s.privacy.externalAllowed ? 'Permitido el envío a IA externa' : 'Bloqueado el envío a IA externa', q.ip); changed(q.user.id, { entity: 'settings', id: 'me' }); return { ok: true }; });
  app.get('/users', async (q) => { admin(q.user.role); return all('SELECT id,username,role,created FROM users ORDER BY created'); });
  app.post('/users', slow, async (q) => { admin(q.user.role); const b = Cred.parse(q.body), id = await createUser(b.username, b.password, 'user'); activity(q.user.id, 'cuenta', `Creado el usuario ${b.username}`, q.ip); return { id }; });
  app.delete<{ Params: { id: string } }>('/users/:id', async (q) => { admin(q.user.role); if (q.params.id === q.user.id) throw new AppError(400, 'No puedes borrar tu propia cuenta desde aquí.'); const a = all('SELECT id FROM assets WHERE user_id=?', q.params.id).map((x) => x.id); run('UPDATE photos SET original=NULL,asset=NULL,mask=NULL WHERE user_id=?', q.params.id); run('UPDATE videos SET asset=NULL,poster=NULL WHERE user_id=?', q.params.id); dropAssets(a); run('DELETE FROM users WHERE id=?', q.params.id); return { ok: true }; });
  /* Cambios en directo para todos los dispositivos conectados */
  const open = new Map<string, number>();
  app.get('/events', (q, r) => {
    const u = q.user.id; if ((open.get(u) ?? 0) >= 12) { r.status(429).send({ error: 'Demasiadas ventanas abiertas.' }); return; } open.set(u, (open.get(u) ?? 0) + 1); r.hijack(); const w = r.raw; w.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff' }); w.write('retry: 3000\n\n');
    const send = (c: Change) => w.write(`data: ${JSON.stringify(c)}\n\n`), beat = setInterval(() => { if (!one('SELECT 1 FROM sessions WHERE id=?', q.user.session)) { w.end(); return; } w.write(': .\n\n'); }, 20_000); bus.on('u:' + u, send); q.raw.on('close', () => { clearInterval(beat); bus.off('u:' + u, send); open.set(u, open.get(u)! - 1); });
  });
}
const admin = (r: string) => { if (r !== 'admin') throw new AppError(403, 'Solo puede hacerlo quien administra el servidor.'); };
