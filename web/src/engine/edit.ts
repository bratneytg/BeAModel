/** Aplica una edición completa (no destructiva) sobre la foto original. La usan la vista previa, la exportación y el servidor. */
import { mixAdjust, type EditDoc, type Layer } from '@beamodel/shared';
import { Developer } from './develop.ts';

export type Img = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
export type EditInputs = { mask?: Img | null; background?: Img | null };
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const FONT: Record<string, string> = { Archivo: '700 {}px "Archivo Variable", sans-serif', Fraunces: '500 {}px "Fraunces Variable", serif', 'Space Mono': '700 {}px "Space Mono", monospace', Unbounded: '700 {}px "Unbounded Variable", sans-serif', Caveat: '700 {}px "Caveat", cursive' };

/** Fase 1: retoques, fondo y encuadre. Solo se repite cuando cambia algo de esto. */
export function prepare(src: Img, d: EditDoc, inp: EditInputs, maxSide = 4096): HTMLCanvasElement {
  const k = Math.min(1, maxSide / Math.max(src.width, src.height)), W = Math.round(src.width * k), H = Math.round(src.height * k); let base = canvas(W, H); base.getContext('2d')!.drawImage(src, 0, 0, W, H);
  for (const h of d.heals) heal(base, h.from[0] * W, h.from[1] * H, h.to[0] * W, h.to[1] * H, h.r * Math.max(W, H));
  if (d.background.mode !== 'original' && inp.mask) base = backdrop(base, d, inp);
  const q = d.quarter % 2 === 1, tw = q ? H : W, th = q ? W : H, rot = canvas(tw, th), r = rot.getContext('2d')!, a = (d.straighten * Math.PI) / 180, zoom = Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)) * Math.max(tw / th, th / tw);
  r.translate(tw / 2, th / 2); r.rotate(a); r.scale(zoom, zoom); r.rotate((d.quarter * Math.PI) / 2); r.scale(d.flipX ? -1 : 1, d.flipY ? -1 : 1); r.drawImage(base, -W / 2, -H / 2);
  const c = d.crop, out = canvas(Math.max(8, c.w * tw), Math.max(8, c.h * th)); out.getContext('2d')!.drawImage(rot, -c.x * tw, -c.y * th); return out;
}
function heal(c: HTMLCanvasElement, fx: number, fy: number, tx: number, ty: number, r: number) {
  const s = Math.ceil(r * 2) + 2, p = canvas(s, s), g = p.getContext('2d')!, ctx = c.getContext('2d', { willReadFrequently: true })!, avg = (x: number, y: number) => { const q = canvas(1, 1), z = q.getContext('2d', { willReadFrequently: true })!; z.imageSmoothingQuality = 'high'; const steps = canvas(16, 16); steps.getContext('2d')!.drawImage(c, x - r, y - r, r * 2, r * 2, 0, 0, 16, 16); const im = steps.getContext('2d')!.getImageData(0, 0, 16, 16).data; const o = [0, 0, 0]; let n = 0; for (let i = 0; i < 256; i++) { const X = (i % 16) - 7.5, Y = Math.floor(i / 16) - 7.5; if (Math.hypot(X, Y) < 6 || !im[i * 4 + 3]) continue; n++; for (let k = 0; k < 3; k++) o[k]! += im[i * 4 + k]!; } return o.map((v) => v / Math.max(1, n)); };
  const A = avg(fx, fy), B = avg(tx, ty); g.drawImage(c, fx - s / 2, fy - s / 2, s, s, 0, 0, s, s); const im = g.getImageData(0, 0, s, s); for (let i = 0; i < im.data.length; i += 4) { const X = ((i / 4) % s) - s / 2, Y = Math.floor(i / 4 / s) - s / 2, d = Math.hypot(X, Y) / r, m = d < 0.6 ? 1 : d < 1 ? 1 - (d - 0.6) / 0.4 : 0; for (let k = 0; k < 3; k++) im.data[i + k] = im.data[i + k]! + B[k]! - A[k]!; im.data[i + 3] = 255 * m * m * (3 - 2 * m); } g.putImageData(im, 0, 0); ctx.drawImage(p, tx - s / 2, ty - s / 2);
}
function backdrop(base: HTMLCanvasElement, d: EditDoc, inp: EditInputs): HTMLCanvasElement {
  const W = base.width, H = base.height, out = canvas(W, H), o = out.getContext('2d')!, b = d.background, fg = canvas(W, H), f = fg.getContext('2d')!;
  // La máscara llega como imagen en escala de grises; pasa a transparencia
  const m = canvas(W, H), mc = m.getContext('2d', { willReadFrequently: true })!; mc.drawImage(inp.mask!, 0, 0, W, H); const im = mc.getImageData(0, 0, W, H); for (let i = 0; i < im.data.length; i += 4) { const v = im.data[i]! / 255; im.data[i + 3] = 255 * Math.min(1, Math.max(0, (v - 0.25) / 0.5)); } mc.putImageData(im, 0, 0);
  f.drawImage(m, 0, 0); f.globalCompositeOperation = 'source-in'; f.drawImage(base, 0, 0);
  if (b.mode === 'desenfoque') { const px = Math.max(1, b.amount * 0.045 * Math.max(W, H)), hole = canvas(W, H), z = hole.getContext('2d')!; z.drawImage(base, 0, 0); z.globalCompositeOperation = 'destination-out'; z.drawImage(m, 0, 0); // se quita la persona antes de desenfocar para que no deje halo
    o.filter = `blur(${px * 2.4}px)`; o.drawImage(hole, 0, 0); o.drawImage(hole, 0, 0); o.drawImage(hole, 0, 0); o.filter = 'none'; o.globalCompositeOperation = 'destination-over'; o.filter = `blur(${px}px)`; o.drawImage(base, 0, 0); o.filter = 'none'; o.globalCompositeOperation = 'source-over'; const sh = canvas(W, H), x = sh.getContext('2d')!; x.filter = `blur(${px}px)`; x.drawImage(hole, 0, 0); o.drawImage(sh, 0, 0); }
  else if (b.mode === 'color') { o.fillStyle = b.color; o.fillRect(0, 0, W, H); const g = o.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.5, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.2)'); o.fillStyle = g; o.fillRect(0, 0, W, H); }
  else if (b.mode === 'gris') { o.filter = `grayscale(1) brightness(${1 - b.amount * 0.35})`; o.drawImage(base, 0, 0); o.filter = 'none'; }
  else if (b.mode === 'imagen' && inp.background) { const g = inp.background, k = Math.max(W / g.width, H / g.height); if (b.amount > 0.02) o.filter = `blur(${b.amount * 0.02 * Math.max(W, H)}px)`; o.drawImage(g, (W - g.width * k) / 2, (H - g.height * k) / 2, g.width * k, g.height * k); o.filter = 'none'; }
  o.drawImage(fg, 0, 0); return out;
}

