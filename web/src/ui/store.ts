import { create } from 'zustand';
import { ASPECTS, SERVICES, UseCfg, chooseModel, defaultShoot, parseSettings, type Kind, type PresetData, type ShootCfg, type UserSettings } from '@beamodel/shared';
import { api, ApiError, saver, type Inspiration, type Job, type Person, type Place, type Preset, type Prompt, type Providers, type SettingsRes, type ShootRow, type Video } from './api.ts';

type Toast = { id: number; text: string; kind: 'ok' | 'mal' };
type S = {
  ready: boolean; user: { name: string; role: string } | null; setup: boolean; offline: boolean; settings: UserSettings; providers: Providers; usage: number;
  people: Person[]; shoots: ShootRow[]; presets: Preset[]; prompts: Prompt[]; places: Place[]; placeText: string; inspirations: Inspiration[]; videos: Video[]; jobs: Job[]; toasts: Toast[]; tick: Record<string, number>;
  person: string | null; draft: ShootCfg; draftName: string;
};
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const draft0 = (() => { try { return { ...defaultShoot(), ...JSON.parse(read('bam.sesion') ?? '{}') } as ShootCfg; } catch { return defaultShoot(); } })();
export const useStore = create<S>(() => ({ ready: false, user: null, setup: false, offline: false, settings: parseSettings({ appearance: { theme: read('bam.theme') ?? 'ciclorama' } }), providers: { ...Object.fromEntries(SERVICES.map((x) => [x, false])), models: [] } as unknown as Providers, usage: 0, people: [], shoots: [], presets: [], prompts: [], places: [], placeText: '', inspirations: [], videos: [], jobs: [], toasts: [], tick: {}, person: read('bam.person'), draft: draft0, draftName: '' }));
const set = useStore.setState, get = useStore.getState; let n = 0;
export const toast = (text: string, kind: Toast['kind'] = 'ok') => { const id = ++n; set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind }] })); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'mal' ? 6500 : 3200); };
/** Ejecuta una acción y enseña el error, si lo hay, con sus palabras. */
export async function attempt<T>(f: () => Promise<T>, ok?: string): Promise<T | undefined> { try { const r = await f(); if (ok) toast(ok); return r; } catch (e) { toast(e instanceof ApiError ? e.message : 'Algo falló. Vuelve a intentarlo.', 'mal'); return undefined; } }
const LISTS = { person: ['/people', 'people'], shoot: ['/shoots', 'shoots'], photo: ['/shoots', 'shoots'], preset: ['/presets', 'presets'], prompt: ['/prompts', 'prompts'], place: ['/places', 'places'], inspiration: ['/inspirations', 'inspirations'], video: ['/videos', 'videos'], job: ['/jobs', 'jobs'] } as const, wait = new Map<string, ReturnType<typeof setTimeout>>();
export async function refresh(what: keyof typeof LISTS) { const [u, k] = LISTS[what]; try { set({ [k]: await api(u) } as never); } catch { /* se reintenta con el siguiente aviso */ } }
const later = (what: keyof typeof LISTS) => { const k = LISTS[what][1]; if (wait.has(k)) return; wait.set(k, setTimeout(() => { wait.delete(k); void refresh(what); }, 180)); };
export async function loadSettings() { const r = await api<SettingsRes>('/settings'); set({ settings: r.settings, providers: r.providers, usage: r.usage }); write('bam.theme', r.settings.appearance.theme); }
const saving = saver(350);
export function saveSettings(f: (s: UserSettings) => void) { const s = structuredClone(get().settings); f(s); set({ settings: s }); write('bam.theme', s.appearance.theme); saving.later((keepalive) => void attempt(() => api('/settings', { method: 'PUT', body: s, keepalive }))); }
export const setDraft = (f: (d: ShootCfg) => void) => { const d = structuredClone(get().draft); f(d); set({ draft: d }); write('bam.sesion', JSON.stringify(d)); };
export const applyPreset = (p: PresetData) => setDraft((d) => { if (p.scene) d.scene = { ...p.scene, image: p.scene.image ?? null }; if (p.light) d.light = p.light; if (p.camera) d.camera = p.camera; if (p.acting) { d.acting = p.acting; } if (p.style) d.style = p.style; if (p.prompt !== undefined) d.prompt = p.prompt;
  // Un estilo guardado con texto trae activado justo lo que se eligió guardar con él
  if (p.prompt?.trim()) d.use = UseCfg.parse({ scene: !!p.scene, light: !!p.light, camera: !!p.camera, acting: !!p.acting, style: !!p.style }); });
