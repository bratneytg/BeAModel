import type { AvatarData, EditDoc, Look, PresetData, ShootCfg, StyleAnalysis, UserSettings, VideoCfg, Model, Service } from '@beamodel/shared';
export class ApiError extends Error { constructor(message: string, public status: number, public code: string) { super(message); } }
export async function api<T = any>(path: string, o: { method?: string; body?: unknown; form?: FormData; keepalive?: boolean } = {}): Promise<T> {
  let r: Response; try { r = await fetch('/api' + path, { method: o.method ?? (o.body !== undefined || o.form ? 'POST' : 'GET'), headers: { 'x-bam': '1', ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : null), credentials: 'same-origin', keepalive: !!o.keepalive }); } catch { throw new ApiError('No hay conexión con tu servidor. Comprueba que Tailscale está activo.', 0, 'red'); }
  const j = await r.json().catch(() => null); if (!r.ok) { if (r.status === 401 && j?.code === 'sin_sesion') window.dispatchEvent(new Event('bam:logout')); throw new ApiError(j?.error ?? 'Algo falló. Vuelve a intentarlo.', r.status, j?.code ?? ''); } return j as T;
}
/** Guardado con un poco de espera, para no enviar cada toque. Si se cierra la app antes, se envía en ese momento. */
export function saver(wait: number) {
  let t: ReturnType<typeof setTimeout> | undefined, job: ((leaving: boolean) => void) | null = null;
  const go = (leaving: boolean) => { clearTimeout(t); const f = job; job = null; f?.(leaving); }, hide = () => { if (document.hidden) go(true); };
  addEventListener('pagehide', () => go(true)); document.addEventListener('visibilitychange', hide);
  return { later(f: (leaving: boolean) => void) { job = f; clearTimeout(t); t = setTimeout(() => go(false), wait); }, drop() { clearTimeout(t); job = null; } };
}
export const upload = (path: string, files: Iterable<File | Blob>) => { const f = new FormData(); for (const x of files) f.append('file', x, (x as File).name ?? 'foto.jpg'); return api(path, { form: f }); };
export const src = (id: string | null | undefined, w?: 320 | 800 | 1600) => (id ? `/api/assets/${id}${w ? '?w=' + w : ''}` : '');
/** Una vista del modelo. `photo` es la versión que se enseña, que puede ser un retoque. */
export type View = { id: string; angle: string; note: string; status: string; error: string | null; engine: string; photo: string; asset: string | null; created: number };
export type Person = { id: string; name: string; status: string; avatar: AvatarData | null; look: Look; cover: string | null; views: View[]; refs: { id: string; asset: string }[]; created: number; updated: number };
export type PersonFull = Person & { photos: { id: string; asset: string; ok: number | null; reason: string }[]; looks: { id: string; name: string; look: Look; created: number }[] };
export type Photo = { id: string; shoot: string | null; person: string | null; angle: string | null; note: string; parent: string | null; idx: number; original: string | null; asset: string | null; edited: boolean; edit: EditDoc | null; status: string; error: string | null; ai: boolean; engine: string; fav: boolean; created: number; w: number | null; h: number | null };
export type ShootRow = { id: string; name: string; personId: string; person: string; created: number; total: number; done: number; failed: number; covers: string[] };
export type Shoot = { id: string; name: string; personId: string; cfg: ShootCfg; look: Look; created: number; photos: Photo[] };
export type Preset = { id: string; name: string; note: string; swatch: [string, string, string]; data: PresetData; source: string; created: number };
export type Inspiration = { id: string; name: string; source: string; assets: string[]; analysis: StyleAnalysis | null; status: string; error: string | null; created: number };
export type Video = { id: string; name: string; cfg: VideoCfg; asset: string | null; poster: string | null; status: string; error: string | null; ai: boolean; created: number };
export type Job = { id: string; type: string; lane: string; title: string; status: string; progress: number; error: string | null; ref: string | null; created: number; finished: number | null };
export type Providers = Record<Service, boolean> & { models: Model[] };
/** Prompt guardado. `asset` es la foto de la que salió, si la hay. */
export type Prompt = { id: string; name: string; text: string; asset: string | null; kind: 'foto' | 'ambiente'; created: number };
/** Ambientación: un lugar sin nadie. */
export type Place = { id: string; name: string; text: string; asset: string | null; source: 'ia' | 'importada'; status: string; error: string | null; created: number; w: number | null; h: number | null };
export type Folder = { available: boolean; path: string; ok: boolean; inner: string };
export type SettingsRes = { settings: UserSettings; providers: Providers; usage: number };
