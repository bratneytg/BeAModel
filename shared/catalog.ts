/** Nombres visibles y descripciones en inglés para los modelos de imagen. */
type Item = { label: string; en: string };
export const L: Record<string, Record<string, Item>> = {
  set: {
    ciclorama: { label: 'Ciclorama', en: 'a seamless studio cyclorama backdrop' },
    estudio_color: { label: 'Fondo de color', en: 'a saturated coloured paper backdrop in a photo studio' },
    pliegues: { label: 'Tela plegada', en: 'a draped fabric backdrop with soft folds' },
    geles: { label: 'Humo y geles', en: 'a dark studio with drifting haze lit by coloured gels' },
    playa: { label: 'Playa', en: 'an open sandy beach with calm sea behind' },
    bosque: { label: 'Bosque', en: 'a forest clearing with tall trunks and dappled light' },
    desierto: { label: 'Desierto', en: 'rolling desert dunes under a huge sky' },
    nieve: { label: 'Nieve', en: 'a quiet snowy landscape with light snowfall' },
    azotea: { label: 'Azotea', en: 'a city rooftop with a skyline behind' },
    calle_noche: { label: 'Calle de noche', en: 'a wet city street at night with glowing signs' },
    galeria: { label: 'Galería', en: 'a minimal art gallery with white walls and large blank canvases' },
    arco: { label: 'Arcos', en: 'a minimalist set of plaster arches and steps' },
    invernadero: { label: 'Invernadero', en: 'a glass greenhouse full of large-leaf plants' },
    abstracto: { label: 'Abstracto', en: 'a surreal set of floating geometric shapes' },
    foto: { label: 'Tu propia foto', en: 'the location shown in the provided background photo' },
  },
  light: {
    suave: { label: 'Suave', en: 'soft diffused key light from a large softbox' },
    rembrandt: { label: 'Rembrandt', en: 'Rembrandt lighting with a small triangle of light on the shadow cheek' },
    mariposa: { label: 'Mariposa', en: 'butterfly beauty lighting from above the lens' },
    lateral: { label: 'Lateral', en: 'hard split side lighting' },
    contraluz: { label: 'Contraluz', en: 'strong backlight with a glowing rim' },
    clave_alta: { label: 'Clave alta', en: 'bright high-key lighting with almost no shadows' },
    clave_baja: { label: 'Clave baja', en: 'dramatic low-key lighting with deep shadows' },
    hora_dorada: { label: 'Hora dorada', en: 'low golden-hour sunlight with long shadows' },
    mediodia: { label: 'Sol de mediodía', en: 'hard midday sun' },
    nublado: { label: 'Nublado', en: 'even overcast daylight' },
    neon: { label: 'Neón a dos colores', en: 'two-colour neon lighting from both sides' },
    flash: { label: 'Flash directo', en: 'direct on-camera flash with a crisp shadow' },
  },
  framing: {
    rostro: { label: 'Rostro', en: 'tight headshot' }, busto: { label: 'Busto', en: 'head and shoulders portrait' }, medio: { label: 'Medio', en: 'waist-up shot' },
    americano: { label: 'Americano', en: 'three-quarter shot from the knees up' }, entero: { label: 'Cuerpo entero', en: 'full-body shot' }, amplio: { label: 'Amplio', en: 'wide environmental shot with the person small in frame' },
  },
  pose: {
    natural: { label: 'Natural', en: 'standing relaxed, arms loose' }, manos_cadera: { label: 'Manos en la cadera', en: 'hands on hips' }, brazos_cruzados: { label: 'Brazos cruzados', en: 'arms crossed' },
    mano_barbilla: { label: 'Mano en la barbilla', en: 'one hand touching the chin, thoughtful' }, apoyada: { label: 'Peso atrás', en: 'leaning back slightly with one knee bent' }, caminando: { label: 'Caminando', en: 'mid-stride, walking towards camera' },
    sentada: { label: 'En el suelo', en: 'sitting on the ground, one knee raised' }, taburete: { label: 'En taburete', en: 'sitting on a stool' }, perfil: { label: 'Perfil', en: 'body in profile, face turned to the side' },
    espalda: { label: 'De espaldas', en: 'turned away, looking back over the shoulder' }, brazos_arriba: { label: 'Brazos arriba', en: 'arms raised above the head' }, mano_pelo: { label: 'Mano en el pelo', en: 'one hand running through the hair' },
    bolsillos: { label: 'En los bolsillos', en: 'hands in pockets' }, salto: { label: 'Salto', en: 'caught mid-jump' }, agachada: { label: 'En cuclillas', en: 'crouching low, elbows on knees' }, contrapposto: { label: 'Contrapposto', en: 'weight on one leg, hips and shoulders counter-tilted' },
  },
  expression: { neutra: { label: 'Neutra', en: 'calm neutral expression' }, sonrisa: { label: 'Sonrisa', en: 'natural smile' }, seria: { label: 'Seria', en: 'serious intense look' }, sorpresa: { label: 'Sorpresa', en: 'mild surprise' }, picara: { label: 'Media sonrisa', en: 'slight one-sided smile' } },
  hair: {
    rapado: { label: 'Rapado', en: 'buzz cut' }, corto: { label: 'Corto', en: 'short classic haircut' }, degradado: { label: 'Degradado', en: 'fade haircut with short sides' }, texturizado: { label: 'Texturizado', en: 'short textured crop' }, tupe: { label: 'Tupé', en: 'quiff brushed up and back' }, raya: { label: 'Raya al lado', en: 'side-parted hair' },
    bob: { label: 'Bob', en: 'chin-length bob' }, media: { label: 'Media melena', en: 'shoulder-length hair' }, largo: { label: 'Largo liso', en: 'long straight hair' }, ondulado: { label: 'Largo ondulado', en: 'long wavy hair' }, rizado: { label: 'Rizado', en: 'curly hair' }, afro: { label: 'Afro', en: 'rounded afro' }, coleta: { label: 'Coleta', en: 'high ponytail' }, mono: { label: 'Moño', en: 'hair up in a bun' }, flequillo: { label: 'Largo con flequillo', en: 'long hair with a fringe' },
  },
  beard: { ninguna: { label: 'Sin barba', en: '' }, tres_dias: { label: 'De tres días', en: 'light stubble' }, bigote: { label: 'Bigote', en: 'moustache' }, perilla: { label: 'Perilla', en: 'goatee' }, completa: { label: 'Completa', en: 'full trimmed beard' } },
  top: { camiseta: { label: 'Camiseta', en: 'T-shirt' }, camisa: { label: 'Camisa', en: 'button-up shirt' }, jersey: { label: 'Jersey', en: 'knit sweater' }, cuello_alto: { label: 'Cuello alto', en: 'turtleneck' }, sudadera: { label: 'Sudadera', en: 'hoodie' }, polo: { label: 'Polo', en: 'polo shirt' }, vestido: { label: 'Vestido', en: 'knee-length dress' }, vestido_largo: { label: 'Vestido largo', en: 'floor-length gown' } },
  outer: { ninguno: { label: 'Nada encima', en: '' }, americana: { label: 'Americana', en: 'tailored blazer' }, cazadora: { label: 'Cazadora', en: 'leather jacket' }, abrigo: { label: 'Abrigo', en: 'long overcoat' }, chaleco: { label: 'Chaleco', en: 'waistcoat' } },
  bottom: { vaquero: { label: 'Vaquero', en: 'jeans' }, traje: { label: 'De traje', en: 'suit trousers' }, ancho: { label: 'Pantalón ancho', en: 'wide-leg trousers' }, jogger: { label: 'Jogger', en: 'joggers' }, bermuda: { label: 'Bermuda', en: 'knee-length shorts' }, falda_midi: { label: 'Falda midi', en: 'midi skirt' }, falda_larga: { label: 'Falda larga', en: 'long skirt' } },
  shoes: { zapatillas: { label: 'Zapatillas', en: 'sneakers' }, botas: { label: 'Botas', en: 'boots' }, zapatos: { label: 'Zapatos', en: 'dress shoes' }, tacon: { label: 'Tacón', en: 'heels' } },
  pattern: { liso: { label: 'Liso', en: 'plain' }, rayas: { label: 'Rayas', en: 'striped' }, cuadros: { label: 'Cuadros', en: 'checked' }, lunares: { label: 'Lunares', en: 'polka-dot' }, punto: { label: 'Punto', en: 'chunky knit' }, vaquero: { label: 'Tejano', en: 'denim' } },
  glasses: { ninguna: { label: 'Sin gafas', en: '' }, redondas: { label: 'Redondas', en: 'round glasses' }, cuadradas: { label: 'Cuadradas', en: 'square glasses' }, aviador: { label: 'Aviador', en: 'aviator glasses' }, de_sol: { label: 'De sol', en: 'dark sunglasses' } },
  hat: { ninguno: { label: 'Sin nada', en: '' }, gorra: { label: 'Gorra', en: 'baseball cap' }, gorro: { label: 'Gorro', en: 'beanie' }, sombrero: { label: 'Sombrero', en: 'fedora' } },
  earrings: { ninguno: { label: 'Sin pendientes', en: '' }, perla: { label: 'Perla', en: 'pearl stud earrings' }, aro: { label: 'Aro', en: 'hoop earrings' } },
};
export const label = (group: string, key: string) => L[group]?.[key]?.label ?? key;
export const en = (group: string, key: string) => L[group]?.[key]?.en ?? key;

