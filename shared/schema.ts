/**
 * Esquema común a servidor, panel y app Android.
 * Todo lo que entra por la API se valida con estas definiciones: lo que no encaja se rechaza.
 */
import { z } from 'zod';
import { MODELS, PROVIDERS } from './catalog.ts';

export const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const id = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);
const amt = z.number().min(-100).max(100);
const unit = z.number().min(0).max(1);

/* ───────────── Revelado (ajustes de imagen, compartidos por estilos y editor) ───────────── */
export const HSL_CHANNELS = ['rojo', 'naranja', 'amarillo', 'verde', 'cian', 'azul', 'violeta', 'magenta'] as const;
export const Adjust = z.object({
  exposure: amt.default(0), contrast: amt.default(0), highlights: amt.default(0), shadows: amt.default(0),
  whites: amt.default(0), blacks: amt.default(0), temperature: amt.default(0), tint: amt.default(0),
  vibrance: amt.default(0), saturation: amt.default(0), clarity: amt.default(0), sharpness: z.number().min(0).max(100).default(0),
  fade: z.number().min(0).max(100).default(0), grain: z.number().min(0).max(100).default(0), vignette: amt.default(0),
  mono: z.number().min(0).max(100).default(0), glow: z.number().min(0).max(100).default(0),
  splitShadow: hex.default('#808080'), splitHighlight: hex.default('#808080'), splitAmount: z.number().min(0).max(100).default(0),
  hue: z.array(amt).length(8).default([0, 0, 0, 0, 0, 0, 0, 0]),
  sat: z.array(amt).length(8).default([0, 0, 0, 0, 0, 0, 0, 0]),
  curve: z.array(z.tuple([unit, unit])).min(2).max(8).default([[0, 0], [1, 1]]),
}).strict();
export type Adjust = z.infer<typeof Adjust>;
export const neutralAdjust = (): Adjust => Adjust.parse({});

/* ───────────── Look del avatar ───────────── */
export const HAIR_STYLES = ['rapado', 'corto', 'degradado', 'texturizado', 'tupe', 'raya', 'bob', 'media', 'largo', 'ondulado', 'rizado', 'afro', 'coleta', 'mono', 'flequillo'] as const;
export const BEARDS = ['ninguna', 'tres_dias', 'bigote', 'perilla', 'completa'] as const;
export const TOPS = ['camiseta', 'camisa', 'jersey', 'cuello_alto', 'sudadera', 'polo', 'vestido', 'vestido_largo'] as const;
export const OUTERS = ['ninguno', 'americana', 'cazadora', 'abrigo', 'chaleco'] as const;
export const BOTTOMS = ['vaquero', 'traje', 'ancho', 'jogger', 'bermuda', 'falda_midi', 'falda_larga'] as const;
export const SHOES = ['zapatillas', 'botas', 'zapatos', 'tacon'] as const;
export const PATTERNS = ['liso', 'rayas', 'cuadros', 'lunares', 'punto', 'vaquero'] as const;
export const GLASSES = ['ninguna', 'redondas', 'cuadradas', 'aviador', 'de_sol'] as const;
export const HATS = ['ninguno', 'gorra', 'gorro', 'sombrero'] as const;
export const EARRINGS = ['ninguno', 'perla', 'aro'] as const;
export const EXPRESSIONS = ['neutra', 'sonrisa', 'seria', 'sorpresa', 'picara'] as const;

const garment = <T extends readonly [string, ...string[]]>(types: T, type: T[number], color: string, pattern: (typeof PATTERNS)[number] = 'liso') =>
  z.object({ type: z.enum(types).default(type as never), color: hex.default(color), accent: hex.default('#ffffff'), pattern: z.enum(PATTERNS).default(pattern) }).strict();

