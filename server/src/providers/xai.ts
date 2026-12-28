/**
 * Grok (xAI). Su moderación actúa en toda petición y no tiene ajuste para apagarla.
 * Aun así, antes pasa por los límites de texto de la app y siempre lleva la frase de seguridad.
 */
import sharp from 'sharp';
import type { ImageIn, ImageReq, TextReq, VideoReq } from './index.ts';
import { BLOCKED, call, httpError } from './index.ts';
import { key } from '../config.ts';
import { AppError } from '../errors.ts';

const API = 'https://api.grok.com/v1', RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9', '2:3', '3:2'], num = (r: string) => { const [a, b] = r.split(':').map(Number) as [number, number]; return a / b; };
const head = () => ({ 'content-type': 'application/json', authorization: `Bearer ${key('XAI_API_KEY')}` }), url = (i: ImageIn) => `data:${i.mime};base64,${i.data.toString('base64')}`;
type Err = { error?: { message?: string; code?: string } | string; code?: string }; const why = (j: Err) => (typeof j.error === 'string' ? j.error : j.error?.message ?? '');
function fail(status: number, j: Err): never { const m = why(j); if (/moderat|content.policy|safety|usage guidelines/i.test(m + (j.code ?? ''))) throw BLOCKED('Grok'); throw /api.key/i.test(m) ? httpError(401, 'Grok', '') : httpError(status, 'Grok', m); }

export async function image(r: ImageReq): Promise<Buffer> {
  const want = num(r.aspect), aspect = RATIOS.reduce((b, x) => (Math.abs(Math.log(num(x) / want)) < Math.abs(Math.log(num(b) / want)) ? x : b)), imgs = [...r.images.slice(0, r.mask ? 4 : 5), ...(r.mask ? [{ data: r.mask, mime: 'image/png' }] : [])];
  const res = await call(`${API}/images/${imgs.length ? 'edits' : 'generations'}`, { method: 'POST', headers: head(), signal: r.signal, body: JSON.stringify({ model: r.model, prompt: r.prompt + (r.mask ? '\nThe last image is a mask: change only the white area and leave everything else identical.' : ''), ...(imgs.length ? { images: imgs.map((i) => ({ type: 'image_url', url: url(i) })) } : {}), aspect_ratio: aspect, resolution: r.quality !== 'borrador' && (r.size > 1536 || r.quality === 'alta') ? '2k' : '1k', response_format: 'b64_json', n: 1 }) }, 240_000);
  const j = (await res.json().catch(() => ({}))) as Err & { data?: { b64_json?: string }[] }; if (!res.ok) fail(res.status, j); const b = j.data?.[0]?.b64_json; if (!b) throw BLOCKED('Grok'); const out = Buffer.from(b, 'base64');
  // No ofrece todas las proporciones: se pide la más parecida y se recorta lo que sobra
  if (aspect === r.aspect || r.mask) return out; const m = await sharp(out).metadata(), k = m.width! / m.height!; return sharp(out).resize(k > want ? Math.round(m.height! * want) : m.width!, k > want ? m.height! : Math.round(m.width! / want), { fit: 'cover' }).jpeg({ quality: 97, chromaSubsampling: '4:4:4' }).toBuffer();
}
export async function video(r: VideoReq): Promise<Buffer> {
  const res = await call(`${API}/videos/generations`, { method: 'POST', headers: head(), signal: r.signal, body: JSON.stringify({ model: r.model, prompt: r.prompt, image: { url: url(r.image) }, duration: 8, resolution: r.hd && !r.model.includes('lite') ? '1080p' : '720p' }) }, 120_000);
  const j = (await res.json().catch(() => ({}))) as Err & { request_id?: string }; if (!res.ok) fail(res.status, j); if (!/^[\w-]{6,80}$/.test(j.request_id ?? '')) throw new AppError(502, 'Grok no aceptó el vídeo.');
  for (let i = 0; i < 180; i++) {
    await new Promise((x) => setTimeout(x, 5000)); r.signal.throwIfAborted(); const s = await call(`${API}/videos/${j.request_id}`, { headers: head(), signal: r.signal }, 30_000), v = (await s.json().catch(() => ({}))) as Err & { status?: string; video?: { url?: string; respect_moderation?: boolean } }; if (!s.ok) fail(s.status, v);
    if (v.status === 'failed' || v.status === 'expired') fail(502, v); if (v.status !== 'done') continue; if (v.video?.respect_moderation === false || !v.video?.url) throw BLOCKED('Grok');
    // El archivo se recoge sin la clave y solo de los dominios de Grok
    const u = new URL(v.video.url); if (u.protocol !== 'https:' || !/(^|\.)(x\.ai|grok\.com)$/.test(u.hostname)) throw new AppError(502, 'Grok devolvió el vídeo en una dirección desconocida.'); const d = await call(u.href, { signal: r.signal }, 300_000); if (!d.ok) throw httpError(d.status, 'Grok', ''); return Buffer.from(await d.arrayBuffer());
  }
  throw new AppError(504, 'Grok tardó demasiado en hacer el vídeo.');
}
export async function text(o: TextReq): Promise<string> {
  const content = [{ type: 'text', text: o.prompt }, ...(o.images ?? []).map((i) => ({ type: 'image_url', image_url: { url: url(i) } }))];
  const res = await call(`${API}/chat/completions`, { method: 'POST', headers: head(), signal: o.signal ?? null, body: JSON.stringify({ model: o.model, messages: [{ role: 'system', content: o.system }, { role: 'user', content }], response_format: { type: 'json_object' } }) }, 90_000);
  const j = (await res.json().catch(() => ({}))) as Err & { choices?: { message?: { content?: string } }[] }; if (!res.ok) fail(res.status, j); const t = j.choices?.[0]?.message?.content; if (!t) throw BLOCKED('Grok'); return t;
}
