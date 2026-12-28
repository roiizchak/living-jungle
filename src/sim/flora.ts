import { CHUNK, World, newGround } from './world';
import { hash, hash01, rng, sat, smooth } from './rng';
import { ROCKY, steepAt } from './rock';
import { lipOf } from './lip';

/** Shapes the plant builder knows. */
export type Form = 'tree' | 'palm' | 'treefern' | 'bamboo' | 'snag' | 'liana' | 'log' | 'rock' | 'stump'
  | 'fern' | 'broad' | 'shrub' | 'grass' | 'cover' | 'brom' | 'flower' | 'shroom' | 'dwarfpalm' | 'litter';

export interface Kind {
  name: string; form: Form;
  /** Likelihood in [amazon, congo, asia]. */
  reg: [number, number, number];
  /** Height in metres of an average specimen, trunk radius at breast height. */
  h: number; r: number;
  /** Builder parameters: leaf texture layer, bark layer, crown radius, crown start (0..1 of height), free number. */
  leaf?: number; bark?: number; crown?: number; base?: number; k?: number; tint?: [number, number, number];
}
/** Leaf texture layers. */
export const L = { broad: 0, small: 1, long: 2, clump: 3, fern: 4, palm: 5, banana: 6, ear: 7, grass: 8, rosette: 9, flower: 10, creeper: 11, brom: 12, clumpFine: 13, bamboo: 14, solid: 15 } as const;
/** Bark texture layers. */
export const B = { smooth: 0, rough: 1, palm: 2, mossy: 3, rock: 4 } as const;

