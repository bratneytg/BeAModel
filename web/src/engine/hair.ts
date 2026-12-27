/** Pelo por mechones: miles de cintas finas que nacen en el cuero cabelludo y caen con gravedad. */
import * as THREE from 'three';
import type { Look } from '@beamodel/shared';
import { scalpMask, beardMask, type HeadMesh } from './head.ts';
import { rng, noise } from './rand.ts';

type Root = { p: THREE.Vector3; n: THREE.Vector3 };
type Strand = { len: number; dir: THREE.Vector3; gravity: number; stiff: number; curl: number; freq: number; lift: number; width: number; target?: THREE.Vector3; pull?: number; hug?: number };

function sample(head: HeadMesh, count: number, mask: (p: THREE.Vector3) => number, rand: () => number): Root[] {
  const { pos, nor, tris } = head.shell, cum: number[] = []; let total = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), q = new THREE.Vector3();
  const V = (o: THREE.Vector3, i: number, a = pos) => o.set(a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!);
  for (let t = 0; t < tris.length; t += 3) { V(A, tris[t]!); V(B, tris[t + 1]!); V(C, tris[t + 2]!); const m = mask(q.copy(A).add(B).add(C).divideScalar(3)); const area = m > 0.02 ? B.clone().sub(A).cross(C.clone().sub(A)).length() : 0; total += area; cum.push(total); }
  const out: Root[] = []; let guard = 0;
  while (out.length < count && guard++ < count * 6 && total > 0) {
    const r = rand() * total; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m]! < r) lo = m + 1; else hi = m; }
    const t = lo * 3; let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v;
    const p = new THREE.Vector3().addScaledVector(V(A, tris[t]!), w).addScaledVector(V(B, tris[t + 1]!), u).addScaledVector(V(C, tris[t + 2]!), v);
    if (rand() > mask(p)) continue;
    const n = new THREE.Vector3().addScaledVector(V(A, tris[t]!, nor), w).addScaledVector(V(B, tris[t + 1]!, nor), u).addScaledVector(V(C, tris[t + 2]!, nor), v).normalize();
    out.push({ p, n });
  }
  return out;
}

const LONG = new Set(['media', 'largo', 'ondulado', 'flequillo', 'bob', 'rizado']);
export const isLongHair = (s: string) => LONG.has(s);

