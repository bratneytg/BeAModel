/** Nada se pierde al cerrar de golpe, cambiar ajustes ni actualizar: se prueba con el servidor de verdad en otro proceso. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('las fotos y los proyectos sobreviven a cierres, ajustes y actualizaciones', { timeout: 180_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bam-re-')), root = join(import.meta.dirname, '..'), face = readFileSync(join(root, '../web/public/sample/muestra.jpg'));
  const port = await new Promise<number>((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => ok(p)); }); }), base = `http://127.0.0.1:${port}`; let child: ChildProcess | null = null, cookie = '';
  const start = async () => { child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], { cwd: root, stdio: 'ignore', env: { ...process.env, DATA_DIR: dir, PORT: String(port), HOST: '127.0.0.1', INSECURE_COOKIES: '1', GOOGLE_API_KEY: '', OPENAI_API_KEY: '', XAI_API_KEY: '', LOG_FILE: '' } }); for (let i = 0; i < 160; i++) { try { if ((await fetch(base + '/api/health')).ok) return; } catch { /* aún arrancando */ } await new Promise((r) => setTimeout(r, 250)); } throw new Error('no arranca'); };
  const kill = async () => { const c = child!; child = null; const end = new Promise((r) => c.once('exit', r)); c.kill('SIGKILL'); await end; }; // como un corte: sin tiempo para despedirse
  const api = async (path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => { const form = body instanceof FormData, r = await fetch(base + '/api' + path, { method, headers: { 'x-bam': '1', cookie, ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? null : form ? body : JSON.stringify(body) }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie')!.split(';')[0]!; assert.ok(r.ok, `${method} ${path}: ${r.status}`); return r.headers.get('content-type')?.includes('json') ? r.json() as Promise<any> : Buffer.from(await r.arrayBuffer()); }, up = () => { const f = new FormData(); f.append('file', new Blob([new Uint8Array(face)], { type: 'image/jpeg' }), 'a.jpg'); return f; };
  const see = async () => { const people = await api('/people'), shoots = await api('/shoots'), photos = await api('/photos'), insp = await api('/inspirations'), assets = [...people[0].refs.map((x: any) => x.asset), ...photos.map((x: any) => x.asset), ...insp.flatMap((x: any) => x.assets)]; for (const a of assets) assert.ok((await api('/assets/' + a)).length > 1000, 'el archivo sigue ahí'); return { people: people.map((x: any) => [x.id, x.name, x.look.hair.color]), shoots: shoots.map((x: any) => [x.id, x.name, x.total]), presets: (await api('/presets')).map((x: any) => x.name), assets }; };
  try {
    await start(); await api('/auth/setup', { username: 'ana', password: 'cuatro palabras sueltas', code: readFileSync(join(dir, 'codigo-inicial.txt'), 'utf8').trim() });
    const { id } = await api('/people', { name: 'Vera', adult: true, consent: true }), { defaultShoot, parseLook } = await import('@beamodel/shared'); await api(`/people/${id}/photos`, up()); await api('/photos', up()); await api('/inspirations', up()); const look = parseLook({}); look.hair.color = '#123456'; await api('/people/' + id, { look }, 'PATCH');
    const cfg = defaultShoot(); cfg.engine.mode = 'privado'; cfg.engine.quality = 'borrador'; cfg.output.count = 1; const db0 = new DatabaseSync(join(dir, 'beamodel.db')); db0.exec('PRAGMA busy_timeout=5000'); const u = (db0.prepare('SELECT id FROM users').get() as any).id; db0.prepare('INSERT INTO shoots VALUES(?,?,?,?,?,?,?)').run('sesion-vieja', u, id, 'Mi sesión', JSON.stringify(cfg), JSON.stringify(look), 1); db0.close();
    await api('/presets', { name: 'Mi estilo', note: '', swatch: ['#000000', '#111111', '#222222'], data: { prompt: 'al amanecer' } }); await api('/prompts', { name: 'Mi prompt', text: 'junto al mar' }); const was = await see(); assert.equal(was.assets.length, 3);
    await kill(); await start(); assert.deepEqual(await see(), was, 'tras un cierre brusco'); assert.equal((await api('/prompts')).length, 1);
    const { settings } = await api('/settings'); settings.appearance.theme = 'noche'; settings.output.format = 'png'; settings.privacy.stripMetadata = false; settings.engine.quality = 'alta'; await api('/settings', settings, 'PUT'); await kill(); await start(); assert.deepEqual(await see(), was, 'tras cambiar ajustes'); assert.equal((await api('/settings')).settings.appearance.theme, 'noche');
    // Actualizar desde la versión anterior: se migra y queda una copia de la base
    await kill(); const db = new DatabaseSync(join(dir, 'beamodel.db')); db.exec('DROP TABLE prompts;DROP TABLE backdrops;ALTER TABLE users DROP COLUMN folder;PRAGMA user_version=3'); db.close(); await start(); assert.deepEqual(await see(), was, 'tras actualizar'); const c = readdirSync(join(dir, 'copias')); assert.equal(c.length, 1); const copy = new DatabaseSync(join(dir, 'copias', c[0]!)); assert.equal((copy.prepare('SELECT COUNT(*) n FROM people').get() as any).n, 1); copy.close();
  } finally { if (child) await kill(); }
});
