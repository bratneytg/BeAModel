/**
 * De fotos a cara 3D, todo local.
 * MediaPipe Face Mesh da 468 puntos por foto; aquí se alinean, se promedian y se hornea una textura
 * combinando cada foto según lo de frente que ve cada zona de la piel.
 */
import * as THREE from 'three';
import type { AvatarData } from '@beamodel/shared';
import { OVAL, TRIANGLES } from './topology.ts';

export type Landmark = { x: number; y: number; z: number };
export type FacePhoto = { image: CanvasImageSource & { width: number; height: number }; landmarks: Landmark[] };

type Aligned = { verts: Float32Array; yaw: number; pitch: number; rot: THREE.Matrix3; uv: Float32Array; sizePx: number; photo: FacePhoto };
const FACE_WIDTH_CM = 14.2;

function align(photo: FacePhoto): Aligned {
  const { width: W, height: H } = photo.image;
  const P = photo.landmarks.slice(0, 468).map((l) => new THREE.Vector3(l.x * W, -l.y * H, -l.z * W));
  const right = P[454]!.clone().sub(P[234]!), up0 = P[10]!.clone().sub(P[152]!);
  const width = right.length(); right.normalize();
  const fwd = right.clone().cross(up0).normalize(), up = fwd.clone().cross(right).normalize();
  const origin = P[454]!.clone().add(P[234]!).multiplyScalar(0.5), k = FACE_WIDTH_CM / width;
  const verts = new Float32Array(468 * 3), uv = new Float32Array(468 * 2);
  P.forEach((p, i) => {
    const q = p.clone().sub(origin).multiplyScalar(k);
    verts[i * 3] = q.dot(right); verts[i * 3 + 1] = q.dot(up); verts[i * 3 + 2] = q.dot(fwd);
    uv[i * 2] = photo.landmarks[i]!.x; uv[i * 2 + 1] = photo.landmarks[i]!.y;
  });
  return { verts, uv, yaw: Math.asin(THREE.MathUtils.clamp(fwd.x, -1, 1)), pitch: Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)), rot: new THREE.Matrix3().set(right.x, up.x, fwd.x, right.y, up.y, fwd.y, right.z, up.z, fwd.z), sizePx: width, photo };
}

/** UV cilíndricas alrededor del eje de la cabeza. */
export function faceUV(x: number, y: number, z: number): [number, number] {
  return [0.5 + Math.atan2(x, z + 9) / 2.5, 0.5 + (y + 0.6) / 24];
}

function vertexNormals(v: Float32Array): Float32Array {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setIndex(TRIANGLES); g.computeVertexNormals();
  return g.getAttribute('normal').array as Float32Array;
}

/** Distancia topológica al borde de la cara: sirve para fundir la foto con el tono de piel. */
function edgeFeather(): Float32Array {
  const near: Set<number>[] = Array.from({ length: 468 }, () => new Set());
  for (let i = 0; i < TRIANGLES.length; i += 3) { const [a, b, c] = [TRIANGLES[i]!, TRIANGLES[i + 1]!, TRIANGLES[i + 2]!]; near[a]!.add(b).add(c); near[b]!.add(a).add(c); near[c]!.add(a).add(b); }
  const d = new Int32Array(468).fill(99); let q = [...OVAL]; q.forEach((i) => (d[i] = 0));
  while (q.length) { const n: number[] = []; for (const i of q) for (const j of near[i]!) if (d[j]! > d[i]! + 1) { d[j] = d[i]! + 1; n.push(j); } q = n; }
  return Float32Array.from(d, (x) => (x === 0 ? 0 : x === 1 ? 0.3 : x === 2 ? 0.8 : 1));
}

const hexOf = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const median = (cs: number[][]) => cs.sort((a, b) => a[0]! + a[1]! + a[2]! - b[0]! - b[1]! - b[2]!)[cs.length >> 1] ?? [200, 160, 135];

