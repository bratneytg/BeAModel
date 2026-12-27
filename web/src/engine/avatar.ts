/** Une cabeza, pelo, cuerpo, ropa y complementos en un solo grupo (en metros). */
import * as THREE from 'three';
import type { AvatarData, Look } from '@beamodel/shared';
import { buildHead, buildEar, mergeSimple, type HeadMesh } from './head.ts';
import { buildHair, buildBeard } from './hair.ts';
import { buildRig, type Rig } from './rig.ts';
import { buildBody } from './body.ts';
import { fabric, skinMaterial, hairMaterial } from './materials.ts';

export type AvatarOpts = { pose: string; expression: string; seed?: number; vary?: number; /** 1 = final, 0.5 = vista rápida */ detail?: number };
export type AvatarObject = THREE.Group & { userData: { rig: Rig; focus: THREE.Vector3; headTop: number } };

const texCache = new Map<string, Promise<THREE.Texture>>();
export function loadTexture(src: string): Promise<THREE.Texture> {
  let t = texCache.get(src);
  if (!t) { t = new THREE.TextureLoader().loadAsync(src).then((x) => { x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; }); texCache.set(src, t); if (texCache.size > 12) texCache.delete(texCache.keys().next().value!); }
  return t;
}
const std = (color: string, o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, ...o });
const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, shadow = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = shadow; g.add(o); return o; };

export async function buildAvatarObject(data: AvatarData, look: Look, o: AvatarOpts): Promise<AvatarObject> {
  const flowing = look.top.type.startsWith('vestido') || look.bottom.type.startsWith('falda');
  // Con falda, las poses de suelo se cambian por taburete: la tela no cae bien en cuclillas
  const q = o.detail ?? 1, rig = buildRig(look, flowing && (o.pose === 'agachada' || o.pose === 'sentada') ? 'taburete' : o.pose, o.seed ?? 0, o.vary ?? 0), group = new THREE.Group() as AvatarObject, cm = new THREE.Group(); cm.scale.setScalar(0.01); group.add(cm);
  const map = await loadTexture(data.texture), skinHex = look.skin ?? data.skin;
  /* Cabeza */
  const headG = new THREE.Group(); headG.applyMatrix4(rig.head); headG.scale.setScalar((rig.scale * 0.5 + 0.5) * 1.05); cm.add(headG);
  const head = buildHead(data, look, o.expression); add(headG, head.geometry, skinMaterial(skinHex, map));
  const skin = skinMaterial(skinHex); for (const s of [1, -1] as const) add(headG, buildEar(s, head.face), skin);
  const hat = look.hat.type !== 'ninguno', hair = buildHair(head, look, Math.max(0.35, q), hat), hm = hairMaterial(look.hair.color); if (hair) add(headG, hair, hm);
  const beard = buildBeard(head, look, Math.max(0.4, q)); if (beard) add(headG, beard, hm);
  accessories(headG, head, look);
  /* Cuerpo y ropa */
  const body = buildBody(rig, look, q > 0.8 ? 0.85 : 1.45), t = look.top, out = look.outer, b = look.bottom, sh = look.shoes, knit = (x: string, p: string) => (x === 'jersey' && p === 'liso' ? 'punto' : p);
  const mats: Record<string, THREE.Material> = {
    piel: skin, top: fabric({ ...t, pattern: knit(t.type, t.pattern), sheen: t.type.startsWith('vestido') ? 0.7 : 0.35, rough: t.type.startsWith('vestido') ? 0.6 : 0.88 }), top_borde: fabric({ ...t, pattern: 'liso', weave: 2 }), boton: std(t.accent, { roughness: 0.35 }),
    outer: fabric({ ...out, leather: out.type === 'cazadora', rough: 0.9 }), outer_borde: fabric({ ...out, pattern: 'liso', leather: out.type === 'cazadora', rough: 0.8 }),
    bottom: fabric({ ...b, rough: b.type === 'traje' ? 0.75 : 0.9 }), shoes: std(sh.color, { roughness: sh.type === 'zapatillas' ? 0.7 : 0.32, clearcoat: sh.type === 'zapatillas' ? 0 : 0.4, clearcoatRoughness: 0.3 }), suela: std(sh.type === 'zapatillas' ? sh.accent : sh.type === 'tacon' ? sh.color : '#1d1a18', { roughness: 0.75 }),
  };
  for (const p of body.parts) add(cm, p.geometry, mats[p.kind]!);
  const eye = new THREE.Vector3(0, 0.5, 8).applyMatrix4(rig.head).multiplyScalar(0.01), top = new THREE.Vector3(0, 13, 0).applyMatrix4(rig.head).y * 0.01;
  group.userData = { rig, focus: eye, headTop: top } as never; return group;
}

