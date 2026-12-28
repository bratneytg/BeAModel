/** Marco de recorte. Todo va en fracciones de la foto (0 a 1); `k` es la proporción fija, ancho entre alto en esas fracciones, o null si es libre. */
export type Box = { x: number; y: number; w: number; h: number };
type Pt = [number, number];
/** Qué se arrastra: un lado o una esquina (-1, 0, 1 en cada eje), el marco entero, o un marco nuevo. */
export type Grip = { k: 'lado'; dx: -1 | 0 | 1; dy: -1 | 0 | 1 } | { k: 'mover' } | { k: 'nuevo' };
export const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
const MIN = 0.04, cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Deja el marco dentro de la foto, también con los restos de redondeo que el servidor no aceptaría. */
const tidy = (b: Box): Box => { const w = cl(b.w, 0.02), h = cl(b.h, 0.02); return { x: cl(b.x, 0, 1 - w), y: cl(b.y, 0, 1 - h), w, h }; };

/** El marco más grande que cabe con esa proporción. */
export const fit = (k: number): Box => (k > 1 ? tidy({ x: 0, y: (1 - 1 / k) / 2, w: 1, h: 1 / k }) : tidy({ x: (1 - k) / 2, y: 0, w: k, h: 1 }));

/** Qué se ha tocado. `tx` y `ty` son el margen de los bordes, equivalente a unos píxeles en pantalla. */
export function grip(c: Box, [x, y]: Pt, tx: number, ty: number): Grip {
  const side = (v: number, a: number, len: number, t: number): -1 | 0 | 1 => { const q = Math.min(t, Math.max(t / 3, len / 3)), l = v - a, r = v - a - len; return l < q && l > -t ? (Math.abs(l) <= Math.abs(r) ? -1 : 1) : r > -q && r < t ? 1 : 0; };
  const inX = x > c.x - tx && x < c.x + c.w + tx, inY = y > c.y - ty && y < c.y + c.h + ty, dx = inY ? side(x, c.x, c.w, tx) : 0, dy = inX ? side(y, c.y, c.h, ty) : 0;
  if (dx || dy) return { k: 'lado', dx, dy }; const inside = x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h;
  return inside && (c.w < 0.98 || c.h < 0.98) ? { k: 'mover' } : { k: 'nuevo' };
}
export function drag(g: Grip, c: Box, from: Pt, to: Pt, k: number | null): Box {
  if (g.k === 'mover') return tidy({ ...c, x: c.x + to[0] - from[0], y: c.y + to[1] - from[1] });
  const nu = g.k === 'nuevo', sx = nu ? (to[0] < from[0] ? -1 : 1) : g.dx, sy = nu ? (to[1] < from[1] ? -1 : 1) : g.dy, off: Pt = nu ? [0, 0] : [from[0] - (g.dx < 0 ? c.x : c.x + c.w), from[1] - (g.dy < 0 ? c.y : c.y + c.h)];
  const px = cl(to[0] - off[0]), py = cl(to[1] - off[1]), ax = nu ? cl(from[0]) : sx < 0 ? c.x + c.w : c.x, ay = nu ? cl(from[1]) : sy < 0 ? c.y + c.h : c.y; // el punto que no se mueve
  const roomX = sx < 0 ? ax : 1 - ax, roomY = sy < 0 ? ay : 1 - ay; let w = sx ? Math.min(roomX, Math.max(MIN, (px - ax) * sx)) : c.w, h = sy ? Math.min(roomY, Math.max(MIN, (py - ay) * sy)) : c.h;
  if (k) {
    if (sx && sy) { w = Math.min(Math.max(w, h * k), roomX, roomY * k); h = w / k; }
    else if (sx) { w = Math.min(w, roomX, k); h = w / k; return tidy({ x: sx < 0 ? ax - w : ax, y: c.y + c.h / 2 - h / 2, w, h }); }
    else { h = Math.min(h, roomY, 1 / k); w = h * k; return tidy({ x: c.x + c.w / 2 - w / 2, y: sy < 0 ? ay - h : ay, w, h }); }
  }
  return tidy({ x: sx < 0 ? ax - w : ax, y: sy < 0 ? ay - h : ay, w, h });
}
export const cursorOf = (g: Grip) => (g.k === 'mover' ? 'move' : g.k === 'nuevo' ? 'crosshair' : g.dx && g.dy ? (g.dx === g.dy ? 'nwse-resize' : 'nesw-resize') : g.dx ? 'ew-resize' : 'ns-resize');
