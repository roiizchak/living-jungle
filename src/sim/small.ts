import { CHUNK, newGround, type World } from './world';
import { KINDS, trunkAxis, type Solid } from './flora';
import type { Near } from './player';
import { angDiff, clamp, hash, hash01, lerp, rng, sat, smooth, type Rng } from './rng';

/** Math.hypot is several times slower, and this runs some thousand times per frame. */
const len = (x: number, y: number, z = 0) => Math.sqrt(x * x + y * y + z * z);
/** Small life without graphics: dragonflies, butterflies, bats, ant trails, insects on trunks.
 *  Where things live is a pure function of (seed, place); how they move is seeded state. Nothing appears or vanishes in
 *  view: animals only start and end beyond the distance where they are too small to see, in a hole, or inside a crown. */
export type V3 = [number, number, number];
const CELL = 16, REACH = 50, DUSK = 17.7, MIDNIGHT = 23.95;

// ---- when ----
/** How active each kind is, 0..1, from the hour and the rain. */
export const active = {
  dragonfly: (h: number, rain: number) => smooth(6.8, 7.6, h) * smooth(18.2, 17.6, h) * smooth(0.45, 0.25, rain),
  butterfly: (h: number, rain: number) => smooth(6.3, 7, h) * smooth(18.1, 17.5, h) * smooth(0.3, 0.12, rain),
  /** Flocks that leave at dusk, and come back before dawn. */
  stream: (h: number, rain: number) => (smooth(17.75, 17.9, h) * smooth(19.6, 19.1, h) + smooth(4.3, 4.6, h) * smooth(5.7, 5.3, h)) * smooth(0.8, 0.4, rain),
  /** Bats that hunt insects over open water: many at dusk, a few until midnight. */
  hunter: (h: number, rain: number) => Math.max(smooth(DUSK, 17.95, h) * lerp(1, 0.35, smooth(19.4, 20.4, h)) * smooth(MIDNIGHT, MIDNIGHT - 0.3, h), smooth(4.2, 4.6, h) * smooth(5.9, 5.5, h)) * smooth(0.8, 0.4, rain),
};

// ---- surfaces of trunks and logs, as drawn (workers/plants.ts) ----
/** Trunks without buttresses: their drawn surface is simple enough to walk on. */
export const plainTree = (s: Solid) => { const K = KINDS[s.kind]; return K.form === 'tree' && K.k! < 0.5 && s.r > 0.1; };
/** Point and outward normal on a plain trunk, h metres above its foot, ang around it (0 = local x). */
export function trunkSkin(s: Solid, h: number, ang: number): { p: V3; n: V3 } {
  const K = KINDS[s.kind], ax = trunkAxis(s.kind, s.v).at, H = K.h, y = h / s.scale, T = (k: number) => Math.pow(k / 16, 1.25), at = (k: number): V3 => { const c = ax(T(k)); if (!k) c[1] = -0.8; return c; };
  let k = 0; while (k < 15 && at(k + 1)[1] < y) k++;
  const a = at(k), b = at(k + 1), f = sat((y - a[1]) / (b[1] - a[1])), rad = (t: number) => K.r * (1 - 0.72 * t) * (1 + 0.55 * Math.exp((-t * H) / (K.r * 2.2)));
  // Twelve flat sides: the middle of a face lies further in than its corners.
  const nx = Math.cos(ang), nz = Math.sin(ang), th = Math.atan2(-0.9917 * nx - 0.1289 * nz, 0.1289 * nx - 0.9917 * nz), w = Math.PI / 6, r = (lerp(rad(T(k)), rad(T(k + 1)), f) * Math.cos(w / 2)) / Math.cos((((th % w) + w) % w) - w / 2);
  const x = lerp(a[0], b[0], f) + nx * r, z = lerp(a[2], b[2], f) + nz * r, c = Math.cos(s.yaw), q = Math.sin(s.yaw);
  return { p: [s.x + (x * c + z * q) * s.scale, s.y + h, s.z + (z * c - x * q) * s.scale], n: [nx * c + nz * q, 0, nz * c - nx * q] };
}
/** Height of a lying log's drawn surface above (x, z), or -Infinity beside it. */
export function logTop(s: Solid, x: number, z: number): number {
  const K = KINDS[s.kind], c = Math.cos(s.yaw), q = Math.sin(s.yaw), dx = (x - s.x) / s.scale, dz = (z - s.z) / s.scale, u = dx * c - dz * q, t = u / K.h + 0.5; if (t < 0 || t > 1) return -Infinity;
  const o = dx * q + dz * c - 0.12 * Math.sin(t * 4 + s.v * 2), r = K.r * (1 - 0.28 * t); return Math.abs(o) >= r ? -Infinity : s.y + (K.r * 0.72 + Math.sqrt(r * r - o * o)) * s.scale;
}