/** Empieza con un prompt: manda él solo, con todo lo demás sin activar. */
export const applyPrompt = (text: string) => setDraft((d) => { d.prompt = text; d.use = UseCfg.parse({ scene: d.scene.set === 'foto' && !!d.scene.image }); d.engine.mode = 'ia'; });
/** Pone una ambientación de fondo. Con texto, se activa el escenario: elegirla ya es pedir que cuente. */
export const usePlace = (asset: string) => setDraft((d) => { d.scene.set = 'foto'; d.scene.image = asset; d.use.scene = true; d.use.light = d.use.camera = false; const p = get().places.find((x) => x.asset === asset), r = p?.w && p.h ? p.w / p.h : 0, num = (a: string) => { const [x, y] = a.split(':').map(Number) as [number, number]; return x / y; };
  // Mismo formato que la foto, para que no haya que recortarla
  if (r) d.camera.aspect = ASPECTS.reduce((a, b) => (Math.abs(Math.log(num(b) / r)) < Math.abs(Math.log(num(a) / r)) ? b : a)); });
/** Texto del lugar que se está describiendo; se conserva al cambiar de pantalla. */
export const placeText = (t: string) => set({ placeText: t });
/** Modelo que se usará aquí: el pedido, o el que toque según Ajustes. Solo cuentan los que tienen clave. */
export const modelFor = (s: S, kind: Kind, here = '') => chooseModel(s.providers.models, s.settings.engine, kind, here);
/** Se puede usar la IA externa: hay permiso para enviar fotos y alguna clave que sirva. */
export const aiReady = (s: S, kind: Kind) => s.settings.privacy.externalAllowed && s.providers.models.some((m) => m.kind === kind && m.ready);
export const setPerson = (id: string | null) => { if (get().person !== id && get().draft.base) setDraft((d) => { d.base = null; }); set({ person: id }); write('bam.person', id ?? ''); };
export const currentPerson = (s: S) => s.people.find((p) => p.id === s.person) ?? s.people.find((p) => p.views.some((v) => v.asset)) ?? s.people[0] ?? null;

let es: EventSource | null = null;
function listen() { es?.close(); es = new EventSource('/api/events'); es.onopen = () => { if (get().offline) { set({ offline: false }); void everything(); } }; es.onerror = () => set({ offline: true }); es.onmessage = (m) => { const c = JSON.parse(m.data) as { entity: string; id: string; status?: string }; set((s) => ({ tick: { ...s.tick, [c.id]: (s.tick[c.id] ?? 0) + 1 } })); if (c.entity === 'settings') void loadSettings(); else if (c.entity === 'look') return; else if (c.entity in LISTS) later(c.entity as keyof typeof LISTS); if (c.entity === 'job' && c.status === 'en_cola') native({ type: 'jobs' }); }; }
const everything = () => Promise.all([loadSettings(), ...(['person', 'shoot', 'preset', 'prompt', 'place', 'inspiration', 'video', 'job'] as const).map(refresh)]);
export async function boot() { try { const s = await api<{ setup: boolean; user: S['user'] }>('/auth/state'); if (s.user) { set({ user: s.user, setup: false }); await everything(); listen(); } set({ setup: s.setup, ready: true, offline: false }); } catch { set({ ready: true, offline: true }); setTimeout(() => void boot(), 4000); } }
window.addEventListener('bam:logout', () => { es?.close(); set({ user: null }); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && get().user && es?.readyState === 2) { listen(); void everything(); } });
/** Canal con la app Android: avisa de que hay trabajo en marcha para vigilarlo en segundo plano. */
export function native(m: object) { (window as unknown as { BeAModelNative?: { postMessage: (s: string) => void } }).BeAModelNative?.postMessage(JSON.stringify(m)); }
export const isAndroidApp = /BeAModelAndroid/.test(navigator.userAgent);