export const Look = z.object({
  /** Pelo y barba como en las fotos. Al elegir un corte o un color pasa a false. */
  natural: z.boolean().default(true),
  hair: z.object({ style: z.enum(HAIR_STYLES).default('corto'), color: hex.default('#3a2a20'), highlights: hex.nullable().default(null), length: unit.default(0.5), volume: unit.default(0.5) }).strict().prefault({}),
  beard: z.object({ style: z.enum(BEARDS).default('ninguna'), color: hex.default('#3a2a20') }).strict().prefault({}),
  skin: hex.nullable().default(null),
  makeup: z.object({ lips: hex.nullable().default(null), lipsAmount: unit.default(0.5), blush: unit.default(0), eyes: hex.nullable().default(null), eyesAmount: unit.default(0.4) }).strict().prefault({}),
  glasses: z.object({ type: z.enum(GLASSES).default('ninguna'), color: hex.default('#1c1c1f') }).strict().prefault({}),
  hat: z.object({ type: z.enum(HATS).default('ninguno'), color: hex.default('#2c3440') }).strict().prefault({}),
  earrings: z.object({ type: z.enum(EARRINGS).default('ninguno'), color: hex.default('#d9b45b') }).strict().prefault({}),
  body: z.object({ height: z.number().min(145).max(205).default(172), build: unit.default(0.45), shoulders: unit.default(0.5), waist: unit.default(0.5), hips: unit.default(0.5), chest: unit.default(0.2) }).strict().prefault({}),
  top: garment(TOPS, 'camiseta', '#e9e6df').prefault({}),
  outer: garment(OUTERS, 'ninguno', '#2d3440').prefault({}),
  bottom: garment(BOTTOMS, 'vaquero', '#33475f', 'vaquero').prefault({}),
  shoes: garment(SHOES, 'zapatillas', '#f2f2f0').prefault({}),
}).strict();
export type Look = z.infer<typeof Look>;
export const parseLook = (v: unknown): Look => Look.parse(v ?? {});
export const defaultLook = () => parseLook({});

/* ───────────── Sesión de fotos, separada por naturaleza ───────────── */
export const SETS = ['ciclorama', 'estudio_color', 'pliegues', 'geles', 'playa', 'bosque', 'desierto', 'nieve', 'azotea', 'calle_noche', 'galeria', 'arco', 'invernadero', 'abstracto', 'foto'] as const;
export const LIGHTS = ['suave', 'rembrandt', 'mariposa', 'lateral', 'contraluz', 'clave_alta', 'clave_baja', 'hora_dorada', 'mediodia', 'nublado', 'neon', 'flash'] as const;
export const FRAMINGS = ['rostro', 'busto', 'medio', 'americano', 'entero', 'amplio'] as const;
export const ASPECTS = ['1:1', '4:5', '3:4', '2:3', '9:16', '3:2', '16:9'] as const;
export type Aspect = (typeof ASPECTS)[number];
export const POSES = ['natural', 'manos_cadera', 'brazos_cruzados', 'mano_barbilla', 'apoyada', 'caminando', 'sentada', 'taburete', 'perfil', 'espalda', 'brazos_arriba', 'mano_pelo', 'bolsillos', 'salto', 'agachada', 'contrapposto'] as const;

export const SceneCfg = z.object({ set: z.enum(SETS).default('ciclorama'), color: hex.default('#c9c6c0'), accent: hex.default('#8a7f74'), image: id.nullable().default(null), detail: unit.default(0.5), haze: unit.default(0.15) }).strict();
export const LightCfg = z.object({ preset: z.enum(LIGHTS).default('suave'), power: z.number().min(0.2).max(2.5).default(1), warmth: z.number().min(-1).max(1).default(0), angle: z.number().min(-180).max(180).default(0), fill: unit.default(0.4), gelA: hex.default('#ff3d81'), gelB: hex.default('#2f6bff') }).strict();
export const CameraCfg = z.object({ framing: z.enum(FRAMINGS).default('medio'), lens: z.number().min(18).max(200).default(85), aperture: z.number().min(1.2).max(16).default(2.8), orbit: z.number().min(-180).max(180).default(0), tilt: z.number().min(-35).max(45).default(0), roll: z.number().min(-25).max(25).default(0), aspect: z.enum(ASPECTS).default('4:5') }).strict();
export const ActingCfg = z.object({ poses: z.array(z.enum(POSES)).min(1).max(16).default(['natural']), expression: z.enum(EXPRESSIONS).default('neutra') }).strict();
export const StyleCfg = z.object({ adjust: Adjust.default(neutralAdjust()), descriptor: z.string().max(1200).default('') }).strict();

