/** Claude (Anthropic). Solo lee fotos y escribe textos: no crea imágenes. */
import type { TextReq } from './index.ts';
import { BLOCKED, call, httpError } from './index.ts';
import { key } from '../config.ts';

export async function text(o: TextReq): Promise<string> {
  const content = [...(o.images ?? []).map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data.toString('base64') } })), { type: 'text', text: o.prompt + '\nReply with JSON only.' }];
  const res = await call('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' }, signal: o.signal ?? null, body: JSON.stringify({ model: o.model, max_tokens: 8000, system: o.system, messages: [{ role: 'user', content }] }) }, 90_000);
  const j = (await res.json().catch(() => ({}))) as { content?: { type?: string; text?: string }[]; stop_reason?: string; error?: { message?: string } }; if (!res.ok) throw httpError(res.status, 'Claude', j.error?.message ?? '');
  const t = (j.content ?? []).filter((x) => x.type === 'text').map((x) => x.text ?? '').join(''); if (!t || j.stop_reason === 'refusal') throw BLOCKED('Claude'); return t;
}