function accessories(g: THREE.Group, head: HeadMesh, look: Look) {
  const f = head.face, P = (i: number) => new THREE.Vector3(f[i * 3]!, f[i * 3 + 1]!, f[i * 3 + 2]!), mid = (a: number, b: number) => P(a).add(P(b)).multiplyScalar(0.5);
  if (look.glasses.type !== 'ninguna') {
    const t = look.glasses.type, sun = t === 'de_sol', av = t === 'aviador', frame = std(look.glasses.color, { roughness: 0.3, metalness: av ? 0.9 : 0.05, clearcoat: 0.6 }), lens = new THREE.MeshPhysicalMaterial({ color: sun ? '#101013' : '#ffffff', transparent: true, opacity: sun ? 0.9 : av ? 0.28 : 0.1, roughness: 0.03, metalness: 0, clearcoat: 1, specularIntensity: 1 });
    const eyes = [mid(159, 145), mid(386, 374)], z = Math.max(P(168).z + 0.55, eyes[0]!.z + 1.7), shape = (r: number) => { const s: THREE.Vector2[] = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), e = t === 'redondas' ? 1 : av ? 0.8 : 0.52; let x = Math.sign(c) * Math.abs(c) ** e * r * (t === 'redondas' ? 1 : 1.18), y = Math.sign(d) * Math.abs(d) ** e * r * (t === 'redondas' ? 1 : 0.86); if (av && y < 0) { x *= 0.86; y *= 1.28; } s.push(new THREE.Vector2(x, y)); } return s; };
    const R = 2.35, S = shape(R);
    eyes.forEach((e, i) => { const sx = i ? 1 : -1, cx = e.x + sx * 0.12, cy = e.y - 0.25, curve = new THREE.CatmullRomCurve3(S.map((p) => new THREE.Vector3(cx + p.x * (i ? 1 : -1), cy + p.y, z - Math.abs(cx + p.x * (i ? 1 : -1)) * 0.1)), true); add(g, new THREE.TubeGeometry(curve, 96, av ? 0.09 : 0.19, 8, true), frame); const l = add(g, new THREE.ShapeGeometry(new THREE.Shape(S)), lens, false); l.scale.x = i ? 1 : -1; l.position.set(cx, cy, z - Math.abs(cx) * 0.1); (l.material as THREE.Material).side = THREE.DoubleSide;
      const hx = cx + sx * R * 1.1, ear = new THREE.Vector3(sx * (Math.abs(f[454 * 3]!) + 0.75), 1.6, -1.4); add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(hx, cy + 0.7, z - Math.abs(hx) * 0.1), new THREE.Vector3(sx * (Math.abs(f[454 * 3]!) + 0.55), cy + 0.9, z - 4.5), ear, ear.clone().add(new THREE.Vector3(-sx * 0.3, -2.4, -1.6))]), 30, av ? 0.08 : 0.15, 6), frame); });
    const a = eyes[0]!, b = eyes[1]!; add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(a.x + R * 0.98, a.y + 0.15, z - 0.12), new THREE.Vector3(0, a.y + 0.55, z + 0.15), new THREE.Vector3(b.x - R * 0.98, b.y + 0.15, z - 0.12)]), 16, av ? 0.09 : 0.18, 8), frame);
  }
  if (look.earrings.type !== 'ninguno') for (const s of [1, -1]) { const m = std(look.earrings.color, look.earrings.type === 'perla' ? { roughness: 0.18, sheen: 1, clearcoat: 1 } : { roughness: 0.2, metalness: 1 }), x = s * (Math.abs(f[454 * 3]!) + 0.62); const geo = look.earrings.type === 'perla' ? new THREE.SphereGeometry(0.42, 20, 16) : new THREE.TorusGeometry(1.5, 0.11, 10, 44); if (look.earrings.type === 'aro') geo.rotateY(Math.PI / 2.4); const o = add(g, geo, m); o.position.set(x, look.earrings.type === 'perla' ? -3.3 : -4.7, -1.5); }
  const H = look.hat, c = head.center, r = head.radii; if (H.type === 'ninguno') return;
  const cloth = fabric({ color: H.color, accent: '#fff', pattern: H.type === 'gorro' ? 'punto' : 'liso', rough: 0.9 }), local = (geo: THREE.BufferGeometry) => { geo.setAttribute('aLocal', geo.getAttribute('position').clone()); return geo; };
  const front = f[31]!, hG = new THREE.Group(); g.add(hG);
  if (H.type === 'gorro') { const pts: THREE.Vector2[] = []; for (let i = 0; i <= 30; i++) { const a = (i / 30) * Math.PI * 0.5; pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(a) ** 0.85), Math.cos(a))); } const dome = new THREE.LatheGeometry(pts, 64); dome.scale(r.x * 1.13, r.y * 0.98, r.z * 1.1); add(hG, local(dome), cloth); const cuff = new THREE.CylinderGeometry(1, 0.985, 3.4, 64, 4, true); cuff.scale(r.x * 1.17, 1, r.z * 1.14); add(hG, local(cuff), cloth).position.y = 0.6; hG.position.set(c.x, front - 2.4, c.z); hG.rotation.x = -0.2; }
  if (H.type === 'gorra') { const dome = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.5); dome.scale(r.x * 1.12, r.y * 0.86, r.z * 1.08); add(hG, local(dome), cloth); const s = new THREE.Shape(); s.absellipse(0, 0, r.x * 1.02, 7.6, 0, Math.PI, false, 0); const brim = new THREE.ExtrudeGeometry(s, { depth: 0.28, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.1, bevelSegments: 2, curveSegments: 40 }); const p = brim.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) ** 2 * 0.026); brim.computeVertexNormals(); brim.rotateX(Math.PI / 2 + 0.16); add(hG, local(brim), cloth).position.set(0, 0.3, r.z * 0.94); const bt = add(hG, new THREE.SphereGeometry(0.55, 12, 8), cloth); bt.geometry.setAttribute('aLocal', bt.geometry.getAttribute('position').clone()); bt.position.y = r.y * 0.86; hG.position.set(c.x, front - 0.9, c.z); hG.rotation.x = -0.13; }
  if (H.type === 'sombrero') { const pts = [[0.001, 9.4], [3, 9.6], [5.6, 9.9], [7, 9.2], [7.5, 7], [7.9, 3.5], [8.15, 0.8], [8.6, 0.2], [11, -0.1], [13.4, 0.1], [14.6, 0.75], [14.7, 0.45], [13.3, -0.3], [8.4, -0.35]].map(([x, y]) => new THREE.Vector2(x!, y!)); const l = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(90), 72); const p = l.getAttribute('position'); for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i), z = p.getZ(i); if (y > 4) p.setY(i, y - Math.exp(-(x * x) / 6) * 2.1 * Math.min(1, (y - 4) / 5)); if (y > 3 && z > 0) p.setX(i, x * (1 - 0.16 * Math.min(1, z / 8) * Math.min(1, (y - 3) / 6))); } l.computeVertexNormals(); l.scale(r.x / 7.6, 1, (r.z / 7.6) * 0.99); add(hG, local(l), cloth); const band = new THREE.CylinderGeometry(8.05, 8.3, 2.4, 64, 1, true); band.scale(r.x / 7.6, 1, (r.z / 7.6) * 0.99); add(hG, band, std('#18161a', { roughness: 0.4, side: THREE.DoubleSide })).position.y = 1.7; hG.position.set(c.x, front - 0.6, c.z); hG.rotation.x = -0.1; }
}
export { mergeSimple };
export function disposeObject(o: THREE.Object3D) { o.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); const ms = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; ms.forEach((k) => k.dispose()); }); }
