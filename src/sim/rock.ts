import { Noise2, clamp, hash, sat, lerp, smooth } from './rng';
import { KINDS, STRIDE, VARIANTS, kindIndex } from './flora';
import type { World } from './world';

/** Real rock on steep ground. Rock only takes away from the land shape: a wall is cut back by up to CUT metres in beds, blocks,
 *  joints and overhangs, so nothing that uses World.groundHeight (falling water, animals, trees) can end up inside it.
 *  The result is a field of signed distances on a world-aligned grid. The mesh is made from the same numbers the player touches. */
export const Q = 3; // cells per metre
export const N = 64 * Q;
const PAD = 8, M = 64 + 2 * PAD + 1;
/** Deepest cut, reach of the search for the wall face, and the distances from steep ground where drawn ground is lowered, solid rock ends, rock is gone. */
const CUT = 1.75, STEP = 0.3, REACH = 7, LOW = 2.9, SLAB = 4.1, END = 5;

/** Bedding and joints. The shader (render/rock.ts) repeats bed() and joint() exactly, so its fine cracks lie on the real ones. */
export const BED = 1.15, BENCH = 4.7, MAJOR = 6.3;
export const h2 = (a: number, b: number) => { let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Some beds belong together: the same blocks run through both, so the courses are not all alike. */
const joined = (k: number) => h2(k, 23) < 0.42;
export const root = (k: number) => (joined(k) && !joined(k - 1) ? k - 1 : k);
const line = (i: number, salt: number, size: number) => (i + 0.68 * h2(i, salt)) * size;
/** Uneven cells along a line: index of the cell with v; the borders are line(i) and line(i + 1). */
const cell = (v: number, salt: number, size: number) => { const i = Math.floor(v / size); return v < line(i, salt, size) ? i - 1 : i; };

export interface Rock {
  /** Per column (N + 1)²: first stored node, start in val. Below the run is solid, above is air; an empty run has no rock. */
  y0: Int16Array; at: Uint32Array; val: Int8Array;
  /** Lattice heights as drawn and walked on: under the rock the ground is pulled down. */
  low: Float32Array;
  /** Distance from steep ground on the lattice, capped at 9. */
  near: Float32Array;
  mesh: RockMesh; plants: Float32Array;
  /** Small trees on ledges and vines that hang from the edge, laid out like the trees of a chunk. */
  trees: Float32Array;
}
export interface RockMesh { pos: Float32Array; joint: Float32Array; info: Uint8Array; index: Uint32Array; /** Index count of the fine mesh; the coarse one follows. */ fine: number }

/** Lattice heights with a margin, and how far steep ground is (counted longer at the foot of a wall). Null where there is none. */
export interface Steep { H: Float32Array; near: Float32Array }
export function steepOf(w: World, ci: number, cj: number): Steep | null {
  const H = new Float32Array(M * M), h = w.heights(ci, cj), g = { h: 0, water: 0, shore: 0, fx: 0, fz: 0, rock: 0 }; let any = false;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const a = i - PAD, b = j - PAD; H[j * M + i] = a >= 0 && b >= 0 && a <= 64 && b <= 64 ? h[b * 65 + a] : w.sample(ci * 64 + a, cj * 64 + b, g).h; }
  const near = new Float32Array(M * M).fill(9);
  for (let j = 1; j < M - 2; j++) for (let i = 1; i < M - 2; i++) {
    const k = j * M + i, a = H[k], b = H[k + 1], c = H[k + M], d = H[k + M + 1]; if (Math.max(Math.abs(b - a), Math.abs(c - a), Math.abs(d - b), Math.abs(d - c)) < 1.4) continue;
    let lo = 1e9, hi = -1e9; for (let q = -1; q < 3; q++) for (let p = -1; p < 3; p++) { const v = H[k + q * M + p]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo < 1.8) continue; any = true;
    for (let q = Math.max(0, j - 6); q <= Math.min(M - 1, j + 7); q++) for (let p = Math.max(0, i - 6); p <= Math.min(M - 1, i + 7); p++) { const e = Math.hypot(Math.max(i - p, 0, p - i - 1), Math.max(j - q, 0, q - j - 1)); if (e < near[q * M + p]) near[q * M + p] = e; }
  }
  if (!any) return null;
  // At the foot of a wall nothing is cut away, so there the rock may end much sooner than on top.
  const out = near.slice(); for (let j = 2; j < M - 2; j++) for (let i = 2; i < M - 2; i++) { const k = j * M + i, d = near[k]; if (d < 0.3 || d >= END) continue; let l = 1e9; for (let q = -2; q < 3; q++) for (let p = -2; p < 3; p++) if (q * q + p * p < 8) l = Math.min(l, H[k + q * M + p]); if (H[k] - l < 0.5) out[k] = d + 2.3 * smooth(0.3, 1.3, d); }
  // Next to a top side it must fade as slowly as there, or the rock would stop before it is under the ground.
  const foot = out.slice(); for (let j = 3; j < M - 3; j++) for (let i = 3; i < M - 3; i++) { const k = j * M + i; if (foot[k] === near[k]) continue; for (let q = -3; q < 4; q++) for (let p = -3; p < 4; p++) { const n = k + q * M + p, d = near[n]; if (d >= 0.3 && d < 4 && foot[n] === d) out[k] = Math.min(out[k], d + 1.25 * Math.hypot(p, q)); } }
  return { H, near: out };
}