/**
 * IA externas admitidas. Solo entran proveedores cuyo filtro de contenido no se puede desactivar,
 * y las direcciones son fijas: no hay forma de apuntar esto a un modelo sin filtro desde los ajustes.
 */
export const PROVIDERS = ['google', 'openai', 'xai', 'bfl', 'anthropic', 'mistral'] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_NAME: Record<Provider, string> = { google: 'Google', openai: 'OpenAI', xai: 'Grok', bfl: 'FLUX', anthropic: 'Claude', mistral: 'Mistral' };
/** IA opcionales: no salen en Ajustes hasta que se añaden con «Añadir otra IA». */
export const EXTRA_PROVIDERS: readonly Provider[] = ['bfl', 'anthropic', 'mistral'];
export const KINDS = ['image', 'video', 'text'] as const;
export type Kind = (typeof KINDS)[number];
/** `listed`: si el proveedor lo incluye en la lista de tu clave; null si no se sabe. `custom`: añadido desde el panel. */
export type ModelInfo = { id: string; name: string; provider: Provider; kind: Kind; strengths: string; speed: 1 | 2 | 3; quality: 1 | 2 | 3; refs: number; custom?: boolean };
export type Model = ModelInfo & { ready: boolean; listed: boolean | null };
/**
 * Familias de modelos que la app sabe usar de cada proveedor. Un modelo nuevo se puede añadir desde el panel
 * si es de una de estas familias y la clave lo ofrece: nunca se escribe un nombre ni una dirección a mano.
 */