/** Un estilo guardado: solo contiene los grupos que el usuario quiso guardar. */
export const PresetData = z.object({
  scene: SceneCfg.optional(), light: LightCfg.optional(), camera: CameraCfg.optional(), acting: ActingCfg.optional(), style: StyleCfg.optional(), prompt: z.string().max(2000).optional(),
}).strict();
export type PresetData = z.infer<typeof PresetData>;

export const EngineCfg = z.object({
  /** 'privado' = boceto con el motor 3D propio, nada sale del servidor. 'ia' = foto realista de un proveedor externo. */
  mode: z.enum(['privado', 'ia']).default('ia'),
  model: z.string().max(80).default(''),
  quality: z.enum(['borrador', 'normal', 'alta']).default('normal'),
  /** Enviar también el boceto 3D como guía de pose y encuadre. */
  guide: z.boolean().default(false),
}).strict();

/** Lo que puede acompañar al texto. Si hay texto, cada grupo solo cuenta si se activa a propósito. */
export const USES = ['scene', 'light', 'camera', 'acting', 'style', 'look', 'guide'] as const;
export type Use = (typeof USES)[number];
const off = z.boolean().default(false);
export const UseCfg = z.object({ scene: off, light: off, camera: off, acting: off, style: off, look: off, guide: off }).strict();

export const ShootCfg = z.object({
  use: UseCfg.prefault({}),
  /** Foto del modelo de la que parte la sesión: una vista o una foto real. null = automática. */
  base: id.nullable().default(null),
  /** Acabado de foto de móvil, sin aspecto de estudio. Solo cuenta cuando manda el texto. */
  real: z.boolean().default(false),
  scene: SceneCfg, light: LightCfg, camera: CameraCfg, acting: ActingCfg, style: StyleCfg,
  prompt: z.string().max(2000).default(''), avoid: z.string().max(600).default(''), engine: EngineCfg,
  output: z.object({ count: z.number().int().min(1).max(24).default(4), size: z.union([z.literal(1024), z.literal(1536), z.literal(2048)]).default(1536), label: z.boolean().default(false), vary: unit.default(0.4) }).strict(),
}).strict();
export type ShootCfg = z.infer<typeof ShootCfg>;
export const defaultShoot = (): ShootCfg => ShootCfg.parse({
  scene: {}, light: {}, camera: {}, acting: {}, style: {}, engine: {}, output: {},
});

/** Con texto y foto con IA, manda el texto y los demás ajustes se ignoran salvo los activados. */
export const textRules = (c: Pick<ShootCfg, 'prompt' | 'engine'>) => c.engine.mode === 'ia' && !!c.prompt.trim();
/** La foto de un escenario manda sobre la toma: es la base y la persona se integra en ella. */
export const placeRules = (c: Pick<ShootCfg, 'prompt' | 'engine' | 'use' | 'scene'>) => c.engine.mode === 'ia' && c.scene.set === 'foto' && !!c.scene.image && (!textRules(c) || c.use.scene);
/** Con la foto de un escenario, su luz y su cámara son las de la foto, salvo que se activen a propósito. */
export const uses = (c: Pick<ShootCfg, 'prompt' | 'engine' | 'use' | 'scene'>, g: Use) => (textRules(c) || (placeRules(c) && (g === 'light' || g === 'camera')) ? c.use[g] : true);
export const useGuide = (c: Pick<ShootCfg, 'prompt' | 'engine' | 'use'>) => (textRules(c) ? c.use.guide : c.engine.guide);
/** La sesión tal como se va a hacer: los grupos ignorados vuelven a su valor neutro. El formato se respeta siempre. */
export function effective(c: ShootCfg): ShootCfg {
  const place = placeRules(c), n = defaultShoot(); if (!textRules(c) && !place) return c;
  if (place) { n.camera.framing = 'entero'; n.scene = { ...n.scene, set: 'foto', image: c.scene.image }; } // del escenario solo cuenta su foto
  return { ...c, scene: !place && uses(c, 'scene') ? c.scene : n.scene, light: uses(c, 'light') ? c.light : n.light, camera: uses(c, 'camera') ? c.camera : { ...n.camera, aspect: c.camera.aspect }, acting: uses(c, 'acting') ? c.acting : n.acting, style: uses(c, 'style') ? c.style : n.style };
}

