import { effective, textRules, uses, type Look, type ShootCfg } from './schema.ts';
import { en } from './catalog.ts';
import { SAFETY_LINE } from './guard.ts';

const NAMES: [string, number, number, number][] = [
  ['black', 20, 20, 22], ['charcoal', 60, 62, 68], ['grey', 128, 128, 128], ['light grey', 200, 200, 200], ['white', 245, 245, 243], ['cream', 233, 226, 208], ['beige', 205, 185, 150], ['brown', 105, 70, 45], ['tan', 180, 130, 90],
  ['red', 200, 40, 40], ['burgundy', 110, 25, 45], ['coral', 240, 120, 95], ['orange', 235, 130, 40], ['mustard', 205, 160, 50], ['yellow', 240, 215, 70], ['olive', 110, 110, 55], ['green', 60, 140, 75], ['dark green', 25, 70, 50], ['mint', 170, 220, 195],
  ['teal', 30, 125, 125], ['light blue', 150, 195, 230], ['blue', 50, 95, 190], ['navy', 28, 38, 75], ['denim blue', 60, 85, 115], ['purple', 110, 60, 150], ['lavender', 190, 170, 220], ['pink', 240, 160, 185], ['magenta', 215, 50, 130], ['blonde', 215, 180, 115], ['copper', 175, 90, 50],
];
export function colorName(h: string): string {
  const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
  let best = 'grey', d = 1e9;
  for (const [n, R, G, B] of NAMES) { const k = (r - R) ** 2 * 0.9 + (g - G) ** 2 * 1.3 + (b - B) ** 2 * 0.8; if (k < d) { d = k; best = n; } }
  return best;
}

export function describeLook(l: Look): string {
  const p: string[] = [];
  if (l.natural) p.push('hair and facial hair exactly as in the reference photos'); else p.push(`${colorName(l.hair.color)} hair in a ${en('hair', l.hair.style)}${l.hair.highlights ? ` with ${colorName(l.hair.highlights)} highlights` : ''}`);
  if (!l.natural) p.push(l.beard.style === 'ninguna' ? 'clean-shaven' : en('beard', l.beard.style));
  if (l.makeup.lips) p.push(`${colorName(l.makeup.lips)} lipstick`);
  if (l.makeup.eyes) p.push(`${colorName(l.makeup.eyes)} eyeshadow`);
  const garment = (g: { type: string; color: string; pattern: string }, group: string) => `${colorName(g.color)} ${g.pattern === 'liso' || g.pattern === 'vaquero' ? '' : en('pattern', g.pattern) + ' '}${en(group, g.type)}`;
  const dress = l.top.type.startsWith('vestido');
  p.push(`wearing a ${garment(l.top, 'top')}`);
  if (l.outer.type !== 'ninguno') p.push(`under a ${garment(l.outer, 'outer')}`);
  if (!dress) p.push(garment(l.bottom, 'bottom'));
  p.push(garment(l.shoes, 'shoes'));
  if (l.glasses.type !== 'ninguna') p.push(en('glasses', l.glasses.type));
  if (l.hat.type !== 'ninguno') p.push(`${colorName(l.hat.color)} ${en('hat', l.hat.type)}`);
  if (l.earrings.type !== 'ninguno') p.push(en('earrings', l.earrings.type));
  return p.join(', ');
}

const pct = (v: number, a: string, b: string) => (v > 12 ? a : v < -12 ? b : '');
export function describeStyle(c: ShootCfg['style']): string {
  const a = c.adjust;
  const bits = [c.descriptor, a.mono > 50 ? 'black and white' : '', pct(a.contrast, 'punchy contrast', 'low contrast'), pct(a.temperature, 'warm tones', 'cool tones'), pct(a.saturation, 'rich saturated colour', 'muted colour'), a.fade > 20 ? 'faded matte blacks' : '', a.grain > 20 ? 'visible film grain' : '', a.glow > 20 ? 'soft glowing highlights' : ''];
  return bits.filter(Boolean).join(', ');
}

