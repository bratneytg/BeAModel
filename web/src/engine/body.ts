/**
 * Cuerpo y ropa como campos de distancia (SDF) convertidos en malla con "surface nets".
 * La piel solo existe donde se ve (cuello, brazos, manos, piernas bajo la falda): bajo la ropa no hay cuerpo.
 */
import * as THREE from 'three';
import type { Look } from '@beamodel/shared';
import { noise } from './rand.ts';
import type { Rig, Side } from './rig.ts';

type Sdf = (x: number, y: number, z: number) => number;
type Frame = Float64Array;
const V = THREE.Vector3;
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const inv = (m: THREE.Matrix4): Frame => Float64Array.from(m.clone().invert().elements);
const lx = (f: Frame, x: number, y: number, z: number) => f[0]! * x + f[4]! * y + f[8]! * z + f[12]!;
const ly = (f: Frame, x: number, y: number, z: number) => f[1]! * x + f[5]! * y + f[9]! * z + f[13]!;
const lz = (f: Frame, x: number, y: number, z: number) => f[2]! * x + f[6]! * y + f[10]! * z + f[14]!;

/** Cono redondeado entre dos puntos. */
function cone(a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number): Sdf {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, L2 = bx * bx + by * by + bz * bz || 1e-6, ax = a.x, ay = a.y, az = a.z;
  return (x, y, z) => { const px = x - ax, py = y - ay, pz = z - az; let t = (px * bx + py * by + pz * bz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t; return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * t); };
}
/** Cápsula horizontal en el marco de un hueso, aplastada en profundidad. */
function slab(f: Frame, y0: number, half: number, r: number, depth: number, z0 = 0): Sdf {
  const e = 1 / depth;
  return (X, Y, Z) => { let x = Math.abs(lx(f, X, Y, Z)) - half; if (x < 0) x = 0; const y = ly(f, X, Y, Z) - y0, z = (lz(f, X, Y, Z) - z0) * e; return (Math.sqrt(x * x + y * y + z * z) - r) * (depth < 1 ? depth * 0.5 + 0.5 : 1); };
}
const U = (k: number, ...fs: Sdf[]): Sdf => { const n = fs.length; return (x, y, z) => { let d = fs[0]!(x, y, z); for (let i = 1; i < n; i++) d = smin(d, fs[i]!(x, y, z), k); return d; }; };
const cutBelow = (d: Sdf, f: Frame, y0: number, up = true): Sdf => (x, y, z) => smax(d(x, y, z), up ? y0 - ly(f, x, y, z) : ly(f, x, y, z) - y0, 0.6);
const cutBone = (d: Sdf, a: THREE.Vector3, b: THREE.Vector3, t: number): Sdf => { const n = b.clone().sub(a).normalize(), o = a.clone().lerp(b, t), c = n.dot(o); return (x, y, z) => Math.max(d(x, y, z), n.x * x + n.y * y + n.z * z - c); };

