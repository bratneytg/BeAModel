import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { VideoCfg } from '@beamodel/shared';
import { childEnv, config } from './config.ts';
import { AppError } from './errors.ts';

/** ffmpeg sin intérprete de comandos: los argumentos nunca pasan por una shell. */
export function ffmpeg(args: string[], signal: AbortSignal, onTime?: (s: number) => void): Promise<void> {
  return new Promise((ok, no) => { const p = spawn(config.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1', ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: childEnv(), windowsHide: true }); let err = ''; const stop = () => p.kill('SIGKILL'); signal.addEventListener('abort', stop, { once: true }); p.stdout.on('data', (d) => { const m = /out_time_us=(\d+)/.exec(String(d)); if (m) onTime?.(Number(m[1]) / 1e6); }); p.stderr.on('data', (d) => { err = (err + d).slice(-1500); }); p.on('error', () => no(new AppError(503, 'Falta ffmpeg en el servidor, necesario para los vídeos.'))); p.on('close', (c) => { signal.removeEventListener('abort', stop); if (c === 0) ok(); else { if (!signal.aborted) console.error('[ffmpeg]', err); no(new Error('ffmpeg ' + c)); } }); });
}
export async function workdir<T>(f: (d: string) => Promise<T>): Promise<T> { const d = await fs.mkdtemp(join(config.dataDir, 'tmp', 'v-')); try { return await f(d); } finally { await fs.rm(d, { recursive: true, force: true }); } }
export const dims = (c: { aspect: VideoCfg['aspect']; height: number }): [number, number] => { const s = c.height, e = (v: number) => Math.round(v / 2) * 2; return c.aspect === '9:16' ? [s, e((s * 16) / 9)] : c.aspect === '16:9' ? [e((s * 16) / 9), s] : c.aspect === '4:5' ? [s, e(s * 1.25)] : [s, s]; };
export const X264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart'];
const XF: Record<string, string> = { fundido: 'fade', deslizar: 'slideleft', zoom: 'zoomin', cortinilla: 'smoothup', destello: 'fadewhite' };

export async function montage(cfg: VideoCfg, files: string[], title: string | null, music: string | null, out: string, signal: AbortSignal, progress: (p: number) => void) {
  const [W, H] = dims(cfg), fps = cfg.fps, cut = cfg.transition === 'corte', ov = cut ? 0 : Math.min(cfg.overlap, cfg.seconds * 0.45), n = files.length, frames = Math.round(cfg.seconds * fps), total = n * cfg.seconds - (n - 1) * ov, a: string[] = [], f: string[] = [];
  files.forEach((p) => a.push('-loop', '1', '-framerate', String(fps), '-t', String(cfg.seconds), '-i', p)); let ti = -1, mi = -1; if (title) { ti = n; a.push('-loop', '1', '-framerate', String(fps), '-t', String(total), '-i', title); } if (music) { mi = n + (title ? 1 : 0); a.push('-i', music); }
  files.forEach((_, i) => {
    const m = cfg.motion === 'alterno' ? (['acercar', 'paneo', 'alejar'] as const)[i % 3]! : cfg.motion, t = `(on/${Math.max(1, frames - 1)})`, z = m === 'acercar' ? `1.0+0.11*${t}` : m === 'alejar' ? `1.11-0.11*${t}` : m === 'paneo' ? '1.09' : '1', x = m === 'paneo' ? `(iw-iw/zoom)*${i % 2 ? '(1-' + t + ')' : t}` : '(iw-iw/zoom)/2', y = m === 'paneo' ? '(ih-ih/zoom)/2' : '(ih-ih/zoom)*0.38';
    // Se amplía antes de mover para que el desplazamiento sea suave
    f.push(`[${i}:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W * 2}:${H * 2}:(iw-ow)/2:(ih-oh)*0.35,setsar=1,zoompan=z='${z}':x='${x}':y='${y}':d=1:s=${W}x${H}:fps=${fps},format=yuv420p,trim=end_frame=${frames},setpts=PTS-STARTPTS[v${i}]`);
  });
  let cur = 'v0'; if (n > 1) { if (cut) { f.push(files.map((_, i) => `[v${i}]`).join('') + `concat=n=${n}:v=1:a=0[mix]`); cur = 'mix'; } else for (let i = 1; i < n; i++) { f.push(`[${cur}][v${i}]xfade=transition=${XF[cfg.transition]}:duration=${ov.toFixed(3)}:offset=${(i * (cfg.seconds - ov)).toFixed(3)}[x${i}]`); cur = `x${i}`; } }
  if (title) { const end = Math.min(2.8, total); f.push(`[${ti}:v]format=rgba,fade=in:st=0.2:d=0.5:alpha=1,fade=out:st=${(end - 0.5).toFixed(2)}:d=0.5:alpha=1[t]`, `[${cur}][t]overlay=0:0:enable='lt(t,${end.toFixed(2)})'[o]`); cur = 'o'; }
  f.push(`[${cur}]format=yuv420p[vout]`); const map = ['-map', '[vout]']; if (music) { f.push(`[${mi}:a]aloop=loop=-1:size=2e9,atrim=0:${total.toFixed(3)},afade=in:d=0.4,afade=out:st=${Math.max(0, total - 1.2).toFixed(2)}:d=1.2,loudnorm=I=-16:TP=-1.5[aout]`); map.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '192k'); }
  await ffmpeg([...a, '-filter_complex', f.join(';'), ...map, '-t', total.toFixed(3), '-r', String(fps), ...X264, out], signal, (t) => progress(t / total));
}
export async function encodeFrames(dir: string, fps: number, music: string | null, seconds: number, out: string, signal: AbortSignal, progress: (p: number) => void) { await ffmpeg(['-framerate', String(fps), '-i', join(dir, 'f%05d.jpg'), ...(music ? ['-stream_loop', '-1', '-i', music, '-shortest', '-c:a', 'aac', '-b:a', '192k', '-af', `afade=out:st=${Math.max(0, seconds - 1)}:d=1`] : []), '-t', String(seconds), ...X264, out], signal, (t) => progress(t / seconds)); }
export const poster = (v: string, out: string, signal: AbortSignal) => ffmpeg(['-ss', '0.4', '-i', v, '-frames:v', '1', '-q:v', '3', out], signal);
/** La música subida se decodifica y se vuelve a codificar: fuera metadatos, carátulas y archivos raros. */
export async function cleanAudio(b: Buffer): Promise<Buffer> { return workdir(async (d) => { const i = join(d, 'in'), o = join(d, 'o.m4a'); await fs.writeFile(i, b); try { await ffmpeg(['-protocol_whitelist', 'file,pipe', '-i', i, '-vn', '-map', '0:a:0', '-map_metadata', '-1', '-t', '600', '-c:a', 'aac', '-b:a', '192k', o], AbortSignal.timeout(90_000)); } catch (e) { if (e instanceof AppError) throw e; throw new AppError(415, 'No se pudo leer el audio. Usa MP3, M4A, WAV u OGG.'); } return fs.readFile(o); }); }
