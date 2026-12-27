/**
 * Cola persistente. Los trabajos viven en SQLite, así que siguen aunque se cierren las dos apps
 * o se reinicie el servidor. Cada carril tiene su propio límite de trabajos a la vez.
 */
import { all, newId, one, run, type Row } from './db.ts';
import { changed } from './events.ts';
import { config } from './config.ts';
import { AppError } from './errors.ts';

export type Ctx = { id: string; user: string; signal: AbortSignal; progress: (p: number) => void };
type Handler = { lane: Lane; run: (payload: any, c: Ctx) => Promise<void>; fail?: (payload: any, user: string, message: string) => void };
export type Lane = 'local' | 'ia' | 'video';
const LIMIT: Record<Lane, number> = { local: 1, ia: config.aiParallel, video: 1 }, handlers = new Map<string, Handler>(), live = new Map<string, { lane: Lane; ac: AbortController }>();
export const define = (type: string, h: Handler) => handlers.set(type, h);
export function enqueue(user: string, type: string, title: string, payload: object, ref: string | null = null): string {
  if (one("SELECT COUNT(*) n FROM jobs WHERE user_id=? AND status IN('en_cola','en_marcha')", user)!.n > 300) throw new AppError(429, 'Hay demasiados trabajos en cola. Espera a que terminen algunos.');
  const h = handlers.get(type)!, id = newId(); run("INSERT INTO jobs(id,user_id,type,lane,title,status,payload,ref,created) VALUES(?,?,?,?,?,'en_cola',?,?,?)", id, user, type, h.lane, title.slice(0, 120), JSON.stringify(payload), ref, Date.now()); changed(user, { entity: 'job', id, status: 'en_cola' }); setImmediate(pump); return id;
}
export const publicJob = (j: Row) => ({ id: j.id, type: j.type, lane: j.lane, title: j.title, status: j.status, progress: j.progress, error: j.error, ref: j.ref, created: j.created, started: j.started, finished: j.finished });
export const friendly = (e: unknown) => (e instanceof AppError ? e.message : 'Algo falló al procesarlo. Vuelve a intentarlo.');
let stopped = false;
export function pump() {
  if (stopped) return;
  for (const lane of Object.keys(LIMIT) as Lane[]) while ([...live.values()].filter((x) => x.lane === lane).length < LIMIT[lane]) { const j = one("SELECT * FROM jobs WHERE status='en_cola' AND lane=? ORDER BY created,rowid LIMIT 1", lane); if (!j) break; void exec(j, lane); }
}
async function exec(j: Row, lane: Lane) {
  const ac = new AbortController(), h = handlers.get(j.type), P = JSON.parse(j.payload); live.set(j.id, { lane, ac }); run("UPDATE jobs SET status='en_marcha',started=?,attempts=attempts+1,progress=0 WHERE id=?", Date.now(), j.id); changed(j.user_id, { entity: 'job', id: j.id, status: 'en_marcha' }); let last = 0;
  const end = (s: string, err: string | null) => { run('UPDATE jobs SET status=?,error=?,finished=?,progress=CASE WHEN ?=\'listo\' THEN 1 ELSE progress END WHERE id=?', s, err, Date.now(), s, j.id); };
  try {
    if (!h) throw new AppError(500, 'Este tipo de trabajo ya no existe.');
    await h.run(P, { id: j.id, user: j.user_id, signal: ac.signal, progress: (p) => { if (Date.now() - last < 400) return; last = Date.now(); run('UPDATE jobs SET progress=? WHERE id=?', Math.min(0.99, p), j.id); changed(j.user_id, { entity: 'job', id: j.id }); } });
    ac.signal.throwIfAborted(); end('listo', null);
  } catch (e) {
    const cancelled = ac.signal.aborted; if (stopped && cancelled) { run("UPDATE jobs SET status='en_cola' WHERE id=?", j.id); return; }
    if (!cancelled && !(e instanceof AppError)) console.error(`[trabajo ${j.type}]`, e); const m = cancelled ? 'Cancelado.' : friendly(e); end(cancelled ? 'cancelado' : 'error', m); try { h?.fail?.(P, j.user_id, m); } catch (x) { console.error(x); }
  } finally { live.delete(j.id); changed(j.user_id, { entity: 'job', id: j.id, status: one('SELECT status FROM jobs WHERE id=?', j.id)?.status }); pump(); }
}
export function cancel(user: string, id: string) { const j = one('SELECT * FROM jobs WHERE id=? AND user_id=?', id, user); if (!j) return; const l = live.get(id); if (l) l.ac.abort(); else if (j.status === 'en_cola') { run("UPDATE jobs SET status='cancelado',error='Cancelado.',finished=? WHERE id=?", Date.now(), id); handlers.get(j.type)?.fail?.(JSON.parse(j.payload), user, 'Cancelado.'); changed(user, { entity: 'job', id, status: 'cancelado' }); } }
export function cancelByRef(user: string, ref: string) { all("SELECT id FROM jobs WHERE user_id=? AND ref=? AND status IN('en_cola','en_marcha')", user, ref).forEach((j) => cancel(user, j.id)); }
export function resume() { // Lo que quedó a medias vuelve a la cola; si ya falló tres veces, se da por perdido
  for (const j of all("SELECT * FROM jobs WHERE status='en_marcha'")) { if (j.attempts >= 3) { const m = 'Se interrumpió varias veces. Vuelve a intentarlo.'; run("UPDATE jobs SET status='error',error=?,finished=? WHERE id=?", m, Date.now(), j.id); handlers.get(j.type)?.fail?.(JSON.parse(j.payload), j.user_id, m); } else run("UPDATE jobs SET status='en_cola' WHERE id=?", j.id); }
  run("DELETE FROM jobs WHERE finished IS NOT NULL AND finished<?", Date.now() - 30 * 864e5); pump();
}
export function shutdown() { stopped = true; live.forEach((l) => l.ac.abort()); }