export function buildAvatar(photos: FacePhoto[], size = 1024): AvatarData {
  const all = photos.map(align);
  // Peso de cada foto: de frente, nítida y grande.
  const maxPx = Math.max(...all.map((a) => a.sizePx));
  const weight = all.map((a) => Math.pow(Math.max(0, Math.cos(a.yaw)), 8) * Math.pow(Math.max(0, Math.cos(a.pitch)), 4) * (0.35 + 0.65 * (a.sizePx / maxPx)) + 1e-4);
  const sum = weight.reduce((a, b) => a + b, 0);
  const verts = new Float32Array(468 * 3);
  all.forEach((a, n) => { for (let i = 0; i < verts.length; i++) verts[i]! += (a.verts[i]! * weight[n]!) / sum; });
  const normals = vertexNormals(verts), feather = edgeFeather();

  /* Horneado de la textura en espacio UV */
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); renderer.setSize(size, size, false); renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const target = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false });
  const pos = new Float32Array(468 * 3);
  for (let i = 0; i < 468; i++) { const [u, v] = faceUV(verts[i * 3]!, verts[i * 3 + 1]!, verts[i * 3 + 2]!); pos[i * 3] = u * 2 - 1; pos[i * 3 + 1] = v * 2 - 1; }
  const cam = new THREE.Camera();
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.autoClear = false;
  all.forEach((a, n) => {
    const w = new Float32Array(468);
    for (let i = 0; i < 468; i++) { const nz = new THREE.Vector3(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]).applyMatrix3(a.rot).z; w[i] = Math.pow(Math.max(0.02, nz), 3) * (0.05 + weight[n]! / sum) * feather[i]!; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2)); g.setAttribute('w', new THREE.BufferAttribute(w, 1)); g.setAttribute('f', new THREE.BufferAttribute(feather, 1)); g.setIndex(TRIANGLES);
    const tex = new THREE.Texture(a.photo.image as never); tex.flipY = false; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { t: { value: tex } },
      vertexShader: 'in vec3 position;in vec2 uv;in float w;out vec2 u;out float k;void main(){u=uv;k=w;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'precision highp float;uniform sampler2D t;in vec2 u;in float k;out vec4 o;void main(){o=vec4(texture(t,u).rgb*k,k);}',
    });
    const s = new THREE.Scene(); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; s.add(mesh); renderer.render(s, cam); tex.dispose(); g.dispose(); m.dispose();
  });
  const buf = new Uint16Array(size * size * 4); renderer.readRenderTargetPixels(target, 0, 0, size, size, buf);
  renderer.setRenderTarget(null); target.dispose(); renderer.dispose(); renderer.forceContextLoss();

  const rgb = new Float32Array(size * size * 3), cover = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) { const a = THREE.DataUtils.fromHalfFloat(buf[i * 4 + 3]!); if (a > 1e-5) { cover[i] = 1; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (THREE.DataUtils.fromHalfFloat(buf[i * 4 + c]!) / a) * 255; } }
  const at = (vi: number, r = 5) => { const x = Math.round((pos[vi * 3]! * 0.5 + 0.5) * size), y = Math.round((pos[vi * 3 + 1]! * 0.5 + 0.5) * size); const s = [0, 0, 0]; let n = 0; for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) { const q = (y + j) * size + x + k; if (cover[q]) { n++; for (let c = 0; c < 3; c++) s[c]! += rgb[q * 3 + c]!; } } return n ? s.map((v) => v / n) : [200, 160, 135]; };
  const skin = median([50, 280, 101, 330, 151, 9, 205, 425, 118, 347].map((i) => at(i)));
  const lips = median([37, 267, 84, 314, 17].map((i) => at(i, 3)));

  /* Se rebaja la luz original de la foto para que el avatar acepte luz nueva */
  const S = 40, low = new Float32Array(S * S), cnt = new Float32Array(S * S), lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b, skinLum = lum(skin[0]!, skin[1]!, skin[2]!);
  for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) { const i = y * size + x; if (!cover[i]) continue; const l = lum(rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!); if (l < skinLum * 0.45) continue; const c = Math.floor((y / size) * S) * S + Math.floor((x / size) * S); low[c]! += l; cnt[c]! += 1; }
  for (let i = 0; i < S * S; i++) low[i] = cnt[i]! > 6 ? low[i]! / cnt[i]! : skinLum;
  for (let pass = 0; pass < 6; pass++) { const c = low.slice(); for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) low[y * S + x] = (c[y * S + x]! * 2 + c[y * S + x - 1]! + c[y * S + x + 1]! + c[(y - 1) * S + x]! + c[(y + 1) * S + x]!) / 6; }
  const lowAt = (x: number, y: number) => { const fx = Math.min(S - 1.01, Math.max(0, (x / size) * S - 0.5)), fy = Math.min(S - 1.01, Math.max(0, (y / size) * S - 0.5)), i = fx | 0, j = fy | 0, u = fx - i, v = fy - j; return (low[j * S + i]! * (1 - u) + low[j * S + i + 1]! * u) * (1 - v) + (low[(j + 1) * S + i]! * (1 - u) + low[(j + 1) * S + i + 1]! * u) * v; };

  /* Fundido del borde: se difumina la máscara de la propia malla */
  const mask = featherMask(pos, feather, size);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size; const ctx = canvas.getContext('2d')!, img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = ((size - 1 - y) * size + x) * 4, edge = Math.min(1, mask[i]! * 1.15), off = Math.hypot(rgb[i * 3]! - skin[0]!, rgb[i * 3 + 1]! - skin[1]!, rgb[i * 3 + 2]! - skin[2]!), a = cover[i]! * mask[i]! * (edge > 0.97 ? 1 : 1 - (1 - edge) * THREE.MathUtils.smoothstep(off, 45, 110)), k = a ? THREE.MathUtils.clamp(THREE.MathUtils.lerp(1, skinLum / Math.max(20, lowAt(x, y)), 0.6), 0.6, 1.7) : 1;
    for (let c = 0; c < 3; c++) img.data[o + c] = skin[c]! * (1 - a) + Math.min(255, rgb[i * 3 + c]! * k) * a; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const best = all[weight.indexOf(Math.max(...weight))]!;
  const spread = Math.max(...all.map((a) => a.yaw)) - Math.min(...all.map((a) => a.yaw));
  return {
    v: 1, verts: Array.from(verts, (x) => Math.round(x * 1000) / 1000), skin: hexOf(skin[0]!, skin[1]!, skin[2]!), lips: hexOf(lips[0]!, lips[1]!, lips[2]!), hair: hairColor(best, skin),
    texture: canvas.toDataURL('image/jpeg', 0.93), photosUsed: photos.length, quality: Math.min(1, 0.35 + Math.min(0.35, best.sizePx / 1600) + Math.min(0.3, spread * 0.35)),
  };
}

