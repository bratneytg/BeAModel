/**
 * Motor local: un Chromium sin ventana que ejecuta el mismo código 3D y de edición que las apps.
 * Escucha solo en 127.0.0.1, con direcciones de un solo uso, y tiene bloqueada cualquier salida a internet.
 */
import http from 'node:http';
import { createReadStream, existsSync, promises as fs } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { chromium, type Browser, type Page } from 'playwright-core';
import { config } from './config.ts';
import { AppError } from './errors.ts';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.woff2': 'font/woff2' };
const blobs = new Map<string, { path?: string; data?: Buffer; mime: string }>(), outs = new Map<string, (b: Buffer, q: URLSearchParams) => Promise<void> | void>();
let base = ''; const token = () => randomBytes(18).toString('base64url');
const server = http.createServer(async (q, r) => {
  try {
    const u = new URL(q.url ?? '/', 'http://x'), p = decodeURIComponent(u.pathname);
    if (p.startsWith('/in/')) { const b = blobs.get(p.slice(4)); if (!b) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': b.mime }); if (b.data) r.end(b.data); else createReadStream(b.path!).pipe(r); return; }
    if (p.startsWith('/out/') && q.method === 'PUT') { const f = outs.get(p.slice(5)); if (!f) { r.writeHead(404).end(); return; } const c: Buffer[] = []; let n = 0; for await (const x of q) { n += (x as Buffer).length; if (n > 1.2e8) { r.writeHead(413).end(); return; } c.push(x as Buffer); } await f(Buffer.concat(c), u.searchParams); r.writeHead(204).end(); return; }
    const f = resolve(config.webDir, '.' + p); if (!f.startsWith(resolve(config.webDir) + sep) || !existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }); r.end(await fs.readFile(f));
  } catch { r.writeHead(500).end(); }
});
const listening = new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${(server.address() as { port: number }).port}`; ok(); })); server.unref();

let browser: Browser | null = null, page: Page | null = null, idle: NodeJS.Timeout | null = null, chain: Promise<unknown> = Promise.resolve();
async function open(): Promise<Page> {
  await listening; if (page && !page.isClosed() && browser?.isConnected()) return page; if (!config.chromium) throw new AppError(503, 'Falta Chromium en el servidor, necesario para el motor local.');
  await browser?.close().catch(() => {});
  browser = await chromium.launch({ executablePath: config.chromium, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-extensions', '--disable-background-networking', '--no-first-run', '--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'], env: { ...pick(process.env), HOME: join(config.dataDir, 'tmp') } });
  const c = await browser.newContext(); await c.route((u) => u.origin !== base && u.protocol !== 'blob:' && u.protocol !== 'data:', (x) => x.abort()); const p = await c.newPage(); p.on('pageerror', (e) => console.error('[motor]', e.message)); await p.goto(base + '/compute.html'); await p.waitForFunction('document.title==="listo"', undefined, { timeout: 60_000 }); return (page = p);
}
const pick = (e: NodeJS.ProcessEnv) => Object.fromEntries(['PATH', 'LANG', 'FONTCONFIG_PATH'].filter((k) => e[k]).map((k) => [k, e[k]!])); // las claves de API no llegan al navegador
export async function closeCompute() { page = null; await browser?.close().catch(() => {}); browser = null; }

type Io = { file: (path: string, mime?: string) => string; data: (b: Buffer, mime?: string) => string; out: (f: (b: Buffer, q: URLSearchParams) => Promise<void> | void) => string };
/** Una operación cada vez. `build` prepara las entradas y devuelve los argumentos. */
export function compute<T = any>(op: 'avatar' | 'shot' | 'spin' | 'mask' | 'edit', build: (io: Io) => object, signal?: AbortSignal, timeout = 240_000): Promise<T> {
  const job = async () => {
    signal?.throwIfAborted(); const mine: string[] = []; if (idle) clearTimeout(idle); const p = await open();
    const io: Io = { file: (path, mime = 'image/jpeg') => { const t = token(); blobs.set(t, { path, mime }); mine.push(t); return '/in/' + t; }, data: (data, mime = 'image/jpeg') => { const t = token(); blobs.set(t, { data, mime }); mine.push(t); return '/in/' + t; }, out: (f) => { const t = token(); outs.set(t, f); mine.push(t); return '/out/' + t; } };
    let timer: NodeJS.Timeout | undefined, onAbort: (() => void) | undefined;
    try {
      const args = build(io), stop = new Promise<never>((_, no) => { timer = setTimeout(() => no(new AppError(504, 'El motor local tardó demasiado. Prueba con menos calidad.')), timeout); onAbort = () => no(new Error('cancelado')); signal?.addEventListener('abort', onAbort, { once: true }); });
      return (await Promise.race([p.evaluate(([o, a]) => (window as any).BAM[o as string](a), [op, args] as const), stop])) as T;
    } catch (e) { if (signal?.aborted || e instanceof AppError || p.isClosed()) await closeCompute(); throw e; } // un cálculo a medias no se puede parar: se cierra el navegador
    finally { clearTimeout(timer); if (onAbort) signal?.removeEventListener('abort', onAbort); mine.forEach((t) => { blobs.delete(t); outs.delete(t); }); idle = setTimeout(() => void closeCompute(), 5 * 60_000); idle.unref(); }
  };
  const r = chain.then(job, job); chain = r.catch(() => {}); return r;
}
/** Atajo para operaciones con una sola imagen de salida. */
export async function computeImage(op: 'shot' | 'mask' | 'edit', build: (io: Io) => object, signal?: AbortSignal): Promise<Buffer> { let got: Buffer | null = null; await compute(op, (io) => ({ ...build(io), out: io.out((b) => { got = b; }) }), signal); if (!got) throw new Error('sin resultado'); return got; }
