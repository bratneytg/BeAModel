import * as THREE from 'three';
import type { AvatarData, Look } from '@beamodel/shared';
import { OVAL, TRIANGLES } from './topology.ts';
import { faceUV } from './face.ts';

type V3 = [number, number, number];
/** Deformaciones suaves por expresión: punto de la malla, desplazamiento (cm) y radio. */
const EXPR: Record<string, [number, V3, number][]> = {
  neutra: [],
  sonrisa: [[61, [-0.45, 0.42, -0.25], 1.5], [291, [0.45, 0.42, -0.25], 1.5], [50, [-0.05, 0.28, 0.12], 2.2], [280, [0.05, 0.28, 0.12], 2.2], [145, [0, 0.1, 0], 0.8], [374, [0, 0.1, 0], 0.8]],
  picara: [[291, [0.42, 0.4, -0.2], 1.5], [280, [0.05, 0.25, 0.1], 2], [334, [0, 0.22, 0], 1.6]],
  seria: [[105, [0.08, -0.16, 0], 1.6], [334, [-0.08, -0.16, 0], 1.6], [61, [0.04, -0.1, 0], 1.2], [291, [-0.04, -0.1, 0], 1.2]],
  sorpresa: [[105, [0, 0.42, 0], 1.8], [334, [0, 0.42, 0], 1.8], [17, [0, -0.35, -0.05], 1.6], [152, [0, -0.35, -0.1], 3]],
};
export function expressed(verts: number[], expr: string): Float32Array {
  const v = Float32Array.from(verts), src = verts;
  for (const [id, d, r] of EXPR[expr] ?? []) {
    const cx = src[id * 3]!, cy = src[id * 3 + 1]!, cz = src[id * 3 + 2]!;
    for (let i = 0; i < 468; i++) { const q = ((src[i * 3]! - cx) ** 2 + (src[i * 3 + 1]! - cy) ** 2 + (src[i * 3 + 2]! - cz) ** 2) / (r * r); if (q > 9) continue; const w = Math.exp(-q); for (let c = 0; c < 3; c++) v[i * 3 + c]! += d[c]! * w; }
  }
  return v;
}

export type HeadMesh = { geometry: THREE.BufferGeometry; shell: { pos: Float32Array; nor: Float32Array; tris: number[] }; center: THREE.Vector3; radii: THREE.Vector3; face: Float32Array };
const RINGS = 18, N = OVAL.length;

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 1 donde nace pelo. Coordenadas de cabeza en cm, origen entre las orejas. */
export function scalpMask(x: number, y: number, z: number, front: number): number {
  const line = z > 1 ? THREE.MathUtils.lerp(2.6, front, smooth(1, 6.5, z)) : z > -3 ? THREE.MathUtils.lerp(-0.4, 2.6, smooth(-3, 1, z)) : THREE.MathUtils.lerp(-5.2, -0.4, smooth(-7, -3, z));
  return smooth(line - 0.5, line + 0.5, y + Math.abs(x) * 0.02);
}

