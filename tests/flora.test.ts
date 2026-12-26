import { expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { STRIDE, treesOf, undergrowthOf } from '../src/sim/flora';
it('plants are the same every time and dense', () => {
  const a = new World(4), b = new World(4);
  const t = treesOf(a, 2, 3), u = undergrowthOf(a, 2, 3);
  b.heights(9, 9); undergrowthOf(b, 1, 1);
  expect(Array.from(treesOf(b, 2, 3).trees)).toEqual(Array.from(t.trees));
  expect(Array.from(undergrowthOf(b, 2, 3))).toEqual(Array.from(u));
  let n = 0, m = 0; const t0 = performance.now();
  for (let i = 0; i < 12; i++) { const q = treesOf(a, i, 0); n += q.nTrees; m += undergrowthOf(a, i, 0).length / STRIDE; }
  console.log('trees/chunk', n / 12, 'under/chunk', m / 12, 'ms/chunk', (performance.now() - t0) / 12);
  expect(n / 12).toBeGreaterThan(50); expect(m / 12).toBeGreaterThan(3000);
});