export function buildHair(head: HeadMesh, look: Look, detail: number, hat: boolean): THREE.BufferGeometry | null {
  const style = look.hair.style, L = look.hair.length, Vm = look.hair.volume, rand = rng(1234 + style.length * 97), front = head.face[31]! - 0.75;
  const mask = (p: THREE.Vector3) => scalpMask(p.x, p.y, p.z, front);
  const count = Math.round((style === 'rapado' ? 9000 : style === 'afro' ? 9500 : LONG.has(style) ? 7500 : 9000) * detail);
  const roots = sample(head, count, mask, rand), strands: [Root, Strand][] = [], v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const top = head.center.y + head.radii.y, partX = 2.6;
  const tail = v(0, 7.2, -10.8), bun = v(0, 9.2, -9.4);
  for (const r of roots) {
    const { p, n } = r, j = rand(), up = THREE.MathUtils.clamp((p.y - 2) / (top - 2), 0, 1), isFront = p.z > 3 && p.y > 5, sx = Math.sign(p.x) || 1;
    let s: Strand = { len: 4, dir: n.clone(), gravity: 0.2, stiff: 0.7, curl: 0, freq: 0, lift: 0.25 + Vm * 0.8, width: 0.16 };
    const jitter = v(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.25);
    switch (style) {
      case 'rapado': s = { ...s, len: 0.35 + L * 0.5, dir: n.clone().add(v(0, -0.2, 0.3)), gravity: 0, stiff: 1, lift: 0.02, width: 0.09 }; break;
      case 'corto': s = { ...s, len: (1.6 + up * 2.6) * (0.6 + L), dir: v(0.75, 0.3, isFront ? 0.75 : 0.35).addScaledVector(n, 0.4 + Vm * 0.6), gravity: 0.24, stiff: 0.55, hug: 0.4, lift: 0.7 + Vm }; if (!isFront && up < 0.35) s.dir = v(p.x * 0.05, -1, -0.25).addScaledVector(n, 0.2); break;
      case 'degradado': s = up < 0.45 ? { ...s, len: 0.35 + up * 1.4, dir: v(0, -1, -0.2).addScaledVector(n, 0.5), gravity: 0, lift: 0.02, width: 0.1 } : { ...s, len: (2.6 + up * 2.2) * (0.6 + L), dir: v(0.45, 0.5, 0.35).addScaledVector(n, 0.8 + Vm), gravity: 0.1, stiff: 0.7, hug: 0.25, lift: 0.9 + Vm }; break;
      case 'texturizado': { const a = noise(p.x * 0.45, p.y * 0.45, p.z * 0.45) * 2.4; s = up < 0.35 ? { ...s, len: 1 + up * 3, dir: v(0, -1, -0.3).addScaledVector(n, 0.3), gravity: 0, lift: 0.05 } : { ...s, len: (2.4 + 1.6 * j) * (0.6 + L), dir: v(Math.sin(a), 0.3, Math.cos(a)).addScaledVector(n, 0.8 + Vm), gravity: 0.12, stiff: 0.8, hug: 0.4, curl: 0.12, freq: 1.1 }; break; }
      case 'tupe': s = up < 0.4 ? { ...s, len: 0.7 + up * 2.6, dir: v(0, -0.6, -0.8).addScaledVector(n, 0.2), gravity: 0, lift: 0.05 } : { ...s, len: (4 + (isFront ? 3 : 0)) * (0.55 + L), dir: v(p.x * 0.03, isFront ? 1.2 + Vm : 0.3, isFront ? 0.5 : -0.7).addScaledVector(n, 0.4), gravity: 0.02, stiff: 0.4, target: v(p.x * 0.8, top + 1.5 + Vm * 2, -6), pull: 0.24, lift: 0.4 }; break;
      case 'raya': { const side = p.x > partX ? 1 : -1; s = up < 0.35 ? { ...s, len: 1.4 + up * 4, dir: v(0, -1, -0.3).addScaledVector(n, 0.15), gravity: 0.1, lift: 0.08 } : { ...s, len: (4.5 + (side < 0 ? 2.5 : 0)) * (0.55 + L * 0.9), dir: v(side * 1.1, 0.25, -0.15 + (isFront ? 0.25 : 0)).addScaledVector(n, 0.3 + Vm * 0.6), gravity: 0.28, stiff: 0.5, hug: 0.42, lift: 0.7 + Vm * 1.2 }; break; }
      case 'bob': case 'media': case 'largo': case 'ondulado': case 'flequillo': {
        const longLen = style === 'bob' ? 15 + L * 5 : style === 'media' ? 22 + L * 9 : 32 + L * 26, fringe = style === 'flequillo' && Math.abs(p.x) < 5 && p.z > 2 && p.y > 6;
        const part = style === 'flequillo' ? 0 : style === 'ondulado' ? 1.5 : 0.4, side = p.x > part ? 1 : -1;
        s = { ...s, len: longLen * (0.9 + j * 0.14) * (0.72 + 0.28 * up), dir: v(side * (0.9 + (isFront ? 0.5 : 0)) * THREE.MathUtils.smoothstep(p.z, -5, 1), 0.1, p.z > 2 ? -0.55 : -0.3).addScaledVector(n, 0.35 + Vm * 0.6), gravity: 0.6, stiff: 0.32, hug: 0.4, lift: 0.7 + Vm * 1.6, curl: style === 'ondulado' ? 0.55 : 0.05, freq: style === 'ondulado' ? 0.42 : 0.2, width: 0.2 };
        if (fringe) s = { ...s, len: Math.max(3, p.z < 5 ? 9.5 - p.z * 0.75 : 5.8) + j * 0.7, dir: v(p.x * 0.04, 0.1, 1).addScaledVector(n, 0.25), gravity: 0.6, stiff: 0.3, hug: 0.85, curl: 0.02, lift: 0.4 };
        break;
      }
      case 'rizado': s = { ...s, len: (10 + L * 18) * (0.8 + 0.3 * j) * (0.6 + 0.4 * up), dir: v(p.x * 0.12, 0, isFront ? -0.1 : -0.3).addScaledVector(n, 0.5 + Vm * 0.6), gravity: 0.62, stiff: 0.2, hug: 0.12, lift: 0.8 + Vm * 2.4, curl: 0.95, freq: 1.0 + j * 0.25, width: 0.2 }; break;
      case 'afro': s = { ...s, len: (2.6 + L * 6) * (0.85 + j * 0.2), dir: n.clone().add(v(0, 0.25, 0)), gravity: 0.02, stiff: 0.92, lift: 0.2, curl: 0.5, freq: 2.4, width: 0.22 }; break;
      case 'coleta': case 'mono': { const t = style === 'coleta' ? tail : bun; s = { ...s, len: p.distanceTo(t) * 1.16 + 0.5, dir: t.clone().sub(p).normalize().addScaledVector(n, 0.3 + Vm * 0.3), gravity: 0, stiff: 0.3, target: t.clone().addScaledVector(jitter, 3), pull: 0.55, lift: 0.18 + Vm * 0.35 }; break; }
    }
    if (hat && p.y > 5) { s.lift = Math.min(s.lift, 0.1); s.dir.addScaledVector(n, -0.5).add(v(0, -0.6, -0.2)); if (!LONG.has(style)) s.len = Math.min(s.len, 1.6); }
    s.dir.add(jitter.multiplyScalar(LONG.has(style) ? 0.35 : 0.8)).normalize(); strands.push([r, s]);
  }
  // Cola y moño: segundo grupo de mechones desde el punto de recogida
  if (style === 'coleta') for (let i = 0; i < 1500 * detail; i++) { const a = rand() * 6.28, q = Math.sqrt(rand()) * 1.1; strands.push([{ p: tail.clone().add(v(Math.cos(a) * q, Math.sin(a) * q, 0)), n: v(Math.cos(a) * 0.5, 0.3, -1).normalize() }, { len: 20 + L * 24 + rand() * 3, dir: v(Math.cos(a) * 0.35, 0.55 + Math.sin(a) * 0.25, -1).normalize(), gravity: 0.32, stiff: 0.4, curl: 0.18, freq: 0.3, lift: 0.3, width: 0.2 }]); }
  if (style === 'mono') for (let i = 0; i < 1500 * detail; i++) { const a = rand() * 6.28, b = Math.acos(rand() * 2 - 1), R = 2.6 + Vm * 1.6, d = v(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)); strands.push([{ p: bun.clone().add(v(0, 1.2, -1.2)).addScaledVector(d, R * (0.86 + rand() * 0.14)), n: d.clone() }, { len: 5, dir: d.clone().cross(v(0.3, 1, 0.2)).normalize(), gravity: 0, stiff: 0.2, curl: 0, freq: 0, lift: 0.1, width: 0.2, target: bun.clone().add(v(0, 1.2, -1.2)), pull: 0.3 }]); }
  return ribbons(strands, look, head, detail);
}

