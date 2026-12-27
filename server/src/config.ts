import { chmodSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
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
  secureCookies: env.INSECURE_COOKIES !== '1',
};
for (const d of ['', 'media', 'thumbs', 'tmp']) { const p = join(config.dataDir, d); mkdirSync(p, { recursive: true }); try { chmodSync(p, 0o700); } catch { /* sistemas sin permisos POSIX */ } }

/**
 * Claves de las APIs: se leen de data/claves.env cada vez que cambia el archivo, sin reiniciar.
 * Nunca salen por la API: la app solo sabe si están puestas o no.
 */
const KEYS = ['GOOGLE_API_KEY', 'OPENAI_API_KEY', 'INSTAGRAM_TOKEN', 'INSTAGRAM_USER_ID'] as const;
/** Variables que Windows necesita para arrancar programas; las claves de API nunca se pasan. */
export const childEnv = () => Object.fromEntries(['PATH', 'Path', 'LANG', 'FONTCONFIG_PATH', ...(windows ? ['SystemRoot', 'SystemDrive', 'windir', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'COMSPEC', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE'] : [])].filter((k) => process.env[k]).map((k) => [k, process.env[k]!]));
export type KeyName = (typeof KEYS)[number];
let cache: { at: number; v: Partial<Record<KeyName, string>> } = { at: -1, v: {} };
export function key(name: KeyName): string {
  const f = join(config.dataDir, 'claves.env');
  try {
    const at = statSync(f).mtimeMs;
    if (at !== cache.at) { const v: Partial<Record<KeyName, string>> = {}; for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line); if (m && (KEYS as readonly string[]).includes(m[1]!)) v[m[1] as KeyName] = m[2]!.replace(/^(['"])(.*)\1$/, '$2'); } cache = { at, v }; }
  } catch { cache = { at: -1, v: {} }; }
  return cache.v[name] || process.env[name] || '';
}