const G = (r: number, g: number, b: number): [number, number, number] => [r, g, b];
export const TREE_KINDS: Kind[] = [
  { name: 'kapok', form: 'tree', reg: [1, 0.15, 0], h: 42, r: 0.95, leaf: L.small, bark: B.smooth, crown: 13, base: 0.66, k: 1, tint: G(0.95, 1.02, 0.8) },
  { name: 'brazilnut', form: 'tree', reg: [1, 0, 0], h: 27, r: 0.42, leaf: L.broad, bark: B.rough, crown: 6.5, base: 0.5, k: 0.2, tint: G(0.9, 1, 0.75) },
  { name: 'inga', form: 'tree', reg: [1, 0.3, 0.2], h: 20, r: 0.26, leaf: L.long, bark: B.smooth, crown: 5.6, base: 0.42, k: 0, tint: G(1.05, 1.05, 0.7) },
  { name: 'cacao', form: 'tree', reg: [1, 0.2, 0.3], h: 8, r: 0.12, leaf: L.broad, bark: B.mossy, crown: 3, base: 0.3, k: 0, tint: G(1, 1.05, 0.8) },
  { name: 'acai', form: 'palm', reg: [1, 0, 0.3], h: 14, r: 0.11, leaf: L.palm, bark: B.palm, crown: 3.1, k: 11, tint: G(1, 1.05, 0.85) },
  { name: 'moabi', form: 'tree', reg: [0, 1, 0], h: 45, r: 0.9, leaf: L.broad, bark: B.rough, crown: 12, base: 0.68, k: 0.7, tint: G(0.8, 0.95, 0.7) },
  { name: 'sapele', form: 'tree', reg: [0, 1, 0], h: 28, r: 0.46, leaf: L.small, bark: B.rough, crown: 7, base: 0.52, k: 0.5, tint: G(0.85, 0.95, 0.65) },
  { name: 'okoume', form: 'tree', reg: [0, 1, 0], h: 22, r: 0.3, leaf: L.broad, bark: B.smooth, crown: 6, base: 0.45, k: 0.1, tint: G(1.1, 0.95, 0.6) },
  { name: 'cola', form: 'tree', reg: [0, 1, 0.1], h: 7.5, r: 0.11, leaf: L.long, bark: B.mossy, crown: 3, base: 0.28, k: 0, tint: G(0.85, 1, 0.7) },
  { name: 'raffia', form: 'palm', reg: [0.1, 1, 0.1], h: 4.5, r: 0.24, leaf: L.palm, bark: B.palm, crown: 6.6, k: 13, tint: G(0.95, 1, 0.75) },
  { name: 'dipterocarp', form: 'tree', reg: [0, 0, 1], h: 48, r: 0.88, leaf: L.long, bark: B.rough, crown: 11, base: 0.7, k: 0.6, tint: G(0.85, 1, 0.85) },
  { name: 'banyan', form: 'tree', reg: [0.1, 0.1, 1], h: 24, r: 0.95, leaf: L.broad, bark: B.mossy, crown: 11, base: 0.34, k: 2, tint: G(0.8, 1, 0.75) },
  { name: 'rambutan', form: 'tree', reg: [0, 0, 1], h: 21, r: 0.28, leaf: L.long, bark: B.smooth, crown: 5.8, base: 0.42, k: 0, tint: G(0.95, 1.05, 0.75) },
  { name: 'bamboo', form: 'bamboo', reg: [0, 0, 1], h: 12, r: 0.5, leaf: L.bamboo, bark: B.palm, crown: 2.4, k: 17, tint: G(1.1, 1.1, 0.65) },
  { name: 'treefern', form: 'treefern', reg: [0.35, 0.35, 1], h: 4.6, r: 0.13, leaf: L.fern, bark: B.palm, crown: 2.6, k: 13, tint: G(0.95, 1.05, 0.75) },
  { name: 'snag', form: 'snag', reg: [1, 1, 1], h: 9, r: 0.33, leaf: L.creeper, bark: B.mossy, crown: 1.2 },
  { name: 'liana', form: 'liana', reg: [1, 1, 1], h: 17, r: 0, leaf: L.creeper, bark: B.mossy, crown: 1.5 },
  { name: 'log', form: 'log', reg: [1, 1, 1], h: 7, r: 0.42, leaf: L.fern, bark: B.mossy },
  { name: 'rock', form: 'rock', reg: [1, 1, 1], h: 1, r: 0.9, bark: B.rock },
  { name: 'slab', form: 'rock', reg: [1, 1, 1], h: 0.6, r: 1.2, bark: B.rock, k: 1 },
];
export const UNDER_KINDS: Kind[] = [
  { name: 'fern', form: 'fern', reg: [1, 1, 1], h: 0.9, r: 0, leaf: L.fern, k: 10, crown: 0.95, tint: G(0.95, 1.05, 0.75) },
  { name: 'swordfern', form: 'fern', reg: [0.6, 0.8, 1], h: 0.55, r: 0, leaf: L.fern, k: 8, crown: 0.6, tint: G(1.1, 1.1, 0.6) },
  { name: 'heliconia', form: 'broad', reg: [1, 0, 0.35], h: 2.2, r: 0, leaf: L.banana, k: 8, crown: 1.1, tint: G(1, 1.05, 0.7) },
  { name: 'banana', form: 'broad', reg: [0, 0.1, 0.8], h: 3.4, r: 0, leaf: L.banana, k: 8, crown: 1.7, tint: G(1.1, 1.1, 0.7) },
  { name: 'ginger', form: 'broad', reg: [0.15, 1, 0.3], h: 1.7, r: 0, leaf: L.banana, k: 12, crown: 0.75, tint: G(0.9, 1.05, 0.7) },
  { name: 'elephantear', form: 'broad', reg: [0.5, 0.35, 1], h: 1.35, r: 0, leaf: L.ear, k: 7, crown: 0.95, tint: G(0.9, 1.05, 0.8) },
  { name: 'sapling', form: 'shrub', reg: [1, 1, 1], h: 1.9, r: 0, leaf: L.broad, k: 14, crown: 0.75, tint: G(1, 1.05, 0.75) },
  { name: 'shrub', form: 'shrub', reg: [1, 1, 1], h: 1.1, r: 0, leaf: L.long, k: 13, crown: 0.65, tint: G(0.95, 1, 0.75) },
  { name: 'sedge', form: 'grass', reg: [1, 1, 1], h: 0.7, r: 0, leaf: L.grass, k: 6, crown: 0.4, tint: G(1.05, 1.1, 0.65) },
  { name: 'cover', form: 'cover', reg: [1, 1, 1], h: 0.22, r: 0, leaf: L.rosette, k: 5, crown: 0.42, tint: G(1, 1.05, 0.75) },
  { name: 'creep', form: 'cover', reg: [1, 1, 1], h: 0.12, r: 0, leaf: L.creeper, k: 4, crown: 0.5, tint: G(0.9, 1.05, 0.7) },
  { name: 'bromeliad', form: 'brom', reg: [1, 0, 0], h: 0.5, r: 0, leaf: L.brom, k: 14, crown: 0.45, tint: G(1.1, 0.95, 0.7) },
  { name: 'orchid', form: 'flower', reg: [1, 0.6, 1], h: 0.6, r: 0, leaf: L.flower, k: 6, crown: 0.3 },
  { name: 'mushroom', form: 'shroom', reg: [1, 1, 1], h: 0.12, r: 0, bark: B.smooth, k: 6, crown: 0.16 },
  { name: 'dwarfpalm', form: 'dwarfpalm', reg: [1, 0.7, 0.9], h: 1.6, r: 0, leaf: L.palm, k: 8, crown: 1.5, tint: G(0.95, 1.05, 0.8) },
  { name: 'deadleaf', form: 'litter', reg: [1, 1, 1], h: 0.05, r: 0, leaf: L.rosette, k: 3, crown: 0.4, tint: G(1.7, 0.95, 0.45) },
];
export const KINDS = [...TREE_KINDS, ...UNDER_KINDS];
export const VARIANTS = 2;
export const kindIndex = (n: string) => KINDS.findIndex((k) => k.name === n);
const KI = Object.fromEntries(KINDS.map((k, i) => [k.name, i])) as Record<string, number>;