export function buildBeard(head: HeadMesh, look: Look, detail: number): THREE.BufferGeometry | null {
  if (look.beard.style === 'ninguna' || look.beard.style === 'tres_dias') return null;
  // Raíces sobre la cara y la mandíbula
  const rand = rng(77), g = head.geometry, pos = g.getAttribute('position').array as Float32Array, nor = g.getAttribute('normal').array as Float32Array, tris = Array.from(g.getIndex()!.array);
  const roots = sample({ ...head, shell: { pos, nor, tris } }, Math.round(5200 * detail), (p) => { const m = beardMask(p.x, p.y, p.z, head.face, look.beard.style); const inLip = Math.abs(p.x) < 2.5 && Math.abs(p.y - head.face[13 * 3 + 1]!) < 0.75 && p.z > 5; return inLip ? 0 : m; }, rand);
  const look2 = { ...look, hair: { ...look.hair, color: look.beard.color, highlights: null } };
  return ribbons(roots.map((r) => [r, { len: 0.9 + rand() * 0.7, dir: new THREE.Vector3(r.p.x * 0.05, -1, 0.15).addScaledVector(r.n, 0.55).normalize(), gravity: 0.1, stiff: 0.8, curl: 0.1, freq: 2, lift: 0, width: 0.11 }]), look2, head, detail, true);
}

