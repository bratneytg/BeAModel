import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditDoc, emptyEdit } from '@beamodel/shared';
import { FULL, drag, fit, grip, type Box } from '../../web/src/ui/crop.ts';

const near = (a: Box, b: number[], m = '') => [a.x, a.y, a.w, a.h].forEach((v, i) => assert.ok(Math.abs(v - b[i]!) < 1e-9, `${m} ${JSON.stringify(a)} ≠ ${b}`));
test('recorte: se dibuja, se mueve y se estira como se espera', () => {
  const g = (c: Box, p: [number, number]) => grip(c, p, 0.04, 0.04), c = { x: 0.2, y: 0.3, w: 0.4, h: 0.4 };
  assert.deepEqual(g(FULL, [0.5, 0.5]), { k: 'nuevo' }); assert.deepEqual(g(c, [0.4, 0.5]), { k: 'mover' }); assert.deepEqual(g(c, [0.9, 0.9]), { k: 'nuevo' }); assert.deepEqual(g(FULL, [-0.02, -0.02]), { k: 'lado', dx: -1, dy: -1 }, 'la esquina también se coge desde fuera'); assert.deepEqual(g(c, [0.61, 0.5]), { k: 'lado', dx: 1, dy: 0 });
  near(drag({ k: 'nuevo' }, FULL, [0.7, 0.8], [0.2, 0.3], null), [0.2, 0.3, 0.5, 0.5]); near(drag({ k: 'mover' }, c, [0.4, 0.5], [2, -2], null), [0.6, 0, 0.4, 0.4]); near(drag({ k: 'lado', dx: 1, dy: 0 }, c, [0.61, 0.5], [0.81, 0.9], null), [0.2, 0.3, 0.6, 0.4], 'sin salto al agarrar');
});
test('recorte: ningún arrastre se sale de la foto, rompe la proporción ni lo rechaza el servidor', () => {
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), pt = (): [number, number] => [r() * 1.6 - 0.3, r() * 1.6 - 0.3];
  for (const k of [null, 1, 0.45, 0.8, 1.25, 1.777, 2.2]) { let c = k ? fit(k) : FULL; for (let i = 0; i < 4000; i++) { const a = pt(), g = grip(c, a, 0.04, 0.05); c = drag(g, c, a, pt(), k); EditDoc.parse({ ...emptyEdit(), crop: c }); assert.ok(c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9); if (k && c.w > 0.021 && c.h > 0.021) assert.ok(Math.abs(c.w / c.h / k - 1) < 1e-6, `${k}: ${JSON.stringify(c)}`); } }
});
