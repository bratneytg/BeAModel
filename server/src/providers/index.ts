/**
 * Proveedores externos. Direcciones fijas en el código y filtro del proveedor siempre en su nivel estándar o más estricto:
 * no hay ajuste para bajarlo ni para apuntar a otro servidor.
 */
import { MODELS, type ModelInfo } from '@beamodel/shared';
import { key } from '../config.ts';
import { AppError } from '../errors.ts';
import { listed } from '../keys.ts';
import * as google from './google.ts';
import * as openai from './openai.ts';

export type ImageIn = { data: Buffer; mime: string };
export type ImageReq = { model: string; prompt: string; images: ImageIn[]; mask?: Buffer | null; aspect: string; size: 1024 | 1536 | 2048; quality: 'borrador' | 'normal' | 'alta'; signal: AbortSignal };
export type VideoReq = { model: string; prompt: string; image: ImageIn; aspect: '9:16' | '16:9'; hd: boolean; signal: AbortSignal };
const impl = { google, openai };
export const hasKey = (p: ModelInfo['provider']) => !!key(p === 'google' ? 'GOOGLE_API_KEY' : 'OPENAI_API_KEY');
export const providerStatus = () => ({ google: hasKey('google'), openai: hasKey('openai'), instagram: !!key('INSTAGRAM_TOKEN') && !!key('INSTAGRAM_USER_ID'), models: MODELS.map((m) => ({ ...m, ready: hasKey(m.provider), listed: listed(m) })), auto: { image: auto('image')?.id ?? '', video: auto('video')?.id ?? '', text: auto('text')?.id ?? '' } });
/** El primero con clave, evitando los que el proveedor no incluye en la lista de esa clave. */
const auto = (kind: ModelInfo['kind']) => { const c = MODELS.filter((x) => x.kind === kind && hasKey(x.provider)); return c.find((x) => listed(x) !== false) ?? c[0]; };
export function pickModel(id: string, kind: ModelInfo['kind']): ModelInfo { const m = MODELS.find((x) => x.kind === kind && x.id === id) ?? auto(kind); if (!m) throw new AppError(409, 'No hay ninguna IA externa configurada. Pon su clave en Ajustes, Modelos de IA.', 'sin_clave'); if (!hasKey(m.provider)) throw new AppError(409, `Falta la clave de ${m.provider === 'google' ? 'Google' : 'OpenAI'}. Ponla en Ajustes, Modelos de IA.`, 'sin_clave'); return m; }
export const generateImage = (r: ImageReq) => impl[MODELS.find((m) => m.id === r.model)!.provider].image(r);
export const generateVideo = (r: VideoReq) => google.video(r);
export const generateText = (o: { system: string; prompt: string; images?: ImageIn[]; signal?: AbortSignal; model: string }) => google.text(o);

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
