import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { Sim } from '../src/sim/sim';
import { NP, Small, active, trailOf } from '../src/sim/small';
import { treesOf } from '../src/sim/flora';

const make = (seed = 1) => { const w = new World(seed), s = new Sim(w); s.sync = true; return { w, s, small: new Small(w, s) }; };
/** One place per region with water close by, found by walking outwards. */
const places = (w: World) => { const out: { x: number; z: number }[] = []; for (let r = 0; r < 3000 && out.filter(Boolean).length < 3; r += 40) for (let a = 0; a < 6.28; a += r ? 40 / r : 7) { const x = Math.cos(a) * r, z = Math.sin(a) * r, k = w.regionAt(x, z); if (!out[k] && w.regions(x, z)[k] > 0.95) { const s = w.sample(x, z).shore; if (s > 1 && s < 6) out[k] = { x, z }; } } return out; };

describe('small life', () => {
  const { w, s, small } = make(), P = places(w);
  it('is always there by day in every region, whoever asks and in any order', () => {
    const other = make().small; for (const p of P) { const n = small.near(p.x, p.z, 40, 10, 0); expect(n).toBeGreaterThan(8); expect(small.census(p.x, p.z, 40, 10, 0).dragonfly).toBeGreaterThan(1); }
    for (const p of [...P].reverse()) expect(other.census(p.x, p.z, 40, 10, 0)).toEqual(small.census(p.x, p.z, 40, 10, 0));
    const p = P[0], night = small.census(p.x, p.z, 40, 1, 0), storm = small.census(p.x, p.z, 40, 10, 1); expect(night.dragonfly + night.butterfly + storm.dragonfly + storm.butterfly).toBe(0);
    expect(active.stream(18.7, 0)).toBeGreaterThan(0.9); expect(active.stream(12, 0) + active.stream(21, 0) + active.hunter(1, 0)).toBe(0); expect(active.hunter(22, 0)).toBeGreaterThan(0.2);
  });
  it('ant trails follow the ground, logs and trunks, and there is one near most places', () => {
    let n = 0, near = 0, up = 0; for (let i = -4; i < 5; i++) for (let j = -4; j < 5; j++) { const T = trailOf(w, i, j, treesOf(w, i, j).solids); if (!T) continue; n++; if (T.up) up++; expect(T.L).toBeGreaterThanOrEqual(6); expect(T.L).toBeLessThanOrEqual(20); for (let k = 0; k < NP; k++) { const [x, y, z] = [0, 1, 2].map((c) => T.p[k * 3 + c] + T.o[c]); expect(Number.isFinite(x + y + z)).toBe(true); expect(y).toBeGreaterThan(w.groundHeight(x, z) - 0.25); if (k) expect(Math.hypot(...[0, 1, 2].map((c) => T.p[k * 3 + c] - T.p[k * 3 - 3 + c]))).toBeLessThan(0.16); } }
    for (let k = 0; k < 40; k++) if (small.census(Math.sin(k * 7.1) * 250, Math.cos(k * 3.3) * 250, 40, 10, 0).trail) near++; expect(n).toBeGreaterThan(45); expect(up).toBeGreaterThan(8); expect(near).toBeGreaterThan(28);
  });
  it('never appears, vanishes or jumps in view, also when dusk and rain come', () => {
    const p = P[0], q = make().small; let bats = 0, sat = 0; const bad: string[] = [], who = (a: any) => (a.kind ?? 'bat') + ' ' + (a.mode ?? a.s) + ' '; const dt = 1 / 60, walk = (n: number, hour: (k: number) => number, rain: (k: number) => number) => { for (let k = 0; k < n; k++) {
      const seen = new Map<object, number>(); for (const a of [...q.flyers, ...q.bats]) seen.set(a, a.vis); const at = new Map<object, number[]>(); for (const a of [...q.flyers, ...q.bats]) at.set(a, [a.x, a.y, a.z]); const x = p.x + Math.sin(k / 900) * 9, z = p.z + Math.cos(k / 900) * 9 - 9; q.update(dt, x, w.groundHeight(x, z), z, hour(k), rain(k)); bats = Math.max(bats, q.bats.filter((b) => b.vis > 0).length); const now = new Set<object>();
      for (const a of [...q.flyers, ...q.bats]) { now.add(a); if ((a as any).mode === 'sit') sat++; if (!Number.isFinite(a.x + a.y + a.z + a.wing + a.f[0] + a.u[1])) bad.push('number ' + k); if (k < 2) continue; const v = seen.get(a) ?? 0, o = at.get(a); if (a.vis > 0 && v > 0 && o && Math.hypot(a.x - o[0], a.y - o[1], a.z - o[2]) > 20 * dt) bad.push('jump ' + who(a) + k); if (('mode' in a || (a as any).s > 20) && Math.abs(a.vis - v) > 0.05) bad.push('size ' + who(a) + k); }
      for (const [a, v] of seen) if (!now.has(a) && v > 0) bad.push('gone ' + who(a) + k);
    } };
    walk(3000, () => 10, () => 0); expect(q.flyers.length).toBeGreaterThan(20); expect(sat).toBeGreaterThan(100); walk(1500, () => 10, (k) => Math.min(1, k / 300)); walk(6000, (k) => 17.5 + k / 3000, () => 0); expect(bats).toBeGreaterThan(20); expect(bad.slice(0, 9)).toEqual([]);
  });
  it('dragonflies keep a metre away from me, and a frame is cheap', () => {
    const q = make().small, p = P[0]; q.update(1 / 60, p.x, w.groundHeight(p.x, p.z), p.z, 10, 0); let close = 0, n = 0; const y = (x: number, z: number) => Math.max(w.groundHeight(x, z), w.waterHeight(x, z) - 1); const ms: number[] = []; let x = p.x, z = p.z;
    for (let k = 0; k < 3000; k++) { const a = q.flyers.filter((f) => f.kind === 'dragonfly' && f.vis > 0.5)[0]; if (a) { x += Math.sign(a.x - x) * 0.015; z += Math.sign(a.z - z) * 0.015; } const h = y(x, z), t0 = performance.now(); q.update(1 / 60, x, h, z, 10, 0); ms.push(performance.now() - t0); for (const f of q.flyers) if (f.kind === 'dragonfly') { n++; if (Math.hypot(f.x - x, f.y - y(x, z) - 1, f.z - z) < 0.7) close++; } }
    expect(close / n).toBeLessThan(0.004); expect(ms.sort((a, b) => a - b)[1500]).toBeLessThan(1); void s; // the middle frame, so that a busy machine does not fail it
  });
});
