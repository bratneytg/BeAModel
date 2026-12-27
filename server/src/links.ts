/**
 * Lectura de enlaces de inspiración, protegida contra SSRF: solo https al puerto 443, se resuelve el nombre una vez,
 * se rechaza cualquier dirección privada (incluida la red de Tailscale) y se conecta exactamente a la IP comprobada.
 */
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { AppError } from './errors.ts';
import { key } from './config.ts';

const bad = new BlockList(); for (const [n, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as [string, number][]) bad.addSubnet(n, p, 'ipv4');
const good6 = new BlockList(); good6.addSubnet('2000::', 3, 'ipv6'); for (const [n, p] of [['2001:db8::', 32], ['2002::', 16], ['2001::', 32], ['64:ff9b::', 96]] as [string, number][]) bad.addSubnet(n, p, 'ipv6');
export const isPublic = (ip: string) => { const f = isIP(ip); return f === 4 ? !bad.check(ip, 'ipv4') : f === 6 ? good6.check(ip, 'ipv6') && !bad.check(ip, 'ipv6') : false; };
export function checkUrl(raw: string): URL { let u: URL; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { throw new AppError(400, 'Ese enlace no es válido.'); } if (u.protocol === 'http:') u.protocol = 'https:'; if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || isIP(u.hostname.replace(/^\[|\]$/g, '')) || !u.hostname.includes('.') || /\.(local|internal|lan|home|ts\.net|localhost)$/i.test(u.hostname)) throw new AppError(400, 'Solo se admiten enlaces públicos con https.'); return u; }
export async function fetchPublic(raw: string, max = 15 * 1048576, hops = 4): Promise<{ body: Buffer; type: string; url: string }> {
  const u = checkUrl(raw); const ips = await lookup(u.hostname, { all: true }).catch(() => { throw new AppError(400, 'No se encontró esa página.'); }); if (!ips.length || ips.some((i) => !isPublic(i.address))) throw new AppError(400, 'Solo se admiten enlaces públicos con https.'); const ip = ips[0]!;
  const r = await new Promise<{ status: number; loc?: string; type: string; body: Buffer }>((ok, no) => {
    const q = https.request({ host: u.hostname, servername: u.hostname, port: 443, path: u.pathname + u.search, method: 'GET', lookup: ((_h: string, o: { all?: boolean }, cb: Function) => (o?.all ? cb(null, [ip]) : cb(null, ip.address, ip.family))) as never, headers: { 'user-agent': 'Mozilla/5.0 (compatible; BeAModel/1.0; vista previa de enlaces)', accept: 'text/html,application/rss+xml,image/*;q=0.9', 'accept-language': 'es,en;q=0.7' }, timeout: 15_000 }, (s) => {
      const c: Buffer[] = []; let n = 0; const st = s.statusCode ?? 0; if (st >= 300 && st < 400) { s.resume(); ok({ status: st, loc: s.headers.location, type: '', body: Buffer.alloc(0) }); return; } s.on('data', (d: Buffer) => { n += d.length; if (n > max) q.destroy(new AppError(413, 'El contenido de ese enlace es demasiado grande.')); else c.push(d); }); s.on('end', () => ok({ status: st, type: String(s.headers['content-type'] ?? ''), body: Buffer.concat(c) })); s.on('error', no); });
    const hard = setTimeout(() => q.destroy(new AppError(504, 'Esa página tardó demasiado en responder.')), 25_000); q.on('close', () => clearTimeout(hard)); q.on('timeout', () => q.destroy(new AppError(504, 'Esa página tardó demasiado en responder.'))); q.on('error', (e) => no(e instanceof AppError ? e : new AppError(502, 'No se pudo abrir ese enlace.'))); q.end();
  });
  if (r.loc) { if (hops <= 0) throw new AppError(502, 'Ese enlace redirige demasiadas veces.'); return fetchPublic(new URL(r.loc, u).href, max, hops - 1); } if (r.status !== 200) throw new AppError(502, r.status === 404 ? 'Esa página no existe.' : 'La página no deja leer su contenido. Comparte las fotos directamente con la app.'); return { body: r.body, type: r.type, url: u.href };
}
const unesc = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
export const metaImages = (h: string) => [...h.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|og:image:url|twitter:image)["'][^>]*>/gi)].map((m) => /content=["']([^"']+)["']/i.exec(m[0])?.[1]).filter(Boolean).map((x) => unesc(x!));
/** Las webs dan para compartir una versión recortada, reducida o con rótulos. Direcciones que se prueban por orden: primero la foto entera, al final la que dio la página. */
export function fullSize(raw: string): string[] {
  let u: URL; try { u = new URL(raw); } catch { return [raw]; } const out: string[] = [], add = (f: (x: URL) => void) => { const x = new URL(u); f(x); if (x.href !== u.href) out.push(x.href); };
  if (u.hostname === 'i.pinimg.com') { const size = /^\/(?:originals|\d+x\d*(?:_[A-Z]+)?)\//; for (const s of ['originals', '1200x', '736x']) add((x) => { x.pathname = x.pathname.replace(size, `/${s}/`); }); }
  else if (/^(images|plus)\.unsplash\.com$/.test(u.hostname) || u.hostname === 'images.pexels.com') add((x) => { for (const k of [...x.searchParams.keys()]) if (/^(h|fit|crop|ar|rect|mark|blend|txt|overlay|dpr|w$)/.test(k)) x.searchParams.delete(k); x.searchParams.set('w', '2400'); });
  else if (/-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png|webp|avif)$)/i.test(u.pathname)) add((x) => { x.pathname = x.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, ''); for (const k of ['w', 'h', 'fit', 'crop', 'resize']) x.searchParams.delete(k); });
  else if (/\/wp-content\/|\.wp\.com$/.test(u.hostname + u.pathname)) add((x) => { for (const k of ['w', 'h', 'fit', 'crop', 'resize']) x.searchParams.delete(k); });
  return [...new Set([...out, raw])];
}
const uniq = (a: string[], n: number) => [...new Set(a)].slice(0, n);