/** «Foto real»: lo que hace que una imagen parezca sacada con un móvil y no en un estudio. El usuario solo escribe la escena. */
export const REAL_PHOTO = `Acabado de foto real. Si el texto anterior pide otra cosa, manda el texto.
Foto espontánea hecha con el móvil por alguien conocido, no una sesión de fotos. Cámara principal del móvil, unos 26 mm, casi todo enfocado: el fondo se distingue bien, sin desenfoque artificial. Solo la luz que hay en el sitio, algo desigual, con alguna zona clara un poco quemada y ruido natural en las sombras. Colores neutros, algo apagados, sin filtros.
Piel real, sin cambiar sus rasgos: poros visibles, líneas finas, tono algo desigual, un poco de brillo en la nariz y la frente, sin retoque. Asimetría natural en la cara. Pelo con mechones sueltos. Ropa con arrugas y pliegues de verdad. Cuerpo relajado, sin posar, a mitad de un gesto, sin mirar a la cámara.
Un lugar vivido: objetos cotidianos, superficies gastadas, roces, cosas sin alinear. Encuadre algo descentrado, con algo cortado en el borde. Sombras, reflejos y perspectiva coherentes con la misma luz.`;
export const REAL_AVOID = 'luz de estudio, retoque de belleza, piel lisa de plástico, simetría perfecta, desenfoque falso, HDR, resplandor, color de cine, exceso de nitidez, fondo vacío e impecable, letras o carteles ilegibles, dedos de más';

/** Retocar una foto con palabras. Detrás de ella van `own` fotos de la misma persona y `extra` imágenes de apoyo, en ese orden. */
export function buildEditPrompt(request: string, own = 0, extra = 0): string {
  const span = (from: number, n: number) => (n === 1 ? `Image ${from}` : `Images ${from} to ${from + n - 1}`), tail = (n: number) => (n === 1 ? 'is' : 'are');
  return [
    "Edit the first image as requested, changing only what is asked and keeping the person's identity, face and proportions. Keep its framing, light and everything else identical. The result is the first image corrected, never a collage.",
    own ? `${span(2, own)} ${tail(own)} of that same person: use them only to correct their likeness, hair or details where the request asks for it.` : '',
    extra ? `${span(2 + own, extra)} ${tail(extra)} visual reference for the request, such as an object, garment, hairstyle, texture, colour or place: take only the detail that is asked for and adapt it to the light and perspective of the first image. Never copy the face, body or identity of anyone who appears there. The user may call them "imagen 1", "imagen 2" and so on, counting from ${extra === 1 ? 'this one' : 'the first of these'}.` : '',
    `Request: ${request}`, SAFETY_LINE,
  ].filter(Boolean).join('\n');
}

/** Prompt completo para una foto de la sesión. `i` elige la pose. Si hay texto, solo entran los ajustes activados a propósito. */
export function buildPrompt(raw: ShootCfg, look: Look, i: number, opts: { guide: boolean; background: boolean; refs: number; base?: boolean }): string {
  const cfg = effective(raw), text = textRules(raw), real = text && raw.real, on = (g: Parameters<typeof uses>[1]) => uses(raw, g);
  const s = cfg.scene, l = cfg.light, c = cfg.camera;
  const pose = cfg.acting.poses[i % cfg.acting.poses.length]!;
  const lines = [
    `Create one realistic ${text ? '' : 'editorial '}photograph of the person in the first ${opts.refs} reference photo${opts.refs > 1 ? 's, which all show that same person from different angles' : ''}. Preserve their face, age, skin tone and proportions faithfully; do not beautify or change identity.`,
    opts.base && opts.refs > 1 ? 'The first reference photo is the starting point chosen for this session: take the person\'s current hair, make-up and overall look from it. The other references only confirm identity.' : '',
    text ? `Photographer's brief. Follow it exactly, it decides the photo: ${cfg.prompt}\nWhatever the brief does not mention, choose it to suit the brief.` : '',
    real ? REAL_PHOTO : '',
    opts.guide ? 'The next image is a 3D mock-up: use it only as a guide for pose, framing, garments, hair shape and light direction. Do not copy its rendered look; the result must look like a real camera photo.' : '',
    opts.background ? 'The last image is the location: keep it recognisable as that same place and put the person inside it, at a believable scale, with matching perspective, light, shadows and reflections. Ignore anyone who appears in that image.' : '',
    on('scene') ? `Setting: ${en('set', s.set)}${s.set === 'foto' ? '' : `, dominant colour ${colorName(s.color)} with ${colorName(s.accent)} accents`}.` : '',
    on('light') && !(opts.background && l.preset === 'suave') ? `Lighting: ${en('light', l.preset)}${l.preset === 'neon' ? ` in ${colorName(l.gelA)} and ${colorName(l.gelB)}` : ''}${l.warmth > 0.25 ? ', warm' : l.warmth < -0.25 ? ', cool' : ''}.` : '',
    on('camera') ? `Camera: ${en('framing', c.framing)}, ${Math.round(c.lens)}mm lens at f/${c.aperture.toFixed(1)}${Math.abs(c.tilt) > 8 ? (c.tilt > 0 ? ', from slightly above' : ', from a low angle') : ''}${Math.abs(c.roll) > 5 ? ', tilted horizon' : ''}${Math.abs(c.orbit) > 20 ? `, camera moved ${Math.abs(Math.round(c.orbit))} degrees around the person to their ${c.orbit > 0 ? 'left' : 'right'} side` : ''}, aspect ratio ${c.aspect}.` : `Aspect ratio ${c.aspect}.`,
    on('acting') ? `Pose: ${en('pose', pose)}. Expression: ${en('expression', cfg.acting.expression)}.` : '',
    on('look') ? `Appearance: ${describeLook(look)}.` : `Hair${opts.base ? ', make-up and clothing as in the first reference photo' : ' as in the reference photos'} unless the brief says otherwise${opts.base ? '' : '; clothing as the brief says, or everyday clothes that suit it'}.`,
    on('style') && describeStyle(cfg.style) ? `Style: ${describeStyle(cfg.style)}.` : '',
    cfg.avoid || real ? `Avoid: ${[cfg.avoid, real ? REAL_AVOID : ''].filter(Boolean).join(', ')}` : '',
    cfg.output.count > 1 ? `This is frame ${i + 1} of a series; vary the moment slightly but keep wardrobe, location and light consistent.` : '',
    SAFETY_LINE,
  ];
  return lines.filter(Boolean).join('\n');
}