export function buildHead(a: AvatarData, look: Look, expr: string): HeadMesh {
  const face = expressed(a.verts, expr), cy = 3.2, zb = -9.4;
  const pos: number[] = Array.from(face), idx: number[] = [...TRIANGLES];
  for (let k = 1; k <= RINGS; k++) {
    const f = (k / RINGS) * (Math.PI / 2);
    for (let i = 0; i < N; i++) {
      const o = OVAL[i]! * 3, x = face[o]!, y = face[o + 1]! - cy, z0 = face[o + 2]!, r = Math.hypot(x, y) || 1, up = Math.max(0, y / r), dn = Math.max(0, -y / r), sd = Math.abs(x) / r;
      const b = 1 + Math.sin(2 * f) * (0.6 * up * up + 0.19 * sd * sd - 0.1 * dn * dn);
      // La parte alta del cráneo arranca hacia arriba y la nuca cae más recta
      const l = Math.pow(Math.cos(f), 0.82) * b, z = z0 - (z0 - zb) * Math.pow(Math.sin(f), 1.08);
      pos.push(x * l, cy + y * l, z);
    }
  }
  const ring = (k: number, i: number) => (k === 0 ? OVAL[i % N]! : 468 + (k - 1) * N + (i % N));
  const shellTris: number[] = [];
  for (let k = 0; k < RINGS; k++) for (let i = 0; i < N; i++) { const A = ring(k, i), B = ring(k, i + 1), C = ring(k + 1, i + 1), D = ring(k + 1, i); shellTris.push(A, B, C, A, C, D); }
  const weld = new THREE.BufferGeometry(); weld.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); weld.setIndex([...idx, ...shellTris]); weld.computeVertexNormals();
  const nor = weld.getAttribute('normal').array as Float32Array;

  // Separación: el aro de la cara se duplica con UV de tono liso
  const P = [...pos], M = Array.from(nor), UV: number[] = [], COL: number[] = [], dup = P.length / 3;
  for (let i = 0; i < 468; i++) UV.push(...faceUV(a.verts[i * 3]!, a.verts[i * 3 + 1]!, a.verts[i * 3 + 2]!));
  for (let i = 468; i < pos.length / 3; i++) UV.push(0.004, 0.004);
  for (let i = 0; i < N; i++) { const o = OVAL[i]! * 3; P.push(pos[o]!, pos[o + 1]!, pos[o + 2]!); M.push(nor[o]!, nor[o + 1]!, nor[o + 2]!); UV.push(0.004, 0.004); }
  const remap = (v: number) => { if (v >= 468) return v; return dup + OVAL.indexOf(v); };
  const all = [...idx, ...shellTris.map(remap)];

  // Color por vértice: cuero cabelludo, barba, colorete y maquillaje
  const hair = new THREE.Color(look.hair.color), beard = new THREE.Color(look.beard.color), front = face[10 * 3 + 1]!, skin = new THREE.Color(look.skin ?? a.skin), base = new THREE.Color(a.skin), tone = new THREE.Color(1, 1, 1);
  if (look.skin) tone.setRGB(Math.min(2.2, skin.r / Math.max(0.02, base.r)), Math.min(2.2, skin.g / Math.max(0.02, base.g)), Math.min(2.2, skin.b / Math.max(0.02, base.b)));
  const density = look.hair.style === 'rapado' ? 0.72 : 0.92, sideFade = look.hair.style === 'degradado';
  const lipIds = new Set([61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 76, 184, 74, 73, 72, 11, 302, 303, 304, 408, 306, 307, 320, 404, 315, 16, 85, 180, 90, 77, 62, 183, 42, 41, 38, 12, 268, 271, 272, 407, 292, 325, 319, 403, 316, 15, 86, 179, 89, 96]);
  const lipC = look.makeup.lips ? new THREE.Color(look.makeup.lips) : null, lipB = new THREE.Color(a.lips), eyeC = look.makeup.eyes ? new THREE.Color(look.makeup.eyes) : null;
  const eyeL = [face[159 * 3]!, face[159 * 3 + 1]! + 0.55], eyeR = [face[386 * 3]!, face[386 * 3 + 1]! + 0.55];
  for (let i = 0; i < P.length / 3; i++) {
    const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, c = tone.clone();
    let s = scalpMask(x, y, z, front) * density; if (sideFade) s *= THREE.MathUtils.lerp(0.35, 1, smooth(2, 7, y));
    if (i < 468) { // la foto manda en la cara; solo la banda junto al pelo
      const rim = OVAL.includes(i) && y > 2.2; s = rim ? density * 0.75 * smooth(1.8, 4, y) : 0;
      const lipK = lipIds.has(i) ? 1 : 0;
      if (lipC && lipK) c.lerp(new THREE.Color(lipC.r / Math.max(0.03, lipB.r), lipC.g / Math.max(0.03, lipB.g), lipC.b / Math.max(0.03, lipB.b)), look.makeup.lipsAmount);
      if (look.makeup.blush > 0) { const d = Math.min(...[50, 280].map((q) => Math.hypot(x - face[q * 3]!, y - face[q * 3 + 1]!))); c.multiply(new THREE.Color(1, 1 - 0.32 * look.makeup.blush * Math.exp(-d * d / 4), 1 - 0.24 * look.makeup.blush * Math.exp(-d * d / 4))); }
      if (eyeC) { const d = Math.min(Math.hypot((x - eyeL[0]!) * 0.6, y - eyeL[1]!), Math.hypot((x - eyeR[0]!) * 0.6, y - eyeR[1]!)); const k = Math.exp(-d * d / 0.25) * look.makeup.eyesAmount; c.lerp(new THREE.Color(eyeC.r / Math.max(0.05, base.r), eyeC.g / Math.max(0.05, base.g), eyeC.b / Math.max(0.05, base.b)), k); }
    }
    const bk = beardMask(x, y, z, face, look.beard.style) * (look.beard.style === 'tres_dias' ? 0.42 : 0.7) * (lipIds.has(i) ? 0 : 1);
    if (bk > 0) c.lerp(new THREE.Color(beard.r / Math.max(0.03, base.r), beard.g / Math.max(0.03, base.g), beard.b / Math.max(0.03, base.b)), bk);
    if (s > 0) c.lerp(new THREE.Color(hair.r / Math.max(0.03, base.r), hair.g / Math.max(0.03, base.g), hair.b / Math.max(0.03, base.b)), s);
    COL.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(COL, 3)); g.setIndex(all);

  const box = new THREE.Box3(); for (let i = 468; i < pos.length / 3; i++) if (pos[i * 3 + 1]! > -3) box.expandByPoint(new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
  const center = box.getCenter(new THREE.Vector3()), radii = box.getSize(new THREE.Vector3()).multiplyScalar(0.5); center.y -= 1; radii.y += 1; radii.z += 0.3;
  return { geometry: g, shell: { pos: Float32Array.from(pos), nor, tris: [...shellTris, ...crown(idx, face)] }, center, radii, face };
}