function ribbons(strands: [Root, Strand][], look: Look, head: HeadMesh, detail: number, beard = false): THREE.BufferGeometry {
  const seg = beard ? 3 : 0, rand = rng(5), P: number[] = [], M: number[] = [], C: number[] = [], I: number[] = [];
  const base = new THREE.Color(look.hair.color), hi = look.hair.highlights ? new THREE.Color(look.hair.highlights) : null, c = head.center, R = head.radii, wide = 1 / Math.sqrt(Math.max(0.3, detail));
  const p = new THREE.Vector3(), d = new THREE.Vector3(), nx = new THREE.Vector3(), side = new THREE.Vector3(), q = new THREE.Vector3(), out = new THREE.Vector3(), tmp = new THREE.Vector3();
  const neckY = -13.5, chest = new THREE.Vector3(0, -31, -1.5), chestR = new THREE.Vector3(20.5, 18.5, 12.5);
  for (const [r, s] of strands) {
    const n = seg || Math.max(4, Math.min(16, Math.round(s.len / (s.curl > 0.4 ? 1.2 : 2.4)) + 3)), step = s.len / n, phase = rand() * 6.28, layer = rand(), tint = 0.72 + rand() * 0.5, isHi = hi && rand() < 0.3;
    p.copy(r.p).addScaledVector(r.n, -0.05); d.copy(s.dir); const start = P.length / 3;
    const col = (isHi ? hi : base).clone().multiplyScalar(tint);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      out.set((p.x - c.x) / (R.x * R.x), (p.y - c.y) / (R.y * R.y), (p.z - c.z) / (R.z * R.z)).normalize(); if (p.y < neckY + 6) out.set(p.x * 0.05, 0, p.z * 0.08 + (p.z >= 0 ? 0.5 : -0.5)).normalize();
      nx.copy(out); side.copy(d).cross(nx).normalize(); if (side.lengthSq() < 0.1) side.set(1, 0, 0);
      const w = s.width * wide * (beard ? 1 - t * 0.7 : t > 0.65 ? 1 - ((t - 0.65) / 0.35) * 0.85 : 1), a = phase + k * step * s.freq * 2.2;
      q.copy(p); if (s.curl) q.addScaledVector(side, Math.cos(a) * s.curl * Math.min(1, t * 3)).addScaledVector(nx, Math.sin(a) * s.curl * Math.min(1, t * 3));
      const shade = 0.62 + 0.38 * Math.min(1, t * 2.2 + 0.25 * layer);
      for (const e of [-1, 1]) { P.push(q.x + side.x * w * e, q.y + side.y * w * e, q.z + side.z * w * e); tmp.copy(nx).addScaledVector(side, e * 0.75).addScaledVector(d, 0.15).normalize(); M.push(tmp.x, tmp.y, tmp.z); C.push(col.r * shade, col.g * shade, col.b * shade); }
      if (k < n) { const o = start + k * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      if (s.target) { tmp.copy(s.target).sub(p).normalize(); d.lerp(tmp, s.pull!).normalize(); }
      d.y -= s.gravity * (1 - s.stiff * 0.5) * Math.min(1, step / 2) * 1.1; d.normalize(); p.addScaledVector(d, step);
      if (!beard) { // no atraviesa la cabeza
        const L = 1 + (s.lift * (0.35 + 0.65 * layer)) / 9; q.set((p.x - c.x) / R.x, (p.y - c.y) / R.y, (p.z - c.z) / R.z); const m = q.length();
        if (s.hug && m > L && p.y > -3) { const f = 1 + (L / m - 1) * s.hug; p.set(c.x + q.x * f * R.x, c.y + q.y * f * R.y, c.z + q.z * f * R.z); }
        if (m < L && p.y > -7) { p.set(c.x + (q.x / m) * R.x * L, c.y + (q.y / m) * R.y * L, c.z + (q.z / m) * R.z * L); }
        // despeja la cara en melenas
        if (p.y < 5 && p.y > -10 && p.z > 1.5 && LONG.has(look.hair.style) && s.len > 10.5) { const need = (7 + layer * 0.9 + s.lift * 0.2 - Math.max(0, -p.y - 4) * 0.28) * THREE.MathUtils.smoothstep(5.6 - p.y, 0, 4.5); if (Math.abs(p.x) < need) p.x = Math.sign(p.x || d.x || 1) * need; if (p.z > 5.5) p.z = 5.5; }
        // cuello y hombros
        if (p.y < neckY + 8) { const rr = Math.hypot(p.x, p.z + 2); if (rr < 6.6 + layer) { const f = (6.6 + layer) / (rr || 1); p.x *= f; p.z = (p.z + 2) * f - 2; } q.set((p.x - chest.x) / chestR.x, (p.y - chest.y) / chestR.y, (p.z - chest.z) / chestR.z); const mm = q.length(), LL = 1 + 0.05 + layer * 0.06; if (mm < LL) { const zs = Math.sqrt(Math.max(0, LL * LL - q.x * q.x - q.y * q.y)); p.z = chest.z + (r.p.z > -3.5 && Math.abs(r.p.x) > 2 ? 1 : -1) * zs * chestR.z; } }
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}