/* ───────────── Editor ───────────── */
const pt = z.tuple([z.number().min(-0.5).max(1.5), z.number().min(-0.5).max(1.5)]);
export const FONTS = ['Archivo', 'Fraunces', 'Space Mono', 'Unbounded', 'Caveat'] as const;
export const STICKERS = ['estrella', 'corazon', 'circulo', 'flecha', 'marco', 'cinta', 'destello', 'bocadillo'] as const;
export const Layer = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), id: z.string().max(20), text: z.string().max(300), font: z.enum(FONTS), size: z.number().min(0.01).max(0.6), color: hex, x: z.number(), y: z.number(), rot: z.number(), opacity: unit, shadow: z.boolean() }).strict(),
  z.object({ kind: z.literal('sticker'), id: z.string().max(20), shape: z.enum(STICKERS), size: z.number().min(0.01).max(2), color: hex, x: z.number(), y: z.number(), rot: z.number(), opacity: unit }).strict(),
  z.object({ kind: z.literal('stroke'), id: z.string().max(20), points: z.array(pt).max(4000), size: z.number().min(0.001).max(0.3), color: hex, opacity: unit, soft: z.boolean() }).strict(),
]);
export type Layer = z.infer<typeof Layer>;
export const EditDoc = z.object({
  adjust: Adjust,
  filter: z.string().max(40).nullable().default(null), filterAmount: unit.default(1),
  crop: z.object({ x: unit, y: unit, w: z.number().min(0.02).max(1), h: z.number().min(0.02).max(1) }).strict().default({ x: 0, y: 0, w: 1, h: 1 }),
  quarter: z.number().int().min(0).max(3).default(0), straighten: z.number().min(-45).max(45).default(0), flipX: z.boolean().default(false), flipY: z.boolean().default(false),
  heals: z.array(z.object({ from: pt, to: pt, r: z.number().min(0.002).max(0.3) }).strict()).max(400).default([]),
  smooth: z.number().min(0).max(100).default(0),
  background: z.object({ mode: z.enum(['original', 'desenfoque', 'color', 'imagen', 'gris', 'transparente']), amount: unit, color: hex, image: id.nullable() }).strict().default({ mode: 'original', amount: 0.5, color: '#d9d5cd', image: null }),
  layers: z.array(Layer).max(60).default([]),
}).strict();
export type EditDoc = z.infer<typeof EditDoc>;
export const emptyEdit = (): EditDoc => EditDoc.parse({ adjust: neutralAdjust() });

/* ───────────── Vídeo ───────────── */
export const TRANSITIONS = ['corte', 'fundido', 'deslizar', 'zoom', 'cortinilla', 'destello'] as const;
export const MOTIONS = ['ninguno', 'acercar', 'alejar', 'paneo', 'alterno'] as const;
export const VideoCfg = z.object({
  kind: z.enum(['montaje', 'ia']),
  title: z.string().max(80).default(''),
  photos: z.array(id).min(1).max(40),
  aspect: z.enum(['9:16', '1:1', '4:5', '16:9']).default('9:16'), height: z.union([z.literal(720), z.literal(1080)]).default(1080), fps: z.union([z.literal(24), z.literal(30)]).default(30),
  seconds: z.number().min(0.5).max(8).default(2.2), transition: z.enum(TRANSITIONS).default('fundido'), motion: z.enum(MOTIONS).default('alterno'), overlap: z.number().min(0.1).max(1.5).default(0.5),
  music: id.nullable().default(null), aiModel: z.string().max(80).default(''), prompt: z.string().max(1500).default(''),
}).strict();
export type VideoCfg = z.infer<typeof VideoCfg>;

