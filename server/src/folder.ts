/**
 * Carpeta del equipo donde se deja una copia normal (JPG, PNG o WebP) de cada foto terminada.
 * Solo existe en la app de Windows (SAVE_FOLDER=1), donde el servidor es el propio PC, y solo la cambia quien administra.
 * El archivo interno no se mueve: si la carpeta desaparece o se borra, en la app no se pierde nada.
 */
import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { activity, all, one, run } from './db.ts';
import { childEnv, config, windows } from './config.ts';
import { AppError } from './errors.ts';
import { exportImage } from './storage.ts';
import { settingsOf } from './tasks.ts';

export const folderOf = (user: string) => (config.saveFolder ? (one('SELECT folder FROM users WHERE id=?', user)?.folder as string) ?? '' : '');
export const folderState = (user: string) => { const path = folderOf(user); return { available: config.saveFolder, path, ok: !path || existsSync(path), inner: config.saveFolder ? join(config.dataDir, 'media') : '' }; };
const inside = (p: string, d: string) => { const r = relative(d, p); return !r || (!r.startsWith('..') && !isAbsolute(r)); };

/** Solo una carpeta de un disco de este equipo: ni red, ni rutas especiales, ni las carpetas de la propia app. */
export async function setFolder(user: string, raw: string) {
  if (!config.saveFolder) throw new AppError(409, 'La carpeta solo se puede elegir en la app de Windows.');
  if (raw) {
    const p = resolve(raw); if (raw.includes('\0') || !isAbsolute(raw) || (windows && (!/^[a-z]:[\\/]/i.test(raw) || /[<>:"|?*]/.test(raw.slice(2))))) throw new AppError(400, 'Escribe la ruta completa de una carpeta de este equipo, por ejemplo D:\\Fotos.');
    if (inside(p, config.dataDir) || (windows && inside(p, dirname(process.execPath)))) throw new AppError(400, 'Esa carpeta es de la propia app. Elige otra.');
    const t = join(p, `.beamodel-${Date.now()}`); try { await fs.mkdir(p, { recursive: true }); await fs.writeFile(t, ''); await fs.rm(t); } catch { throw new AppError(400, 'No se puede escribir en esa carpeta. Elige otra.'); } raw = p;
  }
  run('UPDATE users SET folder=? WHERE id=?', raw, user);
}
let open = false;
/** Ventana de Windows para elegir carpeta. La abre el lanzador, que está junto al servidor. */
export async function pickFolder(user: string): Promise<string | null> {
  const exe = join(dirname(process.execPath), 'BeAModel.exe'); if (!config.saveFolder || !windows || !existsSync(exe)) throw new AppError(409, 'Aquí no se puede abrir la ventana. Escribe la ruta de la carpeta.'); if (open) throw new AppError(409, 'La ventana para elegir carpeta ya está abierta.');
  open = true; try { return await new Promise((ok, no) => execFile(exe, ['--carpeta', folderOf(user)], { timeout: 600_000, env: childEnv() }, (e, out) => (e ? no(new AppError(500, 'No se pudo abrir la ventana. Escribe la ruta de la carpeta.')) : ok(out.trim() || null)))); } finally { open = false; }
}
export function showFolder(user: string) { const p = folderOf(user); if (!windows || !p || !existsSync(p)) throw new AppError(404, 'Esa carpeta no está disponible ahora.'); execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [p], { env: childEnv() }, () => { /* explorer siempre devuelve error */ }); }

/** Nombre válido en Windows, que conserva tildes y espacios. */
export const safeName = (s: string) => { const n = s.normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/^[. ]+|[. ]+$/g, ''); return !n || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n) ? `BeAModel ${n}`.trim() : n; };
type Out = { asset: string; origin: 'ai' | '3d' | 'camera'; dir: string[]; name: string };
const photoOut = (user: string, id: string): Out | null => {
  const x = one('SELECT p.id,p.asset,p.ai,p.engine,p.edit,p.idx,s.name shoot,h.name person FROM photos p JOIN shoots s ON s.id=p.shoot_id JOIN people h ON h.id=s.person_id WHERE p.id=? AND p.user_id=? AND p.asset IS NOT NULL', id, user);
  return x ? { asset: x.asset, origin: x.ai ? 'ai' : x.engine ? '3d' : 'camera', dir: [safeName(x.person), safeName(x.shoot)], name: `${safeName(x.shoot)} ${String(x.idx + 1).padStart(2, '0')} ${id.slice(0, 6)}${x.edit ? ' editada' : ''}` } : null;
};
const placeOut = (user: string, id: string): Out | null => { const x = one("SELECT name,asset FROM backdrops WHERE id=? AND user_id=? AND asset IS NOT NULL AND source='ia'", id, user); return x ? { asset: x.asset, origin: 'ai', dir: ['Ambientaciones'], name: `${safeName(x.name)} ${id.slice(0, 6)}` } : null; };
async function put(user: string, o: Out, skip: boolean): Promise<boolean> {
  const base = folderOf(user); if (!base) return false; if (!existsSync(base)) throw new Error('la carpeta no está');
  const st = settingsOf(user), d = join(base, ...o.dir), f = join(d, `${o.name}.${st.output.format === 'jpeg' ? 'jpg' : st.output.format}`); if (skip && existsSync(f)) return false;
  await fs.mkdir(d, { recursive: true }); const t = f + '.tmp'; try { await fs.writeFile(t, await exportImage(o.asset, st.output.format, st.output.exportQuality, o.origin, st.privacy.aiLabel)); await fs.rename(t, f); } finally { await fs.rm(t, { force: true }); } return true;
}
/** Deja la copia de una foto o una ambientación. Si la carpeta falla, la foto sigue en la app y queda anotado en Actividad. */
export async function toFolder(user: string, kind: 'photo' | 'place', id: string) {
  if (!folderOf(user)) return; const o = kind === 'photo' ? photoOut(user, id) : placeOut(user, id); if (!o) return;
  try { await put(user, o, false); } catch { activity(user, 'carpeta', `No se pudo guardar «${o.name}» en ${folderOf(user)}. La foto sigue en la app`); }
}
/** Copia lo que falte de todo lo que ya había. */
export async function syncFolder(user: string, signal: AbortSignal, progress: (p: number) => void) {
  const list = [...all('SELECT id FROM photos WHERE user_id=? AND shoot_id IS NOT NULL AND asset IS NOT NULL ORDER BY created', user).map((x) => photoOut(user, x.id)), ...all('SELECT id FROM backdrops WHERE user_id=? AND asset IS NOT NULL ORDER BY created', user).map((x) => placeOut(user, x.id))].filter((x) => !!x);
  for (const [i, o] of list.entries()) { signal.throwIfAborted(); try { await put(user, o, true); } catch { throw new AppError(409, 'No se puede escribir en la carpeta. Comprueba que el disco está conectado y tiene espacio.'); } progress(i / list.length); }
}
