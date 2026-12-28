import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const windows = process.platform === 'win32';

const env = process.env, here = import.meta.dirname;
export const config = {
  host: env.HOST ?? '127.0.0.1',
  port: Number(env.PORT ?? 8770),
  dataDir: resolve(env.DATA_DIR ?? join(process.cwd(), 'data')),
  webDir: resolve(env.WEB_DIR ?? [join(here, '../../web/dist'), join(here, '../web/dist')].find(existsSync) ?? join(here, '../../web/dist')),
  chromium: env.CHROMIUM_PATH ?? ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', ...(windows ? [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean).flatMap((p) => [join(p!, 'Microsoft/Edge/Application/msedge.exe'), join(p!, 'Google/Chrome/Application/chrome.exe')]) : [])].find(existsSync) ?? '',
  ffmpeg: env.FFMPEG_PATH ?? 'ffmpeg',
  aiParallel: Math.max(1, Math.min(8, Number(env.AI_PARALLEL ?? 3))),
  maxUploadMB: Number(env.MAX_UPLOAD_MB ?? 25),
  /** Solo la pone el lanzador de Windows, donde el servidor es el propio PC. */
  saveFolder: env.SAVE_FOLDER === '1',
  secureCookies: env.INSECURE_COOKIES !== '1',
};
for (const d of ['', 'media', 'thumbs', 'tmp']) { const p = join(config.dataDir, d); mkdirSync(p, { recursive: true }); try { chmodSync(p, 0o700); } catch { /* sistemas sin permisos POSIX */ } }

/**
 * Claves de las APIs: se ponen desde el panel o a mano en data/claves.env, y se leen cada vez que cambia el archivo.
 * Nunca salen por la API: la app solo sabe si están puestas o no.
 */
const KEYS = ['GOOGLE_API_KEY', 'OPENAI_API_KEY', 'XAI_API_KEY', 'BFL_API_KEY', 'ANTHROPIC_API_KEY', 'MISTRAL_API_KEY', 'INSTAGRAM_TOKEN', 'INSTAGRAM_USER_ID'] as const;
/** Variables que Windows necesita para arrancar programas; las claves de API nunca se pasan. */
export const childEnv = () => Object.fromEntries(['PATH', 'Path', 'LANG', 'FONTCONFIG_PATH', ...(windows ? ['SystemRoot', 'SystemDrive', 'windir', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'COMSPEC', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE'] : [])].filter((k) => process.env[k]).map((k) => [k, process.env[k]!]));
export type KeyName = (typeof KEYS)[number];
let cache: { at: number; v: Partial<Record<KeyName, string>> } = { at: -1, v: {} };
const f = join(config.dataDir, 'claves.env');
export function key(name: KeyName): string {
  try {
    const at = statSync(f).mtimeMs;
    if (at !== cache.at) { const v: Partial<Record<KeyName, string>> = {}; for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line); if (m && (KEYS as readonly string[]).includes(m[1]!)) v[m[1] as KeyName] = m[2]!.replace(/^(['"])(.*)\1$/, '$2'); } cache = { at, v }; }
  } catch { cache = { at: -1, v: {} }; }
  return cache.v[name] || process.env[name] || '';
}
/** Cambia solo las líneas indicadas; los comentarios y las demás claves se conservan. Escribe aparte y renombra: nunca queda a medias. */
export function writeKeys(values: Partial<Record<KeyName, string>>) {
  const lines = existsSync(f) ? readFileSync(f, 'utf8').replace(/\r?\n$/, '').split(/\r?\n/) : [], out: string[] = [], left = new Map(Object.entries(values));
  for (const l of lines) { const n = /^\s*([A-Z_]+)\s*=/.exec(l)?.[1]; if (!n || !(n in values)) out.push(l); else if (left.has(n)) { out.push(`${n}=${left.get(n)}`); left.delete(n); } }
  for (const [n, v] of left) out.push(`${n}=${v}`);
  const t = f + '.nuevo'; try { writeFileSync(t, out.join('\n') + '\n', { mode: 0o600 }); renameSync(t, f); } finally { rmSync(t, { force: true }); cache = { at: -1, v: {} }; }
}
