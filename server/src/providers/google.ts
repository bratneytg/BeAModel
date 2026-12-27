import type { ImageIn, ImageReq, VideoReq } from './index.ts';
import { BLOCKED, call, httpError } from './index.ts';
import { key } from '../config.ts';
import { AppError } from '../errors.ts';

const API = 'https://generativelanguage.googleapis.com/v1beta';
const head = () => ({ 'content-type': 'application/json', 'x-goog-api-key': key('GOOGLE_API_KEY') });
const part = (i: ImageIn) => ({ type: 'image', mime_type: i.mime, data: i.data.toString('base64') });
type Block = { type?: string; data?: string; uri?: string; text?: string; mime_type?: string };
type Interaction = { status?: string; steps?: { type?: string; content?: Block[] | Block }[]; error?: { message?: string } };
async function interact(body: object, signal: AbortSignal, timeout: number): Promise<Interaction> {
  const r = await call(`${API}/interactions`, { method: 'POST', headers: head(), body: JSON.stringify({ ...body, store: false }), signal }, timeout); const j = (await r.json().catch(() => ({}))) as Interaction;
  if (!r.ok) { const m = j.error?.message ?? ''; if (/safety|prohibit|blocked|policy/i.test(m)) throw BLOCKED('Google'); throw httpError(r.status, 'Google', m); } return j;
}
const last = (j: Interaction, type: string) => (j.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => (Array.isArray(s.content) ? s.content : s.content ? [s.content] : [])).filter((b) => b.type === type && (b.data || b.uri)).at(-1);

export async function image(r: ImageReq): Promise<Buffer> {
  // Google no usa máscaras: la zona se envía como una imagen guía más
  const input: object[] = [{ type: 'text', text: r.prompt + (r.mask ? '\nThe last image is a mask: change only the white area and leave everything else identical.' : '') }, ...r.images.map(part)]; if (r.mask) input.push(part({ data: r.mask, mime: 'image/png' }));
  const lite = r.model.includes('lite'), j = await interact({ model: r.model, input, response_format: { type: 'image', aspect_ratio: r.aspect, image_size: lite || r.quality === 'borrador' ? '1K' : r.size > 1536 || r.quality === 'alta' ? '2K' : '1K' } }, r.signal, 240_000), b = last(j, 'image'); if (!b?.data) throw BLOCKED('Google'); return Buffer.from(b.data, 'base64');
}
export async function video(r: VideoReq): Promise<Buffer> {
  const j = await interact({ model: r.model, input: [part(r.image), { type: 'text', text: r.prompt }], response_format: { type: 'video', aspect_ratio: r.aspect, resolution: r.hd ? '1080p' : '720p' } }, r.signal, 900_000), b = last(j, 'video'); if (b?.data) return Buffer.from(b.data, 'base64'); if (!b?.uri) throw BLOCKED('Google');
  // Entrega por archivo: solo se acepta si apunta a la propia API de Google
  const id = /files\/([a-z0-9-]+)/i.exec(b.uri)?.[1]; if (!id) throw new AppError(502, 'Google devolvió el vídeo en un formato desconocido.');
  for (let i = 0; i < 120; i++) { const s = (await (await call(`${API}/files/${id}`, { headers: head(), signal: r.signal }, 30_000)).json()) as { state?: string }; if (s.state === 'ACTIVE') break; if (s.state === 'FAILED') throw new AppError(502, 'Google no pudo terminar el vídeo.'); await new Promise((x) => setTimeout(x, 5000)); r.signal.throwIfAborted(); }
  const d = await call(`${API}/files/${id}:download?alt=media`, { headers: head(), signal: r.signal }, 300_000); if (!d.ok) throw httpError(d.status, 'Google', ''); return Buffer.from(await d.arrayBuffer());
}
export async function text(o: { system: string; prompt: string; images?: ImageIn[]; signal?: AbortSignal; model: string }): Promise<string> {
  const r = await call(`${API}/models/${encodeURIComponent(o.model)}:generateContent`, { method: 'POST', headers: head(), signal: o.signal ?? null, body: JSON.stringify({ systemInstruction: { parts: [{ text: o.system }] }, contents: [{ role: 'user', parts: [{ text: o.prompt }, ...(o.images ?? []).map((i) => ({ inline_data: { mime_type: i.mime, data: i.data.toString('base64') } }))] }], generationConfig: { responseMimeType: 'application/json' } }) }, 90_000);
  const j = (await r.json().catch(() => ({}))) as { error?: { message?: string }; candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }; if (!r.ok) throw httpError(r.status, 'Google', j.error?.message ?? ''); const t = (j.candidates?.[0]?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join(''); if (!t) throw BLOCKED('Google'); return t;
}
