import { create } from 'zustand';
import { defaultShoot, parseSettings, type ModelInfo, type PresetData, type ShootCfg, type UserSettings } from '@beamodel/shared';
import { api, ApiError, type Inspiration, type Job, type Person, type Preset, type Providers, type SettingsRes, type ShootRow, type Video } from './api.ts';

type Toast = { id: number; text: string; kind: 'ok' | 'mal' };
type S = {
  ready: boolean; user: { name: string; role: string } | null; setup: boolean; offline: boolean; settings: UserSettings; providers: Providers; usage: number;
  people: Person[]; shoots: ShootRow[]; presets: Preset[]; inspirations: Inspiration[]; videos: Video[]; jobs: Job[]; toasts: Toast[]; tick: Record<string, number>;
  person: string | null; draft: ShootCfg; draftName: string;
};
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const draft0 = (() => { try { return { ...defaultShoot(), ...JSON.parse(read('bam.draft') ?? '{}') } as ShootCfg; } catch { return defaultShoot(); } })();
export const useStore = create<S>(() => ({ ready: false, user: null, setup: false, offline: false, settings: parseSettings({ appearance: { theme: read('bam.theme') ?? 'ciclorama' } }), providers: { google: false, openai: false, instagram: false, models: [], auto: { image: '', video: '', text: '' } }, usage: 0, people: [], shoots: [], presets: [], inspirations: [], videos: [], jobs: [], toasts: [], tick: {}, person: read('bam.person'), draft: draft0, draftName: '' }));
const set = useStore.setState, get = useStore.getState; let n = 0;
export const toast = (text: string, kind: Toast['kind'] = 'ok') => { const id = ++n; set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind }] })); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'mal' ? 6500 : 3200); };
/** Ejecuta una acción y enseña el error, si lo hay, con sus palabras. */
export async function attempt<T>(f: () => Promise<T>, ok?: string): Promise<T | undefined> { try { const r = await f(); if (ok) toast(ok); return r; } catch (e) { toast(e instanceof ApiError ? e.message : 'Algo falló. Vuelve a intentarlo.', 'mal'); return undefined; } }
const LISTS = { person: ['/people', 'people'], shoot: ['/shoots', 'shoots'], photo: ['/shoots', 'shoots'], preset: ['/presets', 'presets'], inspiration: ['/inspirations', 'inspirations'], video: ['/videos', 'videos'], job: ['/jobs', 'jobs'] } as const, wait = new Map<string, ReturnType<typeof setTimeout>>();
export async function refresh(what: keyof typeof LISTS) { const [u, k] = LISTS[what]; try { set({ [k]: await api(u) } as never); } catch { /* se reintenta con el siguiente aviso */ } }
const later = (what: keyof typeof LISTS) => { const k = LISTS[what][1]; if (wait.has(k)) return; wait.set(k, setTimeout(() => { wait.delete(k); void refresh(what); }, 180)); };
export async function loadSettings() { const r = await api<SettingsRes>('/settings'); set({ settings: r.settings, providers: r.providers, usage: r.usage }); write('bam.theme', r.settings.appearance.theme); }
let saving: ReturnType<typeof setTimeout> | undefined;
export function saveSettings(f: (s: UserSettings) => void) { const s = structuredClone(get().settings); f(s); set({ settings: s }); write('bam.theme', s.appearance.theme); clearTimeout(saving); saving = setTimeout(() => void attempt(() => api('/settings', { method: 'PUT', body: s })), 350); }
export const setDraft = (f: (d: ShootCfg) => void) => { const d = structuredClone(get().draft); f(d); set({ draft: d }); write('bam.draft', JSON.stringify(d)); };
export const applyPreset = (p: PresetData) => setDraft((d) => { if (p.scene) d.scene = { ...p.scene, image: p.scene.image ?? null }; if (p.light) d.light = p.light; if (p.camera) d.camera = p.camera; if (p.acting) { d.acting = p.acting; } if (p.style) d.style = p.style; if (p.prompt !== undefined) d.prompt = p.prompt; });
/** Modelo que se usará: el elegido aquí, si no el de Ajustes y si no el automático. Solo cuentan los que tienen clave. */
export const modelFor = (s: S, kind: ModelInfo['kind'], here = '') => { const ok = s.providers.models.filter((m) => m.kind === kind && m.ready), pref = kind === 'image' ? s.settings.engine.imageModel : kind === 'video' ? s.settings.engine.videoModel : s.settings.engine.textModel; return [here, pref, s.providers.auto[kind]].map((i) => ok.find((m) => m.id === i)).find(Boolean) ?? ok[0]; };
export const setPerson = (id: string | null) => { set({ person: id }); write('bam.person', id ?? ''); };
export const currentPerson = (s: S) => s.people.find((p) => p.id === s.person) ?? s.people.find((p) => p.avatar) ?? s.people[0] ?? null;

let es: EventSource | null = null;
function listen() { es?.close(); es = new EventSource('/api/events'); es.onopen = () => { if (get().offline) { set({ offline: false }); void everything(); } }; es.onerror = () => set({ offline: true }); es.onmessage = (m) => { const c = JSON.parse(m.data) as { entity: string; id: string; status?: string }; set((s) => ({ tick: { ...s.tick, [c.id]: (s.tick[c.id] ?? 0) + 1 } })); if (c.entity === 'settings') void loadSettings(); else if (c.entity === 'look') return; else if (c.entity in LISTS) later(c.entity as keyof typeof LISTS); if (c.entity === 'job' && c.status === 'en_cola') native({ type: 'jobs' }); }; }
const everything = () => Promise.all([loadSettings(), ...(['person', 'shoot', 'preset', 'inspiration', 'video', 'job'] as const).map(refresh)]);
export async function boot() { try { const s = await api<{ setup: boolean; user: S['user'] }>('/auth/state'); if (s.user) { set({ user: s.user, setup: false }); await everything(); listen(); } set({ setup: s.setup, ready: true, offline: false }); } catch { set({ ready: true, offline: true }); setTimeout(() => void boot(), 4000); } }
window.addEventListener('bam:logout', () => { es?.close(); set({ user: null }); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && get().user && es?.readyState === 2) { listen(); void everything(); } });
/** Canal con la app Android: avisa de que hay trabajo en marcha para vigilarlo en segundo plano. */
export function native(m: object) { (window as unknown as { BeAModelNative?: { postMessage: (s: string) => void } }).BeAModelNative?.postMessage(JSON.stringify(m)); }
export const isAndroidApp = /BeAModelAndroid/.test(navigator.userAgent);