// ---- ant trails ----
/** Points per trail. */
export const NP = 192;
export const enum Ant { leafcutter, driver, marauder }
export interface Trail {
  id: number; kind: Ant; L: number; /** First point; all points are relative to it. */ o: V3; /** NP points, normals, and directions to the right. */ p: Float32Array; n: Float32Array; s: Float32Array;
  /** Ends on a trunk instead of in a hole. */ up: boolean; /** Radius of the crater at the start and the end. */ mound: [number, number]; /** Half width of the column. */ w: number;
  /** Per ant: place 0..1, speed (negative = home), side offset, size, load (1 = leaf piece, 2 = soldier that stands guard). */ ants: number; at: Float32Array; v: Float32Array; lat: Float32Array; size: Float32Array; load: Uint8Array;
  /** Metres walked so far. */ go: number; was: number;
}
/** Loose earth around a hole: height over the ground at distance r from the middle. */
export const mound = (r: number, R: number) => (R <= 0 ? 0 : R * 0.24 * smooth(R, R * 0.3, r) - R * 0.4 * smooth(R * 0.11, R * 0.045, r));
/** The ant trail of a chunk, if it has one: a pure function of the chunk and its solids, so workers can keep the plants off it. */
export function trailOf(w: World, ci: number, cj: number, solids: Solid[]): Trail | null {
  if (!solids.length) return null; const r = rng(hash(w.seed, ci, cj, 0x5a17)), g = newGround(); if (r() > 0.95) return null;
  const X0 = ci * CHUNK, Z0 = cj * CHUNK, inside = (x: number, z: number) => x > X0 + 2 && z > Z0 + 2 && x < X0 + CHUNK - 2 && z < Z0 + CHUNK - 2, logs = solids.filter((s) => KINDS[s.kind].form === 'log'), all = solids.filter((s) => !s.len); let posts = all;
  const free = (x: number, z: number, m: number) => !posts.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + m), good = (x: number, z: number) => { w.sample(x, z, g); return inside(x, z) && g.shore > 1.2 && g.rock < 0.5 && w.groundNormal(x, z)[1] > 0.76; };
  for (let t = 0; t < 14; t++) {
    const x0 = X0 + 5 + 54 * r(), z0 = Z0 + 5 + 54 * r(); posts = all.filter((s) => Math.abs(s.x - x0) < 22 && Math.abs(s.z - z0) < 22); if (!good(x0, z0) || !free(x0, z0, 0.6) || logs.some((s) => Math.hypot(s.x - x0, s.z - z0) < s.len / 2 + 0.3)) continue;
    const kind = ([Ant.leafcutter, Ant.driver, Ant.marauder] as const)[w.regionAt(x0, z0)], way: [number, number][] = []; let L = 0, tree: Solid | null = null, ang = 0;
    // Over a log when there is one, then up a trunk or into a second hole.
    const log = logs.find((s) => { const d = Math.hypot(s.x - x0, s.z - z0); return d > s.len / 2 + 0.8 && d < s.len / 2 + 6; }); let ex = x0, ez = z0;
    if (log) { const c = Math.cos(log.yaw), n = -Math.sin(log.yaw), side = (x0 - log.x) * c + (z0 - log.z) * n > 0 ? 1 : -1, e = log.len / 2; way.push([log.x + c * side * (e + 0.35), log.z + n * side * (e + 0.35)], [log.x + c * side * (e - 0.25), log.z + n * side * (e - 0.25)], [log.x - c * side * (e - 0.3), log.z - n * side * (e - 0.3)], [log.x - c * side * (e + 0.35), log.z - n * side * (e + 0.35)]); [ex, ez] = way[3]; }
    if (kind !== Ant.driver) for (const s of posts) { const d = Math.hypot(s.x - ex, s.z - ez); if (plainTree(s) && s.h > 9 && d > 2.5 && d < 12 && (!tree || d < Math.hypot(tree.x - ex, tree.z - ez))) tree = s; }
    if (tree) { ang = Math.atan2(ez - tree.z, ex - tree.x) + (r() - 0.5); way.push([tree.x + Math.cos(ang) * tree.r * 1.35, tree.z + Math.sin(ang) * tree.r * 1.35]); } else { const a = log ? Math.atan2(way[3][1] - way[2][1], way[3][0] - way[2][0]) + r() - 0.5 : r() * 6.283, d = log ? 3 + 4 * r() : 7 + 10 * r(); way.push([ex + Math.cos(a) * d, ez + Math.sin(a) * d]); }
    // Walk along the way in short steps, round everything that stands there.
    const P: number[][] = [], size = kind === Ant.leafcutter ? 0.42 : kind === Ant.driver ? 0.13 : 0.16, wob = [r() * 6.28, r() * 6.28]; let x = x0, z = z0, ok = true, yc = w.groundHeight(x0, z0) + mound(0, size); const ways = way.length; P.push([x0, yc, z0, 0, 1, 0]); // the way starts in the middle of the hole
    for (let k = 0; k < ways && ok; k++) { const [tx, tz] = way[k], onLog = log && (k === 1 || k === 2 || k === 3), last = k === ways - 1; for (let n = 0; n < 400; n++) {
      const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz); if (d < 0.08) break; const a = Math.atan2(dz, dx) + (onLog ? 0.16 : 0.75) * smooth(0.1, 2, d) * (Math.sin(L * 0.9 + wob[0]) * 0.6 + Math.sin(L * 2.3 + wob[1]) * 0.4), st = Math.min(0.06, d); x += Math.cos(a) * st; z += Math.sin(a) * st;
      for (const s of posts) { if (s === tree && last) continue; const m = s.r * 1.12 + 0.16, q = Math.hypot(x - s.x, z - s.z); if (q < m) { const b = Math.atan2(z - s.z, x - s.x) + (Math.sin(a - Math.atan2(z - s.z, x - s.x)) > 0 ? 0.05 : -0.05) / m; x = s.x + Math.cos(b) * m; z = s.z + Math.sin(b) * m; } }
      let y = w.groundHeight(x, z) + mound(Math.hypot(x - x0, z - z0), size); const nn = w.groundNormal(x, z), N: V3 = [nn[0], nn[1], nn[2]]; for (const s of logs) { const h = logTop(s, x, z); if (h > y) { y = h; const e = 0.03, hx = logTop(s, x + e, z), hz = logTop(s, x, z + e), gx = hx > -1e6 ? (hx - h) / e : 0, gz = hz > -1e6 ? (hz - h) / e : 0, l = Math.hypot(gx, 1, gz); N[0] = -gx / l; N[1] = 1 / l; N[2] = -gz / l; } }
      if (P.length % 12 === 1 && !good(x, z)) { ok = false; break; } if (P.length && y - yc > 0.02 + st * 3) { const q = P[P.length - 1], m = Math.ceil((y - yc) / 0.05); for (let i = 1; i < m; i++) P.push([lerp(q[0], x, i / m), lerp(yc, y, i / m), lerp(q[2], z, i / m), -Math.cos(a) * 0.95, 0.3, -Math.sin(a) * 0.95]); } else if (P.length && yc - y > 0.02 + st * 3) { const q = P[P.length - 1], m = Math.ceil((yc - y) / 0.05); for (let i = 1; i < m; i++) P.push([lerp(q[0], x, i / m), lerp(yc, y, i / m), lerp(q[2], z, i / m), Math.cos(a) * 0.95, 0.3, Math.sin(a) * 0.95]); }
      yc = y; L += st; P.push([x, y, z, N[0], N[1], N[2]]); if (P.length > 900 || L > 19) { ok = false; break; }
      if (last && tree && Math.hypot(x - tree.x, z - tree.z) < tree.r * 1.4) break;
    } }
    if (!ok || L < 5 || L > (kind === Ant.driver ? 13 : 19)) continue; const e = P[P.length - 1];
    if (tree) { const s = tree, c = Math.cos(s.yaw), q = Math.sin(s.yaw); let a = Math.atan2(e[2] - s.z, e[0] - s.x); const top = Math.min(3.4 + 2.2 * r(), s.h * 0.45), a0 = a, h0 = e[1] - s.y; for (let h = h0; h < h0 + top; h += 0.05) { a = a0 + 0.5 * Math.sin((h - h0) * 1.1) + 0.18 * Math.sin((h - h0) * 3.1); const lx = Math.cos(a) * c - Math.sin(a) * q, lz = Math.cos(a) * q + Math.sin(a) * c, k = trunkSkin(s, h, Math.atan2(lz, lx)); P.push([...k.p, ...k.n]); } }
    else for (const q of P) q[1] += mound(Math.hypot(q[0] - e[0], q[2] - e[2]), size * 0.8);
    // Even spacing.
    const len = [0]; for (let i = 1; i < P.length; i++) len.push(len[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2])); const total = len[len.length - 1]; if (total < 6 || total > 20) continue;
    const T: Trail = { id: hash(w.seed, ci, cj, 0x5a18), kind, L: total, o: [P[0][0], P[0][1], P[0][2]], p: new Float32Array(NP * 3), n: new Float32Array(NP * 3), s: new Float32Array(NP * 3), up: !!tree, mound: [size, tree ? 0 : size * 0.8], w: [0.05, 0.06, 0.035][kind], ants: 0, at: new Float32Array(0), v: new Float32Array(0), lat: new Float32Array(0), size: new Float32Array(0), load: new Uint8Array(0), go: 100 * r(), was: 0 };
    for (let i = 0, k = 0; i < NP; i++) { const d = (i / (NP - 1)) * total; while (k < P.length - 2 && len[k + 1] < d) k++; const f = sat((d - len[k]) / Math.max(1e-6, len[k + 1] - len[k])), l = Math.hypot(...[3, 4, 5].map((c) => lerp(P[k][c], P[k + 1][c], f))) || 1; for (let c = 0; c < 3; c++) { T.p[i * 3 + c] = lerp(P[k][c], P[k + 1][c], f) - T.o[c]; T.n[i * 3 + c] = lerp(P[k][c + 3], P[k + 1][c + 3], f) / l; } }
    for (let i = 0; i < NP; i++) { const a = Math.max(0, i - 2) * 3, b = Math.min(NP - 1, i + 2) * 3, o = i * 3, f = [0, 1, 2].map((c) => T.p[b + c] - T.p[a + c]), n = T.n, fl = f[0] * f[0] + f[1] * f[1] + f[2] * f[2] || 1, dn = (n[o] * f[0] + n[o + 1] * f[1] + n[o + 2] * f[2]) / fl, nx = n[o] - f[0] * dn, ny = n[o + 1] - f[1] * dn, nz = n[o + 2] - f[2] * dn, nl = Math.hypot(nx, ny, nz) || 1; n.set([nx / nl, ny / nl, nz / nl], o); /* square to the way, so nobody digs into a slope */ const sx = n[o + 1] * f[2] - n[o + 2] * f[1], sy = n[o + 2] * f[0] - n[o] * f[2], sz = n[o] * f[1] - n[o + 1] * f[0], l = Math.hypot(sx, sy, sz) || 1; T.s.set([sx / l, sy / l, sz / l], o); }
    T.was = T.go; crowd(T, r); return T;
  }
  return null;
}
function crowd(T: Trail, r: Rng) {
  const n = (T.ants = Math.round(T.L * [42, 230, 70][T.kind])); T.at = new Float32Array(n); T.v = new Float32Array(n); T.lat = new Float32Array(n); T.size = new Float32Array(n); T.load = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const guard = T.kind === Ant.driver ? r() < 0.05 : false, home = r() < (T.kind === Ant.driver ? 0.3 : 0.5), k = r(); let q = r() + r() - 1; T.at[i] = r();
    // Leafcutters keep loosely to two lanes; driver ants fill the whole road; soldiers stand at its edge.
    if (T.kind === Ant.leafcutter) q = q * 0.6 + (home ? 0.4 : -0.4); if (guard) q = (r() < 0.5 ? -1 : 1) * (1.12 + 0.3 * r());
    T.lat[i] = q * T.w; T.v[i] = guard ? 0 : (home ? -1 : 1) * (0.8 + 0.45 * r()); T.load[i] = guard ? 2 : T.kind === Ant.leafcutter && home && r() < 0.72 ? 1 : 0;
    T.size[i] = (T.kind === Ant.driver ? (guard ? 0.017 : 0.0085 + 0.005 * k * k) : T.kind === Ant.leafcutter ? 0.0105 + 0.006 * k * k : k > 0.94 ? 0.016 : 0.0085 + 0.003 * k);
  }
}
/** Keeps the undergrowth (layout as in flora.ts) off a trail, its craters and the wet sand where butterflies drink. */
export function clearTrail(u: Float32Array, stride: number, w: World, solids: Solid[], ci: number, cj: number, wide: (kind: number) => number): Float32Array {
  const T0 = trailOf(w, ci, cj, solids), sand = new Small(w, { solids() {}, spots() {} }).sand(ci, cj); if (!T0 && !sand.length) return u; const T = T0 ?? ({ o: [1e7, 0, 1e7], p: new Float32Array(NP * 3), w: 0, mound: [0, 0] } as unknown as Trail);
  const ox = T.o[0] - ci * CHUNK, oz = T.o[2] - cj * CHUNK; let n = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < NP; i++) { x0 = Math.min(x0, T.p[i * 3]); x1 = Math.max(x1, T.p[i * 3]); z0 = Math.min(z0, T.p[i * 3 + 2]); z1 = Math.max(z1, T.p[i * 3 + 2]); }
  for (let o = 0; o < u.length; o += stride) { const x = u[o] - ox, z = u[o + 2] - oz, k = wide(u[o + 6]) * u[o + 3], m = k + T.w + 0.04; let hit = sand.some((s) => Math.hypot(u[o] + ci * CHUNK - s.x, u[o + 2] + cj * CHUNK - s.z) < k * 1.5 + PUD + 0.1); if (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) { for (let i = 0; i < NP && !hit; i++) hit = Math.hypot(T.p[i * 3] - x, T.p[i * 3 + 2] - z) < m; if (Math.hypot(x, z) < m + T.mound[0] * 0.7) hit = true; } if (!hit) { if (n !== o) u.copyWithin(n, o, o + stride); n += stride; } }
  return u.subarray(0, n);
}

