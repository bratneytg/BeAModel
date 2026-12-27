/**
 * Proveedores externos. Direcciones fijas en el código y filtro del proveedor siempre en su nivel estándar o más estricto:
 * no hay ajuste para bajarlo ni para apuntar a otro servidor.
 */
import { MODELS, PROVIDER_NAME, chooseModel, kindOf, type EngineChoice, type Kind, type Model, type ModelInfo, type Provider } from '@beamodel/shared';
import { all } from '../db.ts';
import { key } from '../config.ts';
import { AppError, need } from '../errors.ts';
import { SERVICE, listed } from '../keys.ts';
import * as google from './google.ts';
import * as openai from './openai.ts';
import * as xai from './xai.ts';

export type ImageIn = { data: Buffer; mime: string };
export type ImageReq = { model: string; prompt: string; images: ImageIn[]; mask?: Buffer | null; aspect: string; size: 1024 | 1536 | 2048; quality: 'borrador' | 'normal' | 'alta'; signal: AbortSignal };
export type VideoReq = { model: string; prompt: string; image: ImageIn; aspect: '9:16' | '16:9'; hd: boolean; signal: AbortSignal };
/** Siempre se pide la respuesta en JSON. */
export type TextReq = { system: string; prompt: string; images?: ImageIn[]; signal?: AbortSignal; model: string };
const impl = { google, openai, xai };
export const hasKey = (p: Provider) => !!key(SERVICE[p].field);
const REFS: Record<Provider, number> = { google: 10, openai: 16, xai: 5 };
const pretty = (id: string) => id.split('-').map((w) => (/^gpt$/i.test(w) ? 'GPT' : w[0]?.toUpperCase() + w.slice(1))).join(' ');
/** Los de serie más los añadidos desde el panel, que se vuelven a filtrar por familia al leerlos. */
export function allModels(): Model[] {
  const extra = all('SELECT id,provider,kind FROM extra_models ORDER BY created').filter((x) => kindOf(x.provider, x.id) === x.kind && !MODELS.some((m) => m.id === x.id)).map((x): ModelInfo => ({ id: x.id, name: pretty(x.id), provider: x.provider, kind: x.kind, strengths: 'Añadido por ti.', speed: 2, quality: 2, refs: REFS[x.provider as Provider], custom: true }));
  return [...MODELS, ...extra].map((m) => ({ ...m, ready: hasKey(m.provider), listed: listed(m) }));
}
export const providerStatus = () => ({ google: hasKey('google'), openai: hasKey('openai'), xai: hasKey('xai'), instagram: !!key('INSTAGRAM_TOKEN') && !!key('INSTAGRAM_USER_ID'), models: allModels() });
export function pickModel(id: string, kind: Kind, e: EngineChoice = { use: { image: '', video: '', text: '' }, models: {} }): Model {
  const list = allModels(), m = list.find((x) => x.kind === kind && x.id === id) ?? chooseModel(list, e, kind); if (!m) throw new AppError(409, 'No hay ninguna IA externa configurada. Pon su clave en Ajustes, Modelos de IA.', 'sin_clave');
  if (!m.ready) throw new AppError(409, `Falta la clave de ${PROVIDER_NAME[m.provider]}. Ponla en Ajustes, Modelos de IA.`, 'sin_clave'); return m;
}
const of = (id: string) => need(allModels().find((m) => m.id === id)).provider;
export const generateImage = (r: ImageReq) => impl[of(r.model)].image(r);
export const generateVideo = (r: VideoReq) => { const p = of(r.model); if (p === 'openai') throw new AppError(409, 'OpenAI no hace vídeos en esta app. Elige otra IA.'); return impl[p].video(r); };
export const generateText = (o: TextReq) => impl[of(o.model)].text(o);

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