function featherMask(pos: Float32Array, f: Float32Array, size: number): Float32Array {
  const out = new Float32Array(size * size);
  for (let t = 0; t < TRIANGLES.length; t += 3) {
    const I = [TRIANGLES[t]!, TRIANGLES[t + 1]!, TRIANGLES[t + 2]!], X = I.map((i) => (pos[i * 3]! * 0.5 + 0.5) * size), Y = I.map((i) => (pos[i * 3 + 1]! * 0.5 + 0.5) * size);
    const D = (Y[1]! - Y[2]!) * (X[0]! - X[2]!) + (X[2]! - X[1]!) * (Y[0]! - Y[2]!); if (Math.abs(D) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...Y))); y <= Math.min(size - 1, Math.ceil(Math.max(...Y))); y++) for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(size - 1, Math.ceil(Math.max(...X))); x++) {
      const a = ((Y[1]! - Y[2]!) * (x - X[2]!) + (X[2]! - X[1]!) * (y - Y[2]!)) / D, b = ((Y[2]! - Y[0]!) * (x - X[2]!) + (X[0]! - X[2]!) * (y - Y[2]!)) / D, c = 1 - a - b;
      if (a < -0.02 || b < -0.02 || c < -0.02) continue; const v = a * f[I[0]!]! + b * f[I[1]!]! + c * f[I[2]!]!; const s = v * v * (3 - 2 * v); if (s > out[y * size + x]!) out[y * size + x] = Math.min(1, s);
    }
  }
  return out;
}

function hairColor(a: Aligned, skin: number[]): string {
  const im = a.photo.image, W = im.width, H = im.height, k = Math.min(1, 700 / Math.max(W, H)), c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const ctx = c.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(im, 0, 0, c.width, c.height); const d = ctx.getImageData(0, 0, c.width, c.height).data, l = a.photo.landmarks;
  const ux = (l[10]!.x - l[152]!.x), uy = (l[10]!.y - l[152]!.y), got: number[][] = [];
  for (const base of [10, 109, 338, 67, 297]) for (const h of [0.1, 0.14, 0.18]) { const x = Math.round((l[base]!.x + ux * h) * c.width), y = Math.round((l[base]!.y + uy * h) * c.height); if (x < 0 || y < 0 || x >= c.width || y >= c.height) continue; const i = (y * c.width + x) * 4; got.push([d[i]!, d[i + 1]!, d[i + 2]!]); }
  if (!got.length) return '#3a2a20'; const m = median(got);
  const dist = Math.hypot(m[0]! - skin[0]!, m[1]! - skin[1]!, m[2]! - skin[2]!);
  return dist < 38 ? '#3a2a20' : hexOf(m[0]!, m[1]!, m[2]!);
}