const NOT_TEXT = /image|banana|omni|tts|live|audio|embed|robot|computer|codex|search|transcri|realtime|imagine|vision-preview/;
export const kindOf = (p: Provider, id: string): Kind | null => {
  if (p === 'google') return /^gemini-[\w.-]*(image|nano-banana)/.test(id) ? 'image' : /^gemini-omni/.test(id) ? 'video' : /^gemini-[\w.-]*(flash|pro)/.test(id) && !NOT_TEXT.test(id) ? 'text' : null;
  if (p === 'openai') return /^gpt-image-/.test(id) ? 'image' : /^gpt-\d/.test(id) && !NOT_TEXT.test(id) ? 'text' : null;
  if (p === 'bfl') return null; // FLUX no da lista de modelos: solo se usan los de serie
  if (p === 'anthropic') return /^claude-[\w-]+$/.test(id) ? 'text' : null;
  if (p === 'mistral') return /^(mistral-(large|medium|small)|ministral)-/.test(id) && !NOT_TEXT.test(id) ? 'text' : null;
  return /^grok-imagine-image/.test(id) ? 'image' : /^grok-imagine-video/.test(id) ? 'video' : /^grok-\d/.test(id) && !NOT_TEXT.test(id) ? 'text' : null;
};
export type EngineChoice = { use: Record<Kind, Provider | ''>; models: Record<string, string> };
/** Modelo que toca usar: el pedido aquí; si no, el de la IA elegida para eso; si no, el primero con clave. */
export function chooseModel<M extends Model>(all: M[], e: EngineChoice, kind: Kind, here = ''): M | undefined {
  const ok = all.filter((m) => m.kind === kind && m.ready), own = ok.find((m) => m.id === here); if (own) return own;
  const p = PROVIDERS.find((x) => x === e.use[kind] && ok.some((m) => m.provider === x)) ?? PROVIDERS.find((x) => ok.some((m) => m.provider === x));
  return p && bestOf(ok, e, kind, p);
}
export function bestOf<M extends Model>(all: M[], e: EngineChoice, kind: Kind, p: Provider): M | undefined { const c = all.filter((m) => m.kind === kind && m.provider === p); return c.find((m) => m.id === e.models[`${p}.${kind}`]) ?? c.find((m) => m.listed !== false) ?? c[0]; }

