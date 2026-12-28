import { CHUNK, World, newGround, type Waterfall } from '../sim/world';
import { KINDS, MAX_TREES, STRIDE, VARIANTS, treesOf, undergrowthOf } from '../sim/flora';
import { hash, sat, smooth } from '../sim/rng';
import { buildRock } from '../sim/rock';

const sn = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;
const un = (v: number) => Math.round(sat(v) * 255);

/** One 64 m chunk, ready for the GPU. ground: height, normal, weights, water height (4 words per vertex). flow: shore + flow. */
export function buildChunk(w: World, ci: number, cj: number) {
  const N = 65, X0 = ci * CHUNK, Z0 = cj * CHUNK, H = w.heights(ci, cj), g = newGround(), W = [0, 0, 0], rock = buildRock(w, ci, cj);
  const f = new Float32Array(N * N * 4), u = new Uint32Array(f.buffer), flow = new Uint32Array(N * N);
  let wet = false, lo = 1e9, hi = -1e9;
  // Heights one step outside, for border normals that match the neighbours.
  const at = (i: number, j: number) => (i >= 0 && j >= 0 && i < N && j < N ? H[j * N + i] : w.sample(X0 + i, Z0 + j, g).h);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = X0 + i, z = Z0 + j, h = H[k];
    const dx = (at(i + 1, j) - at(i - 1, j)) / 2, dz = (at(i, j + 1) - at(i, j - 1)) / 2, l = 1 / Math.hypot(dx, 1, dz), ny = l;
    w.sample(x, z, g);
    if (i % 8 === 0 || i === 0) w.regions(x, z, W);
    const p1 = w.patch(x, z, 11, 8), p2 = w.patch(x, z, 27, 9), fo = w.forest(x, z);
    const near = smooth(5, 0, g.shore), stone = Math.max(g.rock * smooth(-0.3, 0.3, p1 + g.rock), smooth(0.82, 0.66, ny));
    const gravel = Math.max(smooth(0.35, -0.5, g.shore), smooth(2.2, 0.2, g.shore) * smooth(0.05, 0.4, p1)) * (1 - stone);
    const soil = sat(near * 0.9 + smooth(0.25, 0.7, p2) * 0.8 + W[1] * 0.15) * (1 - stone) * (1 - gravel);
    const moss = sat((smooth(0, 0.5, -p1 + p2 * 0.4) * 0.75 + (1 - fo) * 0.35 + near * 0.3)) * (1 - gravel) * (1 - stone * 0.55);
    f[k * 4] = rock ? rock.low[k] : h; u[k * 4 + 1] = (sn(-dx * l) | (sn(-dz * l) << 16)) >>> 0;
    u[k * 4 + 2] = (un(soil) | (un(moss) << 8) | (un(gravel) << 16) | (un(stone) << 24)) >>> 0;
    f[k * 4 + 3] = g.water < -1e8 ? h - 50 : g.water;
    // Flow in 1/40 m/s, shore in 1/8 m up to 15 m.
    flow[k] = (((Math.round(g.fx * 40) + 128) & 255) | (((Math.round(g.fz * 40) + 128) & 255) << 8) | ((Math.round(Math.max(-15, Math.min(15, g.shore)) * 8) + 128) << 16) | ((un(W[1]) & 252) << 24)) >>> 0;
    if (g.shore < 1.2 && g.water > h - 0.3) wet = true;
    if (h < lo) lo = h; if (Math.max(h, wet ? g.water : h) > hi) hi = Math.max(h, wet ? g.water : h);
  }
  // Water close to a lip is marked: there it turns white and hides what lies below the drop.
  const wl = (i: number, j: number) => f[(Math.min(64, Math.max(0, j)) * N + Math.min(64, Math.max(0, i))) * 4 + 3];
  if (wet) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, a = wl(i, j); if (a < f[k * 4]) continue; const drop = (l: number[][]) => l.some(([p, q]) => { const v = wl(i + p, j + q); return v > a - 40 && v < a - 1.2; }); flow[k] = (flow[k] | ((drop([[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) ? 3 : drop([[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [2, -1], [-2, 1], [1, -2], [-1, 2]]) ? 1 : 0) << 24)) >>> 0; }
  const fl = treesOf(w, ci, cj);
  if (rock?.trees.length) {
    const t = rock.trees, m = Math.min(t.length, MAX_TREES * STRIDE - fl.trees.length), all = new Float32Array(fl.trees.length + m); all.set(fl.trees); all.set(t.subarray(0, m), fl.trees.length); fl.trees = all;
    for (let o = 0; o < m; o += STRIDE) { const kind = Math.floor(t[o + 6] / VARIANTS), K = KINDS[kind], s = t[o + 3]; if (K.r > 0) fl.solids.push({ x: X0 + t[o], z: Z0 + t[o + 2], y: t[o + 1], r: K.r * s * 1.1, top: t[o + 1] + K.h * s * (K.form === 'rock' ? 0.95 : 1), len: 0, yaw: t[o + 4], kind, id: hash(w.seed, ci, cj, 5000 + o), h: K.h * s, scale: s, v: t[o + 6] % VARIANTS }); }
  }
  return { ci, cj, rock, heights: H.slice(), ground: f, flow, wet, lo, hi, trees: fl.trees, solids: fl.solids, spots: fl.spots, canopy: fl.canopy, falls: w.waterfalls(X0 + 32, Z0 + 32, 46).filter((q) => Math.floor(q.x / CHUNK) === ci && Math.floor(q.z / CHUNK) === cj).map((q) => fallSheet(w, q)) };
}
/** The falling water as a grid that follows the real lip and drops freely. Per point: x, y, z from the lip centre, metres across, seconds of fall, distance to the side edge. */
export const FALL_C = 40, FALL_R = 30;
function fallSheet(w: World, f: Waterfall): Waterfall {
  const g = newGround(), sx = -f.dz, sz = f.dx, lip: { c: number; a: number; y: number }[] = [], run: typeof lip = [];
  for (let c = -f.width * 1.6 - 3; c <= f.width * 1.6 + 3; c += 0.25) {
    let a = NaN, y = 0; for (let q = -6; q < 7; q += 0.25) { w.sample(f.x + f.dx * q + sx * c, f.z + f.dz * q + sz * c, g); if (g.water < f.top - 0.9) { a = q - 0.3; break; } y = g.water; }
    if (a > -5) { w.sample(f.x + f.dx * (a - 0.9) + sx * c, f.z + f.dz * (a - 0.9) + sz * c, g); if (g.shore < -0.1) { lip.push({ c, a, y: Math.min(y, f.top + 0.2) }); continue; } }
    if (lip.length > run.length) run.splice(0, 99, ...lip); lip.length = 0;
  }
  if (lip.length > run.length) run.splice(0, 99, ...lip);
  if (run.length < 3) return f;
  for (let k = 0; k < 3; k++) { const o = run.map((p) => p.a); run.forEach((p, i) => (p.a = (o[Math.max(0, i - 1)] + 2 * o[i] + o[Math.min(o.length - 1, i + 1)]) / 4)); }
  const S = new Float32Array(FALL_C * FALL_R * 6), v0 = 1.7, T = Math.sqrt((2 * (f.top - f.bottom + 0.3)) / 9.81); let ix = 0, iz = 0; const c0 = run[0].c, c1 = run[run.length - 1].c;
  for (let i = 0; i < FALL_C; i++) {
    const t = (i / (FALL_C - 1)) * (run.length - 1), k = Math.min(run.length - 2, Math.floor(t)), m = t - k, A = run[k], B = run[k + 1], c = A.c + (B.c - A.c) * m, a0 = A.a + (B.a - A.a) * m, y0 = A.y + (B.y - A.y) * m; let push = 0, lift = 0;
    for (let j = 0; j < FALL_R; j++) {
      const tau = j < 4 ? ((j - 3) * 1.15) / v0 : ((j - 3) / (FALL_R - 4)) * T, q = Math.max(tau, 0), y = y0 + 0.04 - 4.905 * q * q; let a = a0 + v0 * tau + push, x = 0, z = 0;
      for (let n = 0; n < 24; n++) { x = f.dx * a + sx * c; z = f.dz * a + sz * c; if (j < 4 || y < f.bottom + 0.3 || w.groundHeight(f.x + x, f.z + z) < y - 0.12) break; a += 0.15; push += 0.15; }
      if (j < 4) { w.sample(f.x + x, f.z + z, g); if (g.shore < 0.3 && g.water > y && g.water < y + 1.5) lift = g.water - y; } // ride on the river, which is a little higher upstream
      const o = (j * FALL_C + i) * 6; S[o] = x; S[o + 1] = j < 4 ? y + lift + 0.03 : y; S[o + 2] = z; S[o + 3] = c; S[o + 4] = tau; S[o + 5] = Math.min(c - c0, c1 - c);
      if (j === FALL_R - 1) { ix += x / FALL_C; iz += z / FALL_C; }
    }
  }
  w.sample(f.x + ix, f.z + iz, g); return { ...f, sheet: S, ix: f.x + ix, iz: f.z + iz, iy: g.water, hw: (c1 - c0) / 2, time: T };
}
export type ChunkData = ReturnType<typeof buildChunk>;
export const buildUnder = (w: World, ci: number, cj: number) => undergrowthOf(w, ci, cj);

/** Distant forest seen as one bumpy surface: rings around (cx, cz). Position 3 + region weights 2 + water 1. */
export const FAR_A = 288, FAR_R = 64;
export function buildFar(w: World, cx: number, cz: number) {
  const out = new Float32Array(FAR_A * FAR_R * 6), g = newGround(), W = [0, 0, 0];
  for (let r = 0; r < FAR_R; r++) {
    const R = 300 * Math.pow(4200 / 300, r / (FAR_R - 1));
    for (let a = 0; a < FAR_A; a++) {
      const th = (a / FAR_A) * Math.PI * 2, x = Math.cos(th) * R, z = Math.sin(th) * R, o = (r * FAR_A + a) * 6;
      w.sample(cx + x, cz + z, g); w.regions(cx + x, cz + z, W);
      const wet = g.shore < -3, fo = wet ? 0 : w.forest(cx + x, cz + z);
      out[o] = x; out[o + 1] = Math.max(g.h, wet ? g.water : -1e9) + fo * (17 + 5 * w.patch(cx + x, cz + z, 90, 12)); out[o + 2] = z; out[o + 3] = W[1]; out[o + 4] = W[2]; out[o + 5] = wet ? 1 : 0;
    }
  }
  return { cx, cz, data: out };
}
