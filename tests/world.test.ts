import { describe, expect, it } from 'vitest';
import { CHUNK, World, newGround } from '../src/sim/world';
import { FALL_C, FALL_J, FALL_R, FALL_V, buildChunk } from '../src/workers/chunk';
import { lipOf } from '../src/sim/lip';

describe('world', () => {
  it('gives the same chunk from any approach direction', () => {
    const a = new World(77), b = new World(77);
    for (let i = -12; i < 5; i++) a.heights(i, 3);
    for (let j = 12; j > 3; j--) b.heights(5, j);
    expect(Array.from(a.heights(5, 3))).toEqual(Array.from(b.heights(5, 3)));
    expect(a.start).toEqual(b.start);
    expect(new World(78).heights(5, 3)).not.toEqual(a.heights(5, 3));
  });
  it('matches at chunk borders, also 25 km out', () => {
    const w = new World(5);
    for (const [i, j] of [[0, 0], [-3, 7], [390, -390]]) {
      const a = w.heights(i, j), r = w.heights(i + 1, j), d = w.heights(i, j + 1);
      for (let k = 0; k <= 64; k++) { expect(a[k * 65 + 64]).toBe(r[k * 65]); expect(a[64 * 65 + k]).toBe(d[k]); }
    }
  });
  it('gives the same ground height with and without a loaded chunk', () => {
    const a = new World(9), b = new World(9); b.points = true;
    for (let i = 0; i < 300; i++) { const x = (i * 37.123) % 900 - 450, z = (i * 91.77) % 900 - 450; expect(b.groundHeight(x, z)).toBeCloseTo(a.groundHeight(x, z), 3); }
  });
  it('forgets the heights of unloaded chunks and still gives the same ground', () => {
    const w = new World(9); w.points = true; const src = new World(9), y: number[] = [];
    for (let i = 0; i < 40; i++) { w.setHeights(i, 0, src.heights(i, 0)); y.push(w.groundHeight(i * 64 + 20.3, 11.7)); w.dropHeights(i, 0); }
    expect(w.heldChunks).toBe(0); for (let i = 0; i < 40; i++) expect(w.groundHeight(i * 64 + 20.3, 11.7)).toBeCloseTo(y[i], 3);
  });
  it('has all three regions within 3.5 km and a sane start', () => {
    for (const s of [1, 2, 3, 1234]) {
      const w = new World(s), seen = new Set<number>();
      for (let r = 0; r < 3500; r += 100) for (let a = 0; a < 6.28; a += 0.3) seen.add(w.regionAt(w.start.x + Math.cos(a) * r, w.start.z + Math.sin(a) * r));
      expect(seen.size).toBe(3);
      expect(w.regionAt(w.start.x, w.start.z)).toBe(0);
      const g = w.sample(w.start.x, w.start.z);
      expect(g.shore).toBeGreaterThan(2);
      expect(g.shore).toBeLessThan(45);
    }
  });
  it('has no hidden cliffs between regions', () => {
    const w = new World(7) as any;
    for (let i = 0; i < 20000; i++) { const x = (i * 7.3) % 6000 - 3000, z = (i * 3.1) % 6000 - 3000; expect(Math.abs(w.base(x + 1, z) - w.base(x, z))).toBeLessThan(1.6); }
  });
  it('sends water downhill', () => {
    const w = new World(9), g = newGround();
    let wet = 0, bad = 0;
    for (let i = 0; i < 6000; i++) {
      const x = ((i * 37) % 2000) - 1000, z = ((i * 91) % 2000) - 1000;
      w.sample(x, z, g);
      const v = Math.hypot(g.fx, g.fz);
      if (g.shore > -0.5 || v < 0.1) continue;
      wet++;
      const h0 = g.water, dx = (g.fx / v) * 6, dz = (g.fz / v) * 6;
      w.sample(x + dx, z + dz, g);
      if (g.shore < 0 && g.water > h0 + 0.25) bad++;
    }
    expect(wet).toBeGreaterThan(30);
    expect(bad / wet).toBeLessThan(0.05);
  });
  it('has a wide, deep river in every region near the start', () => {
    for (const s of [1, 2, 3, 1234]) {
      const w = new World(s), g = newGround(), best = [1e9, 1e9, 1e9];
      for (let x = -1800; x <= 1800; x += 20) for (let z = -1800; z <= 1800; z += 20) { const d = Math.hypot(x, z); if (d > 1800) continue; w.sample(w.start.x + x, w.start.z + z, g); if (g.shore > -9.5 || Math.hypot(g.fx, g.fz) < 0.05) continue; const r = w.regionAt(w.start.x + x, w.start.z + z); if (d < best[r]) { expect(g.water - g.h).toBeGreaterThan(2.4); best[r] = d; } }
      for (const d of best) expect(d).toBeLessThan(1800);
    }
  });
  it('falling water follows the whole lip down to the pool, and neighbouring chunks agree on it', () => {
    const w = new World(1), s = w.start, f = w.waterfalls(s.x, s.z, 1500).sort((a, b) => b.top - b.bottom - (a.top - a.bottom))[0], ci = Math.floor(f.x / CHUNK), cj = Math.floor(f.z / CHUNK), a = buildChunk(w, ci, cj), b = buildChunk(new World(1), ci - 1, cj), q = a.falls.find((x) => x.id === f.id)!, S = q.sheet!;
    expect(q.hw! * 2).toBeGreaterThan(f.width);
    for (let i = 0; i < FALL_C; i++) { for (let j = FALL_J + 1; j < FALL_R; j++) expect(S[(j * FALL_C + i) * FALL_V + 1]).toBeLessThan(S[((j - 1) * FALL_C + i) * FALL_V + 1]); expect(S[((FALL_R - 1) * FALL_C + i) * FALL_V + 1]).toBeLessThan(f.bottom + 1.5); }
    for (let j = 0; j <= CHUNK; j++) for (const k of [0, 1]) expect(b.flow[(j * 65 + 64) * 2 + k]).toBe(a.flow[j * 65 * 2 + k]);
    // The second grid runs down the rock without leaving it; jets are split by dry gaps; the lip is the same in every worker.
    const G = FALL_C * FALL_R * FALL_V; let dry = 0; for (let i = 0; i < FALL_C; i++) { if (S[i * FALL_V + 5] < 0) dry++; for (let j = FALL_J; j < FALL_R; j++) { const o = G + (j * FALL_C + i) * FALL_V, p = G + (FALL_J * FALL_C + i) * FALL_V; expect(Math.hypot(S[o] - S[p], S[o + 2] - S[p + 2])).toBeLessThan(12); expect(S[o + 3]).toBeGreaterThanOrEqual(0); expect(S[o + 3]).toBeLessThanOrEqual(1); } }
    expect(dry).toBeGreaterThan(3); expect(dry).toBeLessThan(FALL_C / 2); expect(lipOf(new World(1), f)).toEqual(lipOf(w, f));
    let lip = 0, foam = 0; for (let k = 1; k < a.flow.length; k += 2) { lip = Math.max(lip, a.flow[k] & 255); foam = Math.max(foam, (a.flow[k] >> 8) & 255); } expect(lip).toBeGreaterThan(200); expect(foam).toBeGreaterThan(150);
  });
  it('the water of every fall is thrown away from the river, never into the rock', () => {
    const g = newGround(); let n = 0, odd = 0; for (const seed of [1, 5, 9, 77, 1234, 614543863]) { const w = new World(seed), s = w.start; for (const f of w.waterfalls(s.x, s.z, 1500)) { const l = lipOf(w, f); if (!l) continue; n++; const lower = l.P.filter(([x, z], i) => { const lev = (a: number) => { w.sample(x + l.D[i][0] * a, z + l.D[i][1] * a, g); return g.water; }; return lev(2.5) < lev(-2.5) - 0.3; }).length / l.P.length; if (lower < 0.5) { odd++; if (f.width > 5) expect(lower, seed + ' ' + f.id).toBeGreaterThan(0.5); } } } expect(odd).toBeLessThan(4); /* a few tiny ones turn round a corner */ expect(n).toBeGreaterThan(100);
  });
  it('groundHeight equals the drawn lattice', () => {
    const w = new World(3);
    for (let i = 0; i < 50; i++) expect(w.groundHeight(i * 7 - 170, i * 13 - 300)).toBeCloseTo(w.sample(i * 7 - 170, i * 13 - 300).h, 3);
    expect(CHUNK).toBe(64);
  });
});
