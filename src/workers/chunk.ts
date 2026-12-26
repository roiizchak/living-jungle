import { CHUNK, World, newGround } from '../sim/world';
import { treesOf, undergrowthOf } from '../sim/flora';
import { sat, smooth } from '../sim/rng';

const sn = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;
const un = (v: number) => Math.round(sat(v) * 255);

/** One 64 m chunk, ready for the GPU. ground: height, normal, weights, water height (4 words per vertex). flow: shore + flow. */
export function buildChunk(w: World, ci: number, cj: number) {
  const N = 65, X0 = ci * CHUNK, Z0 = cj * CHUNK, H = w.heights(ci, cj), g = newGround(), W = [0, 0, 0];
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
    const near = smooth(5, 0, g.shore), rock = Math.max(g.rock * smooth(-0.3, 0.3, p1 + g.rock), smooth(0.82, 0.66, ny));
    const gravel = Math.max(smooth(0.35, -0.5, g.shore), smooth(2.2, 0.2, g.shore) * smooth(0.05, 0.4, p1)) * (1 - rock);
    const soil = sat(near * 0.9 + smooth(0.25, 0.7, p2) * 0.8 + W[1] * 0.15) * (1 - rock) * (1 - gravel);
    const moss = sat((smooth(0, 0.5, -p1 + p2 * 0.4) * 0.75 + (1 - fo) * 0.35 + near * 0.3)) * (1 - gravel) * (1 - rock * 0.55);
    f[k * 4] = h; u[k * 4 + 1] = (sn(-dx * l) | (sn(-dz * l) << 16)) >>> 0;
    u[k * 4 + 2] = (un(soil) | (un(moss) << 8) | (un(gravel) << 16) | (un(rock) << 24)) >>> 0;
    f[k * 4 + 3] = g.water < -1e8 ? h - 50 : g.water;
    // Flow in 1/40 m/s, shore in 1/8 m up to 15 m.
    flow[k] = (((Math.round(g.fx * 40) + 128) & 255) | (((Math.round(g.fz * 40) + 128) & 255) << 8) | ((Math.round(Math.max(-15, Math.min(15, g.shore)) * 8) + 128) << 16) | (un(W[1]) << 24)) >>> 0;
    if (g.shore < 1.2 && g.water > h - 0.3) wet = true;
    if (h < lo) lo = h; if (Math.max(h, wet ? g.water : h) > hi) hi = Math.max(h, wet ? g.water : h);
  }
  const fl = treesOf(w, ci, cj);
  return { ci, cj, heights: H.slice(), ground: f, flow, wet, lo, hi, trees: fl.trees, solids: fl.solids, spots: fl.spots, canopy: fl.canopy, falls: w.waterfalls(X0 + 32, Z0 + 32, 46).filter((q) => Math.floor(q.x / CHUNK) === ci && Math.floor(q.z / CHUNK) === cj) };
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
