/** Esqueleto, proporciones y poses. Unidades: cm. La persona mira a +Z y su izquierda es +X. */
import * as THREE from 'three';
import type { Look } from '@beamodel/shared';
import { rng } from './rand.ts';

export type Side = 'L' | 'R';
type V = [number, number, number];
type Space = 'chest' | 'pelvis' | 'head' | 'world';
type Hand = { s: Space; p: V; pole: V; dir?: V; palm?: V; curl?: number };
type Foot = { p: V; yaw?: number; pitch?: number; pole?: V };
type Pose = { hip?: V; pelvis?: V; chest?: V; head?: V; hands: { L: Hand; R: Hand }; feet: { L: Foot; R: Foot }; stool?: boolean };

export type Rig = {
  H: number; scale: number; build: number;
  pelvis: THREE.Matrix4; chest: THREE.Matrix4; head: THREE.Matrix4;
  pts: Record<string, THREE.Vector3>; hand: Record<Side, THREE.Matrix4>; foot: Record<Side, THREE.Matrix4>; curl: Record<Side, number>;
  dims: { shoulder: number; hip: number; thigh: number; shin: number; upper: number; fore: number; neck: number; torso: number }; stool: boolean;
};
const mirror = (h: Hand): Hand => ({ ...h, p: [-h.p[0], h.p[1], h.p[2]], pole: [-h.pole[0], h.pole[1], h.pole[2]], dir: h.dir && [-h.dir[0], h.dir[1], h.dir[2]], palm: h.palm && [-h.palm[0], h.palm[1], h.palm[2]] });
const relaxed: Hand = { s: 'pelvis', p: [23, -14, 3], pole: [0.4, 0, -1], curl: 0.35 };
const hipHand: Hand = { s: 'pelvis', p: [18, 9, 3], pole: [1, 0, -0.55], dir: [-0.55, -0.5, 0.65], palm: [-1, 0, 0], curl: 0.35 };
const pocket: Hand = { s: 'pelvis', p: [17.5, -6, 6], pole: [0.8, 0, -1], dir: [-0.12, -1, 0.05], curl: 0.5 };
const F = (x: number, z: number, yaw = 0, pitch = 0): Foot => ({ p: [x, 0, z], yaw, pitch });
const both = (h: Hand) => ({ L: h, R: mirror(h) });