export function drawLayer(c: CanvasRenderingContext2D, l: Layer, W: number, H: number) {
  const S = Math.max(W, H); c.save(); c.globalAlpha = l.opacity;
  if (l.kind === 'stroke') { c.strokeStyle = l.color; c.lineWidth = l.size * S; c.lineCap = c.lineJoin = 'round'; if (l.soft) { c.shadowColor = l.color; c.shadowBlur = l.size * S * 0.8; } c.beginPath(); l.points.forEach(([x, y], i) => { if (!i) c.moveTo(x * W, y * H); else { const [a, b] = l.points[i - 1]!; c.quadraticCurveTo(a * W, b * H, ((a + x) / 2) * W, ((b + y) / 2) * H); } }); if (l.points.length === 1) c.lineTo(l.points[0]![0] * W + 0.1, l.points[0]![1] * H); c.stroke(); c.restore(); return; }
  c.translate(l.x * W, l.y * H); c.rotate((l.rot * Math.PI) / 180); c.fillStyle = c.strokeStyle = l.color;
  if (l.kind === 'text') { const px = l.size * S; c.font = FONT[l.font]!.replace('{}', String(px)); c.textAlign = 'center'; c.textBaseline = 'middle'; if (l.shadow) { c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = px * 0.16; c.shadowOffsetY = px * 0.05; } const ls = l.text.split('\n'); ls.forEach((t, i) => c.fillText(t, 0, (i - (ls.length - 1) / 2) * px * 1.12)); c.restore(); return; }
  const r = (l.size * S) / 2; c.lineWidth = r * 0.12; c.lineJoin = 'round'; c.beginPath();
  switch (l.shape) {
    case 'estrella': for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 - 1.571, q = i % 2 ? r * 0.45 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fill(); break;
    case 'corazon': c.moveTo(0, r * 0.85); c.bezierCurveTo(-r * 1.5, -r * 0.25, -r * 0.7, -r * 1.15, 0, -r * 0.4); c.bezierCurveTo(r * 0.7, -r * 1.15, r * 1.5, -r * 0.25, 0, r * 0.85); c.fill(); break;
    case 'circulo': c.arc(0, 0, r, 0, 7); c.stroke(); break;
    case 'flecha': c.moveTo(-r, r * 0.35); c.quadraticCurveTo(-r * 0.1, -r * 0.7, r * 0.85, -r * 0.05); c.moveTo(r * 0.35, -r * 0.35); c.lineTo(r * 0.88, -r * 0.03); c.lineTo(r * 0.4, r * 0.38); c.lineCap = 'round'; c.stroke(); break;
    case 'marco': c.lineWidth = r * 0.05; c.strokeRect(-r, -r * 1.25, r * 2, r * 2.5); break;
    case 'cinta': c.globalAlpha *= 0.75; c.rect(-r, -r * 0.24, r * 2, r * 0.48); c.fill(); break;
    case 'destello': for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, q = i % 2 ? r * 0.16 : i % 4 ? r * 0.6 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fill(); break;
    case 'bocadillo': c.roundRect(-r, -r * 0.65, r * 2, r * 1.15, r * 0.3); c.moveTo(-r * 0.35, r * 0.45); c.lineTo(-r * 0.55, r * 0.95); c.lineTo(r * 0.05, r * 0.48); c.fill(); break;
  }
  c.restore();
}
/** Render final completo. */
export function renderEdit(src: Img, d: EditDoc, inp: EditInputs = {}, maxSide = 4096): HTMLCanvasElement {
  const p = prepare(src, d, inp, maxSide), dev = new Developer(); dev.setImage(p); dev.render(mixAdjust(d.adjust, d.filter, d.filterAmount), d.smooth); const out = canvas(p.width, p.height), c = out.getContext('2d')!; c.drawImage(dev.canvas, 0, 0); dev.dispose(); d.layers.forEach((l) => drawLayer(c, l, out.width, out.height)); return out;
}
