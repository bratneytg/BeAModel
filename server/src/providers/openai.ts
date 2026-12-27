import type { ImageReq } from './index.ts';
import { BLOCKED, call, httpError } from './index.ts';
import { key } from '../config.ts';

const sizeFor = (aspect: string, side: number) => { const [a, b] = aspect.split(':').map(Number) as [number, number], k = a / b, m = (v: number) => Math.max(16, Math.round(v / 16) * 16); let w = k >= 1 ? side : side * k, h = k >= 1 ? side / k : side; const min = 700_000; if (w * h < min) { const f = Math.sqrt(min / (w * h)); w *= f; h *= f; } return `${m(w)}x${m(h)}`; };
export async function image(r: ImageReq): Promise<Buffer> {
  const f = new FormData(), ext = (m: string) => (m === 'image/png' ? 'png' : 'jpg'); f.set('model', r.model); f.set('prompt', r.prompt); f.set('n', '1'); f.set('moderation', 'auto'); f.set('output_format', 'jpeg'); f.set('size', sizeFor(r.aspect, r.size)); f.set('quality', r.quality === 'borrador' ? 'low' : r.quality === 'alta' ? 'high' : 'medium');
  r.images.slice(0, 16).forEach((i, n) => f.append('image[]', new Blob([new Uint8Array(i.data)], { type: i.mime }), `ref-${n}.${ext(i.mime)}`)); if (r.mask) f.set('mask', new Blob([new Uint8Array(r.mask)], { type: 'image/png' }), 'mask.png');
  const res = await call('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { authorization: `Bearer ${key('OPENAI_API_KEY')}` }, body: f, signal: r.signal }, 300_000), j = (await res.json().catch(() => ({}))) as { data?: { b64_json?: string }[]; error?: { code?: string; message?: string } };
  if (!res.ok) { if (j.error?.code === 'moderation_blocked') throw BLOCKED('OpenAI'); throw httpError(res.status, 'OpenAI', j.error?.message ?? ''); } const b = j.data?.[0]?.b64_json; if (!b) throw BLOCKED('OpenAI'); return Buffer.from(b, 'base64');
}
