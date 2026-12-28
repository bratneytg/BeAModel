import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import statics from '@fastify/static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ZodError } from 'zod';
import { config } from './config.ts';
import { current } from './auth.ts';
import { AppError } from './errors.ts';
import { authRoutes } from './routes/auth.ts';
import { keyRoutes } from './routes/keys.ts';
import { libraryRoutes } from './routes/library.ts';
import { placeRoutes } from './routes/places.ts';
import { studioRoutes } from './routes/studio.ts';

export async function buildApp(): Promise<FastifyInstance> {
  // Solo se cree en X-Forwarded-For si viene del propio equipo o de la red interna de Docker (Tailscale Serve)
  const app = Fastify({ logger: false, trustProxy: ['loopback', '172.16.0.0/12'], bodyLimit: 2 * 1048576, requestTimeout: 120_000, routerOptions: { maxParamLength: 60 } });
  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'blob:', 'data:'], mediaSrc: ["'self'", 'blob:'], fontSrc: ["'self'"], connectSrc: ["'self'", 'blob:'], manifestSrc: ["'self'"], workerSrc: ["'self'"], baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"], objectSrc: ["'none'"], upgradeInsecureRequests: null } },
    crossOriginEmbedderPolicy: false, crossOriginResourcePolicy: { policy: 'same-origin' }, crossOriginOpenerPolicy: { policy: 'same-origin' }, referrerPolicy: { policy: 'no-referrer' }, strictTransportSecurity: config.secureCookies ? { maxAge: 31536000 } : false,
  });
  await app.register(rateLimit, { max: 1200, timeWindow: '1 minute', errorResponseBuilder: () => new AppError(429, 'Demasiadas peticiones seguidas. Espera un momento.') });
  await app.register(multipart, { limits: { fileSize: config.maxUploadMB * 1048576, files: 20, fields: 20, fieldSize: 200_000, parts: 40 } });

  app.addHook('onSend', async (_q, r) => { r.header('permissions-policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()'); });
  app.addHook('onRequest', async (q) => {
    const path = q.url.split('?')[0]!; if (!path.startsWith('/api/')) return;
    // CSRF: además de la cookie Strict, todo cambio exige una cabecera propia y un origen que coincida
    if (!['GET', 'HEAD'].includes(q.method)) { if (q.headers['x-bam'] !== '1') throw new AppError(403, 'Petición no permitida.'); const o = q.headers.origin; if (o && !sameHost(o, q)) throw new AppError(403, 'Petición no permitida.'); } if (q.headers['sec-fetch-site'] === 'cross-site') throw new AppError(403, 'Petición no permitida.');
    if (/^\/api\/(auth\/(state|setup|login)|health)$/.test(path)) return; const u = current(q); if (!u) throw new AppError(401, 'Inicia sesión.', 'sin_sesion'); q.user = u;
  });
  app.setErrorHandler((e: any, _q, r) => {
    if (e instanceof AppError) return r.status(e.status).send({ error: e.message, code: e.code }); if (e instanceof ZodError) return r.status(400).send({ error: 'Algún dato no es válido.', code: 'datos', where: e.issues.slice(0, 3).map((i) => i.path.join('.')) });
    if (e.code === 'FST_REQ_FILE_TOO_LARGE' || e.statusCode === 413) return r.status(413).send({ error: `El archivo supera ${config.maxUploadMB} MB.` }); if (e.statusCode && e.statusCode < 500) return r.status(e.statusCode).send({ error: 'Petición no válida.' }); console.error(e); return r.status(500).send({ error: 'Error interno. Vuelve a intentarlo.' });
  });
  app.get('/api/health', async () => ({ ok: true, app: 'beamodel' }));
  await app.register(authRoutes, { prefix: '/api' }); await app.register(keyRoutes, { prefix: '/api' }); await app.register(libraryRoutes, { prefix: '/api' }); await app.register(studioRoutes, { prefix: '/api' }); await app.register(placeRoutes, { prefix: '/api' });
  if (existsSync(config.webDir)) { await app.register(statics, { root: config.webDir, wildcard: true, cacheControl: false, setHeaders: (r, p) => { r.header('cache-control', /assets[\\/]/.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache'); } }); }
  app.setNotFoundHandler((q, r) => { if (q.url.startsWith('/api/') || q.method !== 'GET' || /\.\w{2,5}$/.test(q.url.split('?')[0]!) || !existsSync(join(config.webDir, 'index.html'))) return r.status(404).send({ error: 'No existe.' }); return r.header('cache-control', 'no-cache').sendFile('index.html'); });
  return app;
}
const sameHost = (o: string, q: FastifyRequest) => { try { return new URL(o).host === q.headers.host; } catch { return false; } };
