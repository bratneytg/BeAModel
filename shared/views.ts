/**
 * Modelo de una persona: un juego de fotos hechas con IA, siempre con la misma luz y el mismo fondo,
 * que la enseñan desde todos los lados. Son la base de las sesiones y los vídeos.
 */
import type { Look, ShootCfg } from './schema.ts';
import { describeLook } from './prompt.ts';
import { SAFETY_LINE } from './guard.ts';

type Angle = { label: string; en: string; aspect: '3:4' | '2:3' };
export const ANGLES = {
  perfil_izq: { label: 'Perfil izquierdo', aspect: '3:4', en: 'head-and-shoulders portrait in exact left profile (90 degrees): the nose points to the left edge of the frame, only one eye visible' },
  tres_izq: { label: 'Tres cuartos izquierda', aspect: '3:4', en: 'head-and-shoulders portrait turned 45 degrees: the nose points towards the left side of the frame, both eyes visible' },
  frente: { label: 'De frente', aspect: '3:4', en: 'head-and-shoulders portrait facing the camera straight on, eyes looking at the lens' },
  tres_der: { label: 'Tres cuartos derecha', aspect: '3:4', en: 'head-and-shoulders portrait turned 45 degrees: the nose points towards the right side of the frame, both eyes visible' },
  perfil_der: { label: 'Perfil derecho', aspect: '3:4', en: 'head-and-shoulders portrait in exact right profile (90 degrees): the nose points to the right edge of the frame, only one eye visible' },
  espalda: { label: 'De espaldas', aspect: '3:4', en: 'head-and-shoulders view from directly behind, showing the back of the hair, face not visible' },
  cuerpo: { label: 'Cuerpo entero', aspect: '2:3', en: 'full-body shot from head to shoes, standing relaxed and facing the camera, whole figure inside the frame' },
  cuerpo_lado: { label: 'Cuerpo de lado', aspect: '2:3', en: 'full-body shot from head to shoes, standing relaxed, body and face turned 45 degrees to the right side of the frame, whole figure inside the frame' },
} as const satisfies Record<string, Angle>;
export type AngleId = keyof typeof ANGLES;
export const ANGLE_IDS = Object.keys(ANGLES) as [AngleId, ...AngleId[]];
/** Los que se pueden recorrer girando a la persona, en orden. */
export const TURN: AngleId[] = ['perfil_izq', 'tres_izq', 'frente', 'tres_der', 'perfil_der'];
export const angleLabel = (a: string | null, note = '') => (a === 'extra' ? note || 'Extra' : ANGLES[a as AngleId]?.label ?? '');

/** `front`: la última imagen es la vista de frente ya hecha, para que todas sean la misma persona. */
export function buildViewPrompt(angle: string, note: string, look: Look, o: { refs: number; front: boolean }): string {
  const a = ANGLES[angle as AngleId];
  return [
    `Create one realistic studio reference photograph of the person in the first ${o.refs} reference photo${o.refs > 1 ? 's, which all show the same person' : ''}. It will be used as a casting model sheet, so accuracy matters more than beauty: keep the exact face shape, eyes, nose, mouth, ears, skin tone, marks, age and proportions. Do not beautify, slim, retouch or change identity.`,
    o.front ? 'The last image is the approved front view of this same model sheet: match its hair, clothing, light, background and colour exactly.' : '',
    a ? `View: ${a.en}. Neutral relaxed expression, mouth closed.` : `View: head-and-shoulders portrait. Variation requested: ${note}. Everything else stays the same.`,
    `Appearance: ${describeLook(look)}.`,
    'Plain light grey seamless background, large soft frontal light with no hard shadows, neutral colour, 85mm lens, everything in focus, natural skin texture with visible pores. Only one person and only one view in the image: no collage, no split panels, no text.',
    SAFETY_LINE,
  ].filter(Boolean).join('\n');
}
/** Qué vistas ayudan más a una foto concreta, de más a menos útil. */
export function viewsFor(cfg: Pick<ShootCfg, 'camera'>, pose: string): AngleId[] {
  const far = ['americano', 'entero', 'amplio'].includes(cfg.camera.framing), o = cfg.camera.orbit;
  if (pose === 'espalda' || Math.abs(o) > 130) return ['frente', 'espalda', far ? 'cuerpo' : 'tres_der', 'tres_izq'];
  if (pose === 'perfil' || Math.abs(o) > 60) return ['frente', o > 0 ? 'perfil_izq' : 'perfil_der', far ? 'cuerpo_lado' : 'tres_der', 'tres_izq'];
  return far ? ['frente', 'cuerpo', 'tres_der', 'tres_izq'] : ['frente', 'tres_der', 'tres_izq', 'cuerpo'];
}