/** Medidas para una persona de 172 cm; luego se escala. */
export const POSE: Record<string, Pose> = {
  natural: { chest: [0, 3, 0], head: [2, -4, 1], hands: both(relaxed), feet: { L: F(11, 2, 14), R: F(-11, -2, -14) } },
  manos_cadera: { chest: [-3, 4, 0], head: [-2, -6, 2], hands: both(hipHand), feet: { L: F(16, 2, 18), R: F(-14, -2, -18) } },
  brazos_cruzados: { chest: [2, 0, 0], head: [2, 4, 2], hands: { L: { s: 'chest', p: [-12, -15, 17.5], pole: [1, -1.1, 0.25], dir: [-1, 0.25, -0.2], palm: [0, -0.2, -1], curl: 0.3 }, R: { s: 'chest', p: [12, -20, 16.5], pole: [-1, -1.1, 0.25], dir: [1, 0.12, -0.25], palm: [0, -0.2, -1], curl: 0.3 } }, feet: { L: F(12, 3, 16), R: F(-12, -3, -16) } },
  mano_barbilla: { chest: [4, -5, 0], head: [5, 6, 4], hands: { L: { s: 'chest', p: [-8, -19, 17], pole: [1, -1, 0.1], dir: [-1, 0.1, -0.15], palm: [0, -0.2, -1], curl: 0.35 }, R: { s: 'head', p: [-2.2, -15.5, 9.5], pole: [-0.7, -1, 0.35], dir: [0.12, 1, 0.1], palm: [0.1, 0, -1], curl: 0.75 } }, feet: { L: F(12, 2, 14), R: F(-11, -2, -12) } },
  apoyada: { hip: [0, -3, -5], pelvis: [-5, 8, 0], chest: [-7, 2, 2], head: [7, -8, 3], hands: { L: pocket, R: mirror(relaxed) }, feet: { L: F(12, 24, 16), R: F(-10, 5, -10) } },
  caminando: { hip: [0, -2.5, 0], pelvis: [0, -7, 1], chest: [3, 15, -1], head: [-2, -9, 0], hands: { L: { s: 'pelvis', p: [22, -9, -17], pole: [0.4, 0, -1], curl: 0.4 }, R: { s: 'pelvis', p: [-21, -3, 24], pole: [-0.4, -0.3, -1], curl: 0.45 } }, feet: { L: { p: [6, 0, 31], yaw: 4, pitch: 14 }, R: { p: [-6, 6, -32], yaw: -5, pitch: -34 } } },
  sentada: { hip: [0, -78, -6], pelvis: [-10, 6, 0], chest: [10, 4, 0], head: [2, -8, 3], hands: { L: { s: 'world', p: [20, 45, 34], pole: [1, 0.2, -0.3], dir: [-0.6, -0.35, 0.7], curl: 0.4 }, R: { s: 'world', p: [-29, 4, -24], pole: [-0.6, 0.2, -1], dir: [-0.5, -0.3, -0.8], palm: [0, -1, 0], curl: 0.05 } }, feet: { L: { p: [15, 0, 41], yaw: 10, pole: [0.25, 1, 0.3] }, R: { p: [-16, 0, 64], yaw: -24, pitch: 8, pole: [-0.9, 0.6, 0.4] } } },
  taburete: { hip: [0, -29, -4], pelvis: [-3, 6, 0], chest: [8, 2, 0], head: [-2, -6, 3], stool: true, hands: { L: { s: 'world', p: [15, 68, 33], pole: [1, 0.1, -0.5], dir: [-0.35, -0.4, 0.9], palm: [0, -1, -0.2], curl: 0.25 }, R: { s: 'world', p: [-13, 69, 31], pole: [-1, 0.1, -0.5], dir: [0.45, -0.4, 0.9], palm: [0, -1, -0.2], curl: 0.25 } }, feet: { L: { p: [17, 0, 33], yaw: 14, pole: [0.2, 0.3, 1] }, R: { p: [-15, 14, 14], yaw: -14, pitch: -12, pole: [-0.2, 0.3, 1] } } },
  perfil: { pelvis: [0, 78, 0], chest: [0, 4, 0], head: [-3, -10, 0], hands: { L: relaxed, R: mirror(relaxed) }, feet: { L: F(4, -9, 80), R: F(2, 11, 74) } },
  espalda: { pelvis: [0, 150, 0], chest: [-3, 12, 0], head: [4, 58, 4], hands: both(relaxed), feet: { L: F(-11, -2, 162), R: F(11, 3, 140) } },
  brazos_arriba: { chest: [-7, 0, 4], head: [-7, 5, -4], hands: { L: { s: 'head', p: [9, 27, -2], pole: [1, 0.1, 0.25], dir: [-0.75, 0.5, -0.1], palm: [0, -1, 0], curl: 0.2 }, R: { s: 'head', p: [-15, 40, 1], pole: [-1, 0, 0.3], dir: [0.4, 1, 0.1], palm: [1, 0, 0], curl: 0.15 } }, feet: { L: F(14, 2, 14), R: F(-10, -3, -8) } },
  mano_pelo: { chest: [-4, 6, -4], head: [-3, -8, -9], hands: { L: { s: 'head', p: [10.5, 3.5, -4], pole: [1, 0.2, 0.4], dir: [-0.5, 0.75, -0.6], palm: [-1, -0.2, 0], curl: 0.3 }, R: mirror(relaxed) }, feet: { L: F(13, 1, 18), R: F(-10, -2, -8) } },
  bolsillos: { chest: [3, -4, 0], head: [2, 7, 2], hands: both(pocket), feet: { L: F(12, 3, 16), R: F(-12, -3, -16) } },
  salto: { hip: [0, 38, 0], pelvis: [6, 10, 3], chest: [-8, -6, -4], head: [-5, -5, 3], hands: { L: { s: 'chest', p: [47, 28, 4], pole: [0.4, -1, -0.4], dir: [0.6, 0.8, 0], curl: 0.05 }, R: { s: 'chest', p: [-49, 17, 0], pole: [-0.4, -1, -0.4], dir: [-0.8, 0.5, 0], curl: 0.05 } }, feet: { L: { p: [20, 58, -26], yaw: 14, pitch: -52, pole: [0.4, -0.2, 1] }, R: { p: [-20, 34, 12], yaw: -14, pitch: -22, pole: [-0.3, 0, 1] } } },
  agachada: { hip: [0, -55, -9], pelvis: [14, 0, 0], chest: [20, 5, 0], head: [-27, -4, 3], hands: { L: { s: 'world', p: [7, 41, 43], pole: [1, -0.3, 0.2], dir: [-0.8, -0.25, 0.4], palm: [0, -1, 0], curl: 0.35 }, R: { s: 'world', p: [-6, 39, 45], pole: [-1, -0.3, 0.2], dir: [0.8, -0.25, 0.4], palm: [0, -1, 0], curl: 0.35 } }, feet: { L: { p: [17, 0, 15], yaw: 24, pole: [0.6, 0.3, 1] }, R: { p: [-16, 4, 2], yaw: -22, pitch: -20, pole: [-0.6, 0.2, 1] } } },
  contrapposto: { hip: [4, -1.5, 0], pelvis: [0, 9, 6], chest: [-3, -3, -10], head: [2, -8, 7], hands: { L: hipHand, R: mirror(relaxed) }, feet: { L: F(7, -2, 6), R: F(-18, 9, -28) } },
};
export const FACE_YAW: Record<string, number> = {};

