/**
 * El plató: decorado + luces + cámara + avatar. Las fotos se obtienen acumulando muchas tomas
 * con la cámara, el objetivo y las luces ligeramente desplazados: sombras blandas, desenfoque real y sin dientes de sierra.
 */
import * as THREE from 'three';
import type { AvatarData, Look, ShootCfg } from '@beamodel/shared';
import { buildAvatarObject, disposeObject, type AvatarObject } from './avatar.ts';
import { buildSet, type SetResult } from './sets.ts';
import { halton, hash } from './rand.ts';

type Lamp = { light: THREE.SpotLight | THREE.DirectionalLight; pos: THREE.Vector3; size: number };
export const ASPECT: Record<string, number> = { '1:1': 1, '4:5': 0.8, '3:4': 0.75, '2:3': 2 / 3, '9:16': 9 / 16, '3:2': 1.5, '16:9': 16 / 9 };
const dir = (az: number, el: number, d: number, y = 0) => { const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el); return new THREE.Vector3(Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d + y, Math.cos(a) * Math.cos(e) * d); };
const warm = (h: string, w: number) => { const c = new THREE.Color(h); return c.multiply(new THREE.Color(1 + w * 0.22, 1, 1 - w * 0.34)); };

type Spec = { az: number; el: number; d?: number; k: number; c: string; size: number; sun?: boolean; aim?: number };
/** Esquemas de luz. az: 0 = desde la cámara, positivo = a la derecha de la imagen. */
function specs(l: ShootCfg['light']): { lamps: Spec[]; env: number; sun: [number, number, string] } {
  const f = l.fill;
  switch (l.preset) {
    case 'suave': return { lamps: [{ az: -38, el: 34, k: 1, c: '#fff6ec', size: 0.62 }, { az: 150, el: 40, k: 0.35, c: '#ffffff', size: 0.3 }], env: 0.55 + f * 0.7, sun: [-38, 38, '#fff3e0'] };
    case 'rembrandt': return { lamps: [{ az: -52, el: 46, k: 1.25, c: '#ffe9cf', size: 0.3 }, { az: 160, el: 35, k: 0.35, c: '#ffd9b0', size: 0.3 }], env: 0.34 + f * 0.6, sun: [-52, 46, '#ffe2bd'] };
    case 'mariposa': return { lamps: [{ az: 0, el: 48, k: 1.05, c: '#fffaf4', size: 0.38 }, { az: 0, el: -28, k: 0.3 * (0.4 + f), c: '#ffffff', size: 0.5 }, { az: 165, el: 45, k: 0.4, c: '#ffffff', size: 0.3 }], env: 0.4 + f * 0.7, sun: [0, 48, '#fff6ea'] };
    case 'lateral': return { lamps: [{ az: -88, el: 14, k: 1.5, c: '#fff4e8', size: 0.14 }], env: 0.2 + f * 0.6, sun: [-88, 18, '#fff0dc'] };
    case 'contraluz': return { lamps: [{ az: 158, el: 36, k: 2.1, c: '#fff0dc', size: 0.25 }, { az: -155, el: 30, k: 1.2, c: '#ffffff', size: 0.25 }], env: 0.1 + f * 0.9, sun: [160, 17, '#ffd9a0'] };
    case 'clave_alta': return { lamps: [{ az: -28, el: 28, k: 0.75, c: '#ffffff', size: 0.8 }, { az: 34, el: 24, k: 0.55, c: '#ffffff', size: 0.8 }], env: 1.15 + f * 0.4, sun: [-25, 50, '#ffffff'] };
    case 'clave_baja': return { lamps: [{ az: -62, el: 36, k: 1.05, c: '#ffe8cc', size: 0.16 }], env: 0.12 + f * 0.35, sun: [-62, 30, '#ffe0b8'] };
    case 'hora_dorada': return { lamps: [{ az: 118, el: 12, k: 2, c: '#ffb566', size: 0.12, sun: true }, { az: -30, el: 24, k: 0.42, c: '#ffd9b8', size: 0.6 }], env: 0.75 + f * 0.5, sun: [118, 9, '#ff9d4a'] };
    case 'mediodia': return { lamps: [{ az: -32, el: 58, k: 2.1, c: '#fff4e2', size: 0.05, sun: true }], env: 0.6 + f * 0.5, sun: [-32, 58, '#fff1d6'] };
    case 'nublado': return { lamps: [{ az: -15, el: 68, k: 0.6, c: '#eef4ff', size: 1.1 }], env: 1.1 + f * 0.5, sun: [-20, 60, '#ffffff'] };
    case 'neon': return { lamps: [{ az: -74, el: 14, k: 1.5, c: l.gelA, size: 0.25 }, { az: 74, el: 18, k: 1.5, c: l.gelB, size: 0.25 }, { az: 6, el: 22, k: 0.24 + f * 0.5, c: '#ffe9e0', size: 0.4 }], env: 0.22 + f * 0.4, sun: [70, 8, l.gelB] };
    case 'flash': return { lamps: [{ az: 5, el: 9, k: 1.75, c: '#f7faff', size: 0.02 }], env: 0.22 + f * 0.7, sun: [120, 6, '#ff9d6a'] };
  }
}
const FRAME: Record<string, number> = { rostro: 0.38, busto: 0.6, medio: 0.96, americano: 1.36 };

