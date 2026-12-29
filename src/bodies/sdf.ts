import { clamp, lerp, rng, sat, smooth } from '../sim/rng';

const F32 = new Float32Array(1), I32 = new Int32Array(F32.buffer);
/** Number -> half float bits. */
const f16 = (v: number) => { F32[0] = v; const x = I32[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = x & 0x7fffff; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | (m >> 13); };

/** Animal bodies: muscle shapes around a skeleton, melted together and turned into a skinned mesh. */
export type V3 = [number, number, number];
export const v = (x: number, y: number, z: number): V3 => [x, y, z];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mixV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export type RGB = V3;

/** Surface kinds understood by the animal shader. */
export const M = { fur: 0, skin: 1, horn: 2, eye: 3, mouth: 4, scale: 5, wet: 6, feather: 7 } as const;
export interface Joint { name: string; parent: number; pos: V3; /** Wing parts of a bird. */ wing?: Wing }
/** Where a wing part sits when the wing is open. seg: 0 upper arm, 1 forearm, 2 hand, 3 skin between shoulder, elbow and wrist, 4 the arm bone itself, 5 bending outer half of a feather. d, n = its direction and upper side in the rest pose. */
export interface Wing { seg: number; t: number; phi: number; back: number; lay: number; d: V3; n: V3; u?: number }
/** One cross-section of a loft: centre p, half width w, height above (t) and below (b) the centre; n 2 = ellipse, 3 = boxier. */
export interface Sec { bone: string; p: [number, number]; w: number; t: number; b: number; n?: number }
interface Loft { q?: Float64Array; a: number; s: number; cap0: number; cap1: number; u: number[]; bone: number[]; /** centre, width, top, bottom, exponent and their slopes */ y: number[][]; m: number[][] }
/** Flat paddle: outline (x along the span, y across) in the frame o + x * X + y * Y, half thickness from edge to middle, bow of the surface along the span. */
interface Slab { o: V3; X: V3; Y: V3; N: V3; pts: number[]; edge: number; mid: number; rim: number; bow: number; bones: [number, number][] }
interface Prim { slab?: Slab; loft?: Loft; type: 0 | 1 | 2 | 3; bone: number; a: V3; b: V3; ra: number; rb: number; r: V3; m: number[] | null; k: number; mat: number; col: RGB | null; fur: number; c: V3; R: number; cut: boolean; flat: number }
interface Extra { /** Own bone weights, up to three. */ bw?: [number, number][]; /** Takes the bone weights of the skin nearest to this point. */ at?: V3; pos: V3; n: V3; col: RGB; mat: number; bone: number; fur: number; ao: number; d?: V3; ext?: number[]; /** Up to three more bones and their shares. */ more?: [number, number][] }
/** Hair or feather growing out of the skin. Width below 0 = feather. */
export interface Root { pos: V3; n: V3; d: V3; len: number; w: number; col: RGB; bones: number[]; wts: number[]; lift: number; curl: number; ext: number[] }
/** A point of the furred skin: place, normal, lay of the hair, main bone. */
export interface Spot { p: V3; n: V3; d: V3; bone: string }
export interface Hair { /** Strands on the whole body at full detail. */ n: number; w: number; lift: number; curl?: number; /** How much thinner short hair is, 0..1. */ fine?: number; /** Size of the locks in metres and how strongly their tips draw together. */ clump?: [number, number]; /** Thin hair on bare skin too (buffalo). */ hide?: boolean }
export interface Opt { k?: number; mat?: number; col?: RGB; fur?: number; flat?: number; cut?: boolean }

export class Body {
  joints: Joint[] = []; prims: Prim[] = []; ex: Extra[] = []; exI: number[] = [];
  /** Colour of the coat at a rest-pose point. */
  paint: (p: V3, n: V3, bone: string) => RGB = () => [0.4, 0.3, 0.2];
  /** Fur length factor at a rest-pose point. */
  coat: (p: V3, n: V3, bone: string) => number = () => 1;
  /** Lay of the coat at a rest-pose point; null = from the skeleton. */
  comb: (p: V3, n: V3, bone: string) => V3 | null = () => null;
  /** Pattern kind 0..1, pattern strength, breathing 0..1, detail scale. */
  mark: (p: V3, n: V3, bone: string) => [number, number, number, number] = () => [1, 1, 0, this.defMat === M.wet ? 0.1 : 1];
  /** Another surface kind at a rest-pose point (bare skin in the feathers); null = that of the shape. */
  kind: ((p: V3) => number | null) | null = null;
  /** Strands: density factor at a point (0 = bald). */
  thick: (p: V3, n: V3, bone: string) => number = () => 1;
  /** True while paint is asked for one hair, not for the skin under it. */ perHair = false;
  /** Raggedness of the edge of ink strokes in the strands, in metres. */ inkFuzz = 0.001;
  /** Radius of the spiky locks that wet hair sticks together in (pattern 16); 0 = none. */ locks = 0;
  /** Width factor of the strands. */ slim: (p: V3, n: V3, bone: string) => number = () => 1;
  /** Surface kind at a point (null = that of the nearest shape). Bare skin set here can grow hair too. */ surf: ((p: V3, n: V3, bone: string) => number | null) | null = null;
  /** Colour of the strands where it differs from the skin below. */ tint: ((p: V3, n: V3, bone: string) => RGB) | null = null;
  /** Reach of the baked occlusion: below 1 for small bodies with fine creases (also much faster). */ aoK = 1;
  /** Lift factor of the strands: above 1 = they stand off the skin. */ raise: (p: V3, n: V3, bone: string) => number = () => 1;
  hair: Hair | null = null; /** Feather length at a point, 0 = none; the coat is then feathers. */ plume: ((p: V3, n: V3, bone: string) => number) | null = null; roots: Root[] = []; /** Width of a feather in lengths; distance between feathers. */ plumeW = 0.62; plumeGap = 1; /** Untidy plumage 0..1: uneven size, lay and lift, with down between the feathers. */ ruffle = 0;
  /** Ink strokes: tapered capsules [ax, ay, az, bx, by, bz, ra, rb] in the rest pose that colour the coat (pattern 12). Radii below 0 = warm filling. */
  inks: number[] = []; /** Places ink strokes; gets a function that returns random points of the furred skin. */ stencil: ((some: () => Spot) => void) | null = null; inkCol: RGB = [0.014, 0.011, 0.009]; private inkMap: Uint32Array | null = null; private inkHead = new Float32Array(4); private inkList: number[] = [];
  /** Round the eye, in eye radii: no strands below, then growing to full length. */ bare: V3 = [1.28, 1.1, 2.4];
  /** Share of the jaw (0 = head, 1 = jaw) at a point of the face, null = leave the weights alone. Keeps the muzzle still while the mouth opens. */ hinge: ((p: V3) => number | null) | null = null;
  /** Default surface kind for new shapes. */ defMat: number = M.fur;
  /** Body the size of a hand: search margins in proportion. */ small = false;
  furLen = 0.012; voxel = 0.016; fine: { axis: 0 | 1 | 2; from: number; to: number; k: number }[] = [];
  eyes: { bone: number; pos: V3; r: number; dir: V3; iris: RGB; slit: number; lid: number }[] = [];
  /** Skins that touch this one without melting into it: a lower jaw, so that the mouth can really open. They share the skeleton. */ parts: Body[] = [];
  /** Small body: search margins in proportion to its size, builds much faster. */ snug = false;
  part(): Body { const p = new Body(); p.snug = this.snug; p.joints = this.joints; p.meta = this.meta; p.defMat = this.defMat; p.furLen = this.furLen; p.voxel = this.voxel; p.fine = this.fine; p.small = this.small; this.parts.push(p); return p; }
  private join(m: BodyMesh, scale: number): BodyMesh { for (const p of this.parts) { p.fine = this.fine; const q = p.mesh(scale), n = m.data.length / BV, cat = <T extends Float32Array | Uint8Array | Uint32Array>(a: T, b: T): T => { const o = new (a.constructor as any)(a.length + b.length); o.set(a); o.set(b, a.length); return o; }; m = { ...m, data: cat(m.data, q.data), bones: cat(m.bones, q.bones), weights: cat(m.weights, q.weights), index: cat(m.index, q.index.map((i) => i + n)) }; } return m; }
  /** Named measurements for the animation code. */
  meta: Record<string, number> = {};
  id(n: string) { const i = this.joints.findIndex((j) => j.name === n); if (i < 0) throw new Error('no joint ' + n); return i; }
  j(name: string, parent: string | null, pos: V3) { this.joints.push({ name, parent: parent === null ? -1 : this.id(parent), pos }); return pos; }
  at(n: string): V3 { return this.joints[this.id(n)].pos; }
  /** Tapered capsule from a to b. */
  cone(bone: string, a: V3, b: V3, ra: number, rb: number, o: Opt = {}) { this.prims.push({ type: 0, bone: this.id(bone), a, b, ra, rb, r: [1, 1, 1], m: null, k: o.k ?? 0.03, mat: o.mat ?? this.defMat, col: o.col ?? null, fur: o.fur ?? 1, c: mixV(a, b, 0.5), R: Math.hypot(...sub(a, b)) / 2 + Math.max(ra, rb) * Math.max(1, o.flat ?? 1), cut: !!o.cut, flat: o.flat ?? 1 }); }
  /** Ellipsoid with half-sizes r, optionally pitched (about x), yawed (y) and rolled (z). */
  ell(bone: string, c: V3, r: V3, rot: V3 = [0, 0, 0], o: Opt = {}) {
    const [a, b, g] = rot, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    const m = a || b || g ? [cb * cg + sb * sa * sg, ca * sg, -sb * cg + cb * sa * sg, -cb * sg + sb * sa * cg, ca * cg, sb * sg + cb * sa * cg, sb * ca, -sa, cb * ca] : null;
    this.prims.push({ type: 1, bone: this.id(bone), a: c, b: c, ra: 0, rb: 0, r, m, k: o.k ?? 0.03, mat: o.mat ?? this.defMat, col: o.col ?? null, fur: o.fur ?? 1, c, R: Math.max(...r), cut: !!o.cut, flat: 1 });
  }
  /** Smooth body through cross-sections, ordered along the direction at angle a above +z (in the y-z plane). p = [y, z]. Weights run from section to section. */
  loft(a: number, secs: Sec[], cap0: number, cap1: number, o: Opt = {}) {
    const s = Math.sin(a), c = Math.cos(a), U = secs.map((q) => q.p[0] * s + q.p[1] * c), y = [secs.map((q) => q.p[0] * c - q.p[1] * s), secs.map((q) => q.w), secs.map((q) => q.t), secs.map((q) => q.b), secs.map((q) => q.n ?? 2.2)], N = U.length;
    const m = y.map((v) => v.map((_, i) => { if (N < 2) return 0; const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1), d = (v[i1] - v[i0]) / (U[i1] - U[i0]); if (i === 0 || i === N - 1) return d; const l = (v[i] - v[i - 1]) / (U[i] - U[i - 1]), r = (v[i + 1] - v[i]) / (U[i + 1] - U[i]); return l * r <= 0 ? 0 : Math.sign(d) * Math.min(Math.abs(d), 3 * Math.abs(l), 3 * Math.abs(r)); }));
    const mid = (N / 2) | 0, C: V3 = [0, (secs[0].p[0] + secs[N - 1].p[0]) / 2, (secs[0].p[1] + secs[N - 1].p[1]) / 2]; let R = 0; for (const q of secs) R = Math.max(R, Math.hypot(q.p[0] - C[1], q.p[1] - C[2]) + Math.max(q.w, q.t, q.b)); R += Math.max(cap0, cap1);
    this.prims.push({ type: 2, loft: { a: c, s, cap0, cap1, u: U, bone: secs.map((q) => this.id(q.bone)), y, m }, bone: this.id(secs[mid].bone), a: [0, C[1], C[2]], b: C, ra: 0, rb: 0, r: [Math.max(...secs.map((q) => q.w)), R, R], m: null, k: o.k ?? 0.03, mat: o.mat ?? this.defMat, col: o.col ?? null, fur: o.fur ?? 1, c: C, R, cut: !!o.cut, flat: 1 });
  }
  /** Flipper, fluke or web: a closed outline with thin edges that melts into the body. bones = [bone, place along the span]. */
  slab(bones: [string, number][], fr: { o: V3; X: V3; Y: V3 }, outline: [number, number][], edge: number, mid: number, rim: number, o: Opt & { bow?: number } = {}) {
    const n = outline.length, pts: number[] = [], cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const q = [-1, 0, 1, 2].map((j) => outline[(i + j + n) % n]); pts.push(cr(q[0][0], q[1][0], q[2][0], q[3][0], k / 3), cr(q[0][1], q[1][1], q[2][1], q[3][1], k / 3)); }
    const X = norm(fr.X), N = norm(cross(X, fr.Y)), Y = cross(N, X); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
    const c = add(add(fr.o, X, (x0 + x1) / 2), Y, (y0 + y1) / 2), R = Math.hypot(x1 - x0, y1 - y0) / 2 + mid + Math.abs(o.bow ?? 0) * x1 * x1;
    this.prims.push({ type: 3, slab: { o: fr.o, X, Y, N, pts, edge, mid, rim, bow: o.bow ?? 0, bones: bones.map(([b, t]) => [this.id(b), t]) }, bone: this.id(bones[0][0]), a: c, b: c, ra: 0, rb: 0, r: [R, R, R], m: null, k: o.k ?? 0.03, mat: o.mat ?? this.defMat, col: o.col ?? null, fur: o.fur ?? 1, c, R, cut: !!o.cut, flat: 1 });
  }
  private static slabbed(p: Prim, x: number, y: number, z: number): number {
    const far = Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]) - p.R; if (far > p.R * 0.4) return far; /* outline only where it matters */ const S = p.slab!, dx = x - S.o[0], dy = y - S.o[1], dz = z - S.o[2], u = dx * S.X[0] + dy * S.X[1] + dz * S.X[2], v = dx * S.Y[0] + dy * S.Y[1] + dz * S.Y[2], w = Math.abs(dx * S.N[0] + dy * S.N[1] + dz * S.N[2] - S.bow * u * u), P = S.pts; let d = 1e9, inside = false;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) { const ax = P[j], ay = P[j + 1], bx = P[i] - ax, by = P[i + 1] - ay, t = clamp(((u - ax) * bx + (v - ay) * by) / (bx * bx + by * by || 1), 0, 1), ex = u - ax - bx * t, ey = v - ay - by * t; d = Math.min(d, ex * ex + ey * ey); if (ay > v !== P[i + 1] > v && u < (bx * (v - ay)) / (by || 1e-12) + ax) inside = !inside; }
    d = inside ? -Math.sqrt(d) : Math.sqrt(d); /* round rim of radius edge, thicker towards the middle */ const a = d + S.edge, e = w - (S.mid - S.edge) * smooth(0, S.rim, -d); return a > 0 ? Math.hypot(a, Math.max(0, e)) - S.edge : Math.max(a, e) - S.edge;
  }
  private static seg(L: Loft, u: number): [number, number] { const U = L.u, N = U.length; let i = 0; while (i < N - 2 && u > U[i + 1]) i++; return [i, clamp((u - U[i]) / (U[i + 1] - U[i]), 0, 1)]; }
  private static lofted(p: Prim, x: number, y: number, z: number): number {
    const L = p.loft!; x -= p.a[0]; const u = y * L.s + z * L.a, v = y * L.a - z * L.s, U = L.u, N = U.length; let i = 0; while (i < N - 2 && u > U[i + 1]) i++;
    // The curves of every section as cubics, worked out once.
    const Q = (L.q ??= Float64Array.from(U.slice(1).flatMap((_, j) => { const h = U[j + 1] - U[j]; return L.y.flatMap((c, k) => { const a = c[j], b = c[j + 1], m = L.m[k][j] * h, n = L.m[k][j + 1] * h; return [a, m, 3 * (b - a) - 2 * m - n, 2 * (a - b) + m + n]; }); }))), h = U[i + 1] - U[i], t = clamp((u - U[i]) / h, 0, 1), o = i * 20, at = (k: number) => Q[k] + t * (Q[k + 1] + t * (Q[k + 2] + t * Q[k + 3])), sl = (k: number) => (Q[k + 1] + t * (2 * Q[k + 2] + 3 * t * Q[k + 3])) / h;
    const mid = at(o), up = v > mid, hk = o + (up ? 8 : 12), W = Math.max(1e-4, at(o + 4)), H = Math.max(1e-4, at(hk)), n = at(o + 16), dv = v - mid, cap = u < U[0] ? L.cap0 : L.cap1, eu = u < U[0] ? U[0] - u : Math.max(0, u - U[N - 1]);
    const a = Math.abs(x) / W, b = Math.abs(dv) / H, e = eu / cap, pa = Math.pow(a, n - 1), pb = Math.pow(b, n - 1), pe = eu > 0 ? Math.pow(e, n - 1) : 0, S = pa * a + pb * b + pe * e, k0 = Math.pow(S, 1 / n); if (k0 < 0.12) return -Math.min(W, H) * 0.88;
    const q = (k0 / S), ga = (q * pa) / W, gb = (q * pb) / H, gu = eu > 0 ? (q * pe) / cap : -ga * a * sl(o + 4) - gb * b * sl(hk) - gb * Math.sign(dv) * sl(o); return (k0 - 1) / Math.max(1e-6, Math.hypot(ga, gb, gu));
  }
  /** One long hair or tuft hair in the rest pose. */
  strand(bone: string, pos: V3, dir: V3, len: number, w: number, col: RGB, lift = 0.5, curl = 0) { let d = norm(dir), n: V3 = norm([d[1] * 0.3, 1, 0.2]); if (!/^(ear|tail)/.test(bone)) for (let i = 0; i < 4; i++) { const e = 0.002, g = (a: V3) => this.dist(add(pos, a, e)) - this.dist(add(pos, a, -e)); n = norm([g([1, 0, 0]), g([0, 1, 0]), g([0, 0, 1])]); pos = add(pos, n, -this.dist(pos) * 0.9); } const down = dot(d, n); if (down < 0.05 && !/^(ear|tail)/.test(bone)) d = norm(add(d, n, 0.05 - down)); this.roots.push({ pos, n, d, len, w, col, bones: [this.id(bone)], wts: [255], lift, curl, ext: [0, 0] }); }
  ink(a: V3, b: V3, ra: number, rb = ra, warm = false) { this.inks.push(...a, ...b, warm ? -ra : ra, warm ? -rb : rb); }
  /** Nearest point on the skin. */
  onSkin(p: V3): V3 { for (let i = 0; i < 8; i++) { const e = 0.001, g = (a: V3) => this.dist(add(p, a, e)) - this.dist(add(p, a, -e)), d = this.dist(p); if (Math.abs(d) < 2e-4) break; p = add(p, norm([g([1, 0, 0]), g([0, 1, 0]), g([0, 0, 1])]), -d * 0.8); } return p; }
  /** Sorts the strokes into a grid for the shader: 8 words head (origin, 1 / cell, cells in x y z), a word per cell (first stroke, count << 24), 4 words per stroke (half floats). */
  private packInks() {
    const I = this.inks, n = I.length / 8, g = 0.03 * clamp(this.meta.size ?? 1, 0.4, 1.4), lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9], pad = 0.006, box = (i: number, a: number, s: number) => (s < 0 ? Math.min : Math.max)(I[i * 8 + a] + s * (Math.abs(I[i * 8 + 6]) + pad), I[i * 8 + 3 + a] + s * (Math.abs(I[i * 8 + 7]) + pad));
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], box(i, a, -1)); hi[a] = Math.max(hi[a], box(i, a, 1)); } const N = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / g) + 1), cells: number[][] = Array.from({ length: N[0] * N[1] * N[2] }, () => []); let total = 0;
    for (let i = 0; i < n; i++) { const q = [0, 1, 2].map((a) => [Math.floor((box(i, a, -1) - lo[a]) / g), Math.floor((box(i, a, 1) - lo[a]) / g)]), A: V3 = [I[i * 8], I[i * 8 + 1], I[i * 8 + 2]], D = sub([I[i * 8 + 3], I[i * 8 + 4], I[i * 8 + 5]], A), l2 = dot(D, D), r = Math.max(Math.abs(I[i * 8 + 6]), Math.abs(I[i * 8 + 7])) + pad + g * 0.87; for (let z = q[2][0]; z <= q[2][1]; z++) for (let y = q[1][0]; y <= q[1][1]; y++) for (let x = q[0][0]; x <= q[0][1]; x++) { const c: V3 = sub([lo[0] + (x + 0.5) * g, lo[1] + (y + 0.5) * g, lo[2] + (z + 0.5) * g], A), t = l2 > 0 ? clamp(dot(c, D) / l2, 0, 1) : 0, l = cells[(z * N[1] + y) * N[0] + x]; if (Math.hypot(...sub(c, [D[0] * t, D[1] * t, D[2] * t])) < r && l.length < 255) { l.push(i); total++; } } }
    const o = (this.inkMap = new Uint32Array(8 + cells.length + total * 4)), f = new Float32Array(o.buffer); f.set([...lo, 1 / g]); this.inkHead = f.slice(0, 4); this.inkList = cells.flat(); o.set(N, 4); let s = 0; cells.forEach((l, c) => { o[8 + c] = s | (l.length << 24); for (const i of l) { const k = 8 + cells.length + s++ * 4; for (let w = 0; w < 4; w++) o[k + w] = (f16(I[i * 8 + w * 2]) | (f16(I[i * 8 + w * 2 + 1]) << 16)) >>> 0; } });
  }
  /** Depth inside the nearest dark and warm stroke in metres (below 0 = outside). The shader does the same. */
  private inkAt(p: V3): [number, number] {
    const o = this.inkMap!, f = this.inkHead, W = (a: number, b: number) => Math.sin(a * 210 + Math.sin(b * 130) * 1.5) * 0.0016, wx = p[0] + W(p[1], p[2]), wy = p[1] + W(p[2], p[0]), wz = p[2] + W(p[0], p[1]), cx = Math.floor((p[0] - f[0]) * f[3]), cy = Math.floor((p[1] - f[1]) * f[3]), cz = Math.floor((p[2] - f[2]) * f[3]); if (cx < 0 || cy < 0 || cz < 0 || cx >= o[4] || cy >= o[5] || cz >= o[6]) return [-9, -9];
    const e = o[8 + (cz * o[5] + cy) * o[4] + cx], n = e >>> 24, s = e & 0xffffff, F = this.inkList, I = this.inks; let d = -9, m = -9;
    for (let i = s; i < s + n; i++) { const k = F[i] * 8, ax = I[k], ay = I[k + 1], az = I[k + 2], dx = I[k + 3] - ax, dy = I[k + 4] - ay, dz = I[k + 5] - az, qx = wx - ax, qy = wy - ay, qz = wz - az, t = clamp((qx * dx + qy * dy + qz * dz) / Math.max(dx * dx + dy * dy + dz * dz, 1e-9), 0, 1), v = Math.abs(lerp(I[k + 6], I[k + 7], t)) - Math.hypot(qx - dx * t, qy - dy * t, qz - dz * t); if (I[k + 6] < 0) m = Math.max(m, v); else d = Math.max(d, v); }
    return [d, m];
  }
  /** Runs f for the right (+x) and left side; names get R / L. */
  both(f: (s: 1 | -1, S: 'R' | 'L') => void) { f(1, 'R'); f(-1, 'L'); }

  private static one(p: Prim, x: number, y: number, z: number): number {
    if (p.type === 2) return Body.lofted(p, x, y, z); if (p.type === 3) return Body.slabbed(p, x, y, z);
    let dx = x - p.a[0], dy = y - p.a[1], dz = z - p.a[2];
    if (p.type === 1) {
      if (p.m) { const m = p.m, X = m[0] * dx + m[1] * dy + m[2] * dz, Y = m[3] * dx + m[4] * dy + m[5] * dz, Z = m[6] * dx + m[7] * dy + m[8] * dz; dx = X; dy = Y; dz = Z; }
      const [rx, ry, rz] = p.r, a = dx / rx, b = dy / ry, c = dz / rz, k0 = Math.sqrt(a * a + b * b + c * c), a1 = a / rx, b1 = b / ry, c1 = c / rz, k1 = Math.sqrt(a1 * a1 + b1 * b1 + c1 * c1);
      return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
    }
    const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2], l2 = bx * bx + by * by + bz * bz, t = l2 > 0 ? clamp((dx * bx + dy * by + dz * bz) / l2, 0, 1) : 0;
    dx = (dx - bx * t) / p.flat; dy -= by * t; dz -= bz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.ra + (p.rb - p.ra) * t);
  }
  /** Safety margin around a shape; tighter on small bodies with many small parts (aoK below 1). */
  private get pad() { return this.aoK < 1 ? 0.012 * clamp(this.meta.size ?? 1, 0.1, 1) : 0.012; }
  private eval(list: Prim[], x: number, y: number, z: number): number {
    let d = 1e3; const skip = this.aoK < 1;
    for (const p of list) {
      const k = p.k; if (skip) { const q = (p.cut ? k - d : d + k) + p.R, a = x - p.c[0], b = y - p.c[1], c = z - p.c[2]; if (q < 0 || a * a + b * b + c * c > q * q) continue; } // too far away to change the result
      const e = Body.one(p, x, y, z);
      if (p.cut) { const h = Math.max(k - Math.abs(-e - d), 0) / k; d = Math.max(d, -e) + h * h * k * 0.25; }
      else { const h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
    }
    return d;
  }
  dist(p: V3) { return this.eval(this.prims, p[0], p[1], p[2]); }

  /** First point on the skin going from p along d. */
  hit(p: V3, d: V3, max = 2): V3 { let t = 0; for (let i = 0; i < 60 && t < max; i++) { const e = this.dist(add(p, d, t)); if (e < 0.0006) break; t += Math.max(e * 0.8, 0.0006); } return add(p, d, t); }
  // ---- parts that are added as ready triangles ----
  vert(pos: V3, n: V3, col: RGB, mat: number, bone: number, fur = 0, ao = 1, d?: V3, ext?: number[]) { this.ex.push({ pos, n, col, mat, bone, fur, ao, d, ext }); return this.ex.length - 1; }
  tube(bone: string | string[], pts: V3[], rad: number[], col: RGB | ((t: number) => RGB), mat: number = M.horn, sides = 8, flat = 1) {
    const s0 = this.ex.length, bs = Array.isArray(bone) ? bone.map((b) => this.id(b)) : [this.id(bone)];
    let ref: V3 = [1, 0, 0.01];
    pts.forEach((p, k) => {
      const d = norm(sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)])); if (Math.abs(dot(d, ref)) > 0.95) ref = [0, 1, 0.01];
      const a = norm(cross(d, ref)), b = cross(d, a), t = k / (pts.length - 1), c = typeof col === 'function' ? col(t) : col;
      for (let i = 0; i < sides; i++) { const th = (i / sides) * 6.28318, n = add([a[0] * Math.cos(th), a[1] * Math.cos(th), a[2] * Math.cos(th)], b, Math.sin(th) * flat); this.vert(add(p, n, rad[k]), norm(n), c, mat, bs[Math.min(bs.length - 1, Math.round(t * (bs.length - 1)))], 0, 1); }
    });
    for (let k = 0; k < pts.length - 1; k++) for (let i = 0; i < sides; i++) { const a = s0 + k * sides + i, b = s0 + k * sides + ((i + 1) % sides); this.exI.push(a, a + sides, b, b, a + sides, b + sides); }
  }
  /** One flat feather or fin: a pointed strip, visible from both sides. */
  blade(bone: string, root: V3, dir: V3, side: V3, len: number, w: number, col: (t: number, s: number) => RGB, curve = 0, segs = 4, mat: number = M.feather, taper = 0.75) {
    const b = this.id(bone), d = norm(dir), sd = norm(sub(side, [d[0] * dot(side, d), d[1] * dot(side, d), d[2] * dot(side, d)])), n = norm(cross(sd, d)), s0 = this.ex.length;
    for (let k = 0; k <= segs; k++) { const t = k / segs, wd = w * (t < taper ? lerp(0.62, 1, Math.min(1, t * 3)) : Math.sqrt(Math.max(0, 1 - ((t - taper) / (1 - taper)) ** 2))); for (const s of [-1, 0, 1]) this.vert(add(add(add(root, d, len * t), sd, s * wd * 0.5), n, curve * len * t * t + (s ? 0 : w * 0.07)), norm(add(n, sd, s * 0.35)), col(t, s), mat, b, 0, lerp(0.75, 1, t), d, [t, s, w / len, 1]); }
    for (let k = 0; k < segs; k++) for (const o of [0, 1]) { const a = s0 + k * 3 + o; this.exI.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  /** Cupped ear: base point, axis to the tip, direction it opens to; half width w. round 1 = disc, 0 = pointed. Furred outside, short hair or skin inside. */
  ear(bone: string, base: V3, axis: V3, face: V3, len: number, w: number, out: RGB, inn: RGB, round = 0.6, cup = 0.45, tip?: RGB, o: { fur?: number; bend?: number; mat?: number; spot?: RGB; /** Length of the hair inside. */ inside?: number; edge?: RGB; /** Colour deep in the cup. */ hollow?: RGB } = {}) {
    const b = this.id(bone), a = norm(axis), f0 = sub(face, [a[0] * dot(face, a), a[1] * dot(face, a), a[2] * dot(face, a)]), f = norm(f0), s = cross(a, f), T = 16, U = 14, fl = o.fur ?? 0.004, bend = o.bend ?? 0.12, om = o.mat ?? M.fur;
    for (const side of [1, -1]) {
      const s0 = this.ex.length, P: V3[] = [];
      for (let k = 0; k <= T; k++) for (let i = 0; i <= U; i++) {
        const t = k / T, u = (i / U) * 2 - 1, au = Math.abs(u), pr = lerp(Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * 0.97 + 0.03), 0.62)), 0.75), Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.45) / 0.55), 2))) * (0.72 + 0.28 * Math.min(1, t * 2.2)), round);
        const thick = side < 0 ? w * 0.16 * (1 - t * 0.8) * Math.sqrt(Math.max(0, 1 - au * au)) : 0; P.push(add(add(add(base, a, len * t), s, u * w * pr), f, (u * u - 0.55) * w * cup * (1 - t * 0.35) - thick - t * t * len * bend));
      }
      const at = (k: number, i: number) => P[clamp(k, 0, T) * (U + 1) + clamp(i, 0, U)];
      for (let k = 0; k <= T; k++) for (let i = 0; i <= U; i++) {
        const t = k / T, au = Math.abs((i / U) * 2 - 1); let n = norm(cross(sub(at(k + 1, i), at(k - 1, i)), sub(at(k, i + 1), at(k, i - 1)))); if (dot(n, f) * side < 0) n = [-n[0], -n[1], -n[2]]; if (side > 0 && o.inside) n = norm(add(add(f, n, 0.5), [0, 1, 0], 0.5)); /* light falls through the thin ear */
        const edge = Math.max(smooth(0.72, 0.98, au), smooth(0.86, 0.99, t)); let c = side > 0 ? mixV(inn, o.edge ?? out, edge) : out; if (tip) c = mixV(c, tip, smooth(0.66, 0.84, t)); if (side > 0 && o.hollow) c = mixV(c, o.hollow, smooth(0.85, 0.3, t) * smooth(0.95, 0.45, au)); if (side < 0 && o.spot) c = mixV(c, o.spot, smooth(0.5, 0.36, Math.hypot(au, (t - 0.55) * 2)));
        this.vert(at(k, i), n, c, side > 0 && edge < 0.3 && !o.inside ? M.skin : om, b, side > 0 && o.inside && edge < 0.3 ? o.inside * (0.35 + 0.65 * au) * (1 - 0.6 * t) : fl * (side > 0 ? 0.8 : 1) * (om === M.fur ? 1 : 0), side > 0 ? lerp(o.inside ? 1 : 0.3, 0.95, Math.max(t, au)) : 0.95, a, [-1, 0, 0, 1]);
      }
      for (let k = 0; k < T; k++) for (let i = 0; i < U; i++) { const q = s0 + k * (U + 1) + i; this.exI.push(q, q + 1, q + U + 1, q + 1, q + U + 2, q + U + 1); }
    }
  }
  /** Eyeball at skin depth between two almond-shaped lids; the upper one moves. open = how far the lids stand open (radians up, down); iris = its share of the ball; tilt turns the slit of the eye. */
  eye(S: 'R' | 'L', dir: V3, r: number, iris: RGB, slit: number, lidCol: RGB, open: number | [number, number] = 0.5, irisR = 0.66, tilt = 0, rim: RGB = [0.02, 0.014, 0.012], wide = 1.2, round = 1.5, furred?: { col: (p: V3) => RGB; len: number; rim: number; /** Where the iris points, if not to the middle of the lids. */ gaze?: V3; /** Shows a bright window of sky on the wet ball. */ gloss?: boolean; /** Shape of the upper lid: 0.75 = arched, towards 0 = cuts straight across. */ arch?: number }) {
    const c = this.at('eye' + S), d = norm(dir), x0 = norm(cross([0, 1, 0], d)), y0 = cross(d, x0), sg = S === 'R' ? 1 : -1, ct = Math.cos(tilt * sg), st = Math.sin(tilt * sg), x = norm(add([x0[0] * ct, x0[1] * ct, x0[2] * ct], y0, st)), y = cross(d, x), eb = this.id('eye' + S), lb = this.id('lid' + S), hb = this.joints[eb].parent, [ou, ol] = Array.isArray(open) ? open : [open, open * 0.85];
    const N = 22, K = 14, s0 = this.ex.length;
    const g = furred?.gaze ? norm(furred.gaze) : d, gx = furred?.gaze ? norm(cross(y, g)) : x, gy = furred?.gaze ? cross(g, gx) : y;
    for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const ph = (k / K) * 1.95, th = (i / N) * 6.28318, n = add(add([g[0] * Math.cos(ph), g[1] * Math.cos(ph), g[2] * Math.cos(ph)], gx, Math.sin(ph) * Math.cos(th)), gy, Math.sin(ph) * Math.sin(th)); this.vert(add(c, n, r), n, iris, M.eye + slit * 0.4, eb, ph, irisR + (furred?.gloss ? 2 : 0), g); }
    for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = s0 + k * (N + 1) + i; this.exI.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    const lid = (sign: number, bone: number, om: number) => {
      const s1 = this.ex.length, P = 18, ROWS: [number, number, number][] = furred ? [[0, 1.0, 1], [0, 1.05, 1], [furred.rim, 1.08, 1], [furred.rim + 0.02, 1.08, 0], [furred.rim + 0.16, 1.1, 0], [0.55, 1.08, 0], [0.85, 1.0, 0], [1.2, 0.9, 0]] : [[0, 1.0, 1], [0.0, 1.05, 1], [0.08, 1.08, 0.4], [0.24, 1.09, 0], [0.5, 1.06, 0], [0.85, 0.98, 0], [1.2, 0.86, 0], [1.6, 0.8, 0]];
      for (const [da, R, rk] of ROWS) for (let i = 0; i <= P; i++) { const b = lerp(-round, round, i / P), m = Math.abs(b) < wide ? Math.pow(Math.max(0, Math.cos((b / wide) * 1.5708)), sign > 0 ? (furred?.arch ?? 0.75) : 0.75) : 0, e = (om * m - (Math.abs(b) >= wide ? 0.02 : 0) + da) * sign, n = norm(add(add([x[0] * Math.sin(b), x[1] * Math.sin(b), x[2] * Math.sin(b)], d, Math.cos(b) * Math.cos(e)), y, Math.cos(b) * Math.sin(e))); const rq = furred ? rk : rk * sat(m * 6); if (furred && !rk) { const p = add(c, n, r * R); this.vert(p, n, furred.col(p), M.fur, bone, furred.len * smooth(0.1, 0.5, da), 0.95, [y[0] * sign, y[1] * sign, y[2] * sign], [0, 1, 0, 1]); continue; } this.vert(add(c, n, r * R), norm(add(n, y, -sign * rq * 0.5)), mixV(lidCol, rim, rq), rk > 0.5 && rq > 0.5 ? M.wet : M.skin, bone, 0, 0.9, x, [0, 0, 0, 0.35]); }
      for (let k = 0; k < ROWS.length - 1; k++) for (let i = 0; i < P; i++) { const a = s1 + k * (P + 1) + i; this.exI.push(a, a + 1, a + P + 1, a + 1, a + P + 2, a + P + 1); }
    };
    lid(1, lb, ou); lid(-1, hb, ol);
    this.eyes.push({ bone: eb, pos: c, r, dir: d, iris, slit, lid: lb });
  }

  /** Surface nets on a grid that is finer where the body needs detail. */
  /** Adds ready triangles when the mesh is made: far levels ask for fewer (lod = grid coarseness). */ late: ((lod: number) => void) | null = null;
  /** Feathers that stand alone: where their triangles are, and their grid of points (N + 1 rows of W). */ fans: { at: number; n: number; s0: number; N: number; W: number; flip: boolean }[] = []; private thin = 0;
  /** The extra triangles with fewer of them per feather, for far levels in low power: a bird has several hundred feathers. */
  private extra() {
    if (!this.thin || !this.fans.length) return this.exI; const o: number[] = []; let p = 0;
    for (const f of this.fans) { for (; p < f.at; p++) o.push(this.exI[p]); p += f.n; const K = this.thin > 1 ? [0, 0.7, 1] : [0, 0.4, 0.8, 1], C = this.thin > 1 ? [0, f.W - 1] : [0, f.W >> 1, f.W - 1];
      for (let k = 0; k < K.length - 1; k++) for (let i = 0; i < C.length - 1; i++) { const r = f.s0 + Math.round(K[k] * f.N) * f.W, q = f.s0 + Math.round(K[k + 1] * f.N) * f.W, a = r + C[i], b = r + C[i + 1], c = q + C[i], d = q + C[i + 1]; if (f.flip) o.push(a, b, c, b, d, c); else o.push(a, c, b, b, c, d); } }
    for (; p < this.exI.length; p++) o.push(this.exI[p]); return o;
  }
  mesh(scale = 1, coat = scale <= 1, low = false): BodyMesh {
    this.late?.(scale); this.fine0 = coat; this.thin = low && !coat ? (scale > 3 ? 2 : 1) : 0;
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9], P = this.prims, h0 = this.voxel * scale, tiny = this.snug ? clamp(this.meta.size ?? 1, 0.1, 1) * 0.6 : this.defMat === M.wet || this.small ? 0.1 : 1; /* frogs: margins in proportion */
    for (const p of P) if (!p.cut) for (let i = 0; i < 3; i++) { const e = p.type === 2 ? (i === 0 ? p.r[0] : p.R) : p.type === 3 ? p.R : p.type === 1 ? Math.max(...p.r) : Math.max(p.ra, p.rb) * Math.max(1, i === 0 ? p.flat : 1); lo[i] = Math.min(lo[i], Math.min(p.a[i], p.b[i]) - e); hi[i] = Math.max(hi[i], Math.max(p.a[i], p.b[i]) + e); }
    const ax = [0, 1, 2].map((i) => { const g: number[] = []; for (let q = lo[i] - h0 * 2.5; q < hi[i] + h0 * 3; ) { g.push(q); let h = h0; for (const f of this.fine) if (f.axis === i) h = Math.min(h, h0 * lerp(f.k, 1, sat(Math.max(f.from - q, q - f.to, 0) / (h0 * 8)))); q += h; } return Float64Array.from(g); });
    const [X, Y, Z] = ax, nx = X.length, ny = Y.length, nz = Z.length, F = new Float32Array(nx * ny * nz), BL = 6, act: number[] = [], pad = this.pad;
    for (let bz = 0; bz < nz; bz += BL) for (let by = 0; by < ny; by += BL) for (let bx = 0; bx < nx; bx += BL) {
      const x1 = Math.min(nx - 1, bx + BL), y1 = Math.min(ny - 1, by + BL), z1 = Math.min(nz - 1, bz + BL), cx = (X[bx] + X[x1]) / 2, cy = (Y[by] + Y[y1]) / 2, cz = (Z[bz] + Z[z1]) / 2, r = Math.hypot(X[x1] - cx, Y[y1] - cy, Z[z1] - cz);
      const near = P.filter((p) => { const d = Math.sqrt((p.c[0] - cx) ** 2 + (p.c[1] - cy) ** 2 + (p.c[2] - cz) ** 2) - p.R; return d < r + p.k + pad * tiny; });
      let flat = 0;
      if (!near.some((p) => !p.cut)) flat = 1; else { const c = this.eval(near, cx, cy, cz); if (Math.abs(c) > r * 1.7 + (this.aoK < 1 ? pad * 0.6 : /* thin webs and rims: distances are only rough there */ (this.snug ? 0.16 : 0.03) * tiny)) flat = Math.sign(c); }
      if (!flat) act.push(bx, by, bz);
      for (let k = bz; k < Math.min(nz, bz + BL); k++) for (let j = by; j < Math.min(ny, by + BL); j++) for (let i = bx; i < Math.min(nx, bx + BL); i++) F[(k * ny + j) * nx + i] = flat || this.eval(near, X[i], Y[j], Z[k]);
    }
    const vid = new Map<number, number>(), pos: number[] = [], idx: number[] = [], sx = 1, sy = nx, sz = nx * ny;
    const cell = (i: number, j: number, k: number): number => {
      const c = k * sz + j * sy + i, got = vid.get(c); if (got !== undefined) return got;
      let n = 0, px = 0, py = 0, pz = 0;
      const e = (a: number, b: number, i0: number, j0: number, k0: number, d: number) => { const fa = F[a], fb = F[b]; if (fa < 0 === fb < 0) return; const t = fa / (fa - fb); n++; px += d === 0 ? lerp(X[i0], X[i0 + 1], t) : X[i0]; py += d === 1 ? lerp(Y[j0], Y[j0 + 1], t) : Y[j0]; pz += d === 2 ? lerp(Z[k0], Z[k0 + 1], t) : Z[k0]; };
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { e(c + a * sy + b * sz, c + 1 + a * sy + b * sz, i, j + a, k + b, 0); e(c + a * sx + b * sz, c + sy + a * sx + b * sz, i + a, j, k + b, 1); e(c + a * sx + b * sy, c + sz + a * sx + b * sy, i + a, j + b, k, 2); }
      const q = pos.length / 3; pos.push(px / n, py / n, pz / n); vid.set(c, q); return q;
    };
    for (let q = 0; q < act.length; q += 3) for (let k = Math.max(1, act[q + 2]); k < Math.min(nz - 1, act[q + 2] + BL); k++) for (let j = Math.max(1, act[q + 1]); j < Math.min(ny - 1, act[q + 1] + BL); j++) for (let i = Math.max(1, act[q]); i < Math.min(nx - 1, act[q] + BL); i++) {
      const c = k * sz + j * sy + i, f0 = F[c] < 0;
      const quad = (a: number, b: number, cc: number, d: number, fl: boolean) => { if (fl) idx.push(a, b, cc, a, cc, d); else idx.push(a, cc, b, a, d, cc); };
      if (F[c + sx] < 0 !== f0) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), f0);
      if (F[c + sy] < 0 !== f0) quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), f0);
      if (F[c + sz] < 0 !== f0) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), f0);
    }
    return this.join(this.skin(new Float32Array(pos), idx, h0), scale);
  }

  private fine0 = false;
  /** Plants strands (or feathers) on the skin and packs them for the GPU. */
  private grow(data: Float32Array, bones: Uint8Array, wts: Uint8Array, index: Uint32Array, pcol: (RGB | null)[], names: string[]): Uint32Array {
    this.perHair = true; const r = rng(77), out: Root[] = [], H = this.hair, P3 = (i: number, o: number): V3 => [data[i * BV + o], data[i * BV + o + 1], data[i * BV + o + 2]], bw = (l: [number, number][]) => { const m = new Map<number, number>(); for (const [i, k] of l) for (let c = 0; c < 4; c++) if (wts[i * 4 + c]) m.set(bones[i * 4 + c], (m.get(bones[i * 4 + c]) ?? 0) + wts[i * 4 + c] * k); const t = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), s = t.reduce((a, b) => a + b[1], 0) || 1; return { bones: t.map((q) => q[0]), wts: t.map((q) => Math.round((q[1] / s) * 255)) }; };
    if (this.stencil) { const cum: number[] = [], tri: number[] = []; let sum = 0; for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t], index[t + 1], index[t + 2]]; if (a >= pcol.length || data[a * BV + 10] !== M.fur) continue; const p = P3(a, 0); sum += Math.hypot(...cross(sub(P3(b, 0), p), sub(P3(c, 0), p))); cum.push(sum); tri.push(t); } const rs = rng(31); this.stencil(() => { const want = rs() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < want) lo = m + 1; else hi = m; } const t = tri[lo], u = rs(), v = rs() * (1 - u), i = index[t]; return { p: add(add(P3(i, 0), sub(P3(index[t + 1], 0), P3(i, 0)), u), sub(P3(index[t + 2], 0), P3(i, 0)), v), n: P3(i, 3), d: norm(P3(i, 12)), bone: names[bones[i * 4]] }; }); }
    if (this.inks.length) this.packInks();
    if (H && !this.plume) {
      const cum: number[] = [], tri: number[] = []; let sum = 0;
      for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t], index[t + 1], index[t + 2]]; if (![a, b, c].every((i) => data[i * BV + 10] === M.fur || ((this.surf || H.hide) && data[i * BV + 10] === M.skin))) continue; const l = data[a * BV + 9]; if (l < 0.0006) continue; const p = P3(a, 0), n = P3(a, 3), x = cross(sub(P3(b, 0), p), sub(P3(c, 0), p)), k = this.thick(p, n, names[bones[a * 4]]); if (k <= 0) continue; sum += Math.hypot(...x) * k; cum.push(sum); tri.push(t); }
      for (let q = 0; q < H.n && sum > 0; q++) {
        const want = r() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < want) lo = m + 1; else hi = m; } const t = tri[lo]; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const k = [1 - u - v, u, v], id = [index[t], index[t + 1], index[t + 2]], mx = (o: number): V3 => { let s: V3 = [0, 0, 0]; id.forEach((i, c) => (s = add(s, P3(i, o), k[c]))); return s; }, s1 = (o: number) => id.reduce((s, i, c) => s + data[i * BV + o] * k[c], 0);
        const p = mx(0), eyeD = Math.min(9, ...this.eyes.map((e) => Math.hypot(...sub(p, e.pos)) / e.r)); if (eyeD < this.bare[0]) continue; const n = norm(mx(3)), B = bw(id.map((i, c) => [i, k[c]])), bn = names[B.bones[0]], c: V3 = [...(id[0] >= pcol.length || pcol[id[0]] ? mx(6) : (this.tint ?? this.paint)(p, n, bn))], ao = s1(11), L = s1(9) * (0.72 + 0.5 * r()) * smooth(this.bare[1], this.bare[2], eyeD); if (this.inkMap) { const [dk, wm] = this.inkAt(add(p, norm(mx(12)), L * 0.35)), j = (r() - 0.5) * 2 * this.inkFuzz; if (dk > j) for (let a = 0; a < 3; a++) c[a] = this.inkCol[a]; else if (wm > j) { c[0] *= 0.87; c[1] *= 0.76; c[2] *= 0.68; } }
        let hd = norm(mx(12)); if (H.clump) { const [cs, ck] = H.clump, s = bn === 'head' ? cs * 0.55 : cs, i0 = p.map((q) => Math.floor(q / s)); let bd = 1e9, bc: V3 = p; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) { const g: V3 = [i0[0] + a, i0[1] + b, i0[2] + e], j = (k: number) => { const q = Math.sin(g[0] * 127.1 + g[1] * 311.7 + g[2] * 74.7 + k * 91.3) * 43758.5453; return q - Math.floor(q); }, o: V3 = [(g[0] + j(0)) * s, (g[1] + j(1)) * s, (g[2] + j(2)) * s], w = Math.hypot(...sub(o, p)); if (w < bd) { bd = w; bc = o; } } const t = sub(bc, p), h = dot(t, n), u: V3 = [t[0] - n[0] * h, t[1] - n[1] * h, t[2] - n[2] * h]; hd = norm(add(hd, u, (ck * (bn === 'head' ? 0.22 : 1)) / Math.max(L, s * 0.5))); }
        out.push({ pos: p, n, d: hd, len: L, w: H.w * this.slim(p, n, bn) * (0.75 + 0.5 * r()) * (H.fine ? Math.pow(Math.min(1, s1(9) / this.furLen), H.fine) : 1), col: [c[0] * lerp(0.55, 1, ao), c[1] * lerp(0.55, 1, ao), c[2] * lerp(0.55, 1, ao)], ...B, lift: H.lift * this.raise(p, n, bn), curl: (H.curl ?? 0) * (r() * 2 - 1), ext: [s1(15), this.inkMap ? 0 : s1(16), s1(17)] });
      }
    }
    if (this.plume) {
      const nv = pcol.length, order = Array.from({ length: nv }, (_, i) => i); for (let i = nv - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } const grid = new Map<string, number[]>(), G = 0.02;
      for (const i of order) { if (data[i * BV + 10] !== M.fur) continue; const p = P3(i, 0), n = P3(i, 3), bn = names[bones[i * 4]], eyeD = Math.min(9, ...this.eyes.map((e) => Math.hypot(...sub(p, e.pos)) / e.r)), L = this.plume(p, n, bn) * smooth(0.9, 2.6, eyeD); if (L <= 0.0008) continue; const d = P3(i, 12), sd = cross(n, d), W = L * this.plumeW, R = Math.ceil((L * 0.5) / G), g = p.map((q) => Math.floor(q / G)); let ok = true;
        for (let x = -R; x <= R && ok; x++) for (let y = -R; y <= R && ok; y++) for (let z = -R; z <= R && ok; z++) for (const o of grid.get((g[0] + x) + ',' + (g[1] + y) + ',' + (g[2] + z)) ?? []) { const e = sub(out[o].pos, p), a = dot(e, d) / (L * 0.4 * this.plumeGap), b = dot(e, sd) / (W * 0.56 * this.plumeGap); if (a * a + b * b < 1 && Math.hypot(...e) < L) { ok = false; break; } }
        if (!ok) continue; const key = g.join(','); grid.set(key, [...(grid.get(key) ?? []), out.length]); const c = this.paint(p, n, bn), ao = data[i * BV + 11]; out.push({ pos: p, n, d, len: L * (0.92 + 0.16 * r()), w: -W, col: [c[0] * lerp(0.6, 1, ao), c[1] * lerp(0.6, 1, ao), c[2] * lerp(0.6, 1, ao)], ...bw([[i, 1]]), lift: 0.1 + 0.05 * r(), curl: r() * 2 - 1, ext: [data[i * BV + 15], data[i * BV + 16], data[i * BV + 17]] });
        const u = this.ruffle, q = out[out.length - 1]; if (u) { const up = r(); q.d = norm(add(d, sd, (r() - 0.5) * 0.9 * u)); q.len *= 1 + u * 0.8 * (r() - 0.5); q.w *= 1 + u * 0.5 * (r() - 0.5); q.lift += u * (up > 0.9 ? 0.34 * r() : 0.08 * up); q.ext = [Math.min(1, q.ext[0] + (r() < 0.3 * u ? 0.6 : 0)), ...q.ext.slice(1)]; if (r() < 0.22 * u) out.push({ ...q, d: norm(add(d, sd, r() - 0.5)), len: q.len * 0.62, w: q.w * 0.5, lift: 0.3 + 0.25 * r(), col: q.col.map((v) => Math.min(1, v * 1.12 + 0.012)) as RGB, ext: [1, ...q.ext.slice(1)] }); }
      }
    }
    if (this.locks) { // every strand learns where the middle of its lock is: across (ext 0) and along the hair (ext 1), in lock radii
      const G = this.locks, lo = [0, 1, 2].map((a) => out.reduce((m, q) => Math.min(m, q.pos[a]), 1e9) - G), n = [0, 1, 2].map((a) => Math.floor((out.reduce((m, q) => Math.max(m, q.pos[a]), -1e9) - lo[a]) / G) + 2), head = new Int32Array(n[0] * n[1] * n[2]).fill(-1), next = new Int32Array(out.length).fill(-1), cell = (p: V3) => (Math.floor((p[2] - lo[2]) / G) * n[1] + Math.floor((p[1] - lo[1]) / G)) * n[0] + Math.floor((p[0] - lo[0]) / G);
      const near = (p: V3, R: number) => { let b = -1, m = R * R; const c = cell(p); for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (let o = head[c + (z * n[1] + y) * n[0] + x]; o >= 0; o = next[o]) { const q = out[o].pos, d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2; if (d < m) { m = d; b = o; } } return b; };
      out.forEach((q, i) => { if (near(q.pos, G * 0.92) < 0) { const c = cell(q.pos); next[i] = head[c]; head[c] = i; } }); for (const q of out) { const c = near(q.pos, G); if (c < 0) continue; const e = sub(out[c].pos, q.pos); q.ext = [clamp(dot(e, cross(q.n, q.d)) / G, -1, 1), clamp(dot(e, q.d) / G, -1, 1) * 0.5 + 0.5, q.ext[2]]; } }
    // Hand-placed hairs without a bone move with the skin next to them.
    if (this.roots.some((q) => !q.bones.length)) { const G = 0.04, key = (p: V3, x = 0, y = 0, z = 0) => (Math.floor(p[0] / G) + x) + ',' + (Math.floor(p[1] / G) + y) + ',' + (Math.floor(p[2] / G) + z), cells = new Map<string, number[]>(); for (let i = 0; i < pcol.length; i++) { const k = key(P3(i, 0)), c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); } for (const q of this.roots) if (!q.bones.length) { const near: [number, number][] = []; let ext = 0, sum = 0; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const i of cells.get(key(q.pos, x, y, z)) ?? []) { const e = (1 - Math.min(1, Math.hypot(...sub(q.pos, P3(i, 0))) / G)) ** 2; if (e > 0) { near.push([i, e]); ext += e * data[i * BV + 17]; sum += e; } } if (sum) Object.assign(q, bw(near)); q.ext = [q.ext[0], q.ext[1], ext / (sum || 1)]; } }
    // Hand-placed hairs (whiskers, tufts) come first: they stay longest with distance.
    const all = [...this.roots, ...out], o = new Uint32Array(all.length * RW), fl = new Float32Array(o.buffer), s8 = (x: number) => Math.round(clamp(x, -1, 1) * 127) & 255, u8 = (x: number) => Math.round(clamp(x, 0, 1) * 255);
    all.forEach((q, i) => { const k = i * RW; fl[k] = q.pos[0]; fl[k + 1] = q.pos[1]; fl[k + 2] = q.pos[2]; o[k + 3] = s8(q.n[0]) | (s8(q.n[1]) << 8) | (s8(q.n[2]) << 16) | (s8(q.lift) << 24); o[k + 4] = s8(q.d[0]) | (s8(q.d[1]) << 8) | (s8(q.d[2]) << 16) | (s8(q.curl) << 24); o[k + 5] = f16(q.len) | (f16(q.w) << 16); o[k + 6] = u8(Math.sqrt(q.col[0])) | (u8(Math.sqrt(q.col[1])) << 8) | (u8(Math.sqrt(q.col[2])) << 16) | (Math.floor(r() * 255) << 24); for (let c = 0; c < 4; c++) { o[k + 7] |= (q.bones[c] ?? 0) << (c * 8); o[k + 8] |= (q.wts[c] ?? 0) << (c * 8); } o[k + 9] = f16(q.ext[0]) | (f16(Math.round(clamp(q.ext[1], 0, 1) * 100) + clamp(q.ext[2] ?? 0, 0, 0.93)) << 16); /* pattern strength in hundredths, breathing in the fraction */ });
    return o;
  }
  private skin(pos: Float32Array, idx: number[], h: number): BodyMesh {
    const pad = this.pad, n0 = pos.length / 3, NB = this.joints.length, P = this.prims, W = new Float32Array(n0 * NB), nrm = new Float32Array(n0 * 3), col: number[] = [], misc: number[] = [], mat = new Float32Array(n0), pcol: (RGB | null)[] = [], fur = new Float32Array(n0), ao = new Float32Array(n0);
    for (let i = 0; i < n0; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const sm = clamp(this.meta.size ?? 1, 0.05, 1), near = P.filter((p) => Math.sqrt((p.c[0] - x) ** 2 + (p.c[1] - y) ** 2 + (p.c[2] - z) ** 2) - p.R < p.k + (this.snug || this.defMat === M.wet || this.small ? 0.12 * sm : this.aoK < 1 ? 0.11 * this.aoK * sm : 0.09) + h * 2), e = Math.min(0.004, h * 0.3), tight = this.aoK < 1 ? near.filter((p) => Math.sqrt((p.c[0] - x) ** 2 + (p.c[1] - y) ** 2 + (p.c[2] - z) ** 2) - p.R < p.k + pad + h * 2) : near;
      let gx = 0, gy = 0, gz = 0;
      for (let it = 0; it < 2; it++) {
        const d = this.eval(tight, x, y, z); gx = this.eval(tight, x + e, y, z) - this.eval(tight, x - e, y, z); gy = this.eval(tight, x, y + e, z) - this.eval(tight, x, y - e, z); gz = this.eval(tight, x, y, z + e) - this.eval(tight, x, y, z - e);
        const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; const s = clamp(d, -h * 0.6, h * 0.6); x -= gx * s; y -= gy * s; z -= gz * s;
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nrm[i * 3] = gx; nrm[i * 3 + 1] = gy; nrm[i * 3 + 2] = gz;
      let best = 1e9, bp: Prim | null = null, sw = 0; const ds: number[] = [];
      for (const p of tight) { const d = p.cut ? 1e9 : Body.one(p, x, y, z); ds.push(d); const d2 = p.cut ? Math.abs(Body.one(p, x, y, z)) * (p.col ? 0.8 : 9) : d; if (d2 < best) { best = d2; bp = p; } }
      let dm = 1e9; for (const d of ds) dm = Math.min(dm, d);
      tight.forEach((p, q) => { if (p.cut) return; const w = Math.exp(-(ds[q] - dm) / (0.018 * sm + (p.loft ? p.r[0] : p.R) * 0.09)); if (p.loft) { const [si, st] = Body.seg(p.loft, y * p.loft.s + z * p.loft.a), e = st * st * (3 - 2 * st); W[i * NB + p.loft.bone[si]] += w * (1 - e); W[i * NB + p.loft.bone[si + 1]] += w * e; } else if (p.slab) { const S = p.slab, u = (x - S.o[0]) * S.X[0] + (y - S.o[1]) * S.X[1] + (z - S.o[2]) * S.X[2], B = S.bones; let q = 0; while (q < B.length - 1 && u > B[q + 1][1]) q++; const e = q < B.length - 1 ? smooth(B[q][1], B[q + 1][1], u) : 0; W[i * NB + B[q][0]] += w * (1 - e); if (e) W[i * NB + B[q + 1][0]] += w * e; } else W[i * NB + p.bone] += w; sw += w; });
      for (let b = 0; b < NB; b++) W[i * NB + b] /= sw || 1;
      mat[i] = this.kind?.([x, y, z]) ?? bp?.mat ?? 0; pcol.push(bp?.col ?? null); fur[i] = bp?.fur ?? 1;
      let o = 0; for (const s of [0.02, 0.05, 0.11]) { const q = s * this.aoK * Math.max(0.05, Math.min(2.4, this.meta.size ?? 1)); o += Math.max(0, q - this.eval(near, x + gx * q, y + gy * q, z + gz * q)) / q; } ao[i] = sat(1 - o * 0.42);
    }
    // Spread weights over the skin so limbs blend widely into the body.
    const nb: number[][] = Array.from({ length: n0 }, () => []); for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) nb[idx[t + a]].push(idx[t + ((a + 1) % 3)]);
    const rounds = Math.round(clamp((0.05 * (this.meta.size ?? 1)) / h, 1, 10)), used = [...new Set([...P.flatMap((p) => p.loft?.bone ?? p.slab?.bones.map((b) => b[0]) ?? [p.bone]), ...(this.hinge ? [this.id('head'), this.id('jaw')] : [])])]; /* a bird has a hundred joints, but few carry skin */ let A = W, B = new Float32Array(W.length);
    for (let r = 0; r < rounds; r++) { for (let i = 0; i < n0; i++) { const q = nb[i], f = 1 / (q.length + 1); for (const b of used) { let s = A[i * NB + b]; for (const m of q) s += A[m * NB + b]; B[i * NB + b] = s * f; } } [A, B] = [B, A]; }
    if (this.hinge) { const hd = this.id('head'), jw = this.id('jaw'); for (let i = 0; i < n0; i++) { const h = this.hinge([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]); if (h === null) continue; const s = A[i * NB + hd] + A[i * NB + jw]; A[i * NB + jw] = s * h; A[i * NB + hd] = s * (1 - h); }
      // Triangles across the lips stay with the upper lip on copies of their lower corners: shut without a gap, open without a stretched skin.
      const twin = new Map<number, number>(), jawy = (i: number) => A[i * NB + jw] > A[i * NB + hd]; for (let t = 0; t < idx.length; t += 3) { const v = [idx[t], idx[t + 1], idx[t + 2]], q = v.map((i) => A[i * NB + jw] / (A[i * NB + jw] + A[i * NB + hd] + 1e-6)); if (Math.max(...q) - Math.min(...q) < 0.6) continue; v.forEach((i, k) => { if (!jawy(i)) return; let w = twin.get(i); if (w === undefined) { const p: V3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], n: V3 = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], f = this.comb(p, n, 'jaw') ?? [0, 0, -1]; w = n0 + this.vert(p, n, pcol[i] ?? this.paint(p, n, 'jaw'), mat[i], hd, mat[i] === M.fur ? fur[i] * this.coat(p, n, 'jaw') * this.furLen : 0, ao[i], f, this.mark(p, n, 'jaw')); twin.set(i, w); } idx[t + k] = w; }); } }
    const nT = n0 + this.ex.length, bones = new Uint8Array(nT * 4), wts = new Uint8Array(nT * 4), data = new Float32Array(nT * BV), names = this.joints.map((j) => j.name);
    const flow = this.joints.map((j, i) => { const ch = this.joints.find((q) => q.parent === i); const n = j.name; if (/^(hips|spine|chest|root)/.test(n)) return [0, -0.25, -1] as V3; if (/^(neck|head|jaw|ear|eye|lid)/.test(n)) { const up = this.joints[Math.max(0, j.parent)].pos; return norm(add(sub(up, j.pos), [0, -0.02, -0.03])); } return norm(ch ? sub(ch.pos, j.pos) : sub(j.pos, this.joints[Math.max(0, j.parent)].pos)); });
    for (let i = 0; i < n0; i++) {
      const top: [number, number][] = []; for (const b of used) { const w = A[i * NB + b]; if (w > 0.004) top.push([w, b]); } top.sort((a, b) => b[0] - a[0]); top.length = Math.min(4, top.length);
      const s = top.reduce((a, b) => a + b[0], 0) || 1; let left = 255; top.forEach(([w, b], k) => { const q = k === top.length - 1 ? left : Math.min(left, Math.round((w / s) * 255)); bones[i * 4 + k] = b; wts[i * 4 + k] = q; left -= q; });
      const p: V3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], n: V3 = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], bn = names[top[0]?.[1] ?? 0], c = pcol[i] ?? this.paint(p, n, bn);
      let f: V3 = [0, 0, 0]; const cb = this.comb(p, n, bn); if (cb) f = cb; else for (const [w, b] of top) f = add(f, flow[b], w / s); f = norm(sub(f, [n[0] * dot(f, n), n[1] * dot(f, n), n[2] * dot(f, n)]));
      if (this.surf && !pcol[i]) mat[i] = this.surf(p, n, bn) ?? mat[i];
      data.set([...p, ...n, ...c, mat[i] === M.fur || (this.surf && mat[i] === M.skin) || (mat[i] === M.skin && this.hair?.hide) ? fur[i] * this.coat(p, n, bn) * this.furLen : 0, mat[i], ao[i], ...f, ...this.mark(p, n, bn)], i * BV);
    }
    let fa: V3 | undefined, fi = 0; const follow = (at: V3) => { if (at !== fa) { fa = at; let m = 1e9; for (let i = 0; i < n0; i++) { const d = (pos[i * 3] - at[0]) ** 2 + (pos[i * 3 + 1] - at[1]) ** 2 + (pos[i * 3 + 2] - at[2]) ** 2; if (d < m) { m = d; fi = i; } } } return fi; };
    this.ex.forEach((e, k) => { const i = n0 + k; if (e.at) { const q = follow(e.at) * 4; bones.copyWithin(i * 4, q, q + 4); wts.copyWithin(i * 4, q, q + 4); } else if (e.bw) { let left = 255; for (let c = e.bw.length - 1; c >= 0; c--) { const q = c ? Math.min(left, Math.round(e.bw[c][1] * 255)) : left; bones[i * 4 + c] = e.bw[c][0]; wts[i * 4 + c] = q; left -= q; } } else { bones[i * 4] = e.bone; wts[i * 4] = 255; } e.more?.forEach(([o, w], q) => { bones[i * 4 + 1 + q] = o; wts[i * 4 + 1 + q] = Math.round(w * 255); wts[i * 4] -= wts[i * 4 + 1 + q]; }); data.set([...e.pos, ...e.n, ...e.col, e.fur, e.mat, e.ao, ...(e.d ?? [0, 0, 0]), ...(e.ext ?? [0, 0, 0, 1])], i * BV); });
    void col; void misc; void smooth;
    const exI = this.extra(), all = new Uint32Array(idx.length + exI.length); all.set(idx); exI.forEach((q, k) => (all[idx.length + k] = q + n0));
    const roots = this.fine0 ? this.grow(data, bones, wts, all, pcol, names) : new Uint32Array(0);
    return { data, bones, weights: wts, index: all, furIndex: idx.length, joints: this.joints, meta: { ...this.meta, furLen: this.furLen, feathers: this.plume ? 1 : 0 }, roots, inks: this.inkMap ?? new Uint32Array(0) };
  }
}
/** Floats per vertex: position 3, normal 3, colour 3, fur length (or eye angle), material, occlusion, fur direction 3, extra 4 (pattern kind, pattern strength, breathing, detail scale; feather cards: along, across, width/length). */
export const BV = 19;
export interface BodyMesh { data: Float32Array; bones: Uint8Array; weights: Uint8Array; index: Uint32Array; furIndex: number; joints: Joint[]; meta: Record<string, number>; /** RW words per strand, in random order, so any first part covers the body evenly. */ roots: Uint32Array; /** Ink strokes of pattern 12, only at full detail; see packInks. */ inks: Uint32Array }
/** Words per strand. */
export const RW = 10;