/** Instance layout: x, y, z (x and z are chunk-local), scale, rotation, tint 0..1, archetype, flags. */
export const STRIDE = 8;
export const MAX_TREES = 300;
export const MAX_UNDER = 10800;
/** Flag bits. */
export const F_CLIMB = 1, F_FRUIT = 2;

/** Lean and wobble of a tree trunk, shared by the mesh and by climbing. t is 0..1 of the height. */
export function trunkAxis(kind: number, variant: number) {
  const r = rng(hash(kind, variant, 99)), H = KINDS[kind].h, lean = r() * 6.28, la = 0.03 * H * r(), wob = r() * 6.28, tx = Math.cos(lean) * la, tz = Math.sin(lean) * la;
  return { r, tx, tz, variant, at: (t: number): [number, number, number] => [tx * t * t + Math.sin(t * 5 + wob) * 0.012 * H * t, t * H * 0.9, tz * t * t + Math.cos(t * 4.3 + wob) * 0.012 * H * t] };
}
/** Strong side branches animals sit on: local start, direction, length. Same for mesh and simulation. */
export const PERCHES = 4;
export function perchLimb(kind: number, variant: number, i: number) {
  const K = KINDS[kind], a = i * 2.39996 + variant * 1.3 + kind * 0.7, h = K.h * Math.min(0.86, (K.base ?? 0.4) * 0.92 + 0.075 * i), len = Math.max(0.9, Math.min(3.4, (K.crown ?? 3) * 0.48)), c = trunkAxis(kind, variant).at(h / (K.h * 0.9));
  return { x: c[0], y: h, z: c[2], dx: Math.cos(a), dz: Math.sin(a), rise: 0.12, len, r: Math.max(0.05, Math.min(0.13, K.r * 0.3)) };
}
/** World point on perch i of a tree, t = 0 trunk .. 1 tip, on top of the branch. */
export function perchAt(s: Solid, i: number, t: number) {
  const p = perchLimb(s.kind, s.v, i), u = t * p.len, x = p.x + p.dx * u, z = p.z + p.dz * u, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return { x: s.x + (x * c + z * n) * s.scale, y: s.y + (p.y + u * p.rise + p.r * (1 - 0.45 * t)) * s.scale, z: s.z + (z * c - x * n) * s.scale, yaw: Math.atan2(p.dx * c + p.dz * n, p.dz * c - p.dx * n) };
}
/** A solid thing: a vertical cylinder (len 0) or a lying capsule along yaw. World coordinates. */
export interface Solid { x: number; z: number; y: number; r: number; top: number; len: number; yaw: number; kind: number; id: number; h: number; scale: number; v: number }
export interface Spot { type: 'fruit' | 'climb' | 'vine' | 'stone'; x: number; y: number; z: number; id: number; h: number; kind: number }

export interface ChunkFlora { trees: Float32Array; nTrees: number; solids: Solid[]; spots: Spot[]; canopy: Uint8Array }

