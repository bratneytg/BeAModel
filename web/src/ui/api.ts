import type { AvatarData, EditDoc, Look, PresetData, ShootCfg, StyleAnalysis, UserSettings, VideoCfg, ModelInfo } from '@beamodel/shared';
export class ApiError extends Error { constructor(message: string, public status: number, public code: string) { super(message); } }
export async function api<T = any>(path: string, o: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let r: Response; try { r = await fetch('/api' + path, { method: o.method ?? (o.body !== undefined || o.form ? 'POST' : 'GET'), headers: { 'x-bam': '1', ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : null), credentials: 'same-origin' }); } catch { throw new ApiError('No hay conexión con tu servidor. Comprueba que Tailscale está activo.', 0, 'red'); }
  const j = await r.json().catch(() => null); if (!r.ok) { if (r.status === 401 && j?.code === 'sin_sesion') window.dispatchEvent(new Event('bam:logout')); throw new ApiError(j?.error ?? 'Algo falló. Vuelve a intentarlo.', r.status, j?.code ?? ''); } return j as T;
}
export const upload = (path: string, files: Iterable<File | Blob>) => { const f = new FormData(); for (const x of files) f.append('file', x, (x as File).name ?? 'foto.jpg'); return api(path, { form: f }); };
export const src = (id: string | null | undefined, w?: 320 | 800 | 1600) => (id ? `/api/assets/${id}${w ? '?w=' + w : ''}` : '');
export type Person = { id: string; name: string; status: string; avatar: AvatarData | null; look: Look; cover: string | null; created: number; updated: number };
export type PersonFull = Person & { photos: { id: string; asset: string; ok: number | null; reason: string }[]; looks: { id: string; name: string; look: Look; created: number }[] };
export type Photo = { id: string; shoot: string | null; parent: string | null; idx: number; original: string | null; asset: string | null; edited: boolean; edit: EditDoc | null; status: string; error: string | null; ai: boolean; engine: string; fav: boolean; created: number; w: number | null; h: number | null };
export type ShootRow = { id: string; name: string; personId: string; person: string; created: number; total: number; done: number; failed: number; covers: string[] };
export type Shoot = { id: string; name: string; personId: string; cfg: ShootCfg; look: Look; created: number; photos: Photo[] };
export type Preset = { id: string; name: string; note: string; swatch: [string, string, string]; data: PresetData; source: string; created: number };
export type Inspiration = { id: string; name: string; source: string; assets: string[]; analysis: StyleAnalysis | null; status: string; error: string | null; created: number };
export type Video = { id: string; name: string; cfg: VideoCfg; asset: string | null; poster: string | null; status: string; error: string | null; ai: boolean; created: number };
export type Job = { id: string; type: string; lane: string; title: string; status: string; progress: number; error: string | null; ref: string | null; created: number; finished: number | null };
/** listed: si el proveedor incluye el modelo en la lista de tu clave; null si no se ha comprobado. */
export type Model = ModelInfo & { ready: boolean; listed: boolean | null };
export type Providers = { google: boolean; openai: boolean; instagram: boolean; models: Model[]; auto: Record<ModelInfo['kind'], string> };
export type SettingsRes = { settings: UserSettings; providers: Providers; usage: number };