export type StageCfg = Pick<ShootCfg, 'scene' | 'light' | 'camera'>;
export class Stage {
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(30, 1, 0.05, 400); avatar: AvatarObject | null = null; focus = new THREE.Vector3(0, 1.6, 0); target = new THREE.Vector3(0, 1.2, 0);
  private lamps: Lamp[] = []; private set: SetResult | null = null; private env: THREE.WebGLRenderTarget | null = null; private pmrem: THREE.PMREMGenerator; private stool: THREE.Object3D | null = null; private holder = new THREE.Group(); private keySet = ''; aperture = 0; private bg: THREE.Texture | null = null;
  exposure = 1;
  constructor(public renderer: THREE.WebGLRenderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; this.pmrem = new THREE.PMREMGenerator(renderer); this.scene.add(this.holder); }
  async setAvatar(d: AvatarData, look: Look, o: { pose: string; expression: string; seed?: number; vary?: number; detail?: number }) { const a = await buildAvatarObject(d, look, o); if (this.avatar) { this.holder.remove(this.avatar); disposeObject(this.avatar); } this.avatar = a; this.holder.add(a); this.focus.copy(a.userData.focus); if (this.stool) { this.holder.remove(this.stool); disposeObject(this.stool); this.stool = null; } const r = a.userData.rig; if (r.stool) { const g = new THREE.Group(), y = (r.pts.hips!.y - 13.5 * r.scale) / 100, m = new THREE.MeshPhysicalMaterial({ color: '#2a2623', roughness: 0.45 }), w = new THREE.MeshPhysicalMaterial({ color: '#8a6446', roughness: 0.5, clearcoat: 0.2 }); const s = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.05, 40), w); s.position.y = y; g.add(s); for (let i = 0; i < 4; i++) { const an = (i / 4) * 6.283 + 0.785, l = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, y, 12), m); l.position.set(Math.cos(an) * 0.15, y / 2, Math.sin(an) * 0.15); l.rotation.set(Math.sin(an) * 0.1, 0, -Math.cos(an) * -0.1); g.add(l); } const ring = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.009, 10, 48), m); ring.rotation.x = Math.PI / 2; ring.position.y = 0.2; g.add(ring); g.position.set(r.pts.hips!.x / 100, 0, r.pts.hips!.z / 100 + 0.02); g.traverse((x) => { x.castShadow = x.receiveShadow = true; }); this.stool = g; this.holder.add(g); } }
  async configure(c: StageCfg, image?: string | null) {
    const sp = specs(c.light), a = c.light.angle, sunDir = dir(sp.sun[0] + a, sp.sun[1], 1), key = JSON.stringify([c.scene, sp.sun, a, image]);
    if (key !== this.keySet) { const s = await buildSet(c.scene, sunDir, '#' + warm(sp.sun[2], c.light.warmth).getHexString(), image); if (this.set) { this.scene.remove(this.set.group); disposeObject(this.set.group); } this.set = s; this.scene.add(s.group); this.scene.fog = s.fog ?? null; this.keySet = key; this.bg = s.background instanceof THREE.Texture ? s.background : null; }
    const S = this.set!; this.scene.background = S.background;
    // Ambiente: cielo del decorado + paneles difusores
    const e = new THREE.Scene(), sky = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(S.sky[0]) }, b: { value: new THREE.Color(S.sky[1]) }, g: { value: new THREE.Color(S.sky[2]) }, k: { value: S.skyPower } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 d;uniform vec3 a,b,g;uniform float k;void main(){float y=normalize(d).y;gl_FragColor=vec4((y>0.?mix(b,a,pow(y,.6)):mix(b,g*.6,pow(-y,.35)))*k,1.);}' })); e.add(sky);
    for (const s of sp.lamps) if (s.size > 0.15) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: warm(s.c, c.light.warmth).multiplyScalar(5 * s.k), side: THREE.DoubleSide })); p.position.copy(dir(s.az + a, s.el, 6)); p.scale.setScalar(s.size * 5); p.lookAt(0, 0, 0); e.add(p); }
    this.env?.dispose(); this.env = this.pmrem.fromScene(e, 0.03, 0.1, 30); this.scene.environment = this.env.texture; this.scene.environmentIntensity = sp.env * 0.95; disposeObject(e);
    this.lamps.forEach((l) => { this.scene.remove(l.light, l.light.target); l.light.shadow.map?.dispose(); l.light.dispose(); }); this.lamps = [];
    sp.lamps.forEach((s) => {
      const col = warm(s.c, c.light.warmth), p = dir(s.az + a, s.el, s.sun ? 9 : 3.1), pos = p.add(new THREE.Vector3(this.focus.x, s.sun ? 1 : this.focus.y - 0.1, this.focus.z)); if (!s.sun && pos.y < 0.25) pos.y = 0.25;
      let L: THREE.SpotLight | THREE.DirectionalLight;
      if (s.sun) { const d = new THREE.DirectionalLight(col, 2.5 * s.k * c.light.power); Object.assign(d.shadow.camera, { left: -2.6, right: 2.6, top: 2.8, bottom: -1.6, near: 0.5, far: 26 }); L = d; } else { const d = new THREE.SpotLight(col, 34 * s.k * c.light.power, 0, 0.72, 0.9, 2); d.shadow.camera.near = 0.4; d.shadow.camera.far = 12; L = d; }
      L.position.copy(pos); L.target.position.set(this.focus.x * 0.6, s.sun ? 1 : THREE.MathUtils.lerp(this.focus.y, 1, 0.45), this.focus.z * 0.6); L.castShadow = true; L.shadow.mapSize.setScalar(1024); L.shadow.bias = -0.0006; L.shadow.normalBias = 0.012; this.scene.add(L, L.target); this.lamps.push({ light: L, pos: pos.clone(), size: s.size });
    });
    this.exposure = { suave: 1.55, mariposa: 1.45, clave_baja: 1.2, rembrandt: 1.35, lateral: 1.2, contraluz: 0.9, neon: 1, clave_alta: 1.35, mediodia: 1, hora_dorada: 1, nublado: 1.25, flash: 1.05 }[c.light.preset as string] ?? 0.95;
  }
  /** Coloca la cámara según encuadre y objetivo. `jit` añade variación entre fotos. */
  frame(c: ShootCfg['camera'], aspect = ASPECT[c.aspect]!, jit: [number, number, number] = [0, 0, 0]) {
    const rig = this.avatar?.userData.rig, sensor = aspect < 1 ? 36 : 24, fov = 2 * Math.atan(sensor / 2 / c.lens), top = this.avatar?.userData.headTop ?? 1.75, k = rig ? rig.scale : 1; let h: number, t = this.target;
    const orbit = THREE.MathUtils.degToRad(c.orbit + jit[0]), tilt = THREE.MathUtils.degToRad(c.tilt + jit[1]);
    if (FRAME[c.framing]) { h = FRAME[c.framing]! * (0.5 + k * 0.5); t.copy(this.focus); const tight = c.framing === 'rostro'; t.y = tight ? this.focus.y + 0.005 : top + h * 0.1 - h / 2; if (!tight) { t.x = THREE.MathUtils.lerp(this.focus.x, rig ? rig.pts.hips!.x / 100 : 0, c.framing === 'busto' ? 0 : 0.5); }
      if (rig && aspect < 1.1) { const need = (c.framing === 'medio' || c.framing === 'americano' ? 0.6 : 0) / aspect; h = Math.max(h, need); if (!tight) t.y = top + h * 0.1 - h / 2; } }
    else { const b = new THREE.Box3(); if (rig) { Object.values(rig.pts).forEach((v) => b.expandByPoint(v.clone().multiplyScalar(0.01))); for (const s of ['L', 'R'] as const) { b.expandByPoint(new THREE.Vector3(0, -17, 0).applyMatrix4(rig.hand[s]).multiplyScalar(0.01)); b.expandByPoint(new THREE.Vector3(0, 0, 14).applyMatrix4(rig.foot[s]).multiplyScalar(0.01)); b.expandByPoint(new THREE.Vector3(0, -2, -5).applyMatrix4(rig.foot[s]).multiplyScalar(0.01)); } b.expandByPoint(new THREE.Vector3(this.focus.x, top + 0.02, this.focus.z)); } else { b.set(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1.75, 0.3)); }
      const s = b.getSize(new THREE.Vector3()), wd = Math.abs(Math.cos(orbit)) * s.x + Math.abs(Math.sin(orbit)) * s.z + 0.24; h = Math.max(s.y * 1.16, wd / aspect); b.getCenter(t); t.y -= s.y * 0.015; if (c.framing === 'amplio') { h *= 1.85; t.y += h * 0.1; } }
    t.x += jit[2] * h * 0.03; const near = Math.max(0.55, h / 2 / Math.tan(fov / 2)), d = near + (FRAME[c.framing] ? 0 : 0.2); // muy cerca se recorta el ángulo en vez de meterse en la cara
    this.camera.fov = THREE.MathUtils.radToDeg(Math.min(fov, 2 * Math.atan(h / 2 / near))); this.camera.aspect = aspect; this.camera.clearViewOffset(); this.camera.position.set(t.x + Math.sin(orbit) * Math.cos(tilt) * d, Math.max(0.12, t.y + Math.sin(tilt) * d), t.z + Math.cos(orbit) * Math.cos(tilt) * d); this.camera.lookAt(t); this.camera.rotateZ(THREE.MathUtils.degToRad(c.roll)); this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld(); this.aperture = c.lens / 1000 / (2 * c.aperture);
    if (this.bg) { const im = this.bg.image as { width: number; height: number }, ia = im.width / im.height; this.bg.repeat.set(Math.min(1, aspect / ia), Math.min(1, ia / aspect)); this.bg.offset.set((1 - this.bg.repeat.x) / 2, (1 - this.bg.repeat.y) / 2); }
  }
  /** Mueve luces y objetivo para la muestra i de n. */
  jitter(i: number, n: number, w: number, h: number): () => void {
    const cam = this.camera, P = cam.projectionMatrix.clone(), pos = cam.position.clone(), a = halton(i + 1, 2), b = halton(i + 1, 3), ang = i * 2.399963, rad = Math.sqrt((((i * 7) % n) + 0.5) / n) * (n > 1 ? this.aperture : 0), dx = Math.cos(ang) * rad, dy = Math.sin(ang) * rad;
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), fw = new THREE.Vector3(); cam.getWorldDirection(fw); const F = Math.max(0.3, this.focus.clone().sub(pos).dot(fw));
    cam.position.addScaledVector(right, dx).addScaledVector(up, dy); cam.updateMatrixWorld(); const e = cam.projectionMatrix.elements; e[8]! -= (dx * e[0]!) / F; e[9]! -= (dy * e[5]!) / F; if (n > 1) { e[8]! += ((a - 0.5) * 2) / w; e[9]! += ((b - 0.5) * 2) / h; } cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.lamps.forEach((l, k) => { const s = n > 1 ? l.size * (l.light instanceof THREE.DirectionalLight ? 1.4 : 0.8) : 0; l.light.position.copy(l.pos).add(new THREE.Vector3(halton(i + 1 + k * 13, 11) - 0.5, halton(i + 1 + k * 13, 13) - 0.5, halton(i + 1 + k * 13, 17) - 0.5).multiplyScalar(s * 2)); });
    return () => { cam.position.copy(pos); cam.updateMatrixWorld(); cam.projectionMatrix.copy(P); cam.projectionMatrixInverse.copy(P).invert(); };
  }
  dispose() { if (this.avatar) disposeObject(this.avatar); if (this.set) disposeObject(this.set.group); this.env?.dispose(); this.pmrem.dispose(); this.lamps.forEach((l) => l.light.shadow.map?.dispose()); }
}

