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
/** Joints are not plumb: they lean and wander with height. */
const lean = (y: number, b: number) => (b ? -0.05 * y + 0.11 * Math.sin(y * 0.9 + 2.1) + 0.05 * Math.sin(y * 3.3 + 1) : 0.06 * y + 0.11 * Math.sin(y * 1.1 + 0.7) + 0.05 * Math.sin(y * 2.9));
const line = (i: number, salt: number, size: number) => (i + 0.6 * h2(i, salt)) * size;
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
  private col = -1; private q = -9; private dM = 0; private A = 0; private B = 0;
  /** Of the bed at hand [0] and the ones above [1] and below [2]: cut of the block, cut of the block across the nearest joint, metres to that joint, which joint. */
  private own = [0, 0, 0]; private side = [0, 0, 0]; private dj = [0, 0, 0]; private jt = [3, 3, 3]; private ta = [0, 0, 0]; private ts = [0, 0, 0]; private a0 = [0, 0, 0]; private bl = [0, 0, 0];
  /** Cut of the bench a bed belongs to, with the gully of a long joint. */
  private add = [0, 0, 0];
  /** What made the last distance: SMOOTH + block (the face), BEDDING, JOINT_A or JOINT_B. The mesh puts sharp edges where these meet. */
  code = 0;
  private block(i: number, q: number, a: number, b: number, over: number) {
    const t = this.t, low = q > 0 && t[q * 4 + 3] < this.k0 + q ? q - 1 : q, hB = h2(this.A * 13 + cell(t[low * 4] + 0.05, 14, BENCH), this.B * 29 + 5); this.add[i] = 0.62 * hB * hB + (this.dM < 0.8 ? 0.95 * (1 - this.dM / 0.8) * smooth(0.25, 0.75, hB + 0.4 * over) : 0);
    const k = t[q * 4 + 3], J = t[q * 4 + 2], sa = k * 7 + 21, sb = sa + 1, ia = cell(a, sa, J), ib = cell(b, sb, J), a0 = a - line(ia, sa, J), a1 = line(ia + 1, sa, J) - a, b0 = b - line(ib, sb, J), b1 = line(ib + 1, sb, J) - b, da = Math.min(a0, a1), db = Math.min(b0, b1);
    // A block too narrow for the grid goes with its neighbour, or it would stand out as a fin or leave a slot.
    const thin = (n: number, salt: number) => (J < 1.9 && line(n + 1, salt, J) - line(n, salt, J) < 0.75 ? n - 1 : n), of = (u: number, v: number) => { const h = h2(thin(u, sa) * 31 + k, thin(v, sb) * 17 + 3); return t[q * 4 + 1] + 0.62 * h * h + (h > 0.9 ? 0.2 : 0); };
    this.own[i] = of(ia, ib); this.dj[i] = Math.min(da, db); this.jt[i] = da < db ? JOINT_A : JOINT_B; this.side[i] = da < db ? of(a0 < a1 ? ia - 1 : ia + 1, ib) : of(ia, b0 < b1 ? ib - 1 : ib + 1);
    this.ta[i] = (h2(ia * 13 + 7, ib * 23 + k) - 0.5) * 0.5; this.ts[i] = (h2(ib * 5 + k, ia) - 0.6) * 0.4; this.a0[i] = (a0 - a1) / 2 + (b0 - b1) / 2; this.bl[i] = SMOOTH + 1 + ((ia * 5 + ib * 11 + k * 3) & 15);
  }
  /** Index of the bed at a height. */
  private bedAt(s: number) { const t = this.t; let q = Math.floor(s / BED) - this.k0; if (q < 1) q = 1; else if (q > this.n - 3) q = this.n - 3; if (s < t[q * 4] && q > 1) q--; return q; }
  /** Tops of rock lie in steps on the bedding: metres to take off a surface at bed coordinate s; code tells whether it ends exactly on a bed. */
  tread(a: number, b: number, s: number): number {
    const t = this.t; let q = this.bedAt(s); const k = t[q * 4 + 3], J = t[q * 4 + 2]; if (k < this.k0 + q) q--; const lo = s - t[q * 4], h = h2(cell(a, k * 7 + 21, J) * 31 + k, cell(b, k * 7 + 22, J) * 17 + 3), c = 0.18 + 0.5 * h; this.code = lo < c ? BEDDING : SMOOTH + 1 + ((h * 15) | 0); return lo < c ? lo : c;
  }
  /** Signed metres to the rock face at a point that lies t behind the plain wall: cut times k minus t. Beds and blocks are boxes, so their edges
   *  come out sharp on the grid. over and blocky are slow noise (overAt, blockyAt); x, z feed the small noise; a, b, s are joint and bed coordinates. */
  face(t0: number, kk: number, col: number, over: number, blocky: number, m: Noise2, x: number, y: number, z: number, a: number, b: number, s: number, round: number): number {
    const t = this.t, q = this.bedAt(s);
    // What stays the same inside one bed of one column is worked out once.
    if (col !== this.col || q !== this.q) {
      const next = col === this.col && q === this.q - 1; // one bed down in the same column: two of the three are known
      if (col !== this.col) { this.col = col; const A = this.A = cell(a, 15, MAJOR), B = this.B = cell(b, 16, MAJOR); this.dM = Math.min(a - line(A, 15, MAJOR), line(A + 1, 15, MAJOR) - a, b - line(B, 16, MAJOR), line(B + 1, 16, MAJOR) - b); }
      this.q = q; if (next) for (const l of [this.own, this.side, this.dj, this.jt, this.ta, this.ts, this.a0, this.bl, this.add]) { l[1] = l[0]; l[0] = l[2]; } else { this.block(0, q, a, b, over); this.block(1, q + 1, a, b, over); } this.block(2, q - 1, a, b, over);
    }
    const lo = s - t[q * 4], hi = t[q * 4 + 4] - s;
    // Benches step back; long joints run through many beds as gullies that narrow inwards.
    let c = 0.1 + 0.3 * over + round + this.ta[0] * this.a0[0] * blocky + this.ts[0] * (lo - hi) * 0.5 * blocky;
    if (Math.abs((c + this.add[0] + blocky * this.own[0]) * kk - t0) < 0.35) c += 0.05 * m.at(x * 0.75 + y * 0.4, z * 0.75 - y * 0.55); // small bumps only matter close to the surface
    const c0 = c + this.add[0] + blocky * this.own[0], e = (c0 < 0.06 ? 0.06 : c0 > CUT ? CUT : c0) * kk - t0; let f = e; this.code = this.bl[0];
    // Across a border the other block decides: solid there ends the air here at the border, and the other way round.
    for (let i = 0; i < 3; i++) { const d = i === 0 ? this.dj[0] : i === 1 ? hi : lo; if (d > 0.7) continue; const v = c + this.add[i] + blocky * (i ? this.own[i] : this.side[0]), o = (v < 0.06 ? 0.06 : v > CUT ? CUT : v) * kk - t0; if (e > 0 ? o < 0 && Math.max(d, 0.02) < f : o > 0 && -Math.max(d, 0.02) > f) { f = e > 0 ? Math.max(d, 0.02) : -Math.max(d, 0.02); this.code = i ? BEDDING : this.jt[0]; } }
    return f;
  }
}
const GROUND = 0, FOOT = 1, BEDDING = 2, JOINT_A = 3, JOINT_B = 4, SMOOTH = 5;
/** Joint spacing of a bed. */
const overAt = (n: Noise2, x: number, y: number, z: number) => n.at(x * 0.17 + y * 0.09, z * 0.17 - y * 0.15), blockyAt = (m: Noise2, x: number, y: number, z: number) => 0.45 + 0.75 * smooth(-0.35, 0.35, m.at(x * 0.06 + 7, z * 0.06 + y * 0.07));
const size = (k: number) => 0.95 + 1.9 * h2(k, 17) * h2(k, 18) + 0.35 * h2(k, 19);

