import { CHUNK, World, newGround, type Waterfall } from '../sim/world';
import { KINDS, MAX_TREES, STRIDE, VARIANTS, treesOf, undergrowthOf } from '../sim/flora';
import { hash, sat, smooth } from '../sim/rng';
import { clearTrail } from '../sim/small';
import { buildRock } from '../sim/rock';

const sn = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;
const un = (v: number) => Math.round(sat(v) * 255);

/** One 64 m chunk, ready for the GPU. ground: height, normal, weights, water height (4 words per vertex). flow: shore + flow. */
export function buildChunk(w: World, ci: number, cj: number) {
  const N = 65, X0 = ci * CHUNK, Z0 = cj * CHUNK, H = w.heights(ci, cj), g = newGround(), W = [0, 0, 0], rock = buildRock(w, ci, cj);
  const f = new Float32Array(N * N * 4), u = new Uint32Array(f.buffer), flow = new Uint32Array(N * N * 2), big = new Uint8Array(N * N);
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
    flow[k * 2] = (((Math.round(g.fx * 40) + 128) & 255) | (((Math.round(g.fz * 40) + 128) & 255) << 8) | ((Math.round(Math.max(-15, Math.min(15, g.shore)) * 8) + 128) << 16) | (un(W[1]) << 24)) >>> 0;
    big[k] = un((g.big ?? 0) * smooth(14, 6, g.shore));
    if (g.shore < 1.2 && g.water > h - 0.3) wet = true;
    if (h < lo) lo = h; if (Math.max(h, wet ? g.water : h) > hi) hi = Math.max(h, wet ? g.water : h);
  }
  // Second word: how close the lip of a fall is (255 = the water leaves the rock here), foam that the fall leaves on the pool, part of a wide river.
  const near = w.waterfalls(X0 + 32, Z0 + 32, 46 + 60).map((q) => sheetOf(w, q)).filter((q) => q.sheet);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; let lip = 0, foam = 0; if (wet && f[k * 4 + 3] > f[k * 4] - 1) for (const q of near) { const m = lipAt(q, X0 + i, Z0 + j, f[k * 4 + 3]); lip = Math.max(lip, m[0]); foam = Math.max(foam, m[1]); } flow[k * 2 + 1] = un(lip) | (un(foam) << 8) | (big[k] << 16); }
  const fl = treesOf(w, ci, cj);
  if (rock?.trees.length) {
    const t = rock.trees, m = Math.min(t.length, MAX_TREES * STRIDE - fl.trees.length), all = new Float32Array(fl.trees.length + m); all.set(fl.trees); all.set(t.subarray(0, m), fl.trees.length); fl.trees = all;
    for (let o = 0; o < m; o += STRIDE) { const kind = Math.floor(t[o + 6] / VARIANTS), K = KINDS[kind], s = t[o + 3]; if (K.r > 0) fl.solids.push({ x: X0 + t[o], z: Z0 + t[o + 2], y: t[o + 1], r: K.r * s * 1.1, top: t[o + 1] + K.h * s * (K.form === 'rock' ? 0.95 : 1), len: 0, yaw: t[o + 4], kind, id: hash(w.seed, ci, cj, 5000 + o), h: K.h * s, scale: s, v: t[o + 6] % VARIANTS }); }
  }
  return { ci, cj, rock, heights: H.slice(), ground: f, flow, wet, lo, hi, trees: fl.trees, solids: fl.solids, spots: fl.spots, canopy: fl.canopy, falls: w.waterfalls(X0 + 32, Z0 + 32, 46).filter((q) => Math.floor(q.x / CHUNK) === ci && Math.floor(q.z / CHUNK) === cj).map((q) => sheetOf(w, q)) };
}
/** The falling water as a grid that follows the real lip and drops freely. Per point: x, y, z from the lip centre, metres along the lip, seconds of fall, distance to the side edge, unit direction away from the rock x, z. */
export const FALL_C = 72, FALL_R = 36, FALL_J = 7, FALL_V = 8;
const sheets = new WeakMap<World, Map<number, Waterfall>>();
function sheetOf(w: World, f: Waterfall) { let m = sheets.get(w); if (!m) sheets.set(w, (m = new Map())); let s = m.get(f.id); if (!s) { if (m.size > 60) m.clear(); m.set(f.id, (s = fallSheet(w, f))); } return s; }
/** The lip: the line where the river has sunk 0.35 m below its level upstream, followed from the middle to both banks. */
function lipLine(w: World, f: Waterfall) {
  const g = newGround(), at = (x: number, z: number) => { w.sample(x, z, g); return g.water; }, up = at(f.x - f.dx * 5, f.z - f.dz * 5), iso = Math.min(up, f.top + 0.6) - 0.35;
  let x = f.x, z = f.z, hit = false; for (let q = -7; q < 7; q += 0.25) if (at(f.x + f.dx * q, f.z + f.dz * q) < iso) { x = f.x + f.dx * q; z = f.z + f.dz * q; hit = true; break; } if (!hit) return [];
  const down = (px: number, pz: number) => { const e = 0.3, a = at(px - e, pz) - at(px + e, pz), b = at(px, pz - e) - at(px, pz + e), l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
  const half = (s: number) => { const out: number[][] = []; let px = x, pz = z, n = down(px, pz), t = [-n[1] * s, n[0] * s]; for (let i = 0; i < 110; i++) { px += t[0] * 0.35; pz += t[1] * 0.35; for (let k = 0; k < 6; k++) { n = down(px, pz); const v = at(px, pz) - iso; if (Math.abs(v) < 0.03) break; const m = Math.max(-0.12, Math.min(0.12, v * 0.2)); px += n[0] * m; pz += n[1] * m; } const c = [-n[1] * s, n[0] * s]; if (c[0] * t[0] + c[1] * t[1] < 0) break; t = c; w.sample(px - n[0] * 0.5, pz - n[1] * 0.5, g); if (g.shore > -0.05) break; out.push([px, pz]); } return out; };
  const L = [...half(-1).reverse(), [x, z], ...half(1)];
  for (let k = 0; k < 6; k++) { const o = L.map((p) => [...p]); for (let i = 1; i < L.length - 1; i++) for (const c of [0, 1]) L[i][c] = (o[i - 1][c] + 2 * o[i][c] + o[i + 1][c]) / 4; }
  return L;
}
function fallSheet(w: World, f: Waterfall): Waterfall {
  const L = lipLine(w, f), g = newGround(); if (L.length < 5) return f;
  const S = new Float32Array(FALL_C * FALL_R * FALL_V), T = Math.sqrt((2 * (f.top - f.bottom + 0.3)) / 9.81), len = [0]; for (let i = 1; i < L.length; i++) len.push(len[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1])); const all = len[len.length - 1];
  const P: number[][] = []; for (let i = 0, k = 0; i < FALL_C; i++) { const s = (i / (FALL_C - 1)) * all; while (k < L.length - 2 && len[k + 1] < s) k++; const m = Math.min(1, (s - len[k]) / (len[k + 1] - len[k] || 1)); P.push([L[k][0] + (L[k + 1][0] - L[k][0]) * m, L[k][1] + (L[k + 1][1] - L[k][1]) * m, s]); }
  // Which way the water is thrown: square to the lip, smoothed so that paths do not cross in the bends.
  let D = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(FALL_C - 1, i + 1)], x = b[1] - a[1], z = a[0] - b[0], l = Math.hypot(x, z) || 1; return [x / l, z / l]; }); { const m = D[FALL_C >> 1]; if (m[0] * f.dx + m[1] * f.dz < 0) D = D.map((d) => [-d[0], -d[1]]); }
  for (let k = 0; k < 40; k++) D = D.map((d, i) => { const a = D[Math.max(0, i - 1)], b = D[Math.min(FALL_C - 1, i + 1)], x = a[0] + 2 * d[0] + b[0], z = a[1] + 2 * d[1] + b[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; });
  let ix = 0, iz = 0; const pool = Math.min(f.bottom, f.top - 1); let out = new Float32Array(FALL_C * FALL_R);
  // Twice: first how far rock pushes the water out, then, with that smoothed so that the sheet has no steps, the places.
  for (const last of [false, true]) { if (last) for (let k = 0; k < 5; k++) out = out.map((v, n) => { const i = n % FALL_C, a = out[i ? n - 1 : n], b = out[i < FALL_C - 1 ? n + 1 : n], c = out[n + FALL_C] ?? v, d = out[n - FALL_C] ?? v; return Math.max(v, (a + b + c + d) / 4); }); for (let i = 0; i < FALL_C; i++) {
    const [px, pz, s] = P[i], [dx, dz] = D[i], edge = Math.min(s, all - s), v0 = (1.75 + 0.35 * Math.sin(s * 1.1 + f.id % 7) + 0.25 * Math.sin(s * 2.7 + f.id % 5)) * (0.6 + 0.4 * Math.min(1, edge / 1.5)); w.sample(px, pz, g); const y0 = g.water; let push = 0;
    for (let j = 0; j < FALL_R; j++) {
      const over = j >= FALL_J, tau = over ? ((j - FALL_J) / (FALL_R - 1 - FALL_J)) * T : (j - FALL_J) * 0.24; if (last) push = out[j * FALL_C + i]; let a = tau * v0 + push, x = px + dx * a, z = pz + dz * a, y = y0 + 0.05 - (over ? 4.905 * tau * tau : 0);
      if (over && !last) for (let n = 0; n < 30 && y > pool + 0.3 && w.groundHeight(x, z) > y - 0.35; n++) { a += 0.15; push += 0.15; x = px + dx * a; z = pz + dz * a; }
      if (!last) { out[j * FALL_C + i] = push; continue; }
      if (!over) { w.sample(x, z, g); y = Math.max(y, g.shore < 0.6 ? Math.min(g.water, y0 + 1) + 0.05 : y); }
      const o = (j * FALL_C + i) * FALL_V; S[o] = x - f.x; S[o + 1] = y; S[o + 2] = z - f.z; S[o + 3] = s - all / 2; S[o + 4] = tau; S[o + 5] = edge; S[o + 6] = dx; S[o + 7] = dz;
      if (j === FALL_R - 1) { ix += (x - f.x) / FALL_C; iz += (z - f.z) / FALL_C; }
    }
  } }
  w.sample(f.x + ix, f.z + iz, g); return { ...f, sheet: S, ix: f.x + ix, iz: f.z + iz, iy: g.water, hw: all / 2, time: T };
}
/** [closeness of the lip 0..1, foam 0..1] of a water point with surface height y. */
function lipAt(f: Waterfall, x: number, z: number, y: number): [number, number] {
  const S = f.sheet!, drop = f.top - f.bottom, R = 5 + drop * 0.42; x -= f.x; z -= f.z; if (Math.abs(x) > f.hw! * 2 + R * 2.5 || Math.abs(z) > f.hw! * 2 + R * 2.5) return [0, 0];
  let best = 1e9, k = 0; const near = (row: number) => { best = 1e9; for (let i = 0; i < FALL_C; i++) { const o = (row * FALL_C + i) * FALL_V, d = Math.hypot(x - S[o], z - S[o + 2]); if (d < best) { best = d; k = o; } } };
  near(FALL_J); const out = (x - S[k]) * S[k + 6] + (z - S[k + 2]) * S[k + 7], side = Math.sqrt(Math.max(0, best * best - out * out)), lip = side > 1.5 ? 0 : (out > 0 ? smooth(4, 1.6, out) : smooth(-3, 0, out)) * smooth(1.5, 0.3, side);
  if (y > f.bottom + drop * 0.5) return [lip, 0];
  near(FALL_R - 1); const a = (x - S[k]) * S[k + 6] + (z - S[k + 2]) * S[k + 7], c = Math.sqrt(Math.max(0, best * best - a * a)); return [lip, sat(1 - Math.hypot(c, a > 0 ? a / 2.2 : a) / R)];
}
export type ChunkData = ReturnType<typeof buildChunk>;
/** Undergrowth of a chunk; ants keep their road clear, and butterflies drink on bare sand. */
export const buildUnder = (w: World, ci: number, cj: number) => clearTrail(undergrowthOf(w, ci, cj), STRIDE, w, treesOf(w, ci, cj).solids, ci, cj, (a) => 0.55 * (KINDS[(a / VARIANTS) | 0].crown ?? 0.3));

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