export const MODELS: ModelInfo[] = [
  { id: 'gemini-nano-banana-3', name: 'Nano Banana 3', provider: 'google', kind: 'image', strengths: 'El más nuevo de Google. Buen parecido entre fotos y muchas referencias.', speed: 3, quality: 3, refs: 14 },
  { id: 'gemini-nano-banana-2.1', name: 'Nano Banana 2.1', provider: 'google', kind: 'image', strengths: 'La versión anterior, equilibrada.', speed: 3, quality: 2, refs: 14 },
  { id: 'gemini-3-pro-image', name: 'Nano Banana Pro', provider: 'google', kind: 'image', strengths: 'El más cuidadoso de Google con composiciones complejas y ediciones por pasos.', speed: 1, quality: 3, refs: 14 },
  { id: 'gemini-3.1-flash-lite-image', name: 'Nano Banana 2 Lite', provider: 'google', kind: 'image', strengths: 'Rápido y barato para borradores. Peor con varias referencias.', speed: 3, quality: 1, refs: 4 },
  { id: 'gpt-image-2.6-sunburst', name: 'GPT Image 2.6 Sunburst', provider: 'openai', kind: 'image', strengths: 'Trabajo detallado y ediciones precisas con máscara.', speed: 1, quality: 3, refs: 16 },
  { id: 'gpt-image-2.6-flare', name: 'GPT Image 2.6 Flare', provider: 'openai', kind: 'image', strengths: 'Para iterar deprisa probando ideas.', speed: 3, quality: 2, refs: 16 },
  { id: 'gemini-omni-1.1-flash', name: 'Gemini Omni Flash 1.1', provider: 'google', kind: 'video', strengths: 'Anima una foto con movimiento y sonido.', speed: 2, quality: 3, refs: 3 },
  { id: 'grok-imagine-image-2.0', name: 'Grok Imagine 2.0', provider: 'xai', kind: 'image', strengths: 'Sigue bien las instrucciones. Admite hasta 5 referencias.', speed: 3, quality: 2, refs: 5 },
  { id: 'grok-imagine-video-1.5', name: 'Grok Imagine Video 1.5', provider: 'xai', kind: 'video', strengths: 'Anima una foto hasta en 1080p.', speed: 2, quality: 3, refs: 1 },
  { id: 'grok-imagine-video-1.5-lite', name: 'Grok Imagine Video 1.5 Lite', provider: 'xai', kind: 'video', strengths: 'Más barato, en 720p.', speed: 3, quality: 2, refs: 1 },
  { id: 'gemini-flash-latest', name: 'Gemini Flash', provider: 'google', kind: 'text', strengths: 'Describe estilos y mejora prompts.', speed: 3, quality: 2, refs: 4 },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', provider: 'openai', kind: 'text', strengths: 'El más barato de OpenAI. Sobra para describir estilos.', speed: 3, quality: 2, refs: 4 },
  { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', provider: 'openai', kind: 'text', strengths: 'Más cuidado con los matices.', speed: 2, quality: 3, refs: 4 },
  { id: 'grok-4.7', name: 'Grok 4.7', provider: 'xai', kind: 'text', strengths: 'Describe estilos y mejora prompts.', speed: 2, quality: 3, refs: 4 },
  { id: 'flux-3-image', name: 'FLUX 3', provider: 'bfl', kind: 'image', strengths: 'De Black Forest Labs. Combina hasta 10 referencias.', speed: 2, quality: 3, refs: 10 },
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', provider: 'anthropic', kind: 'text', strengths: 'Lee fotos con detalle y redacta buenos prompts.', speed: 2, quality: 3, refs: 4 },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', provider: 'anthropic', kind: 'text', strengths: 'El más rápido y barato de Claude.', speed: 3, quality: 2, refs: 4 },
  { id: 'mistral-small-latest', name: 'Mistral Small', provider: 'mistral', kind: 'text', strengths: 'Europeo y económico. También lee fotos.', speed: 3, quality: 2, refs: 4 },
  { id: 'mistral-large-4-0', name: 'Mistral Large 4', provider: 'mistral', kind: 'text', strengths: 'El más capaz de Mistral.', speed: 2, quality: 3, refs: 4 },
];