// ---- flying things ----
export type FlyKind = 'dragonfly' | 'butterfly' | 'hunter';
type Mode = 'go' | 'hover' | 'land' | 'sit' | 'chase' | 'leave' | 'off' | 'flap';
interface Seat { p: V3; f: V3; u: V3 }
export interface Flyer {
  kind: FlyKind; /** Colour kind or species number. */ sp: number; size: number; seed: number; r: Rng;
  x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number;
  /** Forward and up. */ f: V3; u: V3; /** Drawn size 0..1: falls to 0 only with distance. */ vis: number;
  /** Wing: angle of a butterfly, stroke width 0..1 of a dragonfly, beat phase of a bat; and one frame ago. */ wing: number; was: number;
  mode: Mode; t: number; tx: number; ty: number; tz: number; speed: number; seat: Seat | null; mate: Flyer | null; home: V3; roam: number; yaw: number; turn: number; beat: number; phase: number; pud: Puddle | null; shy: number; far: [number, number]; gy: number;
}
interface Puddle { x: number; y: number; z: number; n: number }
interface Pond { x: number; z: number; y: number; n: number; stems: { x: number; y: number; z: number; h: number; lean: number; seed: number }[]; wide: boolean }
interface Cell { i: number; j: number; pond: Pond | null; leaf: { x: number; z: number; y: number; sp: number; seed: number }[]; pud: Puddle | null; /** A cloud of dancing gnats. */ gnats: { x: number; y: number; z: number; seed: number } | null; reg: number }
/** Butterfly species per region: wing length in metres, beats per second, speed. Colours are in render/small.ts, same order. */
export const BUTTERFLIES = [
  [0.066, 5, 2.6], [0.041, 8, 1.5], [0.033, 9.5, 2.1], [0.044, 9, 2.4], // Amazon: morpho, postman, sulphur, kite swallowtail
  [0.036, 8, 1.4], [0.05, 8, 2.6], [0.031, 9.5, 2], [0.038, 8, 2], // Congo: acraea, green-banded swallowtail, orange tip, blood-red glider
  [0.082, 4.6, 2.7], [0.041, 10, 2.8], [0.026, 10, 1.6], [0.062, 4.4, 1.2], // Asia: birdwing, bluebottle, grass yellow, paper kite
];
/** Radius of the bare place where butterflies drink. */
const PUD = 0.42;
/** The two species per region that gather on wet sand. */
const PUDDLERS = [[2, 3], [5, 6], [9, 10]];

export interface Beetle { x: number; y: number; z: number; f: V3; u: V3; kind: number; size: number; seed: number; vis: number; /** Metres walked. */ way: number }
export interface Bat { x: number; y: number; z: number; px: number; py: number; pz: number; f: V3; u: V3; wing: number; was: number; vis: number; size: number; fruit: boolean; seed: number; s: number; on: boolean; k: number; vx: number; vy: number; vz: number; ax: number; ay: number; az: number; beat: number; late: number }
interface Route { id: number; p: Float32Array; L: number; x: number; z: number; fruit: boolean }
const NR = 72;

export class Small {
  /** Dragonflies, butterflies and hunting bats near the player. */ readonly flyers: Flyer[] = [];
  /** Clouds of gnats close to the player: x, y, z, seed. */ readonly gnats: { x: number; y: number; z: number; seed: number; k: number }[] = [];
  /** The trails that are drawn; places in this list stay with a trail. */ readonly trails: (Trail | null)[] = [null, null, null];
  readonly beetles: Beetle[] = []; readonly bats: Bat[] = []; readonly stems: Pond['stems'] = [];
  /** Feet that ants walk around: x, y, z, radius. */ readonly foot: [number, number, number, number] = [0, 0, 0, 0];
  private cells = new Map<number, Cell>(); private live = new Map<number, Flyer[]>(); private paths = new Map<number, Trail | null>(); private asked = new Set<number>(); private odd = 0; private slow = 0; private routes = new Map<number, Route | null>(); private g = newGround();
  private lx = 1e9; private lz = 1e9; private scan = 0; private time = 0; private seats: Solid[] = []; private flock: (Route | null)[] = [null, null]; private hour = 12; private rain = 0; private hunters: Flyer[] = []; private r: Rng;
  constructor(readonly w: World, private near0: Near & { /** Finds a trail elsewhere: it takes some milliseconds, too long for one frame. */ findTrail?: (ci: number, cj: number) => Promise<Trail | null>; items?: { spot: number; x: number; y: number; z: number; size: number; type: string }[] }) { this.r = rng(hash(w.seed, 0x5a1)); }