/* ───────────── Ajustes generales, también por grupos ───────────── */
export const THEMES = ['ciclorama', 'minimalista', 'noche', 'camara', 'profesional'] as const;
const Use = z.enum([...PROVIDERS, '']).default('');
export const UserSettings = z.object({
  appearance: z.object({ theme: z.enum(THEMES).catch('ciclorama').default('ciclorama'), motion: z.enum(['completa', 'suave', 'ninguna']).default('completa'), density: z.enum(['amplia', 'compacta']).default('amplia') }).strict(),
  privacy: z.object({ externalAllowed: z.boolean().default(false), stripMetadata: z.boolean().default(true), aiLabel: z.boolean().default(true), autoLockMinutes: z.number().int().min(0).max(240).default(0) }).strict(),
  engine: z.object({
    /** Qué IA se usa para cada cosa; vacío = la primera con clave. */
    use: z.object({ image: Use, video: Use, text: Use }).strict().prefault({}),
    /** Modelo elegido en cada IA: 'google.image' → 'gemini-…'. */
    models: z.record(z.string().regex(new RegExp(`^(${PROVIDERS.join('|')})\\.(image|video|text)$`)), z.string().max(80)).default({}),
    quality: z.enum(['borrador', 'normal', 'alta']).default('normal'),
  }).strict(),
  output: z.object({ size: z.union([z.literal(1024), z.literal(1536), z.literal(2048)]).default(1536), format: z.enum(['jpeg', 'png', 'webp']).default('jpeg'), exportQuality: z.number().int().min(50).max(100).default(92) }).strict(),
  notifications: z.object({ onFinish: z.boolean().default(true), onError: z.boolean().default(true) }).strict(),
}).strict();
export type UserSettings = z.infer<typeof UserSettings>;
export const parseSettings = (v: unknown): UserSettings => {
  const o = { ...((v as object) ?? {}) } as Record<string, unknown>;
  for (const k of ['appearance', 'privacy', 'engine', 'output', 'notifications']) o[k] ??= {};
  // Ajustes de antes de poder elegir un modelo por cada IA
  const e = { ...(o.engine as Record<string, any>) };
  for (const [old, kind] of [['imageModel', 'image'], ['videoModel', 'video'], ['textModel', 'text']] as const) { const m = MODELS.find((x) => x.id === e[old]); delete e[old]; if (m) { e.models = { [`${m.provider}.${kind}`]: m.id, ...e.models }; e.use = { [kind]: m.provider, ...e.use }; } }
  o.engine = e; return UserSettings.parse(o);
};

/* ───────────── Claves de los servicios externos (solo las cambia quien administra) ───────────── */
export const SERVICES = [...PROVIDERS, 'instagram'] as const;
export type Service = (typeof SERVICES)[number];
export const KeyInput = z.object({ value: z.string().trim().min(1).max(1000), account: z.string().trim().max(40).default(''), password: z.string().min(1).max(200) }).strict();
/** ok: comprobada. rechazada: no vale. sin_permiso: existe, pero no deja usar esa API. sin_comprobar: el servicio no contestó. */
export type KeyState = 'ok' | 'rechazada' | 'sin_permiso' | 'sin_comprobar';

/* ───────────── Avatar calculado (sale del motor local) ───────────── */
export const AvatarData = z.object({
  v: z.literal(1), verts: z.array(z.number()).length(468 * 3), skin: hex, lips: hex, hair: hex,
  texture: z.string(), photosUsed: z.number(), quality: unit,
}).strict();
export type AvatarData = z.infer<typeof AvatarData>;

/* ───────────── Resultado del análisis de una inspiración ───────────── */
export const StyleAnalysis = z.object({ palette: z.array(hex).max(8), summary: z.string().max(1500), preset: PresetData });
export type StyleAnalysis = z.infer<typeof StyleAnalysis>;