/** Metres to steep ground; x, z from the chunk corner. Closer than ROCKY the surface is rock. */
export const ROCKY = SLAB - 0.2;
export const steepAt = (s: Steep, x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = (j + PAD) * M + i + PAD, A = s.near; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + M] * (1 - u) + A[k + M + 1] * u) * v; };

const gens = new WeakMap<World, { n: Noise2; m: Noise2; o: number[] }>();
const gen = (w: World) => { let g = gens.get(w); if (!g) { const t = 0.35 + 0.5 * h2(w.seed, 5); g = { n: new Noise2(hash(w.seed, 41)), m: new Noise2(hash(w.seed, 42)), o: [Math.cos(t), Math.sin(t), (h2(w.seed, 6) - 0.5) * 0.14, (h2(w.seed, 7) - 0.5) * 0.14] }; gens.set(w, g); } return g; };

export const jointDir = (w: World): [number, number] => { const o = gen(w).o; return [o[0], o[1]]; };

/** Fixed borders of beds and benches for the heights of one chunk. */
class Beds {
  private t: Float32Array; private k0: number; private n: number;
  constructor(lo: number, hi: number) {
    this.k0 = Math.floor(lo / BED) - 2; this.n = Math.ceil((hi - lo) / BED) + 5; this.t = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) { const k = root(this.k0 + i), soft = h2(k, 12) < 0.2; this.t[i * 4] = line(this.k0 + i, 11, BED); this.t[i * 4 + 1] = soft ? 0.5 + 0.35 * h2(k, 13) : 0.3 * h2(k, 13); this.t[i * 4 + 2] = size(k); this.t[i * 4 + 3] = k; }
  }
  private col = -1; private q = -9; private ben = 1e9; private dM = 0; private hB = 0;
  /** Of the bed at hand [0] and the ones above [1] and below [2]: cut of the block, cut of the block across the nearest joint, metres to that joint. */
  private own = [0, 0, 0]; private side = [0, 0, 0]; private dj = [0, 0, 0]; private ta = 0; private ts = 0; private a0 = 0;
  private block(i: number, q: number, a: number, b: number) {
    const t = this.t, k = t[q * 4 + 3], J = t[q * 4 + 2], sa = k * 7 + 21, sb = sa + 1, ia = cell(a, sa, J), ib = cell(b, sb, J), a0 = a - line(ia, sa, J), a1 = line(ia + 1, sa, J) - a, b0 = b - line(ib, sb, J), b1 = line(ib + 1, sb, J) - b, da = Math.min(a0, a1), db = Math.min(b0, b1);
    const of = (u: number, v: number) => { const h = h2(u * 31 + k, v * 17 + 3); return t[q * 4 + 1] + (h < 0.06 ? 0.6 : 0.5 * h); }; this.own[i] = of(ia, ib); this.dj[i] = Math.min(da, db); this.side[i] = da < db ? of(a0 < a1 ? ia - 1 : ia + 1, ib) : of(ia, b0 < b1 ? ib - 1 : ib + 1);
    if (!i) { const h = h2(ia * 13 + 7, ib * 23 + k); this.ta = (h - 0.5) * 0.5; this.ts = (h2(ib * 5 + k, ia) - 0.6) * 0.5; this.a0 = (a0 - a1) / 2 + (b0 - b1) / 2; }
  }
  /** Signed metres to the rock face at a point that lies t behind the plain wall: cut times k minus t. Beds and blocks are boxes, so their edges
   *  come out sharp on the grid. over and blocky are slow noise (overAt, blockyAt); x, z feed the small noise; a, b, s are joint and bed coordinates. */
  face(t0: number, kk: number, col: number, over: number, blocky: number, m: Noise2, x: number, y: number, z: number, a: number, b: number, s: number, round: number): number {
    const t = this.t; let q = Math.floor(s / BED) - this.k0; if (q < 1) q = 1; else if (q > this.n - 3) q = this.n - 3; if (s < t[q * 4] && q > 1) q--;
    // What stays the same inside one bed of one column is worked out once.
    if (col !== this.col || q !== this.q) {
      if (col !== this.col) this.ben = 1e9; this.col = col; this.q = q; this.block(0, q, a, b); this.block(1, q + 1, a, b); this.block(2, q - 1, a, b);
      const ben = cell(s, 14, BENCH), zig = (h2(this.k0 + q, 71) - 0.5) * 0.7, A = cell(a + zig, 15, MAJOR), B = cell(b - zig, 16, MAJOR); this.dM = Math.min(a + zig - line(A, 15, MAJOR), line(A + 1, 15, MAJOR) - a - zig, b - zig - line(B, 16, MAJOR), line(B + 1, 16, MAJOR) - b + zig);
      if (ben !== this.ben) { this.ben = ben; this.hB = h2(cell(a, 15, MAJOR) * 13 + ben, cell(b, 16, MAJOR) * 29 + 5); }
    }
    const lo = s - t[q * 4], hi = t[q * 4 + 4] - s, hB = this.hB, lim = (c: number) => (c < 0.06 ? 0.06 : c > CUT ? CUT : c);
    let c = 0.12 + 0.6 * hB * hB + 0.32 * over + round + 0.65 * smooth(0.42, 0.05, this.dM) * smooth(0.35, 0.8, hB + 0.35 * over) + this.ta * this.a0 * blocky + this.ts * (lo - hi) * 0.5 * blocky;
    if (Math.abs(c + 0.3 - t0) < 0.8) c += 0.05 * m.at(x * 0.75 + y * 0.4, z * 0.75 - y * 0.55); // small bumps only matter close to the surface
    const e = lim(c + blocky * this.own[0]) * kk - t0, d1 = this.dj[0]; let f = e;
    // Across a border the other block decides: solid there ends the air here at the border, and the other way round.
    const join = (cut: number, d: number) => { if (d > 0.7) return; const o = lim(c + blocky * cut) * kk - t0; if (e > 0 && o < 0) f = Math.min(f, Math.max(d, 0.02)); else if (e < 0 && o > 0) f = Math.max(f, -Math.max(d, 0.02)); };
    join(this.side[0], d1); join(this.own[1], hi); join(this.own[2], lo); return f;
  }
}
/** Joint spacing of a bed. */
const overAt = (n: Noise2, x: number, y: number, z: number) => n.at(x * 0.17 + y * 0.09, z * 0.17 - y * 0.15), blockyAt = (m: Noise2, x: number, y: number, z: number) => 0.45 + 0.75 * smooth(-0.35, 0.35, m.at(x * 0.06 + 7, z * 0.06 + y * 0.07));
const size = (k: number) => 0.95 + 1.9 * h2(k, 17) * h2(k, 18) + 0.35 * h2(k, 19);

