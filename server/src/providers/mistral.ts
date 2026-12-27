/** Mistral. Solo lee fotos y escribe textos: no crea imágenes. */
import type { TextReq } from './index.ts';
import { BLOCKED, call, httpError } from './index.ts';
import { key } from '../config.ts';

export async function text(o: TextReq): Promise<string> {
  const content = [{ type: 'text', text: o.prompt }, ...(o.images ?? []).map((i) => ({ type: 'image_url', image_url: `data:${i.mime};base64,${i.data.toString('base64')}` }))];
  const res = await call('https://api.mistral.ai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key('MISTRAL_API_KEY')}` }, signal: o.signal ?? null, body: JSON.stringify({ model: o.model, messages: [{ role: 'system', content: o.system }, { role: 'user', content }], response_format: { type: 'json_object' } }) }, 90_000);
  const j = (await res.json().catch(() => ({}))) as { choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[]; message?: string }; if (!res.ok) throw httpError(res.status, 'Mistral', typeof j.message === 'string' ? j.message : '');
  const c = j.choices?.[0]?.message?.content, t = Array.isArray(c) ? c.filter((x) => x.type === 'text').map((x) => x.text ?? '').join('') : c; if (!t) throw BLOCKED('Mistral'); return t;
}
