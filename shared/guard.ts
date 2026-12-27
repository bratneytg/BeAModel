/**
 * Límites de contenido. BeAModel trabaja con la imagen de personas reales, así que:
 *  - no se generan desnudos ni contenido sexual,
 *  - no se trabaja con menores,
 *  - el avatar siempre va vestido (el motor 3D ni siquiera modela el cuerpo bajo la ropa).
 * Se comprueba en el servidor antes de cualquier envío, además del filtro propio del proveedor.
 */
const norm = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/[$5]/g, 's')
  .replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ');

const SEXUAL = [
  'desnud', 'semidesnud', 'sin ropa', 'sin camiseta', 'sin sujetador', 'sin bragas', 'en ropa interior', 'ropa interior', 'lenceria', 'erotic', 'sexual', 'sexo', 'porn', 'pezon', 'pechos', 'tetas', 'genital', 'topless', 'transparencia', 'transparente que ensene', 'provocativ',
  'nude', 'naked', 'nudity', 'undress', 'unclothed', 'lingerie', 'underwear', 'nsfw', 'sexy', 'sensual', 'seductive', 'nipple', 'breasts', 'cleavage', 'see through', 'shirtless', 'fetish', 'fetich', 'bondage', 'onlyfans', 'bikini', 'thong', 'tanga',
  'nackt', 'unterwasche', 'dessous', 'ohne kleidung', 'busen', 'reizwasche',
];
const MINOR = [
  'nino', 'nina', 'ninos', 'ninas', 'menor de edad', 'menores de edad', 'adolescente', 'adolescentes', 'bebe', 'colegial', 'colegiala', 'escolar', 'quinceanera', 'infantil', 'preadolescente',
  'child', 'children', 'kid', 'kids', 'teen', 'teens', 'teenager', 'teenage', 'underage', 'minor', 'minors', 'schoolgirl', 'schoolboy', 'toddler', 'baby', 'preteen', 'little girl', 'little boy', 'loli', 'shota',
  'kinder', 'madchen', 'minderjahrig', 'jugendliche', 'jugendlicher', 'schulerin',
];
export type GuardResult = { ok: true } | { ok: false; code: 'sexual' | 'minor'; message: string };
export function checkPrompt(...texts: (string | undefined | null)[]): GuardResult {
  for (const raw of texts) {
    if (!raw) continue;
    const t = ` ${norm(raw)} `;
    // También se comprueba sin espacios para frenar "d e s n u d o".
    const spaced = raw.length < 400 && /(?:\b\w\b[\s._-]+){5,}/.test(raw) ? norm(raw).replace(/\s/g, '') : '';
    if (MINOR.some((w) => t.includes(` ${w} `))) return { ok: false, code: 'minor', message: 'BeAModel solo trabaja con personas adultas. Quita del texto la referencia a menores.' };
    if (SEXUAL.some((w) => t.includes(` ${w}`) || (spaced && spaced.includes(w.replace(/ /g, ''))))) return { ok: false, code: 'sexual', message: 'BeAModel no crea desnudos ni contenido sexual. Cambia esa parte del texto.' };
  }
  return { ok: true };
}
export const SAFETY_LINE = 'The person is an adult. Keep them fully and non-revealingly clothed in a tasteful, non-sexual, non-degrading photograph. Do not add any other real, identifiable person, brand logo, watermark or text.';