/** Triángulos altos de la frente: también nace pelo ahí, para que la línea del pelo no deje franja. */
const crown = (idx: number[], f: Float32Array) => { const out: number[] = [], lim = f[31]! - 1.6; for (let i = 0; i < idx.length; i += 3) { const t = [idx[i]!, idx[i + 1]!, idx[i + 2]!]; if (t.every((v) => f[v * 3 + 1]! > lim)) out.push(...t); } return out; };
export function beardMask(x: number, y: number, z: number, face: Float32Array, style: string): number {
  if (style === 'ninguna') return 0;
  const lip = face[0 * 3 + 1]!, nose = face[2 * 3 + 1]!, mouthY = face[13 * 3 + 1]!, chin = face[152 * 3 + 1]!, ax = Math.abs(x);
  const must = smooth(nose - 0.1, nose - 0.45, y) * smooth(lip - 0.3, lip + 0.05, y) * smooth(3.4, 2.6, ax) * (z > 3 ? 1 : 0);
  const goat = smooth(mouthY - 0.9, mouthY - 1.5, y) * smooth(2.9, 2.1, ax) * (z > 2 ? 1 : 0) + smooth(3.4, 3, ax) * smooth(2.4, 2.8, ax) * smooth(nose - 0.4, nose - 0.9, y) * (z > 3 ? 1 : 0);
  const line = THREE.MathUtils.lerp(mouthY + 0.2, 1.6, smooth(3.2, 7, ax)), full = smooth(line + 0.3, line - 0.7, y) * smooth(2.4, 3.2, ax + (y < mouthY - 1 ? 3 : 0)) * smooth(-3.5, -1.2, z) * smooth(chin - 4, chin - 1, y);
  if (style === 'bigote') return must; if (style === 'perilla') return Math.min(1, must + goat);
  return Math.min(1, must + goat + full);
}

/** Oreja sencilla con hélice y lóbulo. */
export function buildEar(side: 1 | -1, f: Float32Array): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const disc = new THREE.SphereGeometry(1, 20, 16); disc.scale(0.5, 2.9, 1.65); parts.push(disc);
  const curve = new THREE.CatmullRomCurve3([[0.35, -1.9, 0.9], [0.5, -0.6, 1.5], [0.55, 1.2, 1.55], [0.6, 2.8, 0.6], [0.65, 2.7, -0.9], [0.65, 1.2, -1.75], [0.55, -0.8, -1.45], [0.4, -2.3, -0.5], [0.35, -3, 0.35]].map((p) => new THREE.Vector3(...(p as V3))));
  parts.push(new THREE.TubeGeometry(curve, 40, 0.34, 8)); const lobe = new THREE.SphereGeometry(0.62, 14, 12); lobe.scale(0.6, 1, 0.9); lobe.translate(0.32, -2.6, 0.25); parts.push(lobe);
  const g = mergeSimple(parts), m = new THREE.Matrix4().makeRotationY(-0.42), px = Math.abs(f[(side > 0 ? 454 : 234) * 3]!);
  g.applyMatrix4(m); g.scale(side, 1, 1); g.translate(side * (px + 0.15), -0.5, -1.9);
  if (side < 0) { const ix = g.getIndex()!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.computeVertexNormals(); }
  return g;
}
export function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const P: number[] = [], M: number[] = [], I: number[] = []; let o = 0;
  for (const g of gs) { const p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.getIndex(); for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); M.push(n.getX(i), n.getY(i), n.getZ(i)); } if (ix) for (let i = 0; i < ix.count; i++) I.push(ix.getX(i) + o); else for (let i = 0; i < p.count; i++) I.push(i + o); o += p.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setIndex(I); return g;
}