export function buildRock(w: World, ci: number, cj: number, st = w.steep(ci, cj)): Rock | null {
  if (!st) return null;
  if (!TOP.length) { VINE = kindIndex('liana'); ROCKS = kindIndex('rock'); SLABS = kindIndex('slab'); FERNTREE = kindIndex('treefern'); BUSH = kindIndex('cacao'); TOP = kinds({ fern: 0.6, swordfern: 0.7, shrub: 0.4, sapling: 0.25, sedge: 0.5, cover: 1.3, creep: 1, bromeliad: 0.15, orchid: 0.08, deadleaf: 0.4 }); LEDGE = kinds({ fern: 0.8, swordfern: 0.8, sedge: 0.6, cover: 1.1, creep: 0.9, bromeliad: 0.4, orchid: 0.15, shrub: 0.6, sapling: 0.3 }); WALL = kinds({ fern: 0.8, swordfern: 1.5, creep: 0.7, cover: 0.6, sedge: 0.5, bromeliad: 0.35, orchid: 0.1, shrub: 0.6, sapling: 0.4 }); }
  const { H, near } = st, { n: n1, m: n2, o } = gen(w), X0 = ci * 64, Z0 = cj * 64, E = 3, C = N + 1 + 2 * E;
  let inside = false; for (let j = PAD - 1; j <= PAD + 65 && !inside; j++) for (let i = PAD - 1; i <= PAD + 65; i++) if (near[j * M + i] < END) { inside = true; break; } if (!inside) return null;
  // The way down, from heights blurred over 5 m.
  const T = new Float32Array(M * M), S = new Float32Array(M * M); for (let j = 0; j < M; j++) for (let i = 2; i < M - 2; i++) { const k = j * M + i; T[k] = H[k - 2] + H[k + 2] + 2 * (H[k - 1] + H[k + 1]) + 2 * H[k]; } for (let j = 2; j < M - 2; j++) for (let i = 2; i < M - 2; i++) { const k = j * M + i; S[k] = (T[k - 2 * M] + T[k + 2 * M] + 2 * (T[k - M] + T[k + M]) + 2 * T[k]) / 64; }
  const at = (A: Float32Array, x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = (j + PAD) * M + i + PAD; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + M] * (1 - u) + A[k + M + 1] * u) * v; };
  const tri = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = (j + PAD) * M + i + PAD, b = H[k + 1], c = H[k + M]; if (u + v <= 1) { const a = H[k]; return a + (b - a) * u + (c - a) * v; } const a = H[k + M + 1]; return a + (c - a) * (1 - u) + (b - a) * (1 - v); };
  let lo = 1e9, hi = -1e9; for (const v of H) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const LQ = Math.floor((lo - 6) * Q), leans = [0, 1].map((b) => Float32Array.from({ length: Math.ceil((hi + 6) * Q) - LQ + 2 }, (_, i) => lean((LQ + i) / Q, b))), leanAt = (b: number, y: number) => { const v = y * Q - LQ, i = Math.floor(v), t = leans[b]; return t[i] + (t[i + 1] - t[i]) * (v - i); }, [LA, LB] = leans;
  const wx = (x: number, z: number) => x * o[2] + z * o[3] + 1.1 * n1.at(x / 31, z / 31) + 0.2 * n2.at(x / 5.5, z / 5.5), ja = (x: number, z: number) => x * o[0] + z * o[1] + 0.7 * n1.at(x / 17 + 9, z / 17), jb = (x: number, z: number) => z * o[0] - x * o[1] + 0.7 * n2.at(x / 17, z / 17 + 9);
  const mid = X0 * o[2] + Z0 * o[3], beds = new Beds(lo + mid - 14, hi + mid + 14);
  const falls = w.waterfalls(X0 + 32, Z0 + 32, 75), GS = falls.length ? 2 : 4, G = 64 / GS + 1, shore = new Float32Array(G * G), water = new Float32Array(G * G), g = { h: 0, water: 0, shore: 0, fx: 0, fz: 0, rock: 0 }; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { w.sample(X0 + i * GS, Z0 + j * GS, g); shore[j * G + i] = g.shore; water[j * G + i] = Math.max(g.water, -1e4); }
  const grid = (A: Float32Array, x: number, z: number) => { const u = clamp(x / GS, 0, G - 1.001), v = clamp(z / GS, 0, G - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * G + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + G] * (1 - a) + A[k + G + 1] * a) * b; };
  // Where a river goes over an edge a sill of rock reaches up to just under the water; its bed is metres deep there and would show an open side.
  const sill = new Float32Array(67 * 67).fill(-1e9);
  for (const f of falls) for (let j = 0; j < 67; j++) for (let i = 0; i < 67; i++) { const x = i - 1, z = j - 1, k = (z + PAD) * M + x + PAD; if (near[k] > 3 || Math.abs(X0 + x - f.x) > f.width * 1.6 + 9 || Math.abs(Z0 + z - f.z) > f.width * 1.6 + 9) continue; w.sample(X0 + x, Z0 + z, g); if (g.shore < 0.5 && g.water > f.bottom + 0.8 && g.water < f.top + 2) sill[j * 67 + i] = lerp(g.water - 0.35, H[k], smooth(1.9, 3, near[k])); }
  const sillAt = (x: number, z: number) => { const u = clamp(x + 1, 0, 65.999), v = clamp(z + 1, 0, 65.999), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * 67 + i; return Math.min(sill[k], sill[k + 1], sill[k + 67], sill[k + 68]) < -1e8 ? -1e9 : (sill[k] * (1 - a) + sill[k + 1] * a) * (1 - b) + (sill[k + 67] * (1 - a) + sill[k + 68] * a) * b; };
  // ---- distances ----
  const y0 = new Int16Array(C * C), yl = new Int16Array(C * C), yh = new Int16Array(C * C), off = new Uint32Array(C * C + 1), jc = new Float32Array(C * C * 3), P = new Float64Array(REACH + 1), F = new Float64Array(REACH + 1); let val = new Int8Array(1 << 18), code = new Uint8Array(1 << 18), n = 0;
  for (let kz = 0; kz < C; kz++) for (let kx = 0; kx < C; kx++) {
    const c = kz * C + kx, gx = kx - E, gz = kz - E, x = gx / Q, z = gz / Q, d = at(near, x, z); off[c] = n; if (d >= END) continue;
    const h = falls.length ? Math.max(tri(x, z), sillAt(x, z)) : tri(x, z), wxp = X0 + x, wzp = Z0 + z, slab = 0.06 - 0.6 * smooth(SLAB, END, d); let dx = 0, dz = 0, ray = 0, foot = 1e9;
    if (d < CUT + 0.6) { dx = at(S, x - 1, z) - at(S, x + 1, z); dz = at(S, x, z - 1) - at(S, x, z + 1); const l = Math.hypot(dx, dz); if (l > 0.3) { dx /= l; dz /= l; ray = REACH; } }
    if (ray) { let m = h; P[0] = h; for (let i = 1; i <= ray; i++) { const u = x + dx * i * STEP, v = z + dz * i * STEP; m = Math.min(m, falls.length ? Math.max(tri(u, v), sillAt(u, v)) : tri(u, v)); P[i] = m; } for (let i = 0; i <= ray; i++) F[i] = smooth(0.6, 1.5, (P[Math.max(0, i - 1)] - P[Math.min(ray, i + 1)]) / ((Math.min(ray, i + 1) - Math.max(0, i - 1)) * STEP)); foot = P[ray] + 0.05; }
    const cutAny = ray && P[0] - P[ray] > 0.4, a0 = ja(wxp, wzp), b0 = jb(wxp, wzp), s0 = wx(wxp, wzp), slope = Math.max(Math.abs(tri(x + 0.3, z) - tri(x - 0.3, z)), Math.abs(tri(x, z + 0.3) - tri(x, z - 0.3))) / 0.6; let step = 0, stepCode = GROUND; if (d < 2.9 && slope < 2.2) { step = beds.tread(a0 + leanAt(0, h), b0 + leanAt(1, h), h + s0); const w = smooth(2.9, 2, d) * smooth(2.2, 1.2, slope) * smooth(0.6, 2.5, grid(shore, x, z)); stepCode = w > 0.98 ? beds.code : GROUND; step *= w; }
    const top = Math.ceil((h + slab) * Q) + 1, bot = Math.floor(((cutAny ? Math.min(P[ray], h - step) : h - step) + slab) * Q) - 2, len = top - bot + 1; if (n + len > val.length) { const v = new Int8Array(val.length * 2), u = new Uint8Array(val.length * 2); v.set(val); u.set(code); val = v; code = u; }
    y0[c] = bot; const flat = 1 / Math.sqrt(1 + slope * slope), hs = h - step; jc[c * 3] = a0; jc[c * 3 + 1] = b0; jc[c * 3 + 2] = s0; let j = 0;
    // Beside and under the lip of a fall the river needs its bed: hardly any cut close to the upper water.
    let nk = 1e9, o0 = 0, o1 = 0, k0 = 0, k1 = 0; const wl = cutAny ? grid(water, x, z) : 0, bed = cutAny ? smooth(5, 2, grid(shore, x, z)) * smooth(3, 1, h - wl) : 0;
    const rim = cutAny ? 0.12 + 0.95 * Math.max(0, n2.at(wxp / 4.3, wzp / 4.3 + 31)) : 0; // the top edge has broken away here and there
    let first = top + 1, last = bot - 1; // lowest node in the air, highest in the rock
    for (let q = top; q >= bot; q--) {
      const y = q / Q; let f = (y - hs - slab) * flat, kind = stepCode;
      if (cutAny && y > P[ray]) {
        while (j < ray - 1 && P[j + 1] > y) j++;
        const u = y >= P[0] ? 0 : sat((P[j] - y) / Math.max(1e-4, P[j] - P[j + 1])), t = (j + u) * STEP, k = F[j] + (F[j + 1] - F[j]) * u;
        if (k > 0 && t < CUT + 0.9) { const g3 = Math.floor(y / 1.5), m3 = y / 1.5 - g3; if (g3 !== nk && t <= CUT + 0.05) { if (g3 === nk - 1) { o1 = o0; k1 = k0; } else { o1 = overAt(n1, wxp, g3 * 1.5 + 1.5, wzp); k1 = blockyAt(n2, wxp, g3 * 1.5 + 1.5, wzp); } nk = g3; o0 = overAt(n1, wxp, g3 * 1.5, wzp); k0 = blockyAt(n2, wxp, g3 * 1.5, wzp); }
          const kk = k * (1 - 0.92 * bed * smooth(-4, -1.4, y - wl)), e = t > CUT + 0.05 ? CUT * kk - t : beds.face(t, kk, c, o0 + (o1 - o0) * m3, k0 + (k1 - k0) * m3, n2, wxp, y, wzp, a0 + LA[q - LQ], b0 + LB[q - LQ], y + s0, rim * smooth(1.3, 0, h - y)); if (e * 0.95 > f) { f = e * 0.95; kind = t > CUT + 0.05 ? SMOOTH : beds.code; } }
        if (y - foot < f) { f = y - foot; kind = FOOT; }
      }
      if (Math.round(f * 127) >= 0) first = q; else if (last < q) last = q; code[n + q - bot] = kind; val[n + q - bot] = f > 1 ? 127 : f < -1 ? -127 : Math.round(f * 127);
    }
    n += len; yl[c] = first; yh[c] = last;
  }
  off[C * C] = n;
  // ---- mesh ----
  const get = (c: number, y: number) => { const s = off[c], l = off[c + 1] - s, q = y - y0[c]; return !l ? 127 : q < 0 ? -127 : q >= l ? 127 : val[s + q]; };
  let ids = new Int32Array(1 << 17), pos = new Float32Array(3 << 15), nor = new Float32Array(3 << 15), index = new Uint32Array(1 << 18), V = 0, I = 0;
  /** One point per cell the surface runs through, one quad per crossed edge. Where flat parts meet, the point goes onto the edge or corner they
   *  form (dual contouring), so blocks stay sharp on a coarse grid. */
  const nets = (st: number) => {
    const R = N / st + 1, vy = new Int32Array(R * R), vo = new Uint32Array(R * R + 1), v = new Float64Array(8), kd = new Uint8Array(8), O = new Int32Array(4), L = new Int32Array(4), Y = new Int32Array(4); let ni = 0;
    const id = (r: number, y: number) => { const q = y - vy[r]; return q < 0 || q >= vo[r + 1] - vo[r] ? -1 : ids[vo[r] + q]; };
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return; const A = a * 3, B = b * 3, C = c * 3, D = d * 3, u = pos[B] - pos[C], p = pos[B + 1] - pos[C + 1], q = pos[B + 2] - pos[C + 2], r = pos[A] - pos[D], s = pos[A + 1] - pos[D + 1], t = pos[A + 2] - pos[D + 2];
      if (u * u + p * p + q * q <= r * r + s * s + t * t) { index[I] = a; index[I + 1] = flip ? c : b; index[I + 2] = flip ? b : c; index[I + 3] = b; index[I + 4] = flip ? c : d; index[I + 5] = flip ? d : c; } else { index[I] = a; index[I + 1] = flip ? d : b; index[I + 2] = flip ? b : d; index[I + 3] = a; index[I + 4] = flip ? c : d; index[I + 5] = flip ? d : c; } I += 6;
    };
    for (let k = 0; k < R; k++) for (let i = 0; i < R; i++) {
      const r = k * R + i; vo[r] = ni; vo[r + 1] = ni; const c = ((k - 1) * st + E) * C + (i - 1) * st + E; if (off[c + 1] === off[c]) continue; O[0] = c; O[1] = c + st; O[2] = c + st * C; O[3] = c + st * C + st; let a = 1e9, b = -1e9, ok = true;
      for (let q = 0; q < 4; q++) { const l = off[O[q] + 1] - off[O[q]]; if (!l) { ok = false; break; } Y[q] = y0[O[q]]; L[q] = l; a = Math.min(a, yl[O[q]]); b = Math.max(b, yh[O[q]] + 1); } if (!ok || b < a) continue;
      a = Math.floor(a / st) - 1; b = Math.ceil(b / st); vy[r] = a; if (ni + b - a > ids.length) { const t = new Int32Array(ids.length * 2); t.set(ids); ids = t; } let was = 0; for (let q = 0; q < 4; q++) { const s = off[O[q]], p = a * st - Y[q], e = p < 0 ? -127 : p >= L[q] ? 127 : val[s + p]; v[q] = e; kd[q] = p < 0 || p >= L[q] ? GROUND : code[s + p]; if (e < 0) was++; }
      for (let y = a; y < b; y++) {
        let neg = 0; for (let q = 0; q < 4; q++) { const p = (y + 1) * st - Y[q]; let e = -127, m = GROUND; if (p >= L[q]) e = 127; else if (p >= 0) { const s = off[O[q]] + p; e = val[s]; m = code[s]; } v[q + 4] = e; kd[q + 4] = m; if (e < 0) neg++; } const all = neg + was; was = neg;
        if (all && all < 8) {
          if (V * 3 + 3 > pos.length) { const p = new Float32Array(pos.length * 2), q = new Float32Array(pos.length * 2); p.set(pos); q.set(nor); pos = p; nor = q; } if (I + 18 > index.length) { const p = new Uint32Array(index.length * 2); p.set(index); index = p; }
          let sx = 0, sy = 0, sz = 0, m = 0, sharp = false, k0 = -1; for (let e = 0; e < 12; e++) { const p = EA[e], q = EB[e], f = v[p], g = v[q]; if (f < 0 === g < 0) continue; const t = f / (f - g); sx += (p & 1) + (e < 4 ? t : 0); sz += ((p >> 1) & 1) + (e > 3 && e < 8 ? t : 0); sy += (p >> 2) + (e > 7 ? t : 0); m++; const w = f * f < g * g ? kd[p] : kd[q]; if (k0 < 0) k0 = w; else if (w !== k0) sharp = true; }
          let u = sx / m, t = sz / m, r = sy / m;
          // Slope of the field inside flat parts only: steps between blocks would bend it.
          let gx = 0, gy = 0, gz = 0, n0 = 0, n1 = 0, n2 = 0; for (let e = 0; e < 12; e++) { const p = EA[e], q = EB[e]; if (kd[p] !== kd[q] && sharp) continue; const g = v[q] - v[p]; if (e < 4) { gx += g; n0++; } else if (e < 8) { gz += g; n1++; } else { gy += g; n2++; } }
          gx = n0 ? gx / n0 : (v[1] - v[0] + v[3] - v[2] + v[5] - v[4] + v[7] - v[6]) / 4; gz = n1 ? gz / n1 : (v[2] - v[0] + v[3] - v[1] + v[6] - v[4] + v[7] - v[5]) / 4; gy = n2 ? gy / n2 : (v[4] - v[0] + v[5] - v[1] + v[6] - v[2] + v[7] - v[3]) / 4;
          if (sharp && st === 1) {
            const w = 1 / (Math.hypot(gx, gy, gz) || 1); gx *= w; gy *= w; gz *= w; let a = 0.12, b = 0, c1 = 0, d = 0.12, e1 = 0, f1 = 0.12, h0 = 0.12 * u, h1 = 0.12 * r, h3 = 0.12 * t, ox = 0, oy = 0, oz = 0;
            for (let e = 0; e < 12; e++) {
              const p = EA[e], q = EB[e], f = v[p], g = v[q]; if (f < 0 === g < 0) continue; const s = f / (f - g), X = (p & 1) + (e < 4 ? s : 0), Z = ((p >> 1) & 1) + (e > 3 && e < 8 ? s : 0), Yy = (p >> 2) + (e > 7 ? s : 0), w = f * f < g * g ? kd[p] : kd[q]; let x = gx, y1 = gy, z = gz;
              if (w === FOOT) { x = z = 0; y1 = 1; } else if (w === BEDDING || w === JOINT_A || w === JOINT_B) { const j = w === BEDDING ? 2 : w - JOINT_A, n = O[0] * 3 + j; x = (jc[n + 3] - jc[n]) * Q; z = (jc[n + C * 3] - jc[n]) * Q; y1 = w === BEDDING ? 1 : w === JOINT_A ? 0.06 : -0.05; /* inside one bed a joint is nearly straight */ const l = 1 / Math.hypot(x, y1, z), way = (e < 4 ? x : e < 8 ? z : y1) * (g - f) < 0 ? -l : l; x *= way; y1 *= way; z *= way; }
              const o = x * X + y1 * Yy + z * Z; a += x * x; b += x * y1; c1 += x * z; d += y1 * y1; e1 += y1 * z; f1 += z * z; h0 += x * o; h1 += y1 * o; h3 += z * o; ox += x; oy += y1; oz += z;
            }
            const A = d * f1 - e1 * e1, B = c1 * e1 - b * f1, D = b * e1 - c1 * d, det = 1 / (a * A + b * B + c1 * D); u = (A * h0 + B * h1 + D * h3) * det; r = (B * h0 + (a * f1 - c1 * c1) * h1 + (b * c1 - a * e1) * h3) * det; t = (D * h0 + (b * c1 - a * e1) * h1 + (a * d - b * b) * h3) * det;
            // Edges are worn: some corners stay sharp, others have broken off.
            const wear = h2((ci * N + i) * 7919 + y, cj * N + k), z = wear * wear * 0.75; u += (sx / m - u) * z; r += (sy / m - r) * z; t += (sz / m - t) * z;
            u = u < 0.01 ? 0.01 : u > 0.99 ? 0.99 : u; r = r < 0.01 ? 0.01 : r > 0.99 ? 0.99 : r; t = t < 0.01 ? 0.01 : t > 0.99 ? 0.99 : t; gx = ox; gy = oy; gz = oz;
          } else { // from the middle of the crossings one step towards the surface
            const e = (v[0] * (1 - u) + v[1] * u) * (1 - t) + (v[2] * (1 - u) + v[3] * u) * t, f = (v[4] * (1 - u) + v[5] * u) * (1 - t) + (v[6] * (1 - u) + v[7] * u) * t, k = (e * (1 - r) + f * r) / (gx * gx + gy * gy + gz * gz || 1); u = clamp(u - gx * k, 0, 1); r = clamp(r - gy * k, 0, 1); t = clamp(t - gz * k, 0, 1);
          }
          const l = 1 / (Math.hypot(gx, gy, gz) || 1), P = V * 3; nor[P] = gx * l; nor[P + 1] = gy * l; nor[P + 2] = gz * l; pos[P] = ((i - 1 + u) * st) / Q; pos[P + 1] = ((y + r) * st) / Q; pos[P + 2] = ((k - 1 + t) * st) / Q; ids[ni] = V++;
          if (i && k) { const f = v[0] < 0, flip = !f; const R1 = k * R + i, RX = R1 - 1, RZ = R1 - R, RQ = RZ - 1, me = ids[ni], down = y > a ? ids[ni - 1] : -1; if (f !== v[1] < 0) quad(id(RZ, y - 1), id(RZ, y), down, me, flip); if (f !== v[2] < 0) quad(id(RX, y - 1), down, id(RX, y), me, flip); if (f !== v[4] < 0) quad(id(RQ, y), id(RX, y), id(RZ, y), me, flip); }
          ni++;
        } else ids[ni++] = -1;
        for (let q = 0; q < 4; q++) { v[q] = v[q + 4]; kd[q] = kd[q + 4]; }
      }
      vo[k * R + i + 1] = ni;
    }
  };
  nets(1); const fine = I, VF = V; nets(2);
  if (!I) return null;
  // ---- what the shader needs per point ----
  const joint = new Float32Array(V * 3), info = new Uint8Array(V * 8), field = (x: number, y: number, z: number) => { const u = x * Q + E, v = y * Q, t = z * Q + E, i = Math.floor(u), j = Math.floor(v), k = Math.floor(t), a = u - i, b = v - j, e = t - k, c = clamp(k, 0, C - 2) * C + clamp(i, 0, C - 2), m = (p: number) => get(p, j) * (1 - b) + get(p, j + 1) * b; return ((m(c) * (1 - a) + m(c + 1) * a) * (1 - e) + (m(c + C) * (1 - a) + m(c + C + 1) * a) * e) / 127; };
  const seats: number[] = [], trees: number[] = [], reg = w.regions(X0 + 32, Z0 + 32, [0, 0, 0]);
  for (let i = 0; i < V; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], X = X0 + x, Z = Z0 + z, a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2]; const ui = Math.floor(x * Q), uk = Math.floor(z * Q), ua = x * Q - ui, ub = z * Q - uk, uc = ((uk + E) * C + ui + E) * 3, w0 = (1 - ua) * (1 - ub), w1 = ua * (1 - ub), w2 = (1 - ua) * ub, w3 = ua * ub, ud = uc + C * 3; for (let q = 0; q < 3; q++) joint[i * 3 + q] = jc[uc + q] * w0 + jc[uc + 3 + q] * w1 + jc[ud + q] * w2 + jc[ud + 3 + q] * w3 + (q === 2 ? y : leanAt(q, y));
    const ao = sat(0.15 + 0.85 * (0.5 * sat(field(x + a * 0.4, y + b * 0.4, z + c * 0.4) / 0.4) + 0.5 * (i < VF ? sat(field(x + a * 0.85, y + b * 0.85 + 0.15, z + c * 0.85) / 0.85) : 0.6)));
    const sh = grid(shore, x, z), d = at(near, x, z); let wl = grid(water, x, z), spray = 0, behind = false; for (const f of falls) { const p = Math.abs((X - f.x) * f.dx + (Z - f.z) * f.dz), q = Math.abs((Z - f.z) * f.dx - (X - f.x) * f.dz) - f.width; if (y < f.top + 1) spray = Math.max(spray, smooth(7, 0.5, q) * smooth(14, 5, p)); if (p < 16 && q < 9 && y < f.top - 0.8) { wl = Math.min(wl, f.bottom); /* below the lip the water that counts is the pool */ if (q < 0.5 - f.width * 0.5) behind = true; } } const wet = Math.max(spray, smooth(5, 0, sh) * smooth(3.5, 0, y - wl));
    info[i * 8] = 127.5 + 127.5 * a; info[i * 8 + 1] = 127.5 + 127.5 * b; info[i * 8 + 2] = 127.5 + 127.5 * c; info[i * 8 + 3] = 255 * ao; info[i * 8 + 4] = 255 * wet; info[i * 8 + 5] = 255 * smooth(0.6, 3.4, d) * smooth(0, 1.5, sh); info[i * 8 + 6] = clamp((y - wl) * 20 + 100, 0, 255);
    // Plants: thick on tops and ledges, single ones in the cracks of the walls.
    if (i >= VF || x < 0 || z < 0 || x >= 64 || z >= 64 || b < -0.25 || d > ROCKY || behind || (sh < 0.4 && y < wl + 0.1)) continue;
    const gi = Math.round((X + 0.5) * 8), gk = Math.round((Z + 0.5) * 8), gy = Math.round(y * 8), r0 = h2(gi * 7919 + gy, gk), r2 = h2(gi + 31, gk * 7 + gy); const flatTop = smooth(0.55, 0.8, b), root = (0.05 + 0.75 * smooth(0.82, 0.45, ao)) * (1 + 0.4 * wet), vine = r2 < 0.3 && Math.abs(b) < 0.45 && d < 1.5; if (!vine && r2 <= 0.93 && r0 > lerp(root * 1.62, 0.44, flatTop)) continue;
    const r1 = h2(gi + gy * 104729, gk + 7), patch = 0.6 * n2.at(X / 5, Z / 5 + y / 4) + 0.75 * n1.at(X / 13 + y / 9, Z / 13);
    if (vine && r2 < 0.3 * smooth(0, 0.3, n1.at(X / 7 + 3, Z / 7)) && x > 1 && z > 1 && x < 63 && z < 63) { // vines down the wall from its top edge
      const top = tri(x - a * 0.8, z - c * 0.8), drop = y - Math.min(tri(x + a * 1.8, z + c * 1.8), tri(x + a, z + c)); if (top - y < 1.3 && drop > 4) { info[i * 8 + 7] = 255; const L = Math.min(15, drop * (0.45 + 0.5 * r1)), s = L / KINDS[VINE].h; trees.push(x + a * 0.22, y - L, z + c * 0.22, s, r1 * 6.2832, r0, VINE * VARIANTS + (r0 < 0.5 ? 0 : 1), 0); continue; }
    }
    if (flatTop > 0.8 && r2 > 0.93 && r2 < 0.985 && d < 4.6 && x > 1 && z > 1 && x < 63 && z < 63) { // broken blocks below the wall
      let gx = at(S, x - 1, z) - at(S, x + 1, z), gz = at(S, x, z - 1) - at(S, x, z + 1); const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l;
      if (l > 0.5 && tri(x - gx * 2.2, z - gz * 2.2) - y > 2.2 && tri(x + gx, z + gz) - y > -0.8) { const s = 0.22 + 0.8 * r0 * r0 * 9 * r1, e = Math.min(s, 1.15) * 0.5; if (Math.max(field(x + e, y - 0.3, z), field(x - e, y - 0.3, z), field(x, y - 0.3, z + e), field(x, y - 0.3, z - e)) > 0) continue; trees.push(x, y - 0.22 * s, z, Math.min(s, 1.15), r1 * 40, r1, (r0 < 0.2 ? SLABS : ROCKS) * VARIANTS + (r1 < 0.5 ? 0 : 1), 0); continue; }
    }
    if (flatTop > 0.9 && r2 > 0.98 && d < 3 && field(x, y + 1, z) >= 1 && patch > -0.2) { const k = reg[2] > 0.4 || r1 < 0.45 || d > 1.3 ? FERNTREE : BUSH; trees.push(x, y - 0.1, z, k === BUSH ? 0.3 + 0.3 * r1 : 0.45 + 0.4 * r1, r1 * 40, r0, k * VARIANTS + (r1 < 0.5 ? 0 : 1), 0); continue; }
    if (r0 > lerp(root * (0.12 + 1.5 * smooth(-0.1, 0.45, patch)), 0.14 + 0.3 * smooth(-0.35, 0.4, patch), flatTop)) continue; // on walls most of them root in cracks and under ledges
    const L = flatTop > 0.5 ? (d > 1.6 ? TOP : LEDGE) : WALL; let s = 0; for (const [q, v] of L) s += v * (KINDS[q].reg[0] * reg[0] + KINDS[q].reg[1] * reg[1] + KINDS[q].reg[2] * reg[2]); s *= r1; let kind = L[0][0]; for (const [q, v] of L) { s -= v * (KINDS[q].reg[0] * reg[0] + KINDS[q].reg[1] * reg[1] + KINDS[q].reg[2] * reg[2]); if (s <= 0) { kind = q; break; } }
    info[i * 8 + 7] = 255; seats.push(x - a * 0.05, y - 0.04, z - c * 0.05, ((flatTop > 0.5 ? 0.5 : 0.42) + 0.85 * r2 * r2) * (flatTop > 0.5 && KINDS[kind].h > 1 ? 0.55 : 1) * (1 - 0.5 * spray), h2(gk, gi) * 6.2832, r1, kind * VARIANTS + (r2 < 0.5 ? 0 : 1), 0);
  }
  // Moss and humus spread around the feet of the plants.
  for (let i = 0; i < fine; i += 3) { const a = index[i] * 8 + 7, b = index[i + 1] * 8 + 7, c = index[i + 2] * 8 + 7, m = 0.55 * Math.max(info[a], info[b], info[c]); if (m < 100) continue; if (info[a] < m) info[a] = m; if (info[b] < m) info[b] = m; if (info[c] < m) info[c] = m; }
  // ---- what is kept for touch ----
  const D = N + 1, ky = new Int16Array(D * D), ka = new Uint32Array(D * D + 1), kv = new Int8Array(n); let m = 0; for (let k = 0; k < D; k++) for (let i = 0; i < D; i++) { const c = (k + E) * C + i + E, r = k * D + i, s = off[c], l = off[c + 1] - s; ky[r] = y0[c]; ka[r] = m; for (let q = 0; q < l; q++) kv[m++] = val[s + q]; } ka[D * D] = m;
  const low = new Float32Array(65 * 65), nr = new Float32Array(65 * 65); for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) { const k = (j + PAD) * M + i + PAD, r = j * 65 + i; nr[r] = near[k]; low[r] = H[k]; if (near[k] < LOW) { let l = H[k]; for (let q = -2; q < 3; q++) for (let p = -2; p < 3; p++) if (q * q + p * p < 8) l = Math.min(l, H[k + q * M + p]); low[r] = l - 0.35; } }
  return { y0: ky, at: ka, val: kv.slice(0, m), low, near: nr, mesh: { pos: pos.slice(0, V * 3), joint, info, index: index.slice(0, I), fine }, plants: new Float32Array(seats), trees: new Float32Array(trees) };
}
const kinds = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => [kindIndex(k), v] as [number, number]);
let VINE = 0, FERNTREE = 0, BUSH = 0, ROCKS = 0, SLABS = 0, TOP: [number, number][] = [], LEDGE: [number, number][] = [], WALL: [number, number][] = [];
void STRIDE;
const EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7]; // edges along x, z, y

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
