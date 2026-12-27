/**
 * Proveedores externos. Direcciones fijas en el código y filtro del proveedor siempre en su nivel estándar o más estricto:
 * no hay ajuste para bajarlo ni para apuntar a otro servidor.
 */
import { MODELS, PROVIDERS, PROVIDER_NAME, chooseModel, kindOf, type EngineChoice, type Kind, type Model, type ModelInfo, type Provider } from '@beamodel/shared';
import { all } from '../db.ts';
import { key } from '../config.ts';
import { AppError, need } from '../errors.ts';
import { SERVICE, listed } from '../keys.ts';
import * as google from './google.ts';
import * as openai from './openai.ts';
import * as xai from './xai.ts';
import * as bfl from './bfl.ts';
import * as anthropic from './anthropic.ts';
import * as mistral from './mistral.ts';

export type ImageIn = { data: Buffer; mime: string };
export type ImageReq = { model: string; prompt: string; images: ImageIn[]; mask?: Buffer | null; aspect: string; size: 1024 | 1536 | 2048; quality: 'borrador' | 'normal' | 'alta'; signal: AbortSignal };
export type VideoReq = { model: string; prompt: string; image: ImageIn; aspect: '9:16' | '16:9'; hd: boolean; signal: AbortSignal };
/** Siempre se pide la respuesta en JSON. */
export type TextReq = { system: string; prompt: string; images?: ImageIn[]; signal?: AbortSignal; model: string };
type Impl = { image?: (r: ImageReq) => Promise<Buffer>; video?: (r: VideoReq) => Promise<Buffer>; text?: (o: TextReq) => Promise<string> };
const impl: Record<Provider, Impl> = { google, openai, xai, bfl, anthropic, mistral };
const can = <K extends Kind>(id: string, k: K): NonNullable<Impl[K]> => { const p = of(id), f = impl[p][k]; if (!f) throw new AppError(409, `${PROVIDER_NAME[p]} no sirve para esto. Elige otra IA.`); return f as NonNullable<Impl[K]>; };
export const hasKey = (p: Provider) => !!key(SERVICE[p].field);
const REFS: Record<Provider, number> = { google: 10, openai: 16, xai: 5, bfl: 10, anthropic: 4, mistral: 4 };
const pretty = (id: string) => id.split('-').map((w) => (/^gpt$/i.test(w) ? 'GPT' : w[0]?.toUpperCase() + w.slice(1))).join(' ');
/** Los de serie más los añadidos desde el panel, que se vuelven a filtrar por familia al leerlos. */
export function allModels(): Model[] {
  const extra = all('SELECT id,provider,kind FROM extra_models ORDER BY created').filter((x) => kindOf(x.provider, x.id) === x.kind && !MODELS.some((m) => m.id === x.id)).map((x): ModelInfo => ({ id: x.id, name: pretty(x.id), provider: x.provider, kind: x.kind, strengths: 'Añadido por ti.', speed: 2, quality: 2, refs: REFS[x.provider as Provider], custom: true }));
  return [...MODELS, ...extra].map((m) => ({ ...m, ready: hasKey(m.provider), listed: listed(m) }));
}
export const providerStatus = () => ({ ...(Object.fromEntries(PROVIDERS.map((p) => [p, hasKey(p)])) as Record<Provider, boolean>), instagram: !!key('INSTAGRAM_TOKEN') && !!key('INSTAGRAM_USER_ID'), models: allModels() });
export function pickModel(id: string, kind: Kind, e: EngineChoice = { use: { image: '', video: '', text: '' }, models: {} }): Model {
  const list = allModels(), m = list.find((x) => x.kind === kind && x.id === id) ?? chooseModel(list, e, kind); if (!m) throw new AppError(409, 'No hay ninguna IA externa configurada. Pon su clave en Ajustes, Modelos de IA.', 'sin_clave');
  if (!m.ready) throw new AppError(409, `Falta la clave de ${PROVIDER_NAME[m.provider]}. Ponla en Ajustes, Modelos de IA.`, 'sin_clave'); return m;
}
const of = (id: string) => need(allModels().find((m) => m.id === id)).provider;
export const generateImage = (r: ImageReq) => can(r.model, 'image')(r);
export const generateVideo = (r: VideoReq) => can(r.model, 'video')(r);
export const generateText = (o: TextReq) => can(o.model, 'text')(o);
/** Respuesta en JSON, aunque el modelo la envuelva en texto o en un bloque de código. */
export async function generateJson(o: TextReq): Promise<Record<string, unknown>> { const t = await generateText(o), a = t.indexOf('{'), b = t.lastIndexOf('}'); try { const j = JSON.parse(t.slice(a, b + 1)); if (j && typeof j === 'object') return j; } catch { /* sigue abajo */ } throw new AppError(502, 'La IA contestó algo que no se entiende. Vuelve a intentarlo.'); }

/** Petición con reintentos ante saturación, sin registrar nunca cabeceras ni cuerpo. */
export async function call(url: string, init: RequestInit & { signal?: AbortSignal | null }, timeout: number): Promise<Response> {
  for (let i = 0; ; i++) {
    const s = AbortSignal.any([AbortSignal.timeout(timeout), ...(init.signal ? [init.signal] : [])]); let r: Response;
    try { r = await fetch(url, { ...init, signal: s, redirect: 'error' }); } catch (e) { if (init.signal?.aborted) throw e; if (i < 2) { await wait(2000 * 2 ** i, init.signal); continue; } throw new AppError(502, 'No se pudo conectar con el servicio de IA.'); }
    if (r.ok) return r; if ((r.status === 429 || r.status >= 500) && i < 3) { const ra = Number(r.headers.get('retry-after')); await r.arrayBuffer().catch(() => {}); await wait(Math.min(60, ra > 0 ? ra : 4 * 2 ** i) * 1000, init.signal); continue; } return r;
  }
}
const wait = (ms: number, s?: AbortSignal | null) => new Promise<void>((ok, no) => { const t = setTimeout(ok, ms); s?.addEventListener('abort', () => { clearTimeout(t); no(new Error('cancelado')); }, { once: true }); });
export function httpError(status: number, who: string, detail: string): AppError {
  if (status === 401 || status === 403) return new AppError(502, `${who} rechazó la clave. Revísala en Ajustes, Modelos de IA.`); if (status === 429) return new AppError(502, `${who} está limitando las peticiones o se agotó tu saldo.`); if (status === 404) return new AppError(502, `${who} ya no ofrece ese modelo. Elige otro.`);
  return new AppError(502, `${who} devolvió un error (${status})${detail ? ': ' + detail.replace(/\s+/g, ' ').slice(0, 160) : '.'}`);
}
export const BLOCKED = (who: string) => new AppError(422, `El filtro de contenido de ${who} no aceptó esta foto o este texto. Prueba a cambiar la descripción.`, 'filtro');
