import type { ImageReq, TextReq } from './index.ts';
import { BLOCKED, call, httpError } from './index.ts';
import { key } from '../config.ts';

const sizeFor = (aspect: string, side: number) => { const [a, b] = aspect.split(':').map(Number) as [number, number], k = a / b, m = (v: number) => Math.max(16, Math.round(v / 16) * 16); let w = k >= 1 ? side : side * k, h = k >= 1 ? side / k : side; const min = 700_000; if (w * h < min) { const f = Math.sqrt(min / (w * h)); w *= f; h *= f; } return `${m(w)}x${m(h)}`; };
export async function image(r: ImageReq): Promise<Buffer> {
  const quality = r.quality === 'borrador' ? 'low' : r.quality === 'alta' ? 'high' : 'medium', auth = { authorization: `Bearer ${key('OPENAI_API_KEY')}` };
  // Sin fotos de entrada (ambientaciones) se usa la dirección de crear, no la de editar
  if (!r.images.length) return read(await call('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ model: r.model, prompt: r.prompt, n: 1, moderation: 'auto', output_format: 'jpeg', size: sizeFor(r.aspect, r.size), quality }), signal: r.signal }, 300_000));
  const f = new FormData(), ext = (m: string) => (m === 'image/png' ? 'png' : 'jpg'); f.set('model', r.model); f.set('prompt', r.prompt); f.set('n', '1'); f.set('moderation', 'auto'); f.set('output_format', 'jpeg'); f.set('size', sizeFor(r.aspect, r.size)); f.set('quality', quality);
  r.images.slice(0, 16).forEach((i, n) => f.append('image[]', new Blob([new Uint8Array(i.data)], { type: i.mime }), `ref-${n}.${ext(i.mime)}`)); if (r.mask) f.set('mask', new Blob([new Uint8Array(r.mask)], { type: 'image/png' }), 'mask.png');
  return read(await call('https://api.openai.com/v1/images/edits', { method: 'POST', headers: auth, body: f, signal: r.signal }, 300_000));
}
async function read(res: Response): Promise<Buffer> {
  const j = (await res.json().catch(() => ({}))) as { data?: { b64_json?: string }[]; error?: { code?: string; message?: string } };
  if (!res.ok) { if (j.error?.code === 'moderation_blocked') throw BLOCKED('OpenAI'); throw httpError(res.status, 'OpenAI', j.error?.message ?? ''); } const b = j.data?.[0]?.b64_json; if (!b) throw BLOCKED('OpenAI'); return Buffer.from(b, 'base64');
}
export async function text(o: TextReq): Promise<string> {
  const content = [{ type: 'input_text', text: o.prompt + '\nReply with JSON only.' }, ...(o.images ?? []).map((i) => ({ type: 'input_image', image_url: `data:${i.mime};base64,${i.data.toString('base64')}` }))];
  const res = await call('https://api.openai.com/v1/responses', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key('OPENAI_API_KEY')}` }, body: JSON.stringify({ model: o.model, instructions: o.system, input: [{ role: 'user', content }], text: { format: { type: 'json_object' } }, store: false }), signal: o.signal ?? null }, 90_000);
  const j = (await res.json().catch(() => ({}))) as { output?: { type?: string; content?: { type?: string; text?: string }[] }[]; error?: { message?: string } }; if (!res.ok) throw httpError(res.status, 'OpenAI', j.error?.message ?? '');
  const t = (j.output ?? []).filter((x) => x.type === 'message').flatMap((x) => x.content ?? []).filter((x) => x.type === 'output_text').map((x) => x.text ?? '').join(''); if (!t) throw BLOCKED('OpenAI'); return t;
}
