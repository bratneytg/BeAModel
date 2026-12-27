import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { all, activity, newId, one, run } from './db.ts';
import { config } from './config.ts';
import { AppError } from './errors.ts';

const scrypt = promisify(_scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>;
const N = 1 << 15, OPT = { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const sha = (s: string) => createHash('sha256').update(s).digest('base64url');
export async function hashPass(p: string) { const s = randomBytes(16); return `s1$${s.toString('base64url')}$${(await scrypt(p, s, 32, OPT)).toString('base64url')}`; }
const DUMMY = await hashPass(randomBytes(9).toString('hex'));
export async function checkPass(p: string, stored: string) { const [, s, h] = stored.split('$'), a = Buffer.from(h!, 'base64url'); return timingSafeEqual(a, await scrypt(p, Buffer.from(s!, 'base64url'), a.length, OPT)); }

const COMMON = ['password', 'contrasena', 'contraseña', '123456', 'qwerty', 'beamodel', '111111', 'abc123'];
export function strongEnough(p: string, user: string) {
  if (p.length < 10) throw new AppError(400, 'La contraseña necesita al menos 10 caracteres.');
  const l = p.toLowerCase(); if (COMMON.some((c) => l.includes(c)) && p.length < 16) throw new AppError(400, 'Esa contraseña es fácil de adivinar. Prueba con varias palabras sueltas.');
  if (user.length > 2 && l.includes(user.toLowerCase())) throw new AppError(400, 'La contraseña no puede llevar tu nombre de usuario.');
  if (new Set(p).size < 5) throw new AppError(400, 'La contraseña repite demasiado los mismos caracteres.');
}

/* Código de primer uso: sin él nadie puede quedarse con un servidor recién instalado. */
let setup = ''; const file = join(config.dataDir, 'codigo-inicial.txt');
export const needsSetup = () => !one('SELECT 1 FROM users LIMIT 1');
export function prepareSetup() { if (!needsSetup()) return ''; setup = randomBytes(5).toString('hex').toUpperCase(); writeFileSync(file, setup + '\n', { mode: 0o600 }); return setup; }
export const setupOk = (c: string) => { const a = Buffer.from(sha(c.trim().toUpperCase())), b = Buffer.from(sha(setup)); return !!setup && timingSafeEqual(a, b); };
export const endSetup = () => { setup = ''; rmSync(file, { force: true }); };

/* Freno a la fuerza bruta: por IP y por cuenta, con espera creciente. */
const fails = new Map<string, { n: number; until: number }>();
export function gate(...keys: string[]) { for (const k of keys) { const f = fails.get(k); if (f && f.until > Date.now()) throw new AppError(429, `Demasiados intentos. Espera ${Math.ceil((f.until - Date.now()) / 1000)} segundos.`, 'espera'); } }
export function failed(...keys: string[]) { for (const k of keys) { const n = (fails.get(k)?.n ?? 0) + 1; fails.set(k, { n, until: n < 5 ? 0 : Date.now() + Math.min(900, 15 * 2 ** (n - 5)) * 1000 }); } if (fails.size > 5000) fails.clear(); }
export const cleared = (...keys: string[]) => keys.forEach((k) => fails.delete(k));

/** Pide otra vez la contraseña antes de algo delicado: una sesión olvidada abierta no basta. */
export async function confirmPass(user: string, pass: string) { const k = 'pw:' + user; gate(k); if (!(await checkPass(pass, one('SELECT pass FROM users WHERE id=?', user)!.pass))) { failed(k); throw new AppError(403, 'Tu contraseña no es correcta.', 'contrasena'); } cleared(k); }

const LIFE = 45 * 864e5;
/** Cookie segura siempre, salvo al abrir el panel en el propio equipo (http://127.0.0.1), donde no hay red de por medio. */
const secure = (req: FastifyRequest) => config.secureCookies && !(req.protocol === 'http' && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')), name = (req: FastifyRequest) => (secure(req) ? '__Host-bam' : 'bam');
export function openSession(user: string, req: FastifyRequest, rep: FastifyReply) {
  const t = randomBytes(32).toString('base64url'), ua = String(req.headers['user-agent'] ?? ''), device = /BeAModelAndroid/.test(ua) ? 'App Android' : /Windows/.test(ua) ? 'Navegador en Windows' : /Android/.test(ua) ? 'Navegador en Android' : /Mac OS/.test(ua) ? 'Navegador en Mac' : /Linux/.test(ua) ? 'Navegador en Linux' : 'Otro dispositivo';
  run('INSERT INTO sessions VALUES(?,?,?,?,?,?)', sha(t), user, device, req.ip, Date.now(), Date.now());
  // Como mucho 20 dispositivos: caen los más antiguos
  all('SELECT id FROM sessions WHERE user_id=? ORDER BY seen DESC LIMIT -1 OFFSET 20', user).forEach((s) => run('DELETE FROM sessions WHERE id=?', s.id));
  rep.setCookie(name(req), t, { path: '/', httpOnly: true, sameSite: 'strict', secure: secure(req), maxAge: LIFE / 1000 });
}
export type User = { id: string; username: string; role: string; settings: string; session: string };
declare module 'fastify' { interface FastifyRequest { user: User } }
export function current(req: FastifyRequest): User | null {
  const t = req.cookies[name(req)]; if (!t || t.length > 80) return null; const h = sha(t), s = one('SELECT s.id sid,s.seen,u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND u.blocked=0', h); if (!s) return null;
  if (Date.now() - s.seen > LIFE) { run('DELETE FROM sessions WHERE id=?', h); return null; } if (Date.now() - s.seen > 6e4) run('UPDATE sessions SET seen=?,ip=? WHERE id=?', Date.now(), req.ip, h);
  return { id: s.id, username: s.username, role: s.role, settings: s.settings, session: h };
}
export function closeSession(req: FastifyRequest, rep: FastifyReply) { const t = req.cookies[name(req)]; if (t) run('DELETE FROM sessions WHERE id=?', sha(t)); rep.clearCookie(name(req), { path: '/', secure: secure(req), sameSite: 'strict', httpOnly: true }); }
export async function createUser(username: string, pass: string, role: string) { strongEnough(pass, username); if (one('SELECT 1 FROM users WHERE username=?', username)) throw new AppError(409, 'Ese nombre de usuario ya existe.'); const id = newId(); run('INSERT INTO users(id,username,pass,role,created) VALUES(?,?,?,?,?)', id, username, await hashPass(pass), role, Date.now()); return id; }
export async function login(username: string, pass: string, req: FastifyRequest, rep: FastifyReply) {
  const k = ['ip:' + req.ip, 'u:' + username.toLowerCase()]; gate(...k); const u = one('SELECT id,pass,blocked FROM users WHERE username=?', username), ok = await checkPass(pass, u?.pass ?? DUMMY); // mismo tiempo exista o no el usuario
  if (!u || !ok) { failed(...k); activity(u?.id ?? null, 'acceso_fallido', 'Contraseña incorrecta', req.ip); throw new AppError(401, 'Usuario o contraseña incorrectos.'); }
  if (u.blocked) throw new AppError(403, 'Esta cuenta está bloqueada. Habla con quien administra el servidor.', 'bloqueada'); // solo se dice a quien acierta la contraseña
  cleared(...k); openSession(u.id, req, rep); activity(u.id, 'acceso', 'Inicio de sesión', req.ip);
}
