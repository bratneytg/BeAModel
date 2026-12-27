import { createWriteStream } from 'node:fs';
import { format } from 'node:util';
import { buildApp } from './app.ts';
import { config } from './config.ts';
import { prepareSetup } from './auth.ts';
import { closeCompute } from './compute.ts';
import { resume, shutdown } from './jobs.ts';
import { sweep } from './tasks.ts';

if (process.env.LOG_FILE) { const f = createWriteStream(process.env.LOG_FILE, { flags: 'w' }), log = (...a: unknown[]) => { f.write(`${new Date().toISOString()} ${format(...a)}\n`); }; console.log = log; console.error = log; }
const app = await buildApp(), code = prepareSetup();
await app.listen({ host: config.host, port: config.port });
console.log(`BeAModel en http://${config.host}:${config.port}`); if (code) console.log(`\n  Primer uso. Código para crear tu cuenta: ${code}\n  (también está en data/codigo-inicial.txt)\n`);
resume(); sweep(); setInterval(sweep, 864e5).unref(); let closing = false;
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, async () => { if (closing) return; closing = true; shutdown(); await Promise.race([Promise.allSettled([app.close(), closeCompute()]), new Promise((r) => setTimeout(r, 6000))]); process.exit(0); });
process.on('unhandledRejection', (e) => console.error('[sin capturar]', e));
