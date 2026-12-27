import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, existsSync, mkdirSync, createReadStream } from 'node:fs';
import { resolve, extname } from 'node:path';

const root = import.meta.dirname, nm = resolve(root, '../node_modules/@mediapipe');
/** Los modelos de MediaPipe viajan dentro de la app: nada se descarga de internet al usarla. */
const mediapipe = (): Plugin => ({
  name: 'mediapipe-local',
  configureServer(s) { s.middlewares.use('/mp', (q, r, next) => { const f = resolve(nm, '.' + (q.url ?? '').split('?')[0]); if (!f.startsWith(nm) || !existsSync(f)) return next(); r.setHeader('content-type', ({ '.js': 'text/javascript', '.wasm': 'application/wasm' } as Record<string, string>)[extname(f)] ?? 'application/octet-stream'); createReadStream(f).pipe(r); }); },
  closeBundle() { for (const p of ['face_mesh', 'selfie_segmentation']) { const d = resolve(root, 'dist/mp', p); mkdirSync(d, { recursive: true }); cpSync(resolve(nm, p), d, { recursive: true, filter: (f) => !f.endsWith('.md') && !f.endsWith('.d.ts') }); } },
});
export default defineConfig({
  root, plugins: [react(), mediapipe()],
  resolve: { alias: { '@beamodel/shared': resolve(root, '../shared/index.ts') } },
  build: { assetsInlineLimit: 0, target: 'es2022', rollupOptions: { input: { index: resolve(root, 'index.html'), compute: resolve(root, 'compute.html') } }, chunkSizeWarningLimit: 1500 },
  server: { proxy: { '/api': 'http://127.0.0.1:8770' } },
});