export function buildRock(w: World, ci: number, cj: number, st = w.steep(ci, cj)): Rock | null {
  if (!st) return null;
  if (!TOP.length) { VINE = kindIndex('liana'); ROCKS = kindIndex('rock'); SLABS = kindIndex('slab'); FERNTREE = kindIndex('treefern'); BUSH = kindIndex('cacao'); TOP = kinds({ fern: 0.6, swordfern: 0.7, shrub: 0.4, sapling: 0.25, sedge: 0.5, cover: 1.3, creep: 1, bromeliad: 0.15, orchid: 0.08, deadleaf: 0.4 }); LEDGE = kinds({ fern: 0.8, swordfern: 0.8, sedge: 0.6, cover: 1.1, creep: 0.9, bromeliad: 0.4, orchid: 0.15, shrub: 0.6, sapling: 0.3 }); WALL = kinds({ fern: 0.4, swordfern: 0.8, creep: 1.6, cover: 1.2, bromeliad: 0.35, shrub: 0.15 }); }
  const { H, near } = st, { n: n1, m: n2, o } = gen(w), X0 = ci * 64, Z0 = cj * 64, E = 3, C = N + 1 + 2 * E;
  let inside = false; for (let j = PAD - 1; j <= PAD + 65 && !inside; j++) for (let i = PAD - 1; i <= PAD + 65; i++) if (near[j * M + i] < END) { inside = true; break; } if (!inside) return null;
  // The way down, from heights blurred over 5 m.
  const T = new Float32Array(M * M), S = new Float32Array(M * M); for (let j = 0; j < M; j++) for (let i = 2; i < M - 2; i++) { const k = j * M + i; T[k] = H[k - 2] + H[k + 2] + 2 * (H[k - 1] + H[k + 1]) + 2 * H[k]; } for (let j = 2; j < M - 2; j++) for (let i = 2; i < M - 2; i++) { const k = j * M + i; S[k] = (T[k - 2 * M] + T[k + 2 * M] + 2 * (T[k - M] + T[k + M]) + 2 * T[k]) / 64; }
  const at = (A: Float32Array, x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = (j + PAD) * M + i + PAD; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + M] * (1 - u) + A[k + M + 1] * u) * v; };
  const tri = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = (j + PAD) * M + i + PAD, b = H[k + 1], c = H[k + M]; if (u + v <= 1) { const a = H[k]; return a + (b - a) * u + (c - a) * v; } const a = H[k + M + 1]; return a + (c - a) * (1 - u) + (b - a) * (1 - v); };
  let lo = 1e9, hi = -1e9; for (const v of H) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const wx = (x: number, z: number) => x * o[2] + z * o[3] + 1.1 * n1.at(x / 31, z / 31) + 0.2 * n2.at(x / 5.5, z / 5.5), ja = (x: number, z: number) => x * o[0] + z * o[1] + 0.7 * n1.at(x / 17 + 9, z / 17), jb = (x: number, z: number) => z * o[0] - x * o[1] + 0.7 * n2.at(x / 17, z / 17 + 9);
  const mid = X0 * o[2] + Z0 * o[3], beds = new Beds(lo + mid - 14, hi + mid + 14);
  const falls = w.waterfalls(X0 + 32, Z0 + 32, 75), GS = falls.length ? 2 : 4, G = 64 / GS + 1, shore = new Float32Array(G * G), water = new Float32Array(G * G), g = { h: 0, water: 0, shore: 0, fx: 0, fz: 0, rock: 0 }; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { w.sample(X0 + i * GS, Z0 + j * GS, g); shore[j * G + i] = g.shore; water[j * G + i] = Math.max(g.water, -1e4); }
  const grid = (A: Float32Array, x: number, z: number) => { const u = clamp(x / GS, 0, G - 1.001), v = clamp(z / GS, 0, G - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * G + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + G] * (1 - a) + A[k + G + 1] * a) * b; };
  // Where a river goes over an edge a sill of rock reaches up to just under the water; its bed is metres deep there and would show an open side.
  const sill = new Float32Array(67 * 67).fill(-1e9);
  for (const f of falls) for (let j = 0; j < 67; j++) for (let i = 0; i < 67; i++) { const x = i - 1, z = j - 1, k = (z + PAD) * M + x + PAD; if (near[k] > 3 || Math.abs(X0 + x - f.x) > f.width * 1.6 + 9 || Math.abs(Z0 + z - f.z) > f.width * 1.6 + 9) continue; w.sample(X0 + x, Z0 + z, g); if (g.shore < 0.5 && g.water > f.bottom + 0.8 && g.water < f.top + 2) sill[j * 67 + i] = lerp(g.water - 0.35, H[k], smooth(1.9, 3, near[k])); }
  const sillAt = (x: number, z: number) => { const u = clamp(x + 1, 0, 65.999), v = clamp(z + 1, 0, 65.999), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * 67 + i; return Math.min(sill[k], sill[k + 1], sill[k + 67], sill[k + 68]) < -1e8 ? -1e9 : (sill[k] * (1 - a) + sill[k + 1] * a) * (1 - b) + (sill[k + 67] * (1 - a) + sill[k + 68] * a) * b; };
  // ---- distances ----
  const y0 = new Int16Array(C * C), off = new Uint32Array(C * C + 1), jc = new Float32Array(C * C * 3), P = new Float64Array(REACH + 1), F = new Float64Array(REACH + 1); let val = new Int8Array(1 << 18), n = 0;
  for (let kz = 0; kz < C; kz++) for (let kx = 0; kx < C; kx++) {
    const c = kz * C + kx, gx = kx - E, gz = kz - E, x = gx / Q, z = gz / Q, d = at(near, x, z); off[c] = n; if (d >= END) continue;
    const h = falls.length ? Math.max(tri(x, z), sillAt(x, z)) : tri(x, z), wxp = X0 + x, wzp = Z0 + z, slab = 0.06 - 0.6 * smooth(SLAB, END, d); let dx = 0, dz = 0, ray = 0, foot = 1e9;
    if (d < CUT + 0.6) { dx = at(S, x - 1, z) - at(S, x + 1, z); dz = at(S, x, z - 1) - at(S, x, z + 1); const l = Math.hypot(dx, dz); if (l > 0.3) { dx /= l; dz /= l; ray = REACH; } }
    if (ray) { let m = h; P[0] = h; for (let i = 1; i <= ray; i++) { const u = x + dx * i * STEP, v = z + dz * i * STEP; m = Math.min(m, falls.length ? Math.max(tri(u, v), sillAt(u, v)) : tri(u, v)); P[i] = m; } for (let i = 0; i <= ray; i++) F[i] = smooth(0.8, 2.1, (P[Math.max(0, i - 1)] - P[Math.min(ray, i + 1)]) / ((Math.min(ray, i + 1) - Math.max(0, i - 1)) * STEP)); foot = P[ray] + 0.05; }
    const cutAny = ray && P[0] - P[ray] > 0.4, top = Math.ceil((h + slab) * Q) + 1, bot = Math.floor(((cutAny ? Math.min(P[ray], h) : h) + slab) * Q) - 2, len = top - bot + 1; if (n + len > val.length) { const v = new Int8Array(val.length * 2); v.set(val); val = v; }
    y0[c] = bot; const flat = 1 / Math.sqrt(1 + Math.pow(Math.max(Math.abs(tri(x + 0.3, z) - tri(x - 0.3, z)), Math.abs(tri(x, z + 0.3) - tri(x, z - 0.3))) / 0.6, 2)), a0 = ja(wxp, wzp), b0 = jb(wxp, wzp), s0 = wx(wxp, wzp); jc[c * 3] = a0; jc[c * 3 + 1] = b0; jc[c * 3 + 2] = s0; let j = 0;
    // Beside and under the lip of a fall the river needs its bed: hardly any cut close to the upper water.
    let nk = 1e9, o0 = 0, o1 = 0, k0 = 0, k1 = 0; const wl = cutAny ? grid(water, x, z) : 0, bed = cutAny ? smooth(5, 2, grid(shore, x, z)) * smooth(3, 1, h - wl) : 0;
    const rim = cutAny ? 0.12 + 0.95 * Math.max(0, n2.at(wxp / 4.3, wzp / 4.3 + 31)) : 0; // the top edge has broken away here and there
    for (let q = top; q >= bot; q--) {
      const y = q / Q; let f = (y - h - slab) * flat;
      if (cutAny && y > P[ray]) {
        while (j < ray - 1 && P[j + 1] > y) j++;
        const u = y >= P[0] ? 0 : sat((P[j] - y) / Math.max(1e-4, P[j] - P[j + 1])), t = (j + u) * STEP, k = F[j] + (F[j + 1] - F[j]) * u;
        if (k > 0 && t < CUT + 0.9) { const g3 = Math.floor(y / 1.5), m3 = y / 1.5 - g3; if (g3 !== nk && t <= CUT + 0.05) { if (g3 === nk - 1) { o1 = o0; k1 = k0; } else { o1 = overAt(n1, wxp, g3 * 1.5 + 1.5, wzp); k1 = blockyAt(n2, wxp, g3 * 1.5 + 1.5, wzp); } nk = g3; o0 = overAt(n1, wxp, g3 * 1.5, wzp); k0 = blockyAt(n2, wxp, g3 * 1.5, wzp); }
          const kk = k * (1 - 0.92 * bed * smooth(-4, -1.4, y - wl)), e = t > CUT + 0.05 ? CUT * kk - t : beds.face(t, kk, c, o0 + (o1 - o0) * m3, k0 + (k1 - k0) * m3, n2, wxp, y, wzp, a0 + 0.06 * y, b0 - 0.05 * y, y + s0, rim * smooth(1.3, 0, h - y)); if (e * 0.95 > f) f = e * 0.95; }
        if (y - foot < f) f = y - foot;
      }
      val[n + q - bot] = f > 1 ? 127 : f < -1 ? -127 : Math.round(f * 127);
    }
    n += len;
  }
  off[C * C] = n;
  // ---- mesh ----
  const get = (c: number, y: number) => { const s = off[c], l = off[c + 1] - s, q = y - y0[c]; return !l ? 127 : q < 0 ? -127 : q >= l ? 127 : val[s + q]; };
  let ids = new Int32Array(1 << 17); const pos: number[] = [], nor: number[] = [], index: number[] = [];
  const nets = (st: number) => {
    const R = N / st + 1, vy = new Int32Array(R * R), vo = new Uint32Array(R * R + 1), cn = new Int32Array(4), v = new Float64Array(8); let ni = 0;
    for (let k = 0; k < R; k++) for (let i = 0; i < R; i++) {
      const r = k * R + i; vo[r] = ni; const c = ((k - 1) * st + E) * C + (i - 1) * st + E; if (off[c + 1] === off[c]) continue; cn[0] = c; cn[1] = c + st; cn[2] = c + st * C; cn[3] = c + st * C + st; let a = 1e9, b = -1e9, ok = true;
      for (let q = 0; q < 4; q++) { const l = off[cn[q] + 1] - off[cn[q]]; if (!l) { ok = false; break; } a = Math.min(a, y0[cn[q]]); b = Math.max(b, y0[cn[q]] + l); } if (!ok) continue;
      a = Math.floor(a / st) - 1; b = Math.ceil(b / st); vy[r] = a; if (ni + b - a > ids.length) { const t = new Int32Array(ids.length * 2); t.set(ids); ids = t; } let was = 0; for (let q = 0; q < 4; q++) { v[q] = get(cn[q], a * st); if (v[q] < 0) was++; }
      for (let y = a; y < b; y++) {
        let neg = 0; for (let q = 0; q < 4; q++) { const s = off[cn[q]], p = (y + 1) * st - y0[cn[q]], e = p < 0 ? -127 : p >= off[cn[q] + 1] - s ? 127 : val[s + p]; v[q + 4] = e; if (e < 0) neg++; } const all = neg + was; was = neg;
        if (all && all < 8) {
          let sx = 0, sy = 0, sz = 0, m = 0; for (let e = 0; e < 12; e++) { const p = EA[e], q = EB[e], f = v[p], g = v[q]; if (f < 0 === g < 0) continue; const t = f / (f - g); sx += (p & 1) + ((q & 1) - (p & 1)) * t; sz += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t; sy += (p >> 2) + ((q >> 2) - (p >> 2)) * t; m++; }
          let u = sx / m, t = sz / m, r = sy / m; const X = (q: number) => (v[q] + (v[q + 1] - v[q]) * u); let gx = 0, gy = 0, gz = 0;
          // From the middle of the crossings two steps towards the true surface.
          for (let it = 0; it < 3; it++) { const a = X(0), b = X(2), c = X(4), d = X(6), e = a + (b - a) * t, f = c + (d - c) * t; gy = f - e; gz = (b - a) * (1 - r) + (d - c) * r; const p = (v[1] - v[0]) * (1 - t) + (v[3] - v[2]) * t, q = (v[5] - v[4]) * (1 - t) + (v[7] - v[6]) * t; gx = p * (1 - r) + q * r; const l = 1 / (Math.hypot(gx, gy, gz) || 1); if (it === (st > 1 ? 0 : 2)) { nor.push(gx * l, gy * l, gz * l); break; } const k = (e * (1 - r) + f * r) * l * l; u = clamp(u - gx * k, 0, 1); r = clamp(r - gy * k, 0, 1); t = clamp(t - gz * k, 0, 1); }
          ids[ni++] = pos.length / 3; pos.push(((i - 1 + u) * st) / Q, ((y + r) * st) / Q, ((k - 1 + t) * st) / Q);
        } else ids[ni++] = -1;
        for (let q = 0; q < 4; q++) v[q] = v[q + 4];
      }
    }
    vo[R * R] = ni;
    const id = (i: number, y: number, k: number) => { const r = k * R + i, q = y - vy[r], l = vo[r + 1] - vo[r]; return q < 0 || q >= l ? -1 : ids[vo[r] + q]; };
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) index.push(a, c, b, b, c, d); else index.push(a, b, c, b, d, c); };
    for (let k = 1; k < R; k++) for (let i = 1; i < R; i++) {
      const c = ((k - 1) * st + E) * C + (i - 1) * st + E, cx = c + st, cz = c + st * C, l = off[c + 1] - off[c]; if (!l) continue; const a = Math.floor(Math.min(y0[c], y0[cx], y0[cz]) / st) - 1, b = Math.ceil(Math.max(y0[c] + l, y0[cx] + off[cx + 1] - off[cx], y0[cz] + off[cz + 1] - off[cz]) / st) + 1;
      let f = get(c, a * st); for (let y = a; y < b; y++) { const up = get(c, (y + 1) * st), fx = get(cx, y * st), fz = get(cz, y * st);
        if (f < 0 !== fx < 0) quad(id(i, y - 1, k - 1), id(i, y, k - 1), id(i, y - 1, k), id(i, y, k), f >= 0);
        if (f < 0 !== fz < 0) quad(id(i - 1, y - 1, k), id(i, y - 1, k), id(i - 1, y, k), id(i, y, k), f >= 0);
        if (f < 0 !== up < 0) quad(id(i - 1, y, k - 1), id(i - 1, y, k), id(i, y, k - 1), id(i, y, k), f >= 0); f = up; }
    }
  };
  nets(1); const fine = index.length, VF = pos.length / 3; nets(2);
  if (!index.length) return null;
  // ---- what the shader needs per point ----
  const V = pos.length / 3, joint = new Float32Array(V * 3), info = new Uint8Array(V * 8), field = (x: number, y: number, z: number) => { const u = x * Q + E, v = y * Q, t = z * Q + E, i = Math.floor(u), j = Math.floor(v), k = Math.floor(t), a = u - i, b = v - j, e = t - k, c = clamp(k, 0, C - 2) * C + clamp(i, 0, C - 2), m = (p: number) => get(p, j) * (1 - b) + get(p, j + 1) * b; return ((m(c) * (1 - a) + m(c + 1) * a) * (1 - e) + (m(c + C) * (1 - a) + m(c + C + 1) * a) * e) / 127; };
  const seats: number[] = [], trees: number[] = [], reg = w.regions(X0 + 32, Z0 + 32, [0, 0, 0]);
  for (let i = 0; i < V; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], X = X0 + x, Z = Z0 + z, a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2]; const ui = Math.floor(x * Q), uk = Math.floor(z * Q), ua = x * Q - ui, ub = z * Q - uk, uc = ((uk + E) * C + ui + E) * 3, J = (q: number) => (jc[uc + q] * (1 - ua) + jc[uc + 3 + q] * ua) * (1 - ub) + (jc[uc + C * 3 + q] * (1 - ua) + jc[uc + C * 3 + 3 + q] * ua) * ub; joint[i * 3] = J(0) + 0.06 * y; joint[i * 3 + 1] = J(1) - 0.05 * y; joint[i * 3 + 2] = y + J(2);
    const ao = sat(0.15 + 0.85 * (0.5 * sat(field(x + a * 0.4, y + b * 0.4, z + c * 0.4) / 0.4) + 0.5 * (i < VF ? sat(field(x + a * 0.85, y + b * 0.85 + 0.15, z + c * 0.85) / 0.85) : 0.6)));
    const sh = grid(shore, x, z), wl = grid(water, x, z), d = at(near, x, z); let wet = smooth(5, 0, sh) * smooth(3.5, 0, y - wl); for (const f of falls) { const p = (X - f.x) * f.dx + (Z - f.z) * f.dz, q = Math.abs((Z - f.z) * f.dx - (X - f.x) * f.dz) - f.width; if (y < f.top + 1) wet = Math.max(wet, smooth(7, 0.5, q) * smooth(14, 5, Math.abs(p))); }
    info[i * 8] = 127.5 + 127.5 * a; info[i * 8 + 1] = 127.5 + 127.5 * b; info[i * 8 + 2] = 127.5 + 127.5 * c; info[i * 8 + 3] = 255 * ao; info[i * 8 + 4] = 255 * wet; info[i * 8 + 5] = 255 * smooth(0.6, 3.4, d) * smooth(0, 1.5, sh); info[i * 8 + 6] = clamp((y - wl) * 20 + 100, 0, 255);
    // Plants: thick on tops and ledges, single ones in the cracks of the walls.
    if (i >= VF || x < 0 || z < 0 || x >= 64 || z >= 64 || b < -0.25 || d > ROCKY || sh < -0.3 || (sh < 0.4 && y < wl + 0.1)) continue;
    const gi = Math.round((X + 0.5) * 8), gk = Math.round((Z + 0.5) * 8), gy = Math.round(y * 8), r0 = h2(gi * 7919 + gy, gk), r2 = h2(gi + 31, gk * 7 + gy); if (r0 > 0.35 && r2 >= 0.03 && r2 <= 0.93) continue;
    const r1 = h2(gi + gy * 104729, gk + 7), patch = n2.at(X / 5, Z / 5 + y / 4), flatTop = smooth(0.55, 0.8, b);
    if (r2 < 0.03 && Math.abs(b) < 0.45 && x > 1 && z > 1 && x < 63 && z < 63 && d < 1.5) { // vines down the wall from its top edge
      const top = tri(x - a * 0.8, z - c * 0.8), drop = y - Math.min(tri(x + a * 1.8, z + c * 1.8), tri(x + a, z + c)); if (top - y < 1.3 && drop > 4) { const L = Math.min(15, drop * (0.45 + 0.5 * r1)), s = L / KINDS[VINE].h; trees.push(x + a * 0.22, y - L, z + c * 0.22, s, r1 * 6.2832, r0, VINE * VARIANTS + (r0 < 0.5 ? 0 : 1), 0); continue; }
    }
    if (flatTop > 0.8 && r2 > 0.93 && r2 < 0.985 && d < 4.6 && x > 1 && z > 1 && x < 63 && z < 63) { // broken blocks below the wall
      let gx = at(S, x - 1, z) - at(S, x + 1, z), gz = at(S, x, z - 1) - at(S, x, z + 1); const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l;
      if (l > 0.5 && tri(x - gx * 2.2, z - gz * 2.2) - y > 2.2 && tri(x + gx, z + gz) - y > -0.8) { const s = 0.22 + 0.8 * r0 * r0 * 9 * r1; trees.push(x, y - 0.22 * s, z, Math.min(s, 1.15), r1 * 40, r1, (r0 < 0.2 ? SLABS : ROCKS) * VARIANTS + (r1 < 0.5 ? 0 : 1), 0); continue; }
    }
    if (flatTop > 0.9 && r2 > 0.988 && d < 3 && field(x, y + 1, z) >= 1 && patch > -0.2) { const k = reg[2] > 0.4 || r1 < 0.45 ? FERNTREE : BUSH; trees.push(x, y - 0.1, z, k === BUSH ? 0.3 + 0.3 * r1 : 0.45 + 0.4 * r1, r1 * 40, r0, k * VARIANTS + (r1 < 0.5 ? 0 : 1), 0); continue; }
    if (r0 > lerp(0.075 * smooth(-0.3, 0.6, patch) * (1 + wet), 0.24 + 0.1 * patch, flatTop)) continue;
    if (r0 > 0.35) continue;
    const L = flatTop > 0.5 ? (d > 1.6 ? TOP : LEDGE) : WALL; let s = 0; for (const [q, v] of L) s += v * (KINDS[q].reg[0] * reg[0] + KINDS[q].reg[1] * reg[1] + KINDS[q].reg[2] * reg[2]); s *= r1; let kind = L[0][0]; for (const [q, v] of L) { s -= v * (KINDS[q].reg[0] * reg[0] + KINDS[q].reg[1] * reg[1] + KINDS[q].reg[2] * reg[2]); if (s <= 0) { kind = q; break; } }
    seats.push(x - a * 0.05, y - 0.04, z - c * 0.05, (flatTop > 0.5 ? 0.5 : 0.32) + 0.75 * r2 * r2, h2(gk, gi) * 6.2832, r1, kind * VARIANTS + (r2 < 0.5 ? 0 : 1), 0);
  }
  // ---- what is kept for touch ----
  const D = N + 1, ky = new Int16Array(D * D), ka = new Uint32Array(D * D + 1), kv = new Int8Array(n); let m = 0; for (let k = 0; k < D; k++) for (let i = 0; i < D; i++) { const c = (k + E) * C + i + E, r = k * D + i, s = off[c], l = off[c + 1] - s; ky[r] = y0[c]; ka[r] = m; for (let q = 0; q < l; q++) kv[m++] = val[s + q]; } ka[D * D] = m;
  const low = new Float32Array(65 * 65), nr = new Float32Array(65 * 65); for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) { const k = (j + PAD) * M + i + PAD, r = j * 65 + i; nr[r] = near[k]; low[r] = H[k]; if (near[k] < LOW) { let l = H[k]; for (let q = -2; q < 3; q++) for (let p = -2; p < 3; p++) if (q * q + p * p < 8) l = Math.min(l, H[k + q * M + p]); low[r] = l - 0.35; } }
  return { y0: ky, at: ka, val: kv.slice(0, m), low, near: nr, mesh: { pos: new Float32Array(pos), joint, info, index: new Uint32Array(index), fine }, plants: new Float32Array(seats), trees: new Float32Array(trees) };
}
const kinds = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => [kindIndex(k), v] as [number, number]);
let VINE = 0, FERNTREE = 0, BUSH = 0, ROCKS = 0, SLABS = 0, TOP: [number, number][] = [], LEDGE: [number, number][] = [], WALL: [number, number][] = [];
void STRIDE;
const EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];

