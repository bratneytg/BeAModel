/** Ambientaciones: lugares sin nadie, para usarlos de fondo en una sesión. */
import { z } from 'zod';
import { ASPECTS } from './schema.ts';

export const PlaceInput = z.object({ text: z.string().trim().min(3).max(2000), name: z.string().trim().max(60).default(''), aspect: z.enum(ASPECTS).default('4:5'), real: z.boolean().default(true), model: z.string().max(80).default(''), count: z.number().int().min(1).max(4).default(1) }).strict();
export type PlaceInput = z.infer<typeof PlaceInput>;

const REAL_PLACE = `Acabado de foto real. Si la descripción pide otra cosa, manda la descripción.
Foto hecha con el móvil a la altura de los ojos, unos 26 mm, casi todo enfocado. Solo la luz que hay en el sitio, algo desigual, con alguna zona clara un poco quemada y ruido natural en las sombras. Colores neutros, sin filtros. Un lugar usado de verdad: objetos cotidianos, superficies gastadas, roces, cosas sin alinear. Sombras, reflejos y perspectiva coherentes con la misma luz.`;
/** Sin personas siempre: aunque la descripción hable de alguien, solo se crea el lugar. */
export const EMPTY_LINE = 'The place is empty: no people, faces, silhouettes, body parts, mannequins, or portraits on walls or screens. If the description mentions anyone, leave them out and create only the place. No brand logos, watermarks or readable text.';
/** Retocar un lugar que ya existe: cambia solo lo pedido y conserva el resto. */
export const PlaceEdit = z.object({ prompt: z.string().trim().min(3).max(1500), model: z.string().max(80).default('') }).strict();
export const buildPlaceEdit = (request: string) => [
  'Edit this photograph of a place as requested, changing only what is asked. Keep the same camera position, framing, perspective, layout, objects and light for everything the request does not mention. The result must look like the same real photograph, not a new place.',
  `Request: ${request}`, 'Do not add any people, faces, silhouettes or mannequins, even if the request mentions them. No brand logos, watermarks or new readable text.',
].join('\n');
export const buildPlacePrompt = (p: Pick<PlaceInput, 'text' | 'aspect' | 'real'>) => [
  'Create one realistic photograph of an empty location, to be used as the setting of a photo session. Leave clear, believable room at a natural distance where one person could later stand or sit.',
  `Description of the place. Follow it exactly: ${p.text}`,
  p.real ? REAL_PLACE : '', `Aspect ratio ${p.aspect}.`, EMPTY_LINE,
].filter(Boolean).join('\n');