const treePick = (w: number[], r: number, from: string[]): number => {
  let s = 0;
  const p = from.map((n) => { const k = KINDS[KI[n]]; const v = k.reg[0] * w[0] + k.reg[1] * w[1] + k.reg[2] * w[2]; s += v; return v; });
  r *= s;
  for (let i = 0; i < p.length; i++) { r -= p[i]; if (r <= 0) return KI[from[i]]; }
  return KI[from[from.length - 1]];
};
const EMERGENT = ['kapok', 'moabi', 'dipterocarp'];
const CANOPY = ['brazilnut', 'inga', 'sapele', 'okoume', 'rambutan'];
const MID = ['cacao', 'cola', 'treefern', 'cacao'];
const PALMS = ['acai', 'raffia', 'bamboo'];
const FRUITING = new Set([KI.inga, KI.okoume, KI.rambutan, KI.banyan, KI.cacao, KI.cola, KI.acai]);

export function treesOf(w: World, ci: number, cj: number): ChunkFlora {
  const out = new Float32Array(MAX_TREES * STRIDE), solids: Solid[] = [], spots: Spot[] = [];
  const canopy = new Uint8Array(32 * 32 * 2); // coverage 0..255, top height above ground / 0.25 m
  const g = newGround(), W = [0, 0, 0], nn: [number, number, number] = [0, 1, 0];
  let n = 0;
  const X0 = ci * CHUNK, Z0 = cj * CHUNK;
  const r = rng(hash(w.seed, ci, cj, 11));
  const steep = w.steep(ci, cj), nearSteep = (x: number, z: number) => (steep ? steepAt(steep, x - X0, z - Z0) : 9);
  const solidAt = (x: number, z: number, rad: number) => solids.some((s) => s.len === 0 && Math.hypot(s.x - x, s.z - z) < rad + s.r);
  const put = (kind: number, x: number, z: number, scale: number, sink = 0.12, flags = 0, yaw = r() * 6.2832) => {
    if (n >= MAX_TREES) return -1;
    const y = w.groundHeight(x, z) - sink, o = n * STRIDE, v = r() < 0.5 ? 0 : 1, k = KINDS[kind];
    out[o] = x - X0; out[o + 1] = y; out[o + 2] = z - Z0; out[o + 3] = scale; out[o + 4] = yaw; out[o + 5] = r(); out[o + 6] = kind * VARIANTS + v; out[o + 7] = flags;
    if (k.r > 0) solids.push({ x, z, y, r: k.r * scale * (k.form === 'log' ? 0.95 : k.k === 1 && k.form === 'tree' ? 1.5 : 1.1), top: y + (k.form === 'rock' ? k.h * scale * 0.95 : k.form === 'log' ? k.r * 2 * scale : k.h * scale), len: k.form === 'log' ? k.h * scale : 0, yaw, kind, id: hash(w.seed, ci, cj, 1000 + n), h: k.h * scale, scale, v });
    return n++;
  };
  const out2 = (i: number, y: number) => { out[i * STRIDE + 1] = y; };
  const crown = (x: number, z: number, rad: number, top: number, dens: number) => {
    const a = Math.floor((x - X0 - rad) / 2), b = Math.floor((z - Z0 - rad) / 2), m = Math.ceil(rad) + 1;
    for (let j = Math.max(0, b); j < Math.min(32, b + m); j++) for (let i = Math.max(0, a); i < Math.min(32, a + m); i++) {
      const d = Math.hypot(X0 + i * 2 + 1 - x, Z0 + j * 2 + 1 - z) / rad;
      if (d > 1) continue;
      const q = (j * 32 + i) * 2, c = canopy[q] / 255;
      canopy[q] = 255 * (1 - (1 - c) * (1 - dens * (1 - d * d * 0.7)));
      canopy[q + 1] = Math.max(canopy[q + 1], Math.min(255, top * 4));
    }
  };
  // Giants first, then canopy, understorey, palms. Coarse cells keep natural spacing.
  const layer = (cell: number, prob: number, seed: number, f: (x: number, z: number, q: number) => void) => {
    const m = Math.round(CHUNK / cell);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const a = hash01(w.seed, ci * m + i, cj * m + j, seed), b = hash01(w.seed, ci * m + i, cj * m + j, seed + 1), q = hash01(w.seed, ci * m + i, cj * m + j, seed + 2);
      if (q > prob) continue;
      const x = X0 + (i + 0.1 + 0.8 * a) * cell, z = Z0 + (j + 0.1 + 0.8 * b) * cell;
      w.sample(x, z, g); w.regions(x, z, W);
      if (w.groundNormal(x, z, nn)[1] < 0.72 || nearSteep(x, z) < 2.6) continue;
      f(x, z, q / prob);
    }
  };
  const dry = (m: number) => g.shore > m && g.rock < 0.4;
  layer(32, 0.6, 20, (x, z) => {
    if (!dry(5) || w.forest(x, z) < 0.98) return;
    const k = treePick(W, r(), EMERGENT), s = 0.82 + 0.36 * r(), climb = r() < 0.16;
    if (put(k, x, z, s, 0.5, climb ? F_CLIMB : 0) < 0) return;
    if (climb) spots.push({ type: 'climb', x, y: g.h, z, id: solids[solids.length - 1].id, h: KINDS[k].h * s, kind: k });
    crown(x, z, KINDS[k].crown! * s, KINDS[k].h * s, 0.75);
  });
  layer(8, 0.68, 30, (x, z) => {
    if (!dry(1.6) || r() > w.forest(x, z)) return;
    let k = treePick(W, r(), CANOPY);
    if (r() < W[2] * 0.05) k = KI.banyan;
    const s = 0.72 + 0.5 * r();
    if (solidAt(x, z, KINDS[k].r * s + 1.2)) return;
    const fruit = FRUITING.has(k) && r() < 0.35, climb = r() < 0.035;
    if (put(k, x, z, s, 0.25, (climb ? F_CLIMB : 0) | (fruit ? F_FRUIT : 0)) < 0) return;
    const id = solids[solids.length - 1].id;
    if (climb) spots.push({ type: 'climb', x, y: g.h, z, id, h: KINDS[k].h * s, kind: k });
    if (fruit) spots.push({ type: 'fruit', x, y: g.h, z, id, h: KINDS[k].h * s, kind: k });
    crown(x, z, KINDS[k].crown! * s, KINDS[k].h * s, 0.62);
    // Lianas hang under the crowns; some of them can carry a person.
    if (r() < 0.2) {
      const a = r() * 6.28, d = KINDS[k].crown! * s * 0.55, lx = x + Math.cos(a) * d, lz = z + Math.sin(a) * d;
      if (lx > X0 && lx < X0 + CHUNK && lz > Z0 && lz < Z0 + CHUNK) {
        if (r() < 0.35) spots.push({ type: 'vine', x: lx, y: w.groundHeight(lx, lz), z: lz, id: hash(id, 5), h: Math.min(16, KINDS[k].h * s * 0.72), kind: k });
        else put(KI.liana, lx, lz, (KINDS[k].h * s * 0.75) / KINDS[KI.liana].h, 0.1);
      }
    }
  });
  layer(6.4, 0.5, 40, (x, z) => {
    if (!dry(1) || r() > 0.25 + 0.75 * w.forest(x, z)) return;
    if (r() > 0.75 + 0.5 * w.patch(x, z, 40, 1)) return;
    const k = treePick(W, r(), MID), s = 0.65 + 0.7 * r();
    if (solidAt(x, z, 0.8)) return;
    const fruit = FRUITING.has(k) && r() < 0.35;
    if (put(k, x, z, s, 0.1, fruit ? F_FRUIT : 0) < 0) return;
    if (fruit) spots.push({ type: 'fruit', x, y: g.h, z, id: solids[solids.length - 1].id, h: KINDS[k].h * s, kind: k });
    crown(x, z, KINDS[k].crown! * s, KINDS[k].h * s, 0.45);
  });
  layer(5.4, 0.55, 50, (x, z) => {
    const near = smooth(26, 5, g.shore);
    if (!dry(0.7) || w.patch(x, z, 55, 2) + near * 0.35 < 0.42 || w.forest(x, z) < 0.35) return;
    const k = treePick(W, r(), PALMS), s = 0.65 + 0.6 * r();
    if (solidAt(x, z, 1)) return;
    const fruit = FRUITING.has(k) && r() < 0.4;
    if (put(k, x, z, s, 0.1, fruit ? F_FRUIT : 0) < 0) return;
    if (fruit) spots.push({ type: 'fruit', x, y: g.h, z, id: solids[solids.length - 1].id, h: KINDS[k].h * s, kind: k });
    crown(x, z, KINDS[k].crown! * s, KINDS[k].h * s, 0.4);
  });
  layer(16, 0.3, 60, (x, z) => {
    if (!dry(1.5) || solidAt(x, z, 1.5)) return;
    const f = w.forest(x, z);
    if (r() < 0.62) { if (f > 0.3 || r() < 0.3) put(KI.log, x, z, 0.6 + 0.6 * r(), 0.1); }
    else if (f > 0.6) put(KI.snag, x, z, 0.6 + 0.8 * r(), 0.2);
  });
  layer(4, 0.6, 70, (x, z, q) => {
    const by = smooth(7, 0, g.shore) * smooth(-3.5, -1, g.shore);
    const p = 0.025 + g.rock * 0.55 + by * 0.34;
    if (q > p) return;
    put(r() < 0.6 ? KI.rock : KI.slab, x, z, 0.35 + 1.5 * r() * r() * (0.6 + g.rock), 0.18);
  });
  // Broken rock piled up on both sides of every waterfall.
  for (const f of w.waterfalls(X0 + 32, Z0 + 32, 62)) { const q = rng(f.id); for (let i = 0; i < 60; i++) { const top = i > 50, side = q() < 0.5 ? -1 : 1, c = side * (f.width * (top ? 0.95 : 0.8) + 0.4 + 7 * q() * q()), a = top ? -1 - 2 * q() : 0.8 + 7 * q(), s = 0.5 + 1.5 * q() * q(), x = f.x + f.dx * a - f.dz * c, z = f.z + f.dz * a + f.dx * c, k = q() < 0.7 ? KI.rock : KI.slab; if (x < X0 || z < Z0 || x >= X0 + CHUNK || z >= Z0 + CHUNK || w.groundNormal(x, z, nn)[1] < 0.72 || nearSteep(x, z) < (top ? 2.6 : 0.4)) continue; put(k, x, z, s * (top ? 0.6 : 1), 0.3 * s); } }
  // Boulders that split the water on the lip of a fall and stand in the pool below.
  for (const f of w.waterfalls(X0 + 32, Z0 + 32, 92)) for (const s of lipOf(w, f)?.stones ?? []) { if (s.x < X0 || s.z < Z0 || s.x >= X0 + CHUNK || s.z >= Z0 + CHUNK) continue; const k = put(s.slab ? KI.slab : KI.rock, s.x, s.z, s.scale, 0, 0, s.yaw); if (k >= 0) { const L = solids[solids.length - 1]; out2(k, s.y); L.top += s.y - L.y; L.y = s.y; } }
  // Edge of the wide rivers: fallen trunks half in the water, and trees that lean their crowns over it. Own random numbers, so the rest of the forest stays as it is.
  { const e = rng(hash(w.seed, ci, cj, 31)), P = [0, 0]; let big = false; for (let i = 0; i < 420 && (big || i < 60); i++) {
    const a = e(), b = e(), q = e(), s = e(), t = e(), x = X0 + a * CHUNK, z = Z0 + b * CHUNK; w.sample(x, z, g); if (g.big) big = true; if (!g.big || g.shore < -1.6 || g.shore > 6 || g.rock > 0.2) continue;
    // Behind the open mud young trees close the forest to a wall.
    if (i >= 46 || g.shore > 1.5) { if (g.shore > 1.3 && q < 0.5 && nearSteep(x, z) > 2.6 && w.forest(x, z) > 0.3 && !solidAt(x, z, 0.9)) { w.regions(x, z, W); const kind = treePick(W, t, ['cacao', 'cola', 'inga', 'treefern']), sc = 0.4 + 0.55 * s; if (put(kind, x, z, sc, 0.2) >= 0) crown(x, z, KINDS[kind].crown! * sc, KINDS[kind].h * sc, 0.4); } continue; }
    const h = g.shore, wy = g.water; P[0] = w.sample(x + 0.5, z, g).shore - w.sample(x - 0.5, z, g).shore; P[1] = w.sample(x, z + 0.5, g).shore - w.sample(x, z - 0.5, g).shore; const out = Math.atan2(-P[1], P[0]);
    if (h < 0.5) { if (q > 0.5) continue; const sc = 0.45 + 0.75 * s * s, along = t < 0.45, k = put(KI.log, x, z, sc, 0, 0, along ? out + 1.571 + (t - 0.22) : out + (t - 0.72) * 1.6); if (k >= 0) { const y = wy - KINDS[KI.log].r * sc * (0.55 + 0.6 * e()), L = solids[solids.length - 1]; out2(k, y); L.top += y - L.y; L.y = y; } }
    else if (h > 0.6 && q < 0.55 && w.forest(x, z) > 0.3 && !solidAt(x, z, 0.6)) { w.regions(x, z, W); const kind = t < 0.4 ? KI.raffia : t < 0.7 ? treePick(W, s, ['cacao', 'cola', 'treefern']) : KI.inga, sc = 0.6 + 0.5 * s; if (put(kind, x, z, sc, 0.2) >= 0) crown(x, z, KINDS[kind].crown! * sc, KINDS[kind].h * sc, 0.4); }
  } }
  // Bare mud along wide rivers holds stones, driftwood and dead branches.
  { const e = rng(hash(w.seed, ci, cj, 37)); let m = 0, big = false; for (let i = 0; i < 1500 && m < 64 && (big || i < 60); i++) { const x = X0 + e() * CHUNK, z = Z0 + e() * CHUNK, q = e(), s = e(), t = e(); w.sample(x, z, g); if (g.big) big = true; if (!g.big || g.shore < -0.9 || g.shore > 1.1 || g.rock > 0.2 || nearSteep(x, z) < 2.6 || w.patch(x, z, 7, 21) < q * 1.1 - 0.75) continue; m++;
    if (q < 0.7) { const c = 0.13 + 0.75 * s * s * s; put(t < 0.8 ? KI.rock : KI.slab, x, z, c, 0.35 * c, 0, e() * 6.2832); } else if (q < 0.8) for (let k = 0, a = e() * 3.14; k < 5; k++) put(KI.log, x + (e() - 0.5) * 1.6, z + (e() - 0.5) * 1.6, 0.07 + 0.13 * e(), -0.05 - 0.07 * k, 0, a + (e() - 0.5) * 1.5); // a heap of sticks left by high water
    else if (q < 0.95) { const c = 0.13 + 0.25 * s, k = put(KI.log, x, z, c, 0, 0, e() * 6.2832); if (k >= 0 && g.shore < 0.2) { const L = solids[solids.length - 1], y = Math.max(g.water - KINDS[KI.log].r * c * (0.4 + t), w.groundHeight(x, z)); out2(k, y); L.top += y - L.y; L.y = y; } } else put(KI.snag, x, z, 0.16 + 0.2 * s, 0.15, 0, e() * 6.2832); } }
  // Stones small enough to pick up.
  layer(12.8, 0.55, 80, (x, z) => {
    if (g.shore < 0.3) return;
    if (g.shore < 9 || g.rock > 0.2 || r() < 0.25) spots.push({ type: 'stone', x, y: g.h, z, id: hash(w.seed, Math.round(x * 10), Math.round(z * 10), 3), h: 0.06 + 0.04 * r(), kind: 0 });
  });
  return { trees: out.slice(0, n * STRIDE), nTrees: n, solids, spots, canopy };
}