/* ───────── Malla ───────── */
export type Part = { geometry: THREE.BufferGeometry; kind: string };
function mesh(sdf: Sdf, box: THREE.Box3, h: number, local: (p: THREE.Vector3) => V3, rough = 1.35): THREE.BufferGeometry {
  const B = 6, nx = Math.ceil((box.max.x - box.min.x) / h / B) * B + 1, ny = Math.ceil((box.max.y - box.min.y) / h / B) * B + 1, nz = Math.ceil((box.max.z - box.min.z) / h / B) * B + 1;
  const ox = box.min.x, oy = box.min.y, oz = box.min.z, sx = 1, sy = nx, sz = nx * ny, F = new Float32Array(nx * ny * nz).fill(NaN), R = (B * h * Math.sqrt(3)) / 2 * rough;
  for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) {
    const d = sdf(ox + (i + B / 2) * h, oy + (j + B / 2) * h, oz + (k + B / 2) * h);
    const near = Math.abs(d) < R;
    for (let c = k; c <= k + B; c++) for (let b = j; b <= j + B; b++) for (let a = i; a <= i + B; a++) { const q = a + b * sy + c * sz; if (near) { if (Number.isNaN(F[q]!) || Math.abs(F[q]!) > 1e3) F[q] = sdf(ox + a * h, oy + b * h, oz + c * h); } else if (Number.isNaN(F[q]!)) F[q] = d > 0 ? 1e4 : -1e4; }
  }
  const id = new Int32Array(F.length).fill(-1), P: number[] = [], I: number[] = [];
  const cor = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = i + j * sy + k * sz; let m = 0; for (let c = 0; c < 8; c++) if (F[q + cor[c]!]! < 0) m |= 1 << c; if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E as [number, number][]) { const A = F[q + cor[a]!]!, C = F[q + cor[b]!]!; if (A < 0 === C < 0) continue; let t = A / (A - C); if (!(t >= 0 && t <= 1)) t = 0.5; x += (a & 1) + (((b & 1) - (a & 1)) * t); y += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t); z += (a >> 2) + (((b >> 2) - (a >> 2)) * t); n++; }
    id[q] = P.length / 3; P.push(ox + (i + x / n) * h, oy + (j + y / n) * h, oz + (k + z / n) * h);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const q = i + j * sy + k * sz, s = F[q]! < 0;
    if (s !== F[q + sx]! < 0) quad(id[q - sy - sz]!, id[q - sz]!, id[q]!, id[q - sy]!, !s);
    if (s !== F[q + sy]! < 0) quad(id[q - sx - sz]!, id[q - sx]!, id[q]!, id[q - sz]!, !s);
    if (s !== F[q + sz]! < 0) quad(id[q - sx - sy]!, id[q - sy]!, id[q]!, id[q - sx]!, !s);
  }
  const M = new Float32Array(P.length), C = new Float32Array(P.length), e = h * 0.35, p = new V();
  for (let i = 0; i < P.length; i += 3) {
    let x = P[i]!, y = P[i + 1]!, z = P[i + 2]!; const g = (): V3 => { const a = sdf(x + e, y, z) - sdf(x - e, y, z), b = sdf(x, y + e, z) - sdf(x, y - e, z), c = sdf(x, y, z + e) - sdf(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
    let n = g(); const d = Math.max(-h * 0.5, Math.min(h * 0.5, sdf(x, y, z))); x -= n[0] * d; y -= n[1] * d; z -= n[2] * d; n = g();
    P[i] = x; P[i + 1] = y; P[i + 2] = z; M[i] = n[0]; M[i + 1] = n[1]; M[i + 2] = n[2]; const L = local(p.set(x, y, z)); C[i] = L[0]; C[i + 1] = L[1]; C[i + 2] = L[2];
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(M, 3)); G.setAttribute('aLocal', new THREE.BufferAttribute(C, 3)); G.setIndex(I); return G;
}
type V3 = [number, number, number];

export type Body = { parts: Part[]; bottomY: number };
export function buildBody(rig: Rig, look: Look, q: number): Body {
  const { pts: p, scale: k, build: b, dims } = rig, fc = inv(rig.chest), fp = inv(rig.pelvis), parts: Part[] = [], P = (n: string) => p[n]!;
  const wa = 0.8 + look.body.waist * 0.4, ch = look.body.chest, hp = dims.hip;
  /* Volúmenes base (no se dibujan: son el maniquí sobre el que se corta la ropa) */
  const torso = (o: number, kk = 7): Sdf => {
    const parts: Sdf[] = [slab(fc, -8.4 * k, dims.shoulder - 6 * k, 5.6 * k * (0.9 + b * 0.1) + o, 0.92, -0.6), slab(fc, -17 * k, 7 * k * b, 9.7 * k * (0.7 + b * 0.3) + o, 0.88), slab(fp, 15 * k, 5 * k * b * wa, 8.5 * k * (0.62 + b * 0.38) + o, 0.88, 0.3), slab(fp, 2 * k, hp * 0.8, 9.6 * k * (0.7 + b * 0.3) + o, 0.93, -0.8), slab(fp, -5 * k, hp * 0.9, 9 * k * (0.7 + b * 0.3) + o, 0.95, -1.4)];
    const base = U(kk, ...parts); if (ch < 0.05) return base;
    const cx = 7.2 * k, cy = -17.5 * k, cz = 7.2 * k, r = (3.6 + ch * 4.4) * k + o * 0.8; const bust = slab(fc, cy, cx, r, 0.95, cz); return (x, y, z) => smin(base(x, y, z), bust(x, y, z), 9);
  };
  const upper = (S: Side, o: number, o2 = o) => cone(P('sh' + S), P('el' + S), 5 * k * b + o, 4 * k * b + o2), fore = (S: Side, o: number, o2 = o) => cone(P('el' + S), P('wr' + S), 4 * k * b + o, 2.7 * k * (0.75 + b * 0.25) + o2);
  const thigh = (S: Side, o: number, o2 = o) => cone(P('hip' + S), P('kn' + S), 8.4 * k * (0.6 + b * 0.4) + o, 5.4 * k * (0.7 + b * 0.3) + o2);
  const shin = (S: Side, o: number, o2 = o) => { const a = cone(P('kn' + S), P('an' + S), 5.2 * k * (0.7 + b * 0.3) + o, 3.6 * k + o2); const m = P('kn' + S).clone().lerp(P('an' + S), 0.3), back = new V(0, 0, -1).transformDirection(rig.foot[S]); m.addScaledVector(back, 1.4); const calf = cone(m, m.clone().lerp(P('an' + S), 0.3), 4.7 * k * (0.7 + b * 0.3) + o, 3.6 * k + (o + o2) / 2); return (x: number, y: number, z: number) => smin(a(x, y, z), calf(x, y, z), 3); };
  const neckTop = P('headBase'), neckBase = new V(0, -4 * k, -1.2).applyMatrix4(rig.chest), neck = (o: number) => cone(neckBase, neckTop, 5.5 * k * (0.85 + b * 0.15) + o, 4.95 * (0.85 + b * 0.15) + o);
  const trap = (o: number) => U(4, cone(new V(0, 1.5 * k, -2.6).applyMatrix4(rig.chest), new V(dims.shoulder * 0.74, -4.8 * k, -2).applyMatrix4(rig.chest), 3.9 * k + o, 3.2 * k + o), cone(new V(0, 1.5 * k, -2.6).applyMatrix4(rig.chest), new V(-dims.shoulder * 0.74, -4.8 * k, -2).applyMatrix4(rig.chest), 3.9 * k + o, 3.2 * k + o));

  /* Coordenadas locales por hueso para los estampados */
  const bones: { f: Frame; a: THREE.Vector3; b: THREE.Vector3; r: number; o: V3 }[] = [];
  const bone = (a: THREE.Vector3, c: THREE.Vector3, r: number, o: V3, front = new V(0, 0, 1)) => { const y = a.clone().sub(c).normalize(), x = y.clone().cross(front.clone().transformDirection(rig.pelvis)).normalize(), z = x.clone().cross(y); bones.push({ f: inv(new THREE.Matrix4().makeBasis(x, y, z).setPosition(a)), a, b: c, r, o }); };
  const spineTop = new V(0, -4 * k, 0).applyMatrix4(rig.chest); bones.push({ f: fc, a: spineTop, b: P('waist'), r: 13 * k, o: [0, 40, 0] }, { f: fp, a: P('waist'), b: P('hips'), r: 13 * k, o: [0, 40 - dims.torso, 0] });
  for (const S of ['L', 'R'] as const) { bone(P('sh' + S), P('el' + S), 5, [0, 36, 0]); bone(P('el' + S), P('wr' + S), 4, [0, 36 - dims.upper, 0]); bone(P('hip' + S), P('kn' + S), 8, [0, 40 - dims.torso - 3, 0]); bone(P('kn' + S), P('an' + S), 5, [0, 40 - dims.torso - 3 - dims.thigh, 0]); }
  const bd = new V(), pa = new V(), local = (q0: THREE.Vector3): V3 => { let best = 1e9, bi = bones[0]!; for (const B of bones) { bd.copy(B.b).sub(B.a); pa.copy(q0).sub(B.a); const t = THREE.MathUtils.clamp(pa.dot(bd) / bd.lengthSq(), 0, 1), d = pa.addScaledVector(bd, -t).length() - B.r; if (d < best) { best = d; bi = B; } } return [lx(bi.f, q0.x, q0.y, q0.z) + bi.o[0], ly(bi.f, q0.x, q0.y, q0.z) + bi.o[1], lz(bi.f, q0.x, q0.y, q0.z) + bi.o[2]]; };

  const all = new THREE.Box3(); Object.values(p).forEach((v) => all.expandByPoint(v)); for (const S of ['L', 'R'] as const) { all.expandByPoint(new V(0, -20, 0).applyMatrix4(rig.hand[S])); all.expandByPoint(new V(0, 0, 20).applyMatrix4(rig.foot[S])); }
  const grow = (n: number) => all.clone().expandByScalar(n); const bb = (n: number, ...names: string[]) => { const x = new THREE.Box3(); names.forEach((m) => x.expandByPoint(P(m))); return x.expandByScalar(n); };
  const armPts = ['shL', 'shR', 'elL', 'elR', 'wrL', 'wrR'], legPts = ['hipL', 'hipR', 'knL', 'knR', 'anL', 'anR'];
  const add = (kind: string, d: Sdf, box: THREE.Box3, h: number, r?: number) => { const g = mesh(d, box, h * q, local, r); if (g.getIndex()!.count) parts.push({ kind, geometry: g }); };
  /** Arrugas: pliegues finos que se marcan más donde dobla la articulación. */
  const joints = [P('elL'), P('elR'), P('knL'), P('knR'), P('hipL'), P('hipR'), P('waist')];
  const wrinkle = (d: Sdf, amp: number, soft = 0.6): Sdf => (x, y, z) => { const v = d(x, y, z); if (v > 5 || v < -5) return v; let near = 0; for (const J of joints) { const e = (x - J.x) ** 2 + (y - J.y) ** 2 + (z - J.z) ** 2; near += 0.75 * Math.exp(-e / 160); } const n = noise(x * 0.11 + noise(y * 0.09, z * 0.09, 3) * 1.6, y * 0.24, z * 0.11) + 0.5 * noise(x * 0.24, y * 0.4 + x * 0.12, z * 0.24); return v - amp * n * (soft + Math.min(1.2, near)); };

  /* ── Piel visible ── */
  const T = look.top.type, dress = T === 'vestido' || T === 'vestido_largo', skirt = look.bottom.type.startsWith('falda');
  const covers = T === 'cuello_alto' ? 1 : 0, sleeve = ['camiseta', 'polo'].includes(T) ? 0.62 : dress ? 0.5 : 2, long = sleeve > 1 || (look.outer.type !== 'ninguno' && look.outer.type !== 'chaleco');
  const skinNeck = U(5, neck(0), trap(-0.4), slab(fc, -7 * k, dims.shoulder - 8.5 * k, 4.9 * k, 0.85, -0.4)); if (!covers) add('piel', skinNeck, bb(9, 'neck', 'headBase').expandByPoint(new V(15, -12, 9).applyMatrix4(rig.chest)).expandByPoint(new V(-15, -12, 9).applyMatrix4(rig.chest)), 0.75);
  else add('piel', neck(-0.5), bb(9, 'neck', 'headBase'), 0.9);
  if (!long) for (const S of ['L', 'R'] as const) { const cutTop = cutBone(U(2.5, upper(S, 0), fore(S, 0)), P('elS'.replace('S', S)), P('sh' + S), sleeve > 0.55 ? 0.62 : 0.72); add('piel', cutTop, bb(7, 'sh' + S, 'el' + S, 'wr' + S), 0.75); }
  const legHem = dress ? (T === 'vestido' ? 0.9 : 1.84) : skirt ? (look.bottom.type === 'falda_midi' ? 1.42 : 1.82) : look.bottom.type === 'bermuda' ? 0.98 : 3;
  if (legHem < 1.95) for (const S of ['L', 'R'] as const) { const full = U(3, thigh(S, 0), shin(S, 0)); const c = legHem < 1 ? cutBone(full, P('kn' + S), P('hip' + S), 1 - legHem + 0.18) : cutBone(shin(S, 0), P('an' + S), P('kn' + S), 2 - legHem + 0.3); add('piel', c, bb(9, 'hip' + S, 'kn' + S, 'an' + S), 0.85); }
  for (const S of ['L', 'R'] as const) add('piel', hand(rig, S, k), new THREE.Box3().setFromCenterAndSize(new V(0, -9, 0).applyMatrix4(rig.hand[S]), new V(29, 29, 29)), 0.42, 1.8);

  /* ── Parte de abajo ── */
  if (!dress && !skirt) {
    const t = look.bottom.type, w = ({ vaquero: [0.7, 0.8, 1.3], traje: [1.1, 1.7, 2.4], ancho: [1.8, 4, 6.4], jogger: [1.4, 2, 0.8], bermuda: [1.8, 3, 3] } as Record<string, number[]>)[t] ?? [1, 1, 1];
    const leg = (S: Side) => { const d = U(4, thigh(S, w[0]!, w[1]!), shin(S, w[1]!, w[2]!)); return t === 'bermuda' ? cutBone(thigh(S, w[0]!, w[1]!), P('hip' + S), P('kn' + S), 0.93) : cutBone(d, P('kn' + S), P('an' + S), t === 'ancho' ? 1.06 : 0.97); };
    const hips = cutBelow(U(6, slab(fp, 13 * k, 5.1 * k * b * wa, 8.5 * k * (0.62 + b * 0.38) + 0.9, 0.88, 0.3), slab(fp, 2 * k, hp * 0.8, 9.6 * k * (0.7 + b * 0.3) + 0.9, 0.93, -0.8), slab(fp, -5 * k, hp * 0.9, 9 * k * (0.7 + b * 0.3) + 0.9, 0.95, -1.4)), fp, (T === 'camisa' ? 11 : 6) * k, false);
    add('bottom', wrinkle(U(3.2, hips, leg('L'), leg('R')), t === 'vaquero' ? 0.32 : 0.42, 0.35), bb(17, ...legPts, 'waist'), 0.95);
  } else {
    const hem = dress ? (T === 'vestido' ? 0.94 : 1.86) : look.bottom.type === 'falda_midi' ? 1.45 : 1.84, flare = T === 'vestido_largo' ? 9 : look.bottom.type === 'falda_larga' ? 8 : 6;
    const lt = (S: Side, t: number) => (t <= 1 ? P('hip' + S).clone().lerp(P('kn' + S), t) : P('kn' + S).clone().lerp(P('an' + S), t - 1));
    const L1 = lt('L', Math.min(1, hem)), R1 = lt('R', Math.min(1, hem)), m0 = P('hipL').clone().lerp(P('hipR'), 0.5), m1 = L1.clone().lerp(R1, 0.5), gap = L1.distanceTo(R1) / 2;
    const cs: Sdf[] = [cone(P('hipL'), L1, 7.8 * k * b, 6 + flare * 0.5), cone(P('hipR'), R1, 7.8 * k * b, 6 + flare * 0.5), cone(m0, m1, 8.4 * k * b, Math.min(15, 6 + gap * 0.6))];
    if (hem > 1) { const L2 = lt('L', hem), R2 = lt('R', hem), m2 = L2.clone().lerp(R2, 0.5); cs.push(cone(L1, L2, 6 + flare * 0.5, 7 + flare), cone(R1, R2, 6 + flare * 0.5, 7 + flare), cone(m1, m2, Math.min(15, 6 + gap * 0.6), Math.min(18, 7 + L2.distanceTo(R2) * 0.35))); }
    const vol = U(8, slab(fp, 13 * k, 5.1 * k * b * wa, 8.5 * k * (0.62 + b * 0.38) + 0.9, 0.88, 0.3), slab(fp, 1 * k, hp * 0.8, 9.7 * k * (0.7 + b * 0.3) + 1, 0.95, -0.8), ...cs);
    const end = lt('L', hem).lerp(lt('R', hem), 0.5), ax = end.clone().sub(P('waist')).normalize(), c0 = ax.dot(end), len = c0 - ax.dot(P('waist')), e1 = new V(1, 0, 0).transformDirection(rig.pelvis), e2 = new V().crossVectors(ax, e1).normalize(), wp = P('waist');
    const sk: Sdf = (x, y, z) => { let d = vol(x, y, z); const s = ax.x * x + ax.y * y + ax.z * z; if (d < 6) { const t = Math.max(0, (s - c0 + len) / len), an = Math.atan2(e2.x * (x - wp.x) + e2.y * (y - wp.y) + e2.z * (z - wp.z), e1.x * (x - wp.x) + e1.y * (y - wp.y) + e1.z * (z - wp.z)); d -= Math.sin(an * 11 + Math.sin(an * 3) * 1.4) * 1.15 * Math.min(1, Math.max(0, t - 0.12) * 1.3); } return Math.max(d, s - c0); };
    add(dress ? 'top' : 'bottom', cutBelow(sk, fp, (dress ? 19 : 12) * k, false), bb(26, ...legPts, 'waist'), 1, 1.7);
  }

  /* ── Parte de arriba ── */
  const under = look.outer.type !== 'ninguno' && look.outer.type !== 'chaleco'; let loose = { camiseta: 1.9, camisa: 1.4, jersey: 2.3, cuello_alto: 1.2, sudadera: 3, polo: 1.9, vestido: 0.7, vestido_largo: 0.6 }[T] ?? 1.4; if (under && T !== 'sudadera') loose = Math.min(loose, 1.3);
  const neckHole = (r: number, drop: number): Sdf => { const a = new V(0, -2.2 * k - drop, 4.6 * k).applyMatrix4(rig.chest), c = new V(0, 8 * k, -1).applyMatrix4(rig.chest); return cone(a, c, r * 0.74, r + 1.6); };
  const armsOf = (o: number, cuff: number, f: number): Sdf[] => (['L', 'R'] as const).map((S) => (f < 1 ? cutBone(upper(S, o, o + 1.1), P('sh' + S), P('el' + S), f) : cutBone(U(3, upper(S, o), fore(S, o, cuff)), P('el' + S), P('wr' + S), 0.97)));
  { const body = U(4.5, torso(loose), trap(loose * 0.62), ...armsOf(loose, T === 'sudadera' ? 0.9 : 0.8, sleeve > 1 ? 2 : sleeve)); let edge: Sdf | null = null, collar: Sdf | null = null, d: Sdf = wrinkle(body, dress ? 0.22 : T === 'jersey' ? 0.34 : 0.5, 0.45);
    d = cutBelow(d, fp, dress ? 12 * k : T === 'camisa' ? 8 * k : (T === 'jersey' || T === 'sudadera' ? -3 : -6) * k);
    if (T === 'cuello_alto') { const col = cone(new V(0, 0, 0.2).applyMatrix4(rig.chest), new V(0, -2, -1.4).applyMatrix4(rig.head).lerp(P('neck'), 0.32), 6.7 * k, 6.5 * k); d = U(2, d, col); }
    else { const hole = neckHole((T === 'camisa' || T === 'polo' ? 5.8 : dress ? 8.2 : 6.1) * k, dress ? 3.5 * k : 0), g = d; d = (x, y, z) => smax(g(x, y, z), -hole(x, y, z), 0.8); if (T === 'camisa' || T === 'polo') collar = (x, y, z) => { const v = g(x, y, z); if (v > 6 || v < -5) return Math.abs(v) + 0.5; const e = hole(x, y, z), X = Math.abs(lx(fc, x, y, z)), Z = lz(fc, x, y, z), tip = Z > 0 ? 1.5 + Math.min(1.8, X * 0.3) : 1.6; return Math.max(Math.abs(v - 0.75 + Math.max(0, e) * 0.22) - 0.42, Math.abs(e - tip * 0.75) - tip, Z > 0 ? 0.35 + Math.max(0, e) * 0.35 - X : -1); }; else { const w = T === 'jersey' ? 1.5 : dress ? 0.5 : 1; edge = (x, y, z) => { const v = g(x, y, z); return v > 4 || v < -4 ? Math.abs(v) + 0.5 : Math.max(Math.abs(v - 0.1) - 0.36, Math.abs(hole(x, y, z) - w * 0.6) - w); }; } }
    add('top', d, bb(17, 'neck', 'hips', ...(sleeve > 1 ? armPts : armPts.slice(0, 4))), 0.9);
    const ring = (r: number, tube: number, y: number, tilt: number, open: number, z = 0): Sdf => { const m = rig.chest.clone().multiply(new THREE.Matrix4().makeRotationX(tilt).setPosition(0, y * k, z)), f = inv(m); return (X, Y, Z) => { const x = lx(f, X, Y, Z), y0 = ly(f, X, Y, Z), z0 = lz(f, X, Y, Z), q0 = Math.hypot(x, z0 * 1.06) - r, d = Math.hypot(q0, y0 / open) - tube; return d * (open > 1 ? 1 / Math.sqrt(open) : 1); }; };
    if (edge) add('top_borde', edge, bb(15, 'neck'), 0.45, 2);
    if (collar) add('top_borde', collar, bb(16, 'neck'), 0.42, 2.2);
    if (T === 'sudadera') add('top', wrinkle(U(4, ring(9.6 * k, 2.6, -0.5, 0.5, 1.5, -1.6), cone(new V(0, -1, -10).applyMatrix4(rig.chest), new V(0, -8, -12).applyMatrix4(rig.chest), 5, 3)), 0.5, 1), bb(19, 'neck'), 0.8, 1.7);
    if (T === 'camisa' || T === 'polo') add('boton', buttons(rig, d, T === 'polo' ? 3 : 7, k), bb(16, 'neck', 'hips'), 0.34, 1.9);
  }

  /* ── Prenda exterior ── */
  const O = look.outer.type;
  if (O !== 'ninguno') {
    const o = O === 'abrigo' ? 3.1 : O === 'chaleco' ? loose + 0.9 : loose + 0.7 + (T === 'sudadera' ? 1.2 : 0), hemY = O === 'abrigo' ? -42 * k : O === 'cazadora' ? -2 * k : O === 'chaleco' ? 2 * k : -13 * k;
    const vols: Sdf[] = [torso(o), trap(O === 'chaleco' ? loose * 0.7 + 0.8 : o * 0.72)]; if (O !== 'chaleco') vols.push(...armsOf(o, o * 0.75, 2));
    if (O === 'abrigo') vols.push(cone(P('hipL'), P('hipL').clone().lerp(P('knL'), 1.05), 11 * k * b, 11.5 * k), cone(P('hipR'), P('hipR').clone().lerp(P('knR'), 1.05), 11 * k * b, 11.5 * k));
    const vol = wrinkle(U(5, ...vols), O === 'cazadora' ? 0.55 : 0.28, 0.4), hole = neckHole((O === 'chaleco' ? 8 : 7.4) * k, 1.5 * k), midY = O === 'cazadora' ? 40 : O === 'abrigo' ? 24 : 21;
    const d: Sdf = (x, y, z) => { let v = vol(x, y, z); if (v > 8) return v; const cxl = lx(fc, x, y, z), cyl = ly(fc, x, y, z), czl = lz(fc, x, y, z), depth = Math.max(0, -cyl / k); // apertura en V
      const op = O === 'cazadora' ? 3.6 + depth * 0.045 : depth < midY ? 6.6 * (1 - depth / midY) + 0.12 : O === 'abrigo' ? 0.2 + (depth - midY) * 0.1 : 0.15 + Math.max(0, depth - midY) * 0.22; if (czl > -1) v = smax(v, op * k - Math.abs(cxl), 0.5); v = smax(v, -hole(x, y, z), 0.7); return Math.max(v, hemY - ly(fp, x, y, z)); };
    add('outer', d, bb(21, 'neck', 'hips', ...(O === 'chaleco' ? ['shL', 'shR'] : armPts), ...(O === 'abrigo' ? ['knL', 'knR'] : [])), 0.95, 1.6);
    if (O !== 'chaleco') { // solapas
      const lap: Sdf = (x, y, z) => { const v = vol(x, y, z); if (v > 5 || v < -4) return Math.abs(v) + 1; const X = Math.abs(lx(fc, x, y, z)) / k, Y = -ly(fc, x, y, z) / k, Z = lz(fc, x, y, z); if (Z < -3.5) return 3; const op = O === 'cazadora' ? 3.6 + Y * 0.045 : 6.6 * (1 - Math.max(0, Y) / midY) + 0.12, wide = O === 'cazadora' ? 4.4 : 5.2, end = O === 'cazadora' ? 13 : midY - 1, wd = wide * Math.min(1, Math.max(0, (end - Y) / 7)) * (Math.abs(Y - 7.4) < 0.9 && X > op + 2.8 ? 0.6 : 1); return Math.max(Math.abs(v - 0.35) - 0.42, op - 0.35 - X, X - op - wd, -Y - 4.5); };
      add('outer_borde', lap, bb(17, 'neck').expandByPoint(new V(0, -midY * k, 14).applyMatrix4(rig.chest)), 0.5, 2.2);
    }
  }
  /* ── Calzado ── */
  for (const S of ['L', 'R'] as const) { const [up, sole] = shoe(rig, S, look.shoes.type, k), c = new V(0, 6, 5).applyMatrix4(rig.foot[S]), bx = new THREE.Box3().setFromCenterAndSize(c, new V(40, 46, 40)); add('shoes', up, bx, 0.62, 1.8); add('suela', sole, bx, 0.62, 1.8); }
  return { parts, bottomY: 0 };
}

function buttons(rig: Rig, d: Sdf, n: number, k: number): Sdf {
  const cs: V3[] = [], a = new V(0, -7 * k, 0).applyMatrix4(rig.chest), b = new V(0, 14 * k, 0).applyMatrix4(rig.pelvis);
  for (let i = 0; i < n; i++) { const o = a.clone().lerp(b, (i + 0.2) / 7), f = new V(0, 0, 1).transformDirection(rig.chest).lerp(new V(0, 0, 1).transformDirection(rig.pelvis), i / 7).normalize(); let t = 26; for (let s = 0; s < 40; s++) { const v = d(o.x + f.x * t, o.y + f.y * t, o.z + f.z * t); if (v < 0.03) break; t -= Math.max(0.05, v * 0.7); if (t < 0) break; } if (t > 0) cs.push([o.x + f.x * t, o.y + f.y * t, o.z + f.z * t]); }
  return (x, y, z) => { let m = 1e3; for (const c of cs) { const v = Math.hypot(x - c[0], y - c[1], z - c[2]) - 0.52; if (v < m) m = v; } return m; };
}

function hand(rig: Rig, S: Side, k: number): Sdf {
  const M = rig.hand[S], sg = S === 'L' ? 1 : -1, s = k * 0.95, c = rig.curl[S], L = (x: number, y: number, z: number) => new V(x * s, y * s, z * s).applyMatrix4(M), fs: Sdf[] = [], f = inv(M);
  // Palma: caja redondeada, la palma mira a +Z local
  const palm: Sdf = (X, Y, Z) => { const x = Math.abs(lx(f, X, Y, Z)) - 2.7 * s, y = Math.abs(ly(f, X, Y, Z) + 5 * s) - 3.3 * s, z = Math.abs(lz(f, X, Y, Z)) - 0.45 * s; return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - 0.95 * s; };
  const thumbSide = sg; // el pulgar mira al frente con el brazo colgando
  [[-2.75, 6.9, 0.78], [-0.95, 7.7, 0.82], [0.9, 7.2, 0.78], [2.6, 5.7, 0.68]].forEach(([x0, len, r], i) => { const x = x0! * -thumbSide, a1 = c * (0.75 + i * 0.12), a2 = a1 + c * (1.1 + i * 0.1), a3 = a2 + c * 0.7, y0 = -8.2, l = len!; let py = y0, pz = 0.1; const sp = x * 0.05; const nodes = [L(x, py, pz)]; for (const [a, q] of [[a1, 0.45], [a2, 0.31], [a3, 0.24]] as [number, number][]) { py -= Math.cos(a) * l * q; pz += Math.sin(a) * l * q; nodes.push(L(x + sp * (nodes.length), py, pz)); } for (let j = 0; j < 3; j++) fs.push(cone(nodes[j]!, nodes[j + 1]!, r! * s * (1 - j * 0.08), r! * s * (0.92 - j * 0.08))); });
  const tx = 2.6 * -thumbSide * -1; const t0 = L(tx, -2.4, 0.4), t1 = L(tx * 1.62, -5.2, 1.4), t2 = L(tx * 1.6, -8.2, 1.9 + c), t3 = L(tx * 1.42, -10, 2.2 + c * 1.6);
  const thumb = U(0.7, cone(t0, t1, 1.35 * s, 1.05 * s), cone(t1, t2, 1.02 * s, 0.86 * s), cone(t2, t3, 0.86 * s, 0.7 * s));
  const wrist = cone(rig.pts['wr' + S]!.clone().lerp(rig.pts['el' + S]!, 0.12), L(0, -2.4, 0), 2.5 * s, 2.3 * s);
  return (x, y, z) => { let fi = 1e3; for (const q of fs) { const v = q(x, y, z); if (v < fi) fi = v; } return smin(smin(smin(palm(x, y, z), fi, 0.7), thumb(x, y, z), 1.1), wrist(x, y, z), 2.4); };
}

function shoe(rig: Rig, S: Side, type: string, k: number): [Sdf, Sdf] {
  const M = rig.foot[S], sg = S === 'L' ? 1 : -1, f = inv(M), L = (x: number, y: number, z: number) => new V(x * sg * k, y * k, z * k).applyMatrix4(M), an = rig.pts['an' + S]!, kn = rig.pts['kn' + S]!, heel = type === 'tacon';
  const ty = heel ? -4.6 : 0, toe = L(-0.4, 2.7 + ty, 15.5), ball = L(0, 3.1 + ty, 10), mid = L(0, 4.6 + ty * 0.35, 3.5), hl = L(0, 4.2, -4.2), slim = heel ? 0.78 : type === 'zapatos' ? 0.92 : 1.06;
  const upper = U(3, cone(hl, mid, 3.5 * k * slim, 3.8 * k * slim), cone(mid, ball, 3.7 * k * slim, 3.7 * k * slim), cone(ball, toe, 3.7 * k * slim, (heel || type === 'zapatos' ? 2 : 2.7) * k * slim), cone(L(0, 5, -2.6), an, 3.9 * k * slim, 4 * k * slim), ...(type === 'botas' ? [cone(an, an.clone().lerp(kn, 0.34), 4.5 * k, 5 * k)] : []));
  const top = type === 'botas' ? 99 : heel ? 6.2 : type === 'zapatos' ? 7.4 : 9.2, up: Sdf = (x, y, z) => { let d = upper(x, y, z); const Y = ly(f, x, y, z) / k, Zz = lz(f, x, y, z) / k; if (type !== 'botas') d = smax(d, (Y - top - (heel ? Math.max(0, -Zz) * 0.5 : 0)) * k, 0.5); return Math.max(d, (heel ? -5 + smoothstep(9, -1, Zz) * 4.8 : 0.9) * k - Y * k); };
  const h = heel ? 0.5 : type === 'zapatillas' ? 2.5 : type === 'botas' ? 2.6 : 1.5, sole: Sdf = (x, y, z) => { const X = lx(f, x, y, z) / k, Y = ly(f, x, y, z) / k, Z = lz(f, x, y, z) / k; const zc = Math.max(-5.2, Math.min(13.4, Z)), w = (heel ? 2.7 : 3.7) + 0.9 * Math.sin(Math.max(0, (Z + 3) / 17) * 2.6) * (heel ? 0.8 : 1), dx = Math.hypot(Math.max(Math.abs(X) - w + 3, 0), Math.max(Math.abs(Z - zc), 0) * 0.9) - 3, base = heel ? -5.5 + smoothstep(9, -1, Z) * 5.2 : 0; let d = Math.max(dx, Math.abs(Y - base - h / 2) - h / 2); if (heel) { const st = Math.max(Math.hypot(X, Z + 4.6) - (0.75 + Math.max(0, Y + 5.5) * 0.14), Math.abs(Y + 2.6) - 2.9); d = Math.min(d, st); } else if (type === 'zapatos' && Z < -0.5) d = Math.min(d, Math.max(dx + 0.3, Math.abs(Y - 1) - 1)); return d * k * 0.8; };
  return [up, sole];
}
const smoothstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