/** Devuelve direcciones de imágenes representativas de un enlace: foto, publicación, tablero o perfil. */
export async function imagesFrom(raw: string, limit = 12): Promise<{ name: string; urls: string[]; direct?: Buffer }> {
  const u = checkUrl(raw), host = u.hostname.replace(/^www\./, ''), seg = u.pathname.split('/').filter(Boolean);
  if (host === 'instagram.com' && seg.length === 1 && !['p', 'reel', 'explore'].includes(seg[0]!)) { const name = seg[0]!; if (!/^[\w.]{1,30}$/.test(name)) throw new AppError(400, 'Ese perfil no es válido.'); const t = key('INSTAGRAM_TOKEN'), id = key('INSTAGRAM_USER_ID'); if (!t || !/^\d+$/.test(id)) throw new AppError(409, 'Instagram no deja leer perfiles sin permiso. Comparte sus fotos desde Instagram con la app, o pon tu token de Instagram en Ajustes, Modelos de IA.', 'sin_clave');
    const q = new URL(`https://graph.facebook.com/v25.0/${id}`); q.searchParams.set('fields', `business_discovery.username(${name}){media.limit(${limit}){media_type,media_url,thumbnail_url}}`); const r = await fetch(q, { headers: { authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(20_000), redirect: 'error' }), j = (await r.json().catch(() => ({}))) as { business_discovery?: { media?: { data?: { media_type: string; media_url?: string; thumbnail_url?: string }[] } } }; const urls = (j.business_discovery?.media?.data ?? []).map((m) => (m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url)).filter(Boolean) as string[]; if (!urls.length) throw new AppError(502, 'Instagram no devolvió fotos. Solo funciona con cuentas profesionales o de creador.'); return { name: '@' + name, urls: uniq(urls, limit) }; }
  if (/^([a-z]{2}\.)?pinterest\.[a-z.]+$/.test(host) && seg.length && seg[0] !== 'pin') { const feed = seg.length === 1 ? `https://www.pinterest.com/${encodeURIComponent(seg[0]!)}/feed.rss` : `https://www.pinterest.com/${encodeURIComponent(seg[0]!)}/${encodeURIComponent(decodeURIComponent(seg[1]!))}.rss`; try { const x = (await fetchPublic(feed, 4e6)).body.toString('utf8'), urls = [...unesc(x).matchAll(/<img[^>]+src=["'](https:\/\/i\.pinimg\.com\/[^"']+)["']/gi)].map((m) => m[1]!.replace(/\/\d+x\d*\//, '/736x/')); if (urls.length) return { name: 'Pinterest: ' + decodeURIComponent(seg.slice(0, 2).join(' / ')), urls: uniq(urls, limit) }; } catch { /* se intenta con la página */ } }
  const r = await fetchPublic(u.href); if (r.type.startsWith('image/')) return { name: host, urls: [], direct: r.body }; const urls = uniq(metaImages(r.body.toString('utf8')).map((x) => new URL(x, r.url).href), limit); if (!urls.length) throw new AppError(422, 'No se encontraron fotos en ese enlace. Comparte la imagen directamente con la app.'); return { name: host, urls };
}