/** Acumulador progresivo con mapeado de tono final. */
export class Accumulator {
  private one: THREE.WebGLRenderTarget; private sum: THREE.WebGLRenderTarget; private quad: THREE.Mesh; private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private addM: THREE.ShaderMaterial; private outM: THREE.ShaderMaterial; private qs = new THREE.Scene(); count = 0;
  constructor(private r: THREE.WebGLRenderer, public w: number, public h: number) {
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; this.one = new THREE.WebGLRenderTarget(w, h, { ...o, samples: 0 }); this.sum = new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
    // Se limita el brillo por muestra para que un reflejo suelto no deje puntos quemados
    this.addM = new THREE.ShaderMaterial({ uniforms: { t: { value: this.one.texture } }, vertexShader: vs, fragmentShader: 'varying vec2 u;uniform sampler2D t;void main(){vec3 c=texture2D(t,u).rgb;if(any(isnan(c))||any(isinf(c)))c=vec3(0.);gl_FragColor=vec4(min(c,vec3(14.)),1.);}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, depthTest: false, depthWrite: false });
    this.outM = new THREE.ShaderMaterial({ uniforms: { t: { value: this.sum.texture }, n: { value: 1 }, e: { value: 1 } }, vertexShader: vs, depthTest: false, depthWrite: false, fragmentShader: `varying vec2 u;uniform sampler2D t;uniform float n,e;
vec3 agxC(vec3 x){vec3 a=x*x,b=a*a;return 15.5*b*a-40.14*b*x+31.96*b-6.868*a*x+.4298*a+.1191*x-.00232;}
void main(){vec3 c=texture2D(t,u).rgb/n*e;const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
c=A*c;c=clamp(log2(max(c,1e-10)),-12.47393,4.026069);c=(c+12.47393)/16.5;c=agxC(c);float l=dot(c,vec3(.2126,.7152,.0722));c=pow(max(c,0.),vec3(1.18));c=l+1.28*(c-l);c=B*c;gl_FragColor=vec4(clamp(c,0.,1.),1.);}` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.addM); this.quad.frustumCulled = false; this.qs.add(this.quad);
  }
  reset() { this.count = 0; }
  sample(stage: Stage, n: number) { const r = this.r, undo = stage.jitter(this.count, n, this.w, this.h); r.setRenderTarget(this.one); r.autoClear = true; r.render(stage.scene, stage.camera); undo(); r.setRenderTarget(this.sum); if (this.count === 0) { r.setClearColor(0, 0); r.clear(); } r.autoClear = false; this.quad.material = this.addM; r.render(this.qs, this.cam); this.count++; r.setRenderTarget(null); r.autoClear = true; }
  present(exposure: number) { this.outM.uniforms.n!.value = Math.max(1, this.count); this.outM.uniforms.e!.value = exposure; this.quad.material = this.outM; this.r.setRenderTarget(null); this.r.render(this.qs, this.cam); }
  dispose() { this.one.dispose(); this.sum.dispose(); this.addM.dispose(); this.outM.dispose(); this.quad.geometry.dispose(); }
}
export const makeRenderer = (canvas?: HTMLCanvasElement) => { const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); r.toneMapping = THREE.NoToneMapping; return r; };

/** Variación entre tomas de una misma sesión, siempre reproducible. */
export function shotVariation(cfg: ShootCfg, i: number): { pose: string; seed: number; jit: [number, number, number] } {
  const n = cfg.acting.poses.length, s = hash(`${i}:${cfg.scene.set}`), v = i === 0 ? 0 : cfg.output.vary, q = (k: number) => (halton(1 + ((s >>> 3) % 97) + k * 7, 3) - 0.5) * 2; return { pose: cfg.acting.poses[i % n]!, seed: s % 9999, jit: [q(1) * 26 * v, q(2) * 6 * v, q(3) * v] };
}
/** Una foto completa de la sesión, a tamaño final. */
export async function renderShot(stage: Stage, cfg: ShootCfg, data: AvatarData, look: Look, i: number, size: number, samples: number, image?: string | null): Promise<HTMLCanvasElement> {
  const a = ASPECT[cfg.camera.aspect]!, w = Math.round((a >= 1 ? size : size * a) / 2) * 2, h = Math.round((a >= 1 ? size / a : size) / 2) * 2, v = shotVariation(cfg, i);
  stage.renderer.setPixelRatio(1); stage.renderer.setSize(w, h, false); await stage.setAvatar(data, look, { pose: v.pose, expression: cfg.acting.expression, seed: v.seed, vary: cfg.output.vary, detail: 1 }); await stage.configure(cfg, image); stage.frame(cfg.camera, a, v.jit);
  const acc = new Accumulator(stage.renderer, w, h); for (let s = 0; s < samples; s++) { acc.sample(stage, samples); if (s % 4 === 3) await new Promise((r) => setTimeout(r)); } acc.present(stage.exposure); acc.dispose();
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(stage.renderer.domElement, 0, 0); return c;
}
