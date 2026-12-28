/**
 * FLUX (Black Forest Labs). Su moderación actúa en toda petición. La API deja graduarla, pero aquí va fija
 * y más estricta que de fábrica (1; de serie es 2): no hay ajuste en la app para cambiarla.
 */
import type { ImageReq } from './index.ts';
import { BLOCKED, call, httpError } from './index.ts';
import { key } from '../config.ts';
import { AppError } from '../errors.ts';

const TOLERANCE = 1, head = () => ({ 'content-type': 'application/json', 'x-key': key('BFL_API_KEY') });
/** Las direcciones que devuelve la API solo se siguen si son suyas. */
const own = (raw: unknown, re: RegExp): string => { let u: URL | null = null; try { u = new URL(String(raw)); } catch { /* abajo */ } if (!u || u.protocol !== 'https:' || u.port || u.username || !re.test(u.hostname)) throw new AppError(502, 'FLUX devolvió una dirección desconocida.'); return u.href; };
const why = (j: any) => String(typeof j?.detail === 'string' ? j.detail : j?.detail?.[0]?.msg ?? '');

export async function image(r: ImageReq): Promise<Buffer> {
  const images = [...r.images.slice(0, r.mask ? 9 : 10).map((i) => i.data), ...(r.mask ? [r.mask] : [])].map((b) => b.toString('base64'));
  const res = await call(`https://api.bfl.ai/v1/${r.model}`, { method: 'POST', headers: head(), signal: r.signal, body: JSON.stringify({ prompt: r.prompt + (r.mask ? '\nThe last image is a mask: change only the white area and leave everything else identical.' : ''), ...(images.length ? { images } : {}), aspect_ratio: r.aspect, resolution: r.quality === 'borrador' ? '1k' : r.size > 1536 || r.quality === 'alta' ? '2k' : r.size > 1024 ? '1.5k' : '1k', safety_tolerance: TOLERANCE, grounding: false }) }, 120_000);
  const j = (await res.json().catch(() => ({}))) as { polling_url?: string }; if (res.status === 402) throw new AppError(502, 'Se agotó tu saldo de FLUX.'); if (!res.ok) throw httpError(res.status, 'FLUX', why(j)); const poll = own(j.polling_url, /^api(\.[a-z0-9-]+)?\.bfl\.ai$/);
  for (let i = 0; i < 200; i++) {
    await new Promise((x) => setTimeout(x, 1500)); r.signal.throwIfAborted(); const p = await call(poll, { headers: head(), signal: r.signal }, 30_000), s = (await p.json().catch(() => ({}))) as { status?: string; result?: { sample?: string } }; if (!p.ok) throw httpError(p.status, 'FLUX', why(s));
    if (/moderated/i.test(s.status ?? '')) throw BLOCKED('FLUX'); if (/^(error|failed|task not found)$/i.test(s.status ?? '')) throw new AppError(502, 'FLUX no pudo terminar la foto. Vuelve a intentarlo.'); if (s.status !== 'Ready') continue;
    // El archivo se recoge sin la clave
    const d = await call(own(s.result?.sample, /^delivery[a-z0-9.-]*\.bfl\.ai$/), { signal: r.signal }, 120_000); if (!d.ok) throw httpError(d.status, 'FLUX', ''); return Buffer.from(await d.arrayBuffer());
  }
  throw new AppError(504, 'FLUX tardó demasiado en hacer la foto.');
}