  // ---- where: pure functions of the place ----
  /** The water edge close to a point, if there is one within ten metres. */
  private edge(x: number, z: number, to = -0.4): { x: number; z: number; y: number; dx: number; dz: number } | null {
    const w = this.w, g = this.g; let gx = 0, gz = 0; for (let k = 0; k < 4; k++) { const s = w.sample(x, z, g).shore, y = g.water; if (s > 11 || y < -1e8) return null; gx = w.sample(x + 0.6, z, g).shore - w.sample(x - 0.6, z, g).shore; gz = w.sample(x, z + 0.6, g).shore - w.sample(x, z - 0.6, g).shore; const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l; if (Math.abs(s - to) < 0.25) return { x, z, y, dx: -gx, dz: -gz }; const m = clamp(to - s, -9, 9); x += gx * m; z += gz * m; }
    return null;
  }
  private cell(i: number, j: number): Cell {
    const k = i * 1048583 + j; let c = this.cells.get(k); if (c) return c; const w = this.w, r = rng(hash(w.seed, i, j, 0x5a2)), X = i * CELL, Z = j * CELL, reg = w.regionAt(X + 8, Z + 8), inside = (x: number, z: number) => Math.floor(x / CELL) === i && Math.floor(z / CELL) === j; c = { i, j, pond: null, leaf: [], pud: null, gnats: null, reg };
    for (let t = 0; t < 2 && !c.pond; t++) {
      const e = this.edge(X + CELL * (t ? r() : 0.5), Z + CELL * (t ? r() : 0.5)); if (!e || !inside(e.x, e.z)) continue; const m = w.sample(e.x + e.dx * 9, e.z + e.dz * 9, this.g).shore, wide = m < -5, q = w.sample(e.x + e.dx * 2, e.z + e.dz * 2, this.g).shore;
      if (q > -0.3 || Math.abs(this.g.water - e.y) > 0.7) continue; c.pond = { x: e.x, z: e.z, y: e.y, n: 1 + Math.floor(r() * (wide ? 3 : 2.5)), stems: [], wide };
      for (let n = 0; n < 9 && c.pond.stems.length < 4; n++) { const a = r() * 6.283, d = 0.4 + 2.8 * r(), x = e.x + Math.cos(a) * d, z = e.z + Math.sin(a) * d, s = w.sample(x, z, this.g).shore; if (s < -1.6 || s > 0.5 || Math.abs(this.g.water - e.y) > 0.3) continue; const y = w.groundHeight(x, z) - 0.02; c.pond.stems.push({ x, y, z, h: Math.max(e.y - y, 0) + 0.28 + 0.5 * r(), lean: r() * 6.283, seed: r() }); }
      if (wide && r() < 0.5) { const b = this.edge(e.x, e.z, 0.55); if (b) { const y = w.groundHeight(b.x, b.z); if (y - b.y < 0.6 && w.groundNormal(b.x, b.z)[1] > 0.8) c.pud = { x: b.x, y, z: b.z, n: 9 + Math.floor(13 * r()) }; } }
    }
    const open = 1 - w.forest(X + 8, Z + 8), n = Math.floor(3.5 + 4 * r() + 4 * open + (c.pond ? 3 : 0)); for (let q = 0; q < n; q++) { const x = X + r() * CELL, z = Z + r() * CELL; let sp = Math.floor(r() * r() * 4 * 0.999); if (reg === 0 && r() < 0.3) sp = 0; if (w.sample(x, z, this.g).shore < -7) { r(); continue; } c.leaf.push({ x, z, y: Math.max(w.groundHeight(x, z), this.g.shore < 1 ? this.g.water : -1e9), sp: reg * 4 + sp, seed: hash(w.seed, i * 64 + q, j, 0x5a3) }); }
    { const x = X + r() * CELL, z = Z + r() * CELL, s = w.sample(x, z, this.g).shore; if (r() < (Math.abs(s) < 6 ? 0.85 : 0.5)) c.gnats = { x, z, y: Math.max(w.groundHeight(x, z), s < 1 ? this.g.water : -1e9) + 1.3 + 0.9 * r(), seed: r() }; }
    if (this.cells.size > 1500) this.cells.clear(); this.cells.set(k, c); return c;
  }
  /** Places in a chunk where butterflies drink. */
  sand(ci: number, cj: number): { x: number; z: number }[] { const o: Puddle[] = [], m = CHUNK / CELL; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const c = this.cell(ci * m + i, cj * m + j); if (c.pud) o.push(c.pud); } return o; }
  /** Ant trail of a chunk; undefined while the chunk is not loaded. */
  private trail(ci: number, cj: number, now = false): Trail | null | undefined {
    const k = ci * 1048583 + cj, find = this.near0.findTrail; if (this.paths.has(k)) return this.paths.get(k); if (find && !now) { if (!this.asked.has(k)) { this.asked.add(k); void find(ci, cj).then((T) => { this.asked.delete(k); this.paths.set(k, T); }, () => this.asked.delete(k)); } return undefined; } const L: Solid[] = []; this.near0.solids((ci + 0.5) * CHUNK, (cj + 0.5) * CHUNK, 40, (s) => { if (Math.floor(s.x / CHUNK) === ci && Math.floor(s.z / CHUNK) === cj) L.push(s); }); if (!L.length) return undefined;
    if (this.paths.size > 60) for (const [q, t] of this.paths) if (!t || !this.trails.includes(t)) { this.paths.delete(q); break; } const T = trailOf(this.w, ci, cj, L); this.paths.set(k, T); return T;
  }
  /** The way of a bat flock: out of a crown, right over an open place or water, and down into the forest far away. One for every 64 m cell that has an opening. */
  private route(i: number, j: number): Route | null {
    const k = i * 1048583 + j; let q = this.routes.get(k); if (q !== undefined) return q; const w = this.w, r = rng(hash(w.seed, i, j, 0x5a4)); q = null;
    const open = (x: number, z: number) => { const s = w.sample(x, z, this.g).shore; return Math.max(1 - w.forest(x, z), smooth(1, -7, s)); }, floor = (x: number, z: number) => { const s = w.sample(x, z, this.g).shore; return Math.max(this.g.h, s < 0 ? this.g.water : -1e9); };
    let O: [number, number] = [0, 0], top = 0; for (let t = 0; t < 14; t++) { const x = (i + r()) * CHUNK, z = (j + r()) * CHUNK, s = open(x, z); if (s > top) { top = s; O = [x, z]; } }
    // A crown to come from and one to go to, about on opposite sides.
    const crown = (a0: number, wide: number, lo: number, hi: number): [number, number] | null => { for (let t = 0; t < 12; t++) { const a = a0 + (r() - 0.5) * wide, d = lerp(lo, hi, r()), x = O[0] + Math.cos(a) * d, z = O[1] + Math.sin(a) * d; if (w.forest(x, z) > 0.9 && w.sample(x, z, this.g).shore > 6) return [x, z]; } return null; };
    const A = top > 0.7 ? crown(r() * 6.283, 6.283, 90, 140) : null, B = A && crown(Math.atan2(O[1] - A[1], O[0] - A[0]), 2.6, 130, 200);
    if (A && B) {
      const a0 = Math.atan2(O[1] - A[1], O[0] - A[0]), b0 = Math.atan2(B[1] - O[1], B[0] - O[0]), h = 14 + 6 * r(), C: V3[] = [[A[0], floor(A[0], A[1]) + 7, A[1]], [A[0] + Math.cos(a0) * 20, floor(A[0], A[1]) + 31, A[1] + Math.sin(a0) * 20], [O[0], floor(O[0], O[1]) + h, O[1]], [B[0] - Math.cos(b0) * 40, floor(B[0], B[1]) + 35, B[1] - Math.sin(b0) * 40], [B[0], floor(B[0], B[1]) + 7, B[1]]];
      const at = (t: number): V3 => { const n = C.length - 1, m = Math.min(n - 1, Math.floor(t * n)), f = t * n - m, c = (d: number) => C[clamp(m + d, 0, n)]; return [0, 1, 2].map((e) => { const p0 = c(-1)[e], p1 = c(0)[e], p2 = c(1)[e], p3 = c(2)[e]; return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f); }) as V3; };
      const F: V3[] = [], len = [0]; for (let t = 0; t <= 300; t++) { F.push(at(t / 300)); if (t) len.push(len[t - 1] + Math.hypot(F[t][0] - F[t - 1][0], F[t][1] - F[t - 1][1], F[t][2] - F[t - 1][2])); } const L = len[300], p = new Float32Array(NR * 3); for (let t = 0, m = 0; t < NR; t++) { const d = (t / (NR - 1)) * L; while (m < 299 && len[m + 1] < d) m++; const f = sat((d - len[m]) / (len[m + 1] - len[m] || 1)); for (let e = 0; e < 3; e++) p[t * 3 + e] = lerp(F[m][e], F[m + 1][e], f) - (e === 0 ? O[0] : e === 2 ? O[1] : 0); }
      q = { id: hash(w.seed, i, j, 0x5a5), p, L, x: O[0], z: O[1], fruit: w.regionAt(O[0], O[1]) !== 0 && r() < 0.6 };
    }
    if (this.routes.size > 200) this.routes.clear(); this.routes.set(k, q); return q;
  }
  private routesNear(x: number, z: number, R: number): { q: Route; d: number }[] { const out: { q: Route; d: number }[] = [], a = Math.floor(x / CHUNK), b = Math.floor(z / CHUNK); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const q = this.route(a + i, b + j), d = q ? Math.hypot(q.x - x, q.z - z) : 1e9; if (q && d < R) out.push({ q, d }); } return out.sort((p, q) => p.d - q.d); }
  /** Finds one more flock way around here; true when all are known. One takes about half a millisecond. */
  private scout(x: number, z: number): boolean { const a = Math.floor(x / CHUNK), b = Math.floor(z / CHUNK); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (!this.routes.has((a + i) * 1048583 + b + j)) { this.route(a + i, b + j); return false; } return true; }
  private insects(s: Solid): number { return plainTree(s) && hash01(s.id, 0x5a6) < 0.42 ? 1 + (hash01(s.id, 0x5a7) < 0.3 ? 1 : 0) : 0; }

  /** Small animals that can be seen around a point, by kind. A trail or a cloud of gnats counts as one, and only close by. The same places and hours as the drawn ones. */
  census(x: number, z: number, r: number, hour: number, rain: number) {
    const o = { dragonfly: 0, butterfly: 0, bat: 0, trail: 0, beetle: 0, gnats: 0 }, df = active.dragonfly(hour, rain) > 0.5, bf = active.butterfly(hour, rain) > 0.5, R = Math.min(r, 25), hu = active.hunter(hour, rain); let pond = false;
    for (let i = Math.floor((x - r) / CELL) - 1; i <= Math.floor((x + r) / CELL) + 1; i++) for (let j = Math.floor((z - r) / CELL) - 1; j <= Math.floor((z + r) / CELL) + 1; j++) { const c = this.cell(i, j), d = (q: { x: number; z: number }) => Math.hypot(q.x - x, q.z - z); if (c.pond && d(c.pond) < R) { if (df) o.dragonfly += c.pond.n; pond = true; } if (bf && c.gnats && d(c.gnats) < Math.min(r, 9)) o.gnats++; if (bf) { for (const q of c.leaf) if (d(q) < R) o.butterfly++; if (c.pud && d(c.pud) < R) o.butterfly += c.pud.n; } }
    if (pond) o.bat += Math.round(6 * hu); if (active.stream(hour, rain) > 0.3) for (const { q } of this.routesNear(x, z, Math.min(r, 120)).slice(0, 2)) for (let t = 0; t < NR; t++) if (Math.hypot(q.x + q.p[t * 3] - x, q.z + q.p[t * 3 + 2] - z) < Math.min(r, 120)) o.bat += Math.round((200 / NR) * active.stream(hour, rain));
    const q = Math.min(r, 40); for (let i = Math.floor((x - q) / CHUNK); i <= Math.floor((x + q) / CHUNK); i++) for (let j = Math.floor((z - q) / CHUNK); j <= Math.floor((z + q) / CHUNK); j++) { const T = this.trail(i, j, true); if (T && this.far(T, x, z) < q) o.trail++; }
    const b = Math.min(r, 12); this.near0.solids(x, z, b, (s) => { if (Math.hypot(s.x - x, s.z - z) < b) o.beetle += this.insects(s); }); return o;
  }
  /** How many visible small animals are near a point. */
  near(x: number, z: number, r: number, hour: number, rain: number): number { const c = this.census(x, z, r, hour, rain); return c.dragonfly + c.butterfly + c.bat + c.trail + c.beetle + c.gnats; }
  private far(T: Trail, x: number, z: number) { let d = 1e9; for (let i = 0; i < NP; i += 6) d = Math.min(d, Math.hypot(T.o[0] + T.p[i * 3] - x, T.o[2] + T.p[i * 3 + 2] - z)); return d; }

  // ---- what happens ----
  private make(kind: FlyKind, sp: number, seed: number, x: number, y: number, z: number, size: number): Flyer { const r = rng(seed), a = r() * 6.283; return { kind, sp, size, seed: r(), r, x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, f: [Math.sin(a), 0, Math.cos(a)], u: [0, 1, 0], vis: 0, wing: 0, was: 0, mode: 'go', t: 0, tx: x, ty: y, tz: z, speed: 2, seat: null, mate: null, home: [x, y, z], roam: 5, yaw: a, turn: 0, beat: 0, phase: r() * 6.283, pud: null, shy: 1, far: [48, 32], gy: y }; }
  private settle(c: Cell) {
    const k = c.i * 1048583 + c.j, L: Flyer[] = [], w = this.w; this.live.set(k, L);
    if (c.pond) { for (let i = 0; i < c.pond.n; i++) { const a = this.make('dragonfly', c.reg * 3 + (hash(w.seed, c.i, c.j, 80 + i) % 3), hash(w.seed, c.i, c.j, 90 + i), c.pond.x + i * 0.7 - 1, c.pond.y + 0.6 + 0.2 * i, c.pond.z + (i % 2) * 0.9, 0.076 + 0.022 * hash01(w.seed, c.i, c.j, 70 + i)); a.wing = 1; a.mode = 'hover'; a.t = a.r() * 2; a.roam = 5.5; L.push(a); } this.stems.push(...c.pond.stems); }
    for (const q of c.leaf) { const a = this.make('butterfly', q.sp, q.seed, q.x, q.y + 1.2, q.z, BUTTERFLIES[q.sp][0] * (0.9 + 0.2 * hash01(q.seed, 1))); a.home[1] = q.y; a.gy = q.y; a.mode = 'flap'; a.roam = 6; a.far = a.size > 0.055 ? [44, 30] : [30, 20]; L.push(a); }
    if (c.pud) for (let i = 0; i < c.pud.n; i++) { const p = c.pud, seed = hash(w.seed, c.i * 97 + i, c.j, 0x5a8), sp = PUDDLERS[c.reg][hash01(seed, 2) < 0.75 ? 0 : 1] , a = 6.283 * hash01(seed, 3), d = PUD * Math.sqrt(hash01(seed, 4)), x = p.x + Math.cos(a) * d * 1.3, z = p.z + Math.sin(a) * d, y = w.groundHeight(x, z), b = this.make('butterfly', sp, seed, x, y, z, BUTTERFLIES[sp][0] * (0.85 + 0.2 * hash01(seed, 1))), ya = 6.283 * hash01(seed, 5), nn = w.groundNormal(x, z); if (w.sample(x, z, this.g).shore < 0.12) continue; b.pud = p; b.home = [p.x, p.y, p.z]; b.gy = y; b.roam = 2.2; b.far = [30, 20]; b.shy = 0.9 + 1.1 * hash01(seed, 6); b.seat = { p: [x, y, z], f: [Math.sin(ya), 0, Math.cos(ya)], u: [nn[0], nn[1], nn[2]] }; b.mode = 'sit'; b.t = 5 + 40 * b.r(); b.wing = b.was = 1.4; L.push(b); }
    this.flyers.push(...L);
  }
  private refresh(px: number, pz: number, all: boolean) {
    const w = this.w; let n = 0; const a = Math.floor(px / CELL), b = Math.floor(pz / CELL), R = Math.ceil(REACH / CELL);
    for (let q = 0; q <= R; q++) for (let i = -q; i <= q; i++) for (let j = -q; j <= q; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== q || Math.hypot((a + i + 0.5) * CELL - px, (b + j + 0.5) * CELL - pz) > REACH + 10) continue; const k = (a + i) * 1048583 + b + j; if (this.live.has(k)) continue; if (!all && n++ > 0) return; this.settle(this.cell(a + i, b + j)); }
    if ((this.scan -= 1) > 0 && !all) return; this.scan = 30;
    for (const [k, L] of this.live) { const c = this.cells.get(k) ?? null, d = c ? Math.hypot((c.i + 0.5) * CELL - px, (c.j + 0.5) * CELL - pz) : 0; if (c && d < REACH + 24) continue; if (!c && L.some((f) => Math.hypot(f.home[0] - px, f.home[2] - pz) < REACH + 24)) continue; if (L.some((f) => f.vis > 0)) continue; this.live.delete(k); for (const f of L) this.flyers.splice(this.flyers.indexOf(f), 1); if (c?.pond) for (const s of c.pond.stems) { const i = this.stems.indexOf(s); if (i >= 0) this.stems.splice(i, 1); } }
    // Trunks to sit on, trails and flocks around here.
    this.seats.length = 0; this.near0.solids(px, pz, 40, (s) => { if (plainTree(s)) this.seats.push(s); });
    const T: { t: Trail; d: number }[] = []; for (let i = Math.floor((px - 45) / CHUNK); i <= Math.floor((px + 45) / CHUNK); i++) for (let j = Math.floor((pz - 45) / CHUNK); j <= Math.floor((pz + 45) / CHUNK); j++) { const t = this.trail(i, j); if (t) { const d = this.far(t, px, pz); if (d < 45) T.push({ t, d }); } } T.sort((p, q) => p.d - q.d); T.length = Math.min(T.length, this.trails.length);
    for (let i = 0; i < this.trails.length; i++) if (this.trails[i] && !T.some((q) => q.t === this.trails[i])) this.trails[i] = null; for (const q of T) if (!this.trails.includes(q.t)) this.trails[this.trails.indexOf(null)] = q.t; void w;
  }
  private stepOf = -1; private eased = new Float64Array(128).fill(-1);
  /** Share of the way that something with speed k covers in this step; k in steps of a half. Every animal needs the same few values. */
  private ease(k: number): number { const i = k * 2, v = this.eased[i]; return v >= 0 ? v : (this.eased[i] = 1 - Math.exp(-k * this.stepOf)); }
  private steer(a: Flyer, speed: number, acc: number, dt: number): number { const dx = a.tx - a.x, dy = a.ty - a.y, dz = a.tz - a.z, l = len(dx, dy, dz) || 1e-6, s = Math.min(speed, l * 3.5), ex = (dx / l) * s - a.vx, ey = (dy / l) * s - a.vy, ez = (dz / l) * s - a.vz, e = len(ex, ey, ez), k = e > acc * dt ? (acc * dt) / e : 1; a.vx += ex * k; a.vy += ey * k; a.vz += ez * k; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; return l; }
  /** Turns the body towards a wanted forward and up. */
  private face(a: Flyer | Bat, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number, k: number) { const f = a.f, u = a.u; f[0] += (fx - f[0]) * k; f[1] += (fy - f[1]) * k; f[2] += (fz - f[2]) * k; let l = len(f[0], f[1], f[2]); if (l < 0.05) { f[0] = fz; f[1] = fy; f[2] = -fx; l = len(f[0], f[1], f[2]) || 1; } f[0] /= l; f[1] /= l; f[2] /= l; u[0] += (ux - u[0]) * k; u[1] += (uy - u[1]) * k; u[2] += (uz - u[2]) * k; const d = u[0] * f[0] + u[1] * f[1] + u[2] * f[2]; u[0] -= d * f[0]; u[1] -= d * f[1]; u[2] -= d * f[2]; l = len(u[0], u[1], u[2]); if (l < 1e-3) { u[0] = 0; u[1] = 1; u[2] = 0; } else { u[0] /= l; u[1] /= l; u[2] /= l; } }
  private leave(a: Flyer, px: number, pz: number) { a.mode = 'leave'; a.seat = null; const d = Math.atan2(a.z - pz, a.x - px) + (a.r() - 0.5) * 0.8; a.tx = px + Math.cos(d) * (a.far[0] + 12); a.tz = pz + Math.sin(d) * (a.far[0] + 12); a.ty = a.home[1] + 9 + 8 * a.r(); a.speed = a.kind === 'butterfly' ? 3 : 6; }
  /** Comes back from beyond the visible distance. */
  private enter(a: Flyer, px: number, pz: number) { const d = Math.atan2(a.home[2] - pz, a.home[0] - px) + (a.r() - 0.5), R = a.far[0] + 3; a.x = a.px = px + Math.cos(d) * R; a.z = a.pz = pz + Math.sin(d) * R; a.y = a.py = a.home[1] + 6 + 6 * a.r(); a.vx = a.vy = a.vz = 0; a.mode = a.kind === 'butterfly' ? 'flap' : 'go'; [a.tx, a.ty, a.tz] = [a.home[0], a.home[1] + 1, a.home[2]]; a.speed = 4; a.t = 0; }

  private spot(a: Flyer, R: number, lo: number, hi: number) { for (let t = 0; t < 3; t++) { const q = a.r() * 6.283, d = R * Math.sqrt(a.r()), x = a.home[0] + Math.cos(q) * d, z = a.home[2] + Math.sin(q) * d, s = this.w.sample(x, z, this.g).shore; if (t < 2 && (s > 1.4 || s < -7)) continue; a.tx = x; a.tz = z; a.ty = Math.max(this.w.groundHeight(x, z), this.g.shore < 0.5 ? this.g.water : -1e9) + lerp(lo, hi, a.r()); return; } }
  private dragonfly(a: Flyer, dt: number, px: number, py: number, pz: number, on: boolean) {
    const d = len(a.x - px, a.y - py - 1, a.z - pz); a.t -= dt; let stroke = 1;
    if (!on && a.mode !== 'leave' && a.mode !== 'off' && a.r() < dt * 0.6) this.leave(a, px, pz);
    if (d < 1.15 && a.mode !== 'leave' && a.mode !== 'off') { const q = Math.atan2(a.z - pz, a.x - px) + (a.r() - 0.5) * 1.4, m = 3.5 + 3 * a.r(); a.mode = 'go'; a.seat = null; a.speed = 8; a.tx = a.x + Math.cos(q) * m; a.tz = a.z + Math.sin(q) * m; a.ty = Math.max(this.w.groundHeight(a.tx, a.tz), a.home[1] - 0.6) + 0.9 + 0.8 * a.r(); a.t = 1.5; }
    switch (a.mode) {
      case 'off': if (on && a.r() < dt * 0.3) this.enter(a, px, pz); return;
      case 'leave': this.steer(a, a.speed, 14, dt); if (a.vis <= 0) a.mode = 'off'; break;
      case 'go': { const l = this.steer(a, a.speed, 26, dt); if (l < 0.12 || a.t < -6) { a.mode = 'hover'; a.t = 0.4 + 2.2 * a.r(); a.turn = 0.3; } break; }
      case 'hover': {
        a.tx += (Math.sin(this.time * 2.3 + a.seed * 40) * 0.05) * dt * 6; a.ty += Math.sin(this.time * 3.1 + a.seed * 70) * 0.05 * dt * 6; this.steer(a, 1.2, 9, dt); if ((a.turn -= dt) < 0) { a.turn = 0.35 + 0.9 * a.r(); a.yaw += (a.r() - 0.5) * 3.4; }
        if (a.t < 0) {
          const q = a.r(), near = d < 3; if (q < 0.3 && !near) { const c = this.cells.get(Math.floor(a.home[0] / CELL) * 1048583 + Math.floor(a.home[2] / CELL)), S = c?.pond?.stems ?? [], s = S[Math.floor(a.r() * S.length)], stones = (this.near0.items ?? []).filter((i) => i.type === 'stone' && Math.abs(i.x - a.home[0]) < 6 && Math.abs(i.z - a.home[2]) < 6), st = stones[Math.floor(a.r() * stones.length)]; const ya = a.r() * 6.283; let p: V3 | null = null; if (st && a.r() < 0.4) p = [st.x, st.y + st.size * 0.8 + 0.006, st.z]; else if (s) p = stemTop(s); if (p && !this.flyers.some((o) => o.seat && o !== a && len(o.seat.p[0] - p![0], o.seat.p[2] - p![2]) < 0.09)) { a.seat = { p: [p[0] - Math.sin(ya) * a.size * 0.24, p[1] + a.size * 0.075, p[2] - Math.cos(ya) * a.size * 0.24], f: [Math.sin(ya), 0.12, Math.cos(ya)], u: [0, 1, 0] }; /* the feet hold the tip, and they are in front of the middle */ a.mode = 'land'; a.t = 5; break; } }
          if (q < 0.5) { const o = this.flyers.find((o) => o.kind === 'dragonfly' && o !== a && (o.mode === 'hover' || o.mode === 'go') && len(o.x - a.x, o.z - a.z) < 7); if (o) { a.mode = 'chase'; a.mate = o; a.t = 1.5 + 2.5 * a.r(); o.mode = 'go'; o.speed = 6.5; o.t = 0; this.spot(o, 6, 0.4, 2); break; } }
          a.mode = 'go'; a.t = 0; a.speed = a.r() < 0.35 ? 7 : 2.2 + 1.5 * a.r(); this.spot(a, a.roam, 0.25, a.r() < 0.2 ? 1.9 : 0.95);
        } break;
      }
      case 'chase': { const o = a.mate; if (!o || a.t < 0 || o.mode === 'off' || o.mode === 'leave') { a.mode = 'hover'; a.t = 0.5; a.tx = a.x; a.ty = a.y; a.tz = a.z; a.mate = null; break; } const q = this.time * 9 + a.seed * 6; a.tx = o.x + Math.sin(q) * 0.18; a.ty = o.y + 0.12 * Math.cos(q * 1.3); a.tz = o.z + Math.cos(q) * 0.18; this.steer(a, 7.5, 30, dt); if (o.mode === 'hover') { o.mode = 'go'; o.speed = 6.5; o.t = 0; this.spot(o, 6, 0.4, 2.2); } break; }
      case 'land': { const s = a.seat!; a.tx = s.p[0]; a.ty = s.p[1] + (len(a.x - s.p[0], a.z - s.p[2]) > 0.1 ? 0.14 : 0); a.tz = s.p[2]; const l = this.steer(a, a.t < 3.5 ? 0.7 : 2.4, 12, dt); if (l < 0.012) { a.mode = 'sit'; a.t = 5 + 14 * a.r(); a.vx = a.vy = a.vz = 0; } else if (a.t < -3) { a.mode = 'hover'; a.t = 1; a.seat = null; } break; }
      case 'sit': { const s = a.seat!, k = this.ease(14); a.x += (s.p[0] - a.x) * k; a.y += (s.p[1] - a.y) * k; a.z += (s.p[2] - a.z) * k; stroke = 0; this.face(a, s.f[0], s.f[1], s.f[2], 0, 1, 0, this.ease(5)); a.wing += (0 - a.wing) * (this.ease(16)); if (a.t < 0) { a.mode = 'go'; a.t = 0; a.seat = null; a.speed = 3; this.spot(a, a.roam, 0.4, 1.2); } return; }
    }
    // The body points where it flies, and turns on the spot when it hangs in the air; it leans into turns.
    const v = len(a.vx, a.vz); if (v > 0.9) a.yaw += angDiff(a.yaw, Math.atan2(a.vx, a.vz)) * (this.ease(9)); const s = Math.sin(a.yaw), c = Math.cos(a.yaw), side = angDiff(Math.atan2(a.f[0], a.f[2]), a.yaw), ln = clamp(side * 0.8, -0.7, 0.7) * sat(v), p = -0.05 * Math.min(v, 5) * 0.6; this.face(a, s, p + a.vy * 0.06, c, c * ln, 1, -s * ln, this.ease(13)); a.wing += (stroke - a.wing) * (this.ease(20));
  }
  private perch(a: Flyer): boolean { let b: Solid | null = null, bd = 9; for (const s of this.seats) { const d = len(s.x - a.x, s.z - a.z); if (d < bd) { bd = d; b = s; } } if (!b) return false; const s: Solid = b, q = trunkSkin(s, 0.7 + 1.9 * a.r(), Math.atan2(a.z - s.z, a.x - s.x) + s.yaw + (a.r() - 0.5) * 1.5), t = (a.r() - 0.5) * 0.9; a.seat = { p: q.p, f: [-q.n[2] * Math.sin(t), Math.cos(t), q.n[0] * Math.sin(t)], u: q.n }; a.mode = 'land'; a.t = 14; return true; }
  private butterfly(a: Flyer, dt: number, px: number, py: number, pz: number, on: boolean) {
    const [, hz, sp] = BUTTERFLIES[a.sp], dx = a.x - px, dz = a.z - pz, d = len(dx, a.y - py - 0.9, dz), P = a.pud; a.t -= dt;
    if (a.mode === 'off') { if (on && a.r() < dt * 0.25) this.enter(a, px, pz); return; }
    if (a.mode === 'sit') {
      const s = a.seat!, k = this.ease(14); a.x += (s.p[0] - a.x) * k; a.y += (s.p[1] - a.y) * k; a.z += (s.p[2] - a.z) * k; a.vx = a.vy = a.vz = 0; this.face(a, s.f[0], s.f[1], s.f[2], s.u[0], s.u[1], s.u[2], this.ease(7));
      // Closed while drinking or resting, with a slow opening now and then.
      const o = Math.sin(this.time * (0.5 + a.seed * 0.5) + a.seed * 60), want = on ? 1.42 - 1.15 * smooth(0.55, 0.95, o) : 1.46; a.wing += (want - a.wing) * (this.ease(7)); const scared = len(dx, dz) < a.shy && Math.abs(a.y - py) < 3; if (scared || (on && a.t < 0) || (!on && P && a.r() < dt * 0.3)) { a.mode = 'flap'; if (!P) a.seat = null; a.t = P ? 3 + 5 * a.r() + (scared ? 5 : 0) : 14 + 30 * a.r(); a.beat = 5; a.vy = 1.1; a.yaw = scared ? Math.atan2(dx, dz) + (a.r() - 0.5) * 2 : a.r() * 6.283; a.turn = 0.4; } return;
    }
    if (a.mode === 'leave') { a.yaw += angDiff(a.yaw, Math.atan2(a.tx - a.x, a.tz - a.z)) * (this.ease(3)); if (a.vis <= 0) { a.mode = 'off'; return; } }
    const hx = a.home[0] - a.x, hzz = a.home[2] - a.z, off = len(hx, hzz), land = a.mode === 'land', s = a.seat;
    if (a.mode === 'flap') {
      if ((a.turn -= dt) < 0) { // a new heading, often a sharp one
        a.turn = 0.22 + 0.8 * a.r() * a.r(); a.yaw += (a.r() - 0.5) * (a.r() < 0.35 ? 4 : 1.7); if (off > a.roam * (0.5 + a.r())) a.yaw += angDiff(a.yaw, Math.atan2(hx, hzz)) * 0.75; a.gy = off < 30 ? this.w.groundHeight(a.x + a.vx * 0.5, a.z + a.vz * 0.5) : a.home[1]; a.gy = Math.max(a.gy, a.home[1] - 1.5); a.ty = a.gy + (P ? 0.25 + 0.7 * a.r() : 0.6 + 2.2 * a.r() * a.r() + (a.size > 0.055 ? 0.6 : 0));
        for (const q of this.seats) { const ex = q.x - a.x, ez = q.z - a.z, l = len(ex, ez); if (l < 1.6 + q.r && Math.sin(a.yaw) * ex + Math.cos(a.yaw) * ez > 0) a.yaw = Math.atan2(-ex, -ez) + (a.r() - 0.5); }
      }
      if (d < 1.1) a.yaw += angDiff(a.yaw, Math.atan2(dx, dz)) * (this.ease(8));
      if (P ? a.t < 0 && len(P.x - px, P.z - pz) > a.shy + 1 && on : !on || a.t < 0) { if (P) { a.mode = 'land'; a.t = 12; } else if (!this.perch(a)) { if (!on) this.leave(a, px, pz); else a.t = 12; } } if (!on && P) this.leave(a, px, pz);
    }
    // A few beats, then a glide on spread wings.
    if (a.beat > 0) { a.phase += dt * hz * 6.283 * (land ? 1.15 : 1); a.beat -= dt * hz; if (a.beat <= 0 && !land) a.beat = -(0.12 + (a.size > 0.055 ? 1.1 : 0.45) * a.r()); } else if ((a.beat += dt) >= 0) a.beat = 2 + Math.floor(5 * a.r()); const beat = a.beat > 0, st = Math.sin(a.phase), want = beat ? 0.38 + 1.0 * st : 0.26; a.wing += (want - a.wing) * (this.ease(beat ? 60 : 14));
    let vx = Math.sin(a.yaw) * sp, vy: number, vz = Math.cos(a.yaw) * sp, k = this.ease(4.5);
    if (land && s) { const ex = s.p[0] - a.x, ey = s.p[1] - a.y, ez = s.p[2] - a.z, l = len(ex, ey, ez), q = Math.min(sp, l * 2.2 + 0.15); vx = (ex / l) * q; vz = (ez / l) * q; vy = (ey / l) * q; if (l < 0.35) k = this.ease(11); a.yaw += angDiff(a.yaw, Math.atan2(vx, vz)) * (this.ease(6)); if (l < 0.03) { a.mode = 'sit'; a.t = P ? 12 + 45 * a.r() : 6 + 16 * a.r(); return; } if (a.t < 0) { a.mode = 'flap'; a.t = 6; if (!P) a.seat = null; } }
    else vy = clamp((a.ty - a.y) * 1.3, -0.8, 1) + (beat ? 0.55 * Math.sin(a.phase - 0.9) + 0.1 : -0.22); if (a.mode === 'leave') vy += 0.35;
    a.vx += (vx - a.vx) * k; a.vz += (vz - a.vz) * k; a.vy += (vy - a.vy) * (this.ease(13)); a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; const low = a.gy + 0.12; if (!land && a.y < low) a.y += Math.min((low - a.y) * (this.ease(10)), 3 * dt);
    const h = Math.atan2(a.vx, a.vz), ln = clamp(angDiff(Math.atan2(a.f[0], a.f[2]), h), -1, 1) * 0.7, c = Math.cos(h), n = Math.sin(h); this.face(a, n, 0.18 + a.vy * 0.22, c, c * ln, 1, -n * ln, this.ease(9));
  }
  /** A bat over the water: fast, with a sharp turn at every insect. */
  private hunter(a: Flyer, dt: number, px: number, pz: number, on: boolean) {
    if (a.mode === 'off') { if (on && a.r() < dt * 0.5) this.enter(a, px, pz); return; } if (!on && a.mode !== 'leave' && a.r() < dt * 0.4) this.leave(a, px, pz); a.t -= dt;
    if (a.mode === 'leave') { this.steer(a, 8, 12, dt); if (a.vis <= 0) { a.mode = 'off'; return; } }
    else { if (a.t < 0) { const q = a.r() * 6.283, R = 13 * Math.sqrt(a.r()); a.t = 0.35 + 1.1 * a.r(); a.tx = a.home[0] + Math.cos(q) * R; a.tz = a.home[2] + Math.sin(q) * R; a.ty = a.home[1] + (a.r() < 0.25 ? 0.5 : 1.6 + 5 * a.r()); } const dx = a.tx - a.x, dy = a.ty - a.y, dz = a.tz - a.z, l = len(dx, dy, dz) || 1, s = 6.5, ex = (dx / l) * s - a.vx, ey = (dy / l) * s - a.vy, ez = (dz / l) * s - a.vz, e = len(ex, ey, ez) || 1, m = Math.min(e, 24 * dt) / e; a.vx += ex * m; a.vy += ey * m; a.vz += ez * m; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; const low = a.home[1] + 0.35; if (a.y < low && len(a.x - a.home[0], a.z - a.home[2]) < 20) a.y += Math.min((low - a.y) * (this.ease(9)), 4 * dt); }
    a.phase += dt * 6.283 * (10.5 + 2 * Math.sin(this.time * 1.7 + a.seed * 30)); a.wing = a.phase; const v = len(a.vx, a.vy, a.vz) || 1, h = Math.atan2(a.vx, a.vz), ln = clamp(angDiff(Math.atan2(a.f[0], a.f[2]), h) * 1.6, -1.1, 1.1); this.face(a, a.vx / v, a.vy / v, a.vz / v, Math.cos(h) * ln, 1, -Math.sin(h) * ln, this.ease(11));
  }
  private stream(dt: number, px: number, py: number, pz: number, fresh: boolean) {
    const env = active.stream(this.hour, this.rain); const h = this.hour, known = (h > 17 && h < 19.7) || (h > 4 && h < 5.8) ? this.scout(px, pz) : false; if (env <= 0 && !this.bats.length) return; if (fresh) { this.bats.length = 0; this.flock = [null, null]; }
    if (env > 0 && known) for (let k = 0; k < 2; k++) if (!this.flock[k] && !this.bats.some((b) => b.k === k)) { const q = this.routesNear(px, pz, 110).find((o) => !this.flock.some((f) => f?.id === o.q.id)); if (!q) break; this.flock[k] = q.q; const r = rng(hash(q.q.id, 1)), n = q.q.fruit ? 120 : 220; for (let i = 0; i < n; i++) this.bats.push({ x: 0, y: 0, z: 0, px: NaN, py: 0, pz: 0, f: [0, 0, 1], u: [0, 1, 0], wing: r() * 6.283, was: 0, vis: 0, size: q.q.fruit ? 0.42 + 0.1 * r() : 0.15 + 0.05 * r(), fruit: q.q.fruit, seed: r(), s: (Math.floor(r() * 5) / 5 + (r() * r()) / 7) * q.q.L, on: false, k, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, beat: 6.283 * (q.q.fruit ? 3.1 : 8.5) * (0.92 + 0.16 * r()), late: 0 }); if (this.time < 0.1 || fresh) for (const b of this.bats) if (b.k === k) b.on = b.seed < env; }
    this.odd = (this.odd + 1) % 4; for (let i = this.bats.length - 1; i >= 0; i--) {
      const b = this.bats[i], q = this.flock[b.k]!; if (b.on && i % 4 !== this.odd && !Number.isNaN(b.px) && b.vis > 0) { b.late += dt; b.px = b.x; b.py = b.y; b.pz = b.z; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.was = b.wing; b.wing += dt * b.beat; continue; } // three frames of four it just flies straight on
      const step = dt + b.late; b.late = 0; b.s += step * (b.fruit ? 8 : 9.5) * (0.93 + 0.14 * b.seed); if (b.s >= q.L) { b.s -= q.L; b.on = b.seed < env && len(q.x - px, q.z - pz) < 150; b.px = NaN; } if (!b.on) { b.vis = 0; b.px = NaN; if (env <= 0 || len(q.x - px, q.z - pz) > 150) this.bats.splice(i, 1); continue; }
      const t = (b.s / q.L) * (NR - 1), m = Math.min(NR - 2, Math.floor(t)), f = t - m, o = m * 3, p = q.p, T = this.time, j = b.seed * 90, wide = smooth(0, 60, b.s) * smooth(q.L, q.L - 60, b.s) * (b.fruit ? 7 : 5), x = q.x + lerp(p[o], p[o + 3], f) + wide * (Math.sin(T * 0.7 + j) * 0.7 + 0.25 * Math.sin(T * 2.3 + j * 3)), y = lerp(p[o + 1], p[o + 4], f) + wide * 0.6 * (Math.sin(T * 0.9 + j * 2) * 0.6 + 0.2 * Math.sin(T * 2.9 + j)), z = q.z + lerp(p[o + 2], p[o + 5], f) + wide * (Math.cos(T * 0.6 + j * 1.7) * 0.7 + 0.25 * Math.sin(T * 2.1 + j * 5));
      const first = Number.isNaN(b.px); b.px = first ? x : b.x; b.py = first ? y : b.y; b.pz = first ? z : b.z; b.x = x; b.y = y; b.z = z; b.was = b.wing; b.wing += dt * b.beat; if (!first) { b.vx = (x - b.ax) / step; b.vy = (y - b.ay) / step; b.vz = (z - b.az) / step; } b.ax = x; b.ay = y; b.az = z; const v = len(b.vx, b.vy, b.vz); if (v > 1e-5) this.face(b, b.vx / v, b.vy / v, b.vz / v, 0, 1, 0, first ? 1 : 1 - Math.exp(-8 * step)); const d = len(x - px, y - py, z - pz); b.vis = first ? 0 : smooth(b.fruit ? 420 : 260, b.fruit ? 300 : 180, d) * smooth(0, 8, b.s) * smooth(q.L, q.L - 8, b.s); // the first and last metres are inside a crown
    }
    if (!this.bats.length) this.flock = [null, null]; else for (let k = 0; k < 2; k++) if (!this.bats.some((b) => b.k === k)) this.flock[k] = null;
  }
  private trunks(px: number, py: number, pz: number) {
    let n = 0; const T = this.time; for (const s of this.seats) { const d = len(s.x - px, s.z - pz); if (d > 24) continue; for (let i = 0, m = this.insects(s); i < m; i++) {
      // Up a little, a rest, a turn, down again: the same for ever.
      const id = hash(s.id, 0x5a9, i), h0 = 0.75 + 1.1 * hash01(id, 1), run = 0.12 + 0.35 * hash01(id, 2), per = 50 + 60 * hash01(id, 3), t = (T / per + hash01(id, 4)) % 1, up = smooth(0.05, 0.4, t) - smooth(0.55, 0.9, t), kind = Math.floor(hash01(id, 5) * 4) + (this.w.regionAt(s.x, s.z) << 2), turn = smooth(0.46, 0.52, t) - smooth(0.95, 1, t), a = 6.283 * hash01(id, 6), k = trunkSkin(s, h0 + run * up, a), y = turn * Math.PI + 0.25 * Math.sin(id % 17);
      const b = (this.beetles[n] ??= { x: 0, y: 0, z: 0, f: [0, 1, 0], u: [0, 0, 1], kind: 0, size: 1, seed: 0, vis: 0, way: 0 }); b.x = k.p[0]; b.y = k.p[1]; b.z = k.p[2]; b.u = k.n; b.f = [-k.n[2] * Math.sin(y), Math.cos(y), k.n[0] * Math.sin(y)]; b.kind = kind; b.size = [0.05, 0.03, 0.042, 0.024][kind & 3] * (0.85 + 0.3 * hash01(id, 7)); b.seed = hash01(id, 8); b.vis = smooth(24, 15, len(d, b.y - py - 1.6)); b.way = run * up; n++;
    } } this.beetles.length = n;
  }

  /** Moves everything on by dt seconds around the player (feet at py). */
  update(dt: number, px: number, py: number, pz: number, hour: number, rain: number) {
    if (dt !== this.stepOf) { this.stepOf = dt; this.eased.fill(-1); } this.time += dt; this.hour = hour; this.rain = rain; const far = len(px - this.lx, pz - this.lz), jump = far > 25, v = dt > 0 ? far / dt : 0; this.lx = px; this.lz = pz; if (jump) { this.flyers.length = 0; this.live.clear(); this.stems.length = 0; this.hunters.length = 0; this.scan = 0; } this.refresh(px, pz, jump);
    const df = active.dragonfly(hour, rain), bf = active.butterfly(hour, rain), hu = active.hunter(hour, rain), first = jump;
    // Bats hunt over the nearest water.
    if (hu > 0 && !this.hunters.length) for (let i = 0; i < 7; i++) { const a = this.make('hunter', this.w.regionAt(px, pz), hash(this.w.seed, 0x5aa, i), px, py + 200, pz, 0.14 + 0.03 * this.r()); a.far = [115, 80]; a.mode = 'off'; a.seed = (i + 0.5) / 7; this.hunters.push(a); this.flyers.push(a); }
    if (this.hunters.length) { let b: Pond | null = null, bd = 60; for (const k of this.live.keys()) { const c = this.cells.get(k); if (c?.pond) { const d = len(c.pond.x - px, c.pond.z - pz) - (c.pond.wide ? 12 : 0); if (d < bd) { bd = d; b = c.pond; } } } for (const a of this.hunters) { if (b) a.home = [b.x, b.y, b.z]; (a as any).go = !!b && a.seed < hu; } if (hu <= 0 && this.hunters.every((a) => a.mode === 'off')) { for (const a of this.hunters) this.flyers.splice(this.flyers.indexOf(a), 1); this.hunters.length = 0; } }
    for (const a of this.flyers) {
      if (a.vis <= 0 && a.kind === 'butterfly' && (a.mode === 'off' ? len(a.home[0] - px, a.home[2] - pz) : len(a.x - px, a.z - pz)) > a.far[0] + 1) continue; // far too small to see: it waits where it is
      a.px = a.x; a.py = a.y; a.pz = a.z; a.was = a.wing;
      if (a.kind === 'dragonfly') { if (first && df <= a.seed) a.mode = 'off'; this.dragonfly(a, dt, px, py, pz, df > a.seed); } else if (a.kind === 'butterfly') { if (first && bf <= a.seed) a.mode = 'off'; this.butterfly(a, dt, px, py, pz, bf > a.seed); } else this.hunter(a, dt, px, pz, (a as any).go);
      a.vis = a.mode === 'off' ? 0 : smooth(a.far[0], a.far[1], len(a.x - px, a.y - py - 1.6, a.z - pz)); if (a.vis <= 0) { a.px = a.x; a.py = a.y; a.pz = a.z; }
    }
    this.stream(dt, px, py, pz, first); if (first || ++this.slow % 4 === 0) this.trunks(px, py, pz); /* they creep a tenth of a millimetre per frame */ this.gnats.length = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = this.cells.get((Math.floor(px / CELL) + i) * 1048583 + Math.floor(pz / CELL) + j)?.gnats; if (q) { const k = smooth(16, 9, len(q.x - px, q.z - pz)) * bf; if (k > 0) this.gnats.push({ ...q, k }); } }
    // Ants walk slower in rain, and make room slowly around feet that stand still.
    for (const t of this.trails) if (t) { t.was = t.go; t.go += dt * [0.042, 0.062, 0.05][t.kind] * (1 - 0.7 * sat(rain * 1.3)); } const f = this.foot, still = v < 0.7 && len(f[0] - px, f[2] - pz) < 0.4; if (!still) f[3] = Math.max(0, f[3] - dt * 0.6); if (f[3] <= 0 || jump) { f[0] = px; f[1] = py; f[2] = pz; f[3] = 0; } if (still) f[3] = Math.min(0.24, f[3] + dt * 0.12);
  }
}
/** Tip of a dead stem: it leans a little. Same bend as the drawn one. */
export const stemTop = (s: { x: number; y: number; z: number; h: number; lean: number }): V3 => [s.x + Math.cos(s.lean) * s.h * 0.16, s.y + s.h, s.z + Math.sin(s.lean) * s.h * 0.16];
