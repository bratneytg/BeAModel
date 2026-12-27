/**
 * Claves de los servicios externos puestas desde el panel. Entran, pero no vuelven a salir:
 * ni la API ni la actividad enseñan su valor. Se comprueban contra direcciones fijas.
 */
import { MODELS, kindOf, type Kind, type KeyState, type ModelInfo, type Provider, type Service } from '@beamodel/shared';
import { key, writeKeys, type KeyName } from './config.ts';
import { AppError } from './errors.ts';

export const SERVICE: Record<Service, { name: string; field: KeyName }> = { google: { name: 'Google', field: 'GOOGLE_API_KEY' }, openai: { name: 'OpenAI', field: 'OPENAI_API_KEY' }, xai: { name: 'Grok', field: 'XAI_API_KEY' }, bfl: { name: 'FLUX', field: 'BFL_API_KEY' }, anthropic: { name: 'Claude', field: 'ANTHROPIC_API_KEY' }, mistral: { name: 'Mistral', field: 'MISTRAL_API_KEY' }, instagram: { name: 'Instagram', field: 'INSTAGRAM_TOKEN' } };
type Check = { state: KeyState; models?: string[] };

/** Modelos que cada proveedor dijo ofrecer a la clave. Solo vale mientras siga puesta esa misma clave. */
const lists = new Map<string, { key: string; ids: Set<string> }>();
export function listed(m: ModelInfo): boolean | null { const l = lists.get(m.provider); if (!l || l.key !== key(SERVICE[m.provider].field)) return null; if (l.ids.has(m.id)) return true; return [...l.ids].some((i) => kindOf(m.provider, i) === m.kind) ? false : null; } // si la lista no trae ninguno de ese tipo, no dice nada
/** Modelos que la clave ofrece, la app sabe usar y aún no están en la lista. */
export const addable = (p: Provider): { id: string; kind: Kind }[] => [...(lists.get(p)?.ids ?? [])].filter((id) => /^[\w.-]{3,80}$/.test(id) && !MODELS.some((m) => m.id === id)).map((id) => ({ id, kind: kindOf(p, id)! })).filter((x) => x.kind);

async function ask(url: string, headers: Record<string, string>): Promise<{ status: number; body: any }> {
  try { const r = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(12_000) }); return { status: r.status, body: await r.json().catch(() => null) }; } catch { return { status: 0, body: null }; }
}
export async function checkKey(s: Service, value: string, account: string): Promise<Check> {
  const r = s === 'google' ? await ask('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { 'x-goog-api-key': value })
    : s === 'openai' ? await ask('https://api.openai.com/v1/models', { authorization: `Bearer ${value}` })
    : s === 'xai' ? await ask('https://api.grok.com/v1/models', { authorization: `Bearer ${value}` })
    : s === 'bfl' ? await ask('https://api.bfl.ai/v1/credits', { 'x-key': value })
    : s === 'anthropic' ? await ask('https://api.anthropic.com/v1/models?limit=1000', { 'x-api-key': value, 'anthropic-version': '2023-06-01' })
    : s === 'mistral' ? await ask('https://api.mistral.ai/v1/models', { authorization: `Bearer ${value}` })
    : await ask(`https://graph.facebook.com/v25.0/${account}?fields=username`, { authorization: `Bearer ${value}` });
  if (r.status === 200) return { state: 'ok', models: s === 'google' ? (r.body?.models ?? []).map((m: { name?: string }) => String(m.name ?? '').replace(/^models\//, '')) : s === 'instagram' ? [] : (r.body?.data ?? []).map((m: { id?: string }) => String(m.id ?? '')) };
  // Google y Grok contestan 400 a una clave que no existe; Instagram, 400 con el código 190
  if (r.status === 401 || (s === 'bfl' && r.status === 403) || (['google', 'xai'].includes(s) && r.status === 400 && /API.KEY/i.test(JSON.stringify(r.body))) || (s === 'instagram' && r.body?.error?.code === 190)) return { state: 'rechazada' };
  if (r.status === 403 || r.status === 400) return { state: 'sin_permiso' };
  return { state: 'sin_comprobar' };
}
const remember = (s: Service, value: string, c: Check) => { if (c.state === 'ok' && s !== 'instagram') lists.set(s, { key: value, ids: new Set(c.models) }); };

export async function saveKey(s: Service, value: string, account: string): Promise<KeyState> {
  // Sin espacios, comillas ni saltos de línea: así no puede colar otra variable en el archivo ni otra cabecera en la petición
  if (!/^[\w.|:=+/~-]{16,600}$/.test(value)) throw new AppError(400, 'Eso no parece una clave. Cópiala entera, sin espacios.', 'formato');
  // Antes de enviarla a nadie: una clave pegada en la casilla de otro servicio acabaría en manos equivocadas
  const of = /^sk-ant-/.test(value) ? 'Claude' : /^xai-/.test(value) ? 'Grok' : /^sk-/.test(value) ? 'OpenAI' : /^AIza/.test(value) ? 'Google' : /^EAA/.test(value) ? 'Instagram' : ''; if (of && of !== SERVICE[s].name) throw new AppError(400, `Esa clave parece de ${of}, no de ${SERVICE[s].name}.`, 'formato');
  if (s === 'instagram' && !/^\d{5,30}$/.test(account)) throw new AppError(400, 'El identificador de la cuenta de Instagram son solo números.', 'formato');
  const c = await checkKey(s, value, account); if (c.state === 'rechazada') throw new AppError(400, `${SERVICE[s].name} no reconoce esa clave. No se ha guardado.`, 'rechazada');
  put({ [SERVICE[s].field]: value, ...(s === 'instagram' ? { INSTAGRAM_USER_ID: account } : {}) }); remember(s, value, c); return c.state;
}
export async function recheck(s: Service): Promise<KeyState> { const v = key(SERVICE[s].field), a = key('INSTAGRAM_USER_ID'); if (!v || (s === 'instagram' && !/^\d{5,30}$/.test(a))) throw new AppError(409, `Falta la clave de ${SERVICE[s].name}.`, 'sin_clave'); const c = await checkKey(s, v, a); remember(s, v, c); return c.state; }
export function removeKey(s: Service) { put({ [SERVICE[s].field]: '', ...(s === 'instagram' ? { INSTAGRAM_USER_ID: '' } : {}) }); lists.delete(s); if (key(SERVICE[s].field)) throw new AppError(409, `${SERVICE[s].field} también está en las variables de entorno del servidor. Quítala de ahí.`); }
function put(v: Partial<Record<KeyName, string>>) { try { writeKeys(v); } catch (e) { console.error('[claves]', (e as NodeJS.ErrnoException).code); throw new AppError(500, 'No se pudo escribir data/claves.env. Comprueba que no está abierto en otro programa y que el servidor puede escribir en esa carpeta.'); } }