/** Signed distance (metres, capped at 1) to the rock of one chunk; x and z from the chunk corner. */
export function fieldOf(r: Rock, x: number, y: number, z: number): number {
  const D = N + 1, u = clamp(x * Q, 0, N - 1e-6), t = clamp(z * Q, 0, N - 1e-6), v = y * Q, i = Math.floor(u), j = Math.floor(v), k = Math.floor(t), a = u - i, b = v - j, e = t - k, c = k * D + i;
  const one = (p: number, q: number) => { const s = r.at[p], l = r.at[p + 1] - s, h = q - r.y0[p]; return !l ? 127 : h < 0 ? -127 : h >= l ? 127 : r.val[s + h]; }, m = (p: number) => one(p, j) * (1 - b) + one(p, j + 1) * b;
  return ((m(c) * (1 - a) + m(c + 1) * a) * (1 - e) + (m(c + D) * (1 - a) + m(c + D + 1) * a) * e) / 127;
}
/** Floor below a height, x and z from the chunk corner; null where the plain ground is right, NaN when the height is inside rock. */
export function floorOf(r: Rock, x: number, z: number, from: number): number | null {
  const i = Math.min(63, Math.floor(x)), j = Math.min(63, Math.floor(z)), u = x - i, v = z - j, k = j * 65 + i, n = r.near; if ((n[k] * (1 - u) + n[k + 1] * u) * (1 - v) + (n[k + 65] * (1 - u) + n[k + 66] * u) * v >= END) return null;
  const L = r.low, b = L[k + 1], c = L[k + 65], low = u + v <= 1 ? L[k] + (b - L[k]) * u + (c - L[k]) * v : L[k + 66] + (c - L[k + 66]) * (1 - u) + (b - L[k + 66]) * (1 - v);
  let y = from, f = fieldOf(r, x, y, z); if (f < 0) return NaN;
  // Between two grid heights the field is a straight line, so going from one to the next misses nothing.
  while (y > low) { const q = (Math.ceil(y * Q - 1e-6) - 1) / Q, g = fieldOf(r, x, q, z); if (g < 0) return Math.max(low, q + (g / (g - f)) * (y - q)); y = q; f = g; }
  return low;
}