const rad = THREE.MathUtils.degToRad;
const compose = (parent: THREE.Matrix4 | null, p: THREE.Vector3, r: V) => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rad(r[0]), rad(r[1]), rad(r[2]), 'YXZ')).setPosition(p); return parent ? parent.clone().multiply(m) : m; };
const basis = (o: THREE.Vector3, down: THREE.Vector3, front: THREE.Vector3) => { const y = down.clone().normalize().negate(), x = y.clone().cross(front).normalize(); if (x.lengthSq() < 0.01) x.set(1, 0, 0); const z = x.clone().cross(y); return new THREE.Matrix4().makeBasis(x, y, z).setPosition(o); };

function ik(a: THREE.Vector3, t: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const d = t.clone().sub(a); let L = d.length(); const max = (l1 + l2) * 0.997; if (L > max) { d.multiplyScalar(max / L); L = max; } L = Math.max(L, Math.abs(l1 - l2) + 1);
  const dir = d.clone().normalize(), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), q = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return [a.clone().addScaledVector(dir, x).addScaledVector(q, h), a.clone().addScaledVector(dir, L)];
}

export function buildRig(look: Look, poseId: string, seed = 0, vary = 0): Rig {
  const H = look.body.height, k = H / 172, src = POSE[poseId] ?? POSE.natural!, r = rng(seed + 1), j = (a: number) => (r() * 2 - 1) * a * vary;
  const heel = look.shoes.type === 'tacon' ? 5.5 : look.shoes.type === 'botas' ? 1.5 : 0;
  const shoulder = (12.8 + look.body.shoulders * 4 + look.body.build * 1.2) * k, hip = (7.6 + look.body.hips * 2) * k, build = 0.78 + look.body.build * 0.46;
  const dims = { shoulder, hip, thigh: 42.5 * k, shin: 41.5 * k, upper: 28.5 * k, fore: 25 * k, neck: 8 * k, torso: 46 * k };
  const s = (v: V) => new THREE.Vector3(...v).multiplyScalar(k), hipY = 94.2 * k + heel;
  const pr = src.pelvis ?? [0, 0, 0], cr = src.chest ?? [0, 0, 0], hr = src.head ?? [0, 0, 0];
  const pelvis = compose(null, s(src.hip ?? [0, 0, 0]).add(new THREE.Vector3(0, hipY, 0)), [pr[0] + j(2), pr[1] + j(6), pr[2] + j(2)]);
  // El pecho cuelga de la pelvis: origen en la base del cuello, giro repartido por la columna
  const spine = compose(pelvis, new THREE.Vector3(0, 8 * k, 0), [cr[0] * 0.5, cr[1] * 0.5, cr[2] * 0.5]);
  const chest0 = compose(spine, new THREE.Vector3(0, 20 * k, 0), [cr[0] * 0.5 + j(3), cr[1] * 0.5 + j(5), cr[2] * 0.5 + j(3)]);
  const chest = chest0.clone().multiply(new THREE.Matrix4().makeTranslation(0, (dims.torso - 28 * k), 0));
  const headPivot = new THREE.Vector3(0, 5.8 * k, 0.8), headRot = compose(chest, headPivot, [hr[0] + j(5), hr[1] + j(10), hr[2] + j(5)]);
  const head = headRot.clone().multiply(new THREE.Matrix4().makeTranslation(0, 9.6, 2.2));
  const spaces: Record<Space, THREE.Matrix4> = { chest, pelvis, head, world: new THREE.Matrix4() };
  const pts: Record<string, THREE.Vector3> = { neck: new THREE.Vector3(0, 0, 0).applyMatrix4(chest), headBase: new THREE.Vector3(0, -4, -2).applyMatrix4(head), waist: new THREE.Vector3(0, 13 * k, 0).applyMatrix4(pelvis), hips: new THREE.Vector3().applyMatrix4(pelvis) };
  const hand = {} as Record<Side, THREE.Matrix4>, foot = {} as Record<Side, THREE.Matrix4>, curl = {} as Record<Side, number>;
  for (const S of ['L', 'R'] as const) {
    const sg = S === 'L' ? 1 : -1, h = src.hands[S], sp = spaces[h.s];
    const sh = new THREE.Vector3(sg * shoulder, -5.2 * k, -1).applyMatrix4(chest);
    const target = (h.s === 'head' ? new THREE.Vector3(...h.p) : s(h.p)).add(new THREE.Vector3(j(1.5), j(1.5), j(1.5)));
    if (h.s === 'pelvis' && Math.abs(h.p[0]) < 19.9) target.x = sg * Math.max(Math.abs(target.x), (hip + 9.5) * build); // no se mete en la cadera
    if (h.s === 'chest' && Math.abs(h.p[0]) < 15) target.z += (look.outer.type !== 'ninguno' && look.outer.type !== 'chaleco' ? 5 : 2) * k;
    target.applyMatrix4(sp);
    const rot = new THREE.Matrix3().setFromMatrix4(h.s === 'world' ? sp : h.s === 'pelvis' ? pelvis : chest), pole = new THREE.Vector3(...h.pole).applyMatrix3(rot);
    const [el, wr] = ik(sh, target, dims.upper, dims.fore, pole);
    const fd = wr.clone().sub(el).normalize(), dir = h.dir ? new THREE.Vector3(...h.dir).applyMatrix3(new THREE.Matrix3().setFromMatrix4(sp)).normalize() : fd.clone();
    // Palma: por defecto mira hacia el cuerpo
    const palm = (h.palm ? new THREE.Vector3(...h.palm) : new THREE.Vector3(-sg, 0, -0.35)).applyMatrix3(new THREE.Matrix3().setFromMatrix4(sp));
    pts['sh' + S] = sh; pts['el' + S] = el; pts['wr' + S] = wr; hand[S] = basis(wr, dir, palm); curl[S] = h.curl ?? 0.3;
    const f = src.feet[S], hj = new THREE.Vector3(sg * hip, -3 * k, 0).applyMatrix4(pelvis), fy = f.yaw ?? 0, fp = f.pitch ?? 0;
    const sole = s(f.p); sole.y += heel; const footM = compose(null, sole, [-fp, fy, 0]), an = new THREE.Vector3(0, 8 * k, -1).applyMatrix4(footM);
    const pl = f.pole ? new THREE.Vector3(...f.pole) : new THREE.Vector3(Math.sin(rad(fy)) * 0.7, 0, Math.cos(rad(fy))).normalize();
    const [kn, ak] = ik(hj, an, dims.thigh, dims.shin, pl); footM.setPosition(new THREE.Vector3().setFromMatrixPosition(footM).add(ak).sub(an));
    pts['hip' + S] = hj; pts['kn' + S] = kn; pts['an' + S] = ak; foot[S] = footM;
  }
  return { H, scale: k, build, pelvis, chest, head, pts, hand, foot, curl, dims, stool: !!src.stool };
}