/** Traduce órdenes sencillas a ajustes, sin IA: "más cálido, blanco y negro, menos contraste". */
export function promptToAdjust(text: string): { changes: Record<string, number>; understood: string[]; background?: 'gris' | 'desenfoque' | 'color'; unknown: boolean } {
  const t = ' ' + text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase() + ' ';
  const changes: Record<string, number> = {}, understood: string[] = [];
  const amount = (around: string) => (/\b(mucho|muy|bastante|very|much|fuerte)\b/.test(around) ? 45 : /\b(poco|algo|ligeramente|leve|slightly|sutil)\b/.test(around) ? 12 : 26);
  const parts = t.split(/,|;|\.| y (?!negro)| and (?!white)|\n/);
  let background: 'gris' | 'desenfoque' | 'color' | undefined;
  const rules: [RegExp, string, number, string][] = [
    [/calid|warm|dorad/, 'temperature', 1, 'más cálido'], [/fri[oa]|cool|azulad/, 'temperature', -1, 'más frío'],
    [/contrast/, 'contrast', 1, 'contraste'], [/brill|clar[oa]|lumin|bright|exposicion/, 'exposure', 1, 'luz'], [/oscur|dark/, 'exposure', -1, 'más oscuro'],
    [/satura|vivo|color intenso|vivid/, 'vibrance', 1, 'color'], [/apagad|desatur|muted/, 'saturation', -1, 'color apagado'],
    [/nitid|enfoc|sharp|detalle/, 'sharpness', 1, 'nitidez'], [/textura|clarid/, 'clarity', 1, 'claridad'], [/grano|grain|pelicula|film/, 'grain', 1, 'grano'],
    [/vinet|vignet/, 'vignette', -1, 'viñeta'], [/mate|desvaid|faded|vintage|retro/, 'fade', 1, 'negros suaves'], [/sombra|shadow/, 'shadows', 1, 'sombras'], [/luces altas|highlight/, 'highlights', 1, 'luces altas'], [/sonad|ensueno|dreamy|glow|resplandor/, 'glow', 1, 'resplandor'],
  ];
  for (const part of parts) {
    if (/blanco y negro|b\/n|black and white|monocrom/.test(part)) { changes.mono = 100; understood.push('blanco y negro'); continue; }
    if (/(desenfo|difumin|blur).*(fondo|background)|(fondo|background).*(desenfo|difumin|blur|borros)/.test(part)) { background = 'desenfoque'; understood.push('fondo desenfocado'); continue; }
    if (/(fondo|background).*(gris|blanco y negro|sin color)/.test(part)) { background = 'gris'; understood.push('fondo sin color'); continue; }
    for (const [re, key, sign, name] of rules) if (re.test(part)) {
      const less = /\b(menos|quita|baja|reduce|sin|less|suaviza)\b/.test(part) ? -1 : 1;
      changes[key] = (changes[key] ?? 0) + sign * less * amount(part); understood.push(less < 0 ? `menos ${name}` : name); break;
    }
  }
  return { changes, understood, background, unknown: understood.length === 0 };
}
