/**
 * Página de cálculo: el servidor la abre en un Chromium sin ventana para trabajar en segundo plano.
 * Solo se sirve en un puerto interno (127.0.0.1) y no tiene salida a internet.
 */
import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/unbounded/index.css';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource/space-mono/700.css';
import '@fontsource/caveat/700.css';
import type { AvatarData, EditDoc, Look, ShootCfg } from '@beamodel/shared';
import { buildAvatar, type Landmark, type FacePhoto } from '../engine/face.ts';
import { Stage, makeRenderer, renderShot, Accumulator } from '../engine/stage.ts';
import { Developer } from '../engine/develop.ts';
import { renderEdit } from '../engine/edit.ts';

declare global { interface Window { FaceMesh: any; SelfieSegmentation: any; BAM: typeof api } }
let stage: Stage | null = null; const theStage = () => (stage ??= new Stage(makeRenderer()));
const load = async (u: string) => { const i = new Image(); i.src = u; await i.decode(); return i; };
const put = async (url: string, c: HTMLCanvasElement, type = 'image/jpeg', q = 0.94) => { const b = await new Promise<Blob>((r, j) => c.toBlob((x) => (x ? r(x) : j(new Error('toBlob'))), type, q)); const res = await fetch(url, { method: 'PUT', body: b, headers: { 'content-type': type } }); if (!res.ok) throw new Error('entrega ' + res.status); return { width: c.width, height: c.height }; };
const down = (i: HTMLImageElement, max: number) => { const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height); return c; };

const fonts = () => Promise.all(['700 20px "Archivo Variable"', '700 20px "Unbounded Variable"', '500 20px "Fraunces Variable"', '700 20px "Space Mono"', '700 20px "Caveat"'].map((f) => document.fonts.load(f, 'aáñ')));
let mesh: any, seg: any;
async function landmarks(c: HTMLCanvasElement): Promise<Landmark[][]> {
  if (!mesh) { mesh = new window.FaceMesh({ locateFile: (f: string) => '/mp/face_mesh/' + f }); mesh.setOptions({ maxNumFaces: 3, refineLandmarks: true, staticImageMode: true, minDetectionConfidence: 0.45 }); }
  let out: Landmark[][] = []; mesh.onResults((r: any) => (out = r.multiFaceLandmarks ?? [])); await mesh.send({ image: c }); return out;
}
const api = {
  async avatar(j: { photos: string[] }): Promise<{ data: AvatarData | null; photos: { ok: boolean; reason: string }[] }> {
    const good: FacePhoto[] = [], info: { ok: boolean; reason: string }[] = [];
    for (const u of j.photos) {
      const c = down(await load(u), 1800), l = await landmarks(c); if (!l.length) { info.push({ ok: false, reason: 'No se distingue una cara. Prueba con otra foto más cercana y con luz.' }); continue; }
      const area = (p: Landmark[]) => Math.hypot((p[454]!.x - p[234]!.x) * c.width, (p[454]!.y - p[234]!.y) * c.height), s = l.sort((a, b) => area(b) - area(a));
      if (s.length > 1 && area(s[1]!) > area(s[0]!) * 0.55) { info.push({ ok: false, reason: 'Sale más de una persona. Usa una foto donde esté sola.' }); continue; }
      if (area(s[0]!) < 70) { info.push({ ok: false, reason: 'La cara sale muy pequeña. Acércate o recorta la foto.' }); continue; }
      good.push({ image: c as never, landmarks: s[0]! }); info.push({ ok: true, reason: '' });
    }
    return { data: good.length ? buildAvatar(good) : null, photos: info };
  },
  async shot(j: { cfg: ShootCfg; data: AvatarData; look: Look; index: number; size: number; samples: number; background: string | null; out: string; develop: boolean }) {
    let c = await renderShot(theStage(), j.cfg, j.data, j.look, j.index, j.size, j.samples, j.background);
    if (j.develop) { const d = new Developer(); d.setImage(c); d.render(j.cfg.style.adjust, 0, j.index + 1); const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d')!.drawImage(d.canvas, 0, 0); d.dispose(); c = o; }
    return put(j.out, c);
  },
  async spin(j: { cfg: ShootCfg; data: AvatarData; look: Look; from: number; to: number; frames: number; w: number; h: number; samples: number; background: string | null; out: string }) {
    const s = theStage(); s.renderer.setPixelRatio(1); s.renderer.setSize(j.w, j.h, false); if (j.from === 0 || !s.avatar) { await s.setAvatar(j.data, j.look, { pose: j.cfg.acting.poses[0]!, expression: j.cfg.acting.expression, detail: 0.6 }); await s.configure(j.cfg, j.background); }
    const acc = new Accumulator(s.renderer, j.w, j.h), dev = new Developer(), c = document.createElement('canvas'); c.width = j.w; c.height = j.h;
    for (let f = j.from; f < j.to; f++) { acc.reset(); s.frame({ ...j.cfg.camera, orbit: j.cfg.camera.orbit + Math.sin((f / j.frames) * Math.PI * 2) * 55 }, j.w / j.h); for (let i = 0; i < j.samples; i++) acc.sample(s, j.samples); acc.present(s.exposure); c.getContext('2d')!.drawImage(s.renderer.domElement, 0, 0); dev.setImage(c); dev.render(j.cfg.style.adjust, 0, f + 1); c.getContext('2d')!.drawImage(dev.canvas, 0, 0); await put(`${j.out}?frame=${f}`, c, 'image/jpeg', 0.9); }
    acc.dispose(); dev.dispose(); return { width: j.w, height: j.h };
  },
  async mask(j: { url: string; out: string }) {
    if (!seg) { seg = new window.SelfieSegmentation({ locateFile: (f: string) => '/mp/selfie_segmentation/' + f }); seg.setOptions({ modelSelection: 0 }); }
    const c = down(await load(j.url), 1024); let m: CanvasImageSource | null = null; seg.onResults((r: any) => (m = r.segmentationMask)); await seg.send({ image: c }); if (!m) throw new Error('sin máscara');
    // La máscara viene en el canal rojo o en alfa según la versión: se normaliza y se suaviza el borde
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true })!; g.drawImage(m, 0, 0, t.width, t.height); const d = g.getImageData(0, 0, t.width, t.height); for (let i = 0; i < d.data.length; i += 4) { const v = Math.min(d.data[i + 3]!, Math.max(d.data[i]!, d.data[i + 3]!)); d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0);
    const o = document.createElement('canvas'); o.width = t.width; o.height = t.height; const x = o.getContext('2d')!; x.filter = 'blur(1.6px)'; x.drawImage(t, 0, 0); return put(j.out, o, 'image/png');
  },
  async edit(j: { url: string; doc: EditDoc; mask: string | null; background: string | null; max: number; out: string; type: string; quality: number }) { await fonts(); const s = await load(j.url); return put(j.out, renderEdit(s, j.doc, { mask: j.mask ? await load(j.mask) : null, background: j.background ? await load(j.background) : null }, j.max), j.type, j.quality); },
};
window.BAM = api; document.title = 'listo';