/** Plants that hide what stands behind them. */
const TALL = new Set(['fern', 'heliconia', 'banana', 'ginger', 'elephantear', 'sapling', 'shrub', 'dwarfpalm']);
/** Dense low plants. Only built for chunks close to the player. */
export function undergrowthOf(w: World, ci: number, cj: number): Float32Array {
  const out = new Float32Array(MAX_UNDER * STRIDE), g = newGround(), W = [0, 0, 0];
  const r = rng(hash(w.seed, ci, cj, 12)), m = 104, cell = CHUNK / m, steep = w.steep(ci, cj);
  let n = 0;
  const gx: number[] = [];
  // Slow fields are sampled on an 8 m grid and reused.
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const x = ci * CHUNK + i * 8 + 4, z = cj * CHUNK + j * 8 + 4;
    w.regions(x, z, W); w.sample(x, z, g);
    gx.push(W[0], W[1], W[2], w.forest(x, z), g.shore);
  }
  const weights = new Float64Array(UNDER_KINDS.length), T = TREE_KINDS.length;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const u = (i + 0.05 + 0.9 * r()) * cell, v = (j + 0.05 + 0.9 * r()) * cell, x = ci * CHUNK + u, z = cj * CHUNK + v;
    const q = r(), q2 = r(), q3 = r(), q4 = r();
    const c = ((v / 8) | 0) * 40 + ((u / 8) | 0) * 5, forest = gx[c + 3];
    let shore = gx[c + 4], rock = 0;
    if (shore < 18) { w.sample(x, z, g); shore = g.shore; rock = g.rock; if (shore < 0.15) continue; if (g.big && shore < 0.75 + 0.6 * w.patch(x, z, 6, 22) && q3 > 0.14) continue; }
    if (steep && steepAt(steep, u, v) < ROCKY) continue; // plants on rock come with the rock
    const p1 = w.patch(x, z, 9, 3), p2 = w.patch(x, z, 14, 4), p3 = w.patch(x, z, 23, 5), p4 = w.patch(x, z, 5, 6);
    const near = smooth(9, 0.5, shore), open = 1 - forest, thick = 0.85 - 0.75 * w.glade(x, z);
    let s = 0;
    for (let k = 0; k < UNDER_KINDS.length; k++) {
      const K = UNDER_KINDS[k];
      let a = K.reg[0] * gx[c] + K.reg[1] * gx[c + 1] + K.reg[2] * gx[c + 2];
      switch (K.name) {
        case 'fern': a *= (0.95 * smooth(-0.45, 0.4, p1) + near * 0.4) * (1 - open * 0.75); break;
        case 'swordfern': a *= 1.0 * smooth(-0.3, 0.5, -p1); break;
        case 'heliconia': a *= 0.32 * smooth(0.25, 0.6, p2 + near * 0.35) * (1 - open * 0.9); break;
        case 'banana': a *= 0.12 * smooth(0.3, 0.6, p3 + near * 0.3) * (1 - open * 0.9); break;
        case 'ginger': a *= 0.5 * smooth(0.1, 0.55, p2 + near * 0.25) * (1 - open * 0.9); break;
        case 'elephantear': a *= 0.34 * smooth(0.2, 0.6, -p2 + near * 0.5) * (1 - open * 0.85); break;
        case 'sapling': a *= 0.3 * (0.4 + smooth(-0.2, 0.5, p4)) * (1 - open * 0.8); break;
        case 'shrub': a *= 0.42 * (0.35 + smooth(-0.1, 0.6, p3)) * (1 - open * 0.7); break;
        case 'sedge': a *= 0.12 + open * 2.6 + near * 1.3; break;
        case 'cover': a *= 1.35; break;
        case 'creep': a *= 1.05; break;
        case 'bromeliad': a *= 0.16 * smooth(0, 0.5, p4); break;
        case 'orchid': a *= 0.07 + open * 0.16 + near * 0.1; break;
        case 'mushroom': a *= 0.1 * smooth(0.2, 0.6, -p4); break;
        case 'dwarfpalm': a *= 0.17 * smooth(-0.1, 0.6, p3) * (1 - open * 0.8); break;
        case 'deadleaf': a *= 0.7 * forest; break;
      }
      if (TALL.has(K.name)) a *= K.name === 'fern' ? 0.35 + 0.65 * thick : thick;
      weights[k] = a; s += a;
    }
    if (q > sat(0.93 - rock * 0.75)) continue;
    let t = q2 * s, k = 0;
    while (k < weights.length - 1 && (t -= weights[k]) > 0) k++;
    const o = n * STRIDE;
    out[o] = u; out[o + 1] = w.groundHeight(x, z) - 0.03; out[o + 2] = v; out[o + 3] = (0.6 + 0.75 * q3) * (1 - 0.35 * open * (k === 8 ? 1 : 0)); out[o + 4] = r() * 6.2832; out[o + 5] = q4;
    out[o + 6] = (T + k) * VARIANTS + (q4 < 0.5 ? 0 : 1); out[o + 7] = 0;
    if (++n >= MAX_UNDER) return out;
  }
  return out.slice(0, n * STRIDE);
}
