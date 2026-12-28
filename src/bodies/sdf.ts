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
export interface Joint { name: string; parent: number; pos: V3 }
/** One cross-section of a loft: centre p, half width w, height above (t) and below (b) the centre; n 2 = ellipse, 3 = boxier. */
export interface Sec { bone: string; p: [number, number]; w: number; t: number; b: number; n?: number }
interface Loft { a: number; s: number; cap0: number; cap1: number; u: number[]; bone: number[]; /** centre, width, top, bottom, exponent and their slopes */ y: number[][]; m: number[][] }
/** Flat paddle: outline (x along the span, y across) in the frame o + x * X + y * Y, half thickness from edge to middle, bow of the surface along the span. */
interface Slab { o: V3; X: V3; Y: V3; N: V3; pts: number[]; edge: number; mid: number; rim: number; bow: number; bones: [number, number][] }
interface Prim { slab?: Slab; loft?: Loft; type: 0 | 1 | 2 | 3; bone: number; a: V3; b: V3; ra: number; rb: number; r: V3; m: number[] | null; k: number; mat: number; col: RGB | null; fur: number; c: V3; R: number; cut: boolean; flat: number }
interface Extra { /** Own bone weights, up to three. */ bw?: [number, number][]; /** Takes the bone weights of the skin nearest to this point. */ at?: V3; pos: V3; n: V3; col: RGB; mat: number; bone: number; fur: number; ao: number; d?: V3; ext?: number[] }
/** Hair or feather growing out of the skin. Width below 0 = feather. */
export interface Root { pos: V3; n: V3; d: V3; len: number; w: number; col: RGB; bones: number[]; wts: number[]; lift: number; curl: number; ext: number[] }
export interface Hair { /** Strands on the whole body at full detail. */ n: number; w: number; lift: number; curl?: number; /** How much thinner short hair is, 0..1. */ fine?: number }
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
  /** Strands: density factor at a point (0 = bald). */
  thick: (p: V3, n: V3, bone: string) => number = () => 1;
  hair: Hair | null = null; /** Feather length at a point, 0 = none; the coat is then feathers. */ plume: ((p: V3, n: V3, bone: string) => number) | null = null; roots: Root[] = [];
  /** Default surface kind for new shapes. */ defMat: number = M.fur;
  furLen = 0.012; voxel = 0.016; fine: { axis: 0 | 1 | 2; from: number; to: number; k: number }[] = [];
  eyes: { bone: number; pos: V3; r: number; dir: V3; iris: RGB; slit: number; lid: number }[] = [];
  /** Skins that touch this one without melting into it: a lower jaw, so that the mouth can really open. They share the skeleton. */ parts: Body[] = [];
  /** Small body: search margins in proportion to its size, builds much faster. */ snug = false;
  part(): Body { const p = new Body(); p.snug = this.snug; p.joints = this.joints; p.meta = this.meta; p.defMat = this.defMat; p.furLen = this.furLen; p.voxel = this.voxel; p.fine = this.fine; this.parts.push(p); return p; }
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
    const L = p.loft!; x -= p.a[0]; const u = y * L.s + z * L.a, v = y * L.a - z * L.s, [i, t] = Body.seg(L, u), h = L.u[i + 1] - L.u[i], t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
    const at = (k: number) => h0 * L.y[k][i] + h1 * h * L.m[k][i] + h2 * L.y[k][i + 1] + h3 * h * L.m[k][i + 1], up = v > at(0), W = Math.max(1e-4, at(1)), H = Math.max(1e-4, up ? at(2) : at(3)), n = at(4), dv = v - at(0), cap = u < L.u[0] ? L.cap0 : L.cap1, eu = u < L.u[0] ? L.u[0] - u : Math.max(0, u - L.u[L.u.length - 1]);
    const a = Math.abs(x) / W, b = Math.abs(dv) / H, e = eu / cap, S = Math.pow(a, n) + Math.pow(b, n) + Math.pow(e, n), k0 = Math.pow(S, 1 / n); if (k0 < 0.12) return -Math.min(W, H) * 0.88;
    const q = Math.pow(k0, 1 - n), ga = (q * Math.pow(a, n - 1)) / W, gb = (q * Math.pow(b, n - 1)) / H, ge = (q * Math.pow(e, n - 1)) / cap, d6 = 6 * t2 - 6 * t, sl = (k: number) => (d6 * L.y[k][i] - d6 * L.y[k][i + 1]) / h + (3 * t2 - 4 * t + 1) * L.m[k][i] + (3 * t2 - 2 * t) * L.m[k][i + 1];
    const gu = eu > 0 ? ge : -ga * a * sl(1) - gb * b * sl(up ? 2 : 3) - gb * Math.sign(dv) * sl(0); return (k0 - 1) / Math.max(1e-6, Math.hypot(ga, gb, gu));
  }
  /** One long hair or tuft hair in the rest pose. */
  strand(bone: string, pos: V3, dir: V3, len: number, w: number, col: RGB, lift = 0.5, curl = 0) { let d = norm(dir), n: V3 = norm([d[1] * 0.3, 1, 0.2]); if (!/^(ear|tail)/.test(bone)) for (let i = 0; i < 4; i++) { const e = 0.002, g = (a: V3) => this.dist(add(pos, a, e)) - this.dist(add(pos, a, -e)); n = norm([g([1, 0, 0]), g([0, 1, 0]), g([0, 0, 1])]); pos = add(pos, n, -this.dist(pos) * 0.9); } const down = dot(d, n); if (down < 0.05 && !/^(ear|tail)/.test(bone)) d = norm(add(d, n, 0.05 - down)); this.roots.push({ pos, n, d, len, w, col, bones: [this.id(bone)], wts: [255], lift, curl, ext: [0, 0] }); }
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
  private eval(list: Prim[], x: number, y: number, z: number): number {
    let d = 1e3;
    for (const p of list) {
      const e = Body.one(p, x, y, z), k = p.k;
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
  ear(bone: string, base: V3, axis: V3, face: V3, len: number, w: number, out: RGB, inn: RGB, round = 0.6, cup = 0.45, tip?: RGB, o: { fur?: number; bend?: number; mat?: number; spot?: RGB } = {}) {
    const b = this.id(bone), a = norm(axis), f0 = sub(face, [a[0] * dot(face, a), a[1] * dot(face, a), a[2] * dot(face, a)]), f = norm(f0), s = cross(a, f), T = 16, U = 14, fl = o.fur ?? 0.004, bend = o.bend ?? 0.12, om = o.mat ?? M.fur;
    for (const side of [1, -1]) {
      const s0 = this.ex.length, P: V3[] = [];
      for (let k = 0; k <= T; k++) for (let i = 0; i <= U; i++) {
        const t = k / T, u = (i / U) * 2 - 1, au = Math.abs(u), pr = lerp(Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * 0.97 + 0.03), 0.62)), 0.75), Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.45) / 0.55), 2))) * (0.72 + 0.28 * Math.min(1, t * 2.2)), round);
        const thick = side < 0 ? w * 0.16 * (1 - t * 0.8) * Math.sqrt(Math.max(0, 1 - au * au)) : 0; P.push(add(add(add(base, a, len * t), s, u * w * pr), f, (u * u - 0.55) * w * cup * (1 - t * 0.35) - thick - t * t * len * bend));
      }
      const at = (k: number, i: number) => P[clamp(k, 0, T) * (U + 1) + clamp(i, 0, U)];
      for (let k = 0; k <= T; k++) for (let i = 0; i <= U; i++) {
        const t = k / T, au = Math.abs((i / U) * 2 - 1); let n = norm(cross(sub(at(k + 1, i), at(k - 1, i)), sub(at(k, i + 1), at(k, i - 1)))); if (dot(n, f) * side < 0) n = [-n[0], -n[1], -n[2]];
        const edge = Math.max(smooth(0.72, 0.98, au), smooth(0.86, 0.99, t)); let c = side > 0 ? mixV(inn, out, edge) : out; if (tip) c = mixV(c, tip, smooth(0.66, 0.84, t)); if (side < 0 && o.spot) c = mixV(c, o.spot, smooth(0.5, 0.36, Math.hypot(au, (t - 0.55) * 2)));
        this.vert(at(k, i), n, c, side > 0 && edge < 0.3 ? M.skin : om, b, fl * (side > 0 ? 0.8 : 1) * (om === M.fur ? 1 : 0), side > 0 ? lerp(0.3, 0.95, Math.max(t, au)) : 0.95, a, [-1, 0, 0, 1]);
      }
      for (let k = 0; k < T; k++) for (let i = 0; i < U; i++) { const q = s0 + k * (U + 1) + i; this.exI.push(q, q + 1, q + U + 1, q + 1, q + U + 2, q + U + 1); }
    }
  }
  /** Eyeball at skin depth between two almond-shaped lids; the upper one moves. open = how far the lids stand open (radians up, down); iris = its share of the ball; tilt turns the slit of the eye. */
  eye(S: 'R' | 'L', dir: V3, r: number, iris: RGB, slit: number, lidCol: RGB, open: number | [number, number] = 0.5, irisR = 0.66, tilt = 0, rim: RGB = [0.02, 0.014, 0.012], wide = 1.2, round = 1.5) {
    const c = this.at('eye' + S), d = norm(dir), x0 = norm(cross([0, 1, 0], d)), y0 = cross(d, x0), sg = S === 'R' ? 1 : -1, ct = Math.cos(tilt * sg), st = Math.sin(tilt * sg), x = norm(add([x0[0] * ct, x0[1] * ct, x0[2] * ct], y0, st)), y = cross(d, x), eb = this.id('eye' + S), lb = this.id('lid' + S), hb = this.joints[eb].parent, [ou, ol] = Array.isArray(open) ? open : [open, open * 0.85];
    const N = 22, K = 14, s0 = this.ex.length;
    for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const ph = (k / K) * 1.95, th = (i / N) * 6.28318, n = add(add([d[0] * Math.cos(ph), d[1] * Math.cos(ph), d[2] * Math.cos(ph)], x, Math.sin(ph) * Math.cos(th)), y, Math.sin(ph) * Math.sin(th)); this.vert(add(c, n, r), n, iris, M.eye + slit * 0.4, eb, ph, irisR, d); }
    for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = s0 + k * (N + 1) + i; this.exI.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    const lid = (sign: number, bone: number, om: number) => {
      const s1 = this.ex.length, P = 18, ROWS: [number, number, number][] = [[0, 1.0, 1], [0.0, 1.05, 1], [0.08, 1.08, 0.4], [0.24, 1.09, 0], [0.5, 1.06, 0], [0.85, 0.98, 0], [1.2, 0.86, 0], [1.6, 0.8, 0]];
      for (const [da, R, rk] of ROWS) for (let i = 0; i <= P; i++) { const b = lerp(-round, round, i / P), m = Math.abs(b) < wide ? Math.pow(Math.cos((b / wide) * 1.5708), 0.75) : 0, e = (om * m - (Math.abs(b) >= wide ? 0.02 : 0) + da) * sign, n = norm(add(add([x[0] * Math.sin(b), x[1] * Math.sin(b), x[2] * Math.sin(b)], d, Math.cos(b) * Math.cos(e)), y, Math.cos(b) * Math.sin(e))); const rq = rk * sat(m * 6); this.vert(add(c, n, r * R), norm(add(n, y, -sign * rq * 0.5)), mixV(lidCol, rim, rq), rk > 0.5 && rq > 0.5 ? M.wet : M.skin, bone, 0, 0.9, x, [0, 0, 0, 0.35]); }
      for (let k = 0; k < ROWS.length - 1; k++) for (let i = 0; i < P; i++) { const a = s1 + k * (P + 1) + i; this.exI.push(a, a + 1, a + P + 1, a + 1, a + P + 2, a + P + 1); }
    };
    lid(1, lb, ou); lid(-1, hb, ol);
    this.eyes.push({ bone: eb, pos: c, r, dir: d, iris, slit, lid: lb });
  }

  /** Surface nets on a grid that is finer where the body needs detail. */
  /** Adds ready triangles when the mesh is made: far levels ask for fewer (lod = grid coarseness). */ late: ((lod: number) => void) | null = null;
  mesh(scale = 1): BodyMesh {
    this.late?.(scale); this.fine0 = scale <= 1;
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9], P = this.prims, h0 = this.voxel * scale, tiny = this.snug ? clamp(this.meta.size ?? 1, 0.1, 1) * 0.6 : this.defMat === M.wet ? 0.1 : 1; /* frogs: margins in proportion */
    for (const p of P) if (!p.cut) for (let i = 0; i < 3; i++) { const e = p.type === 2 ? (i === 0 ? p.r[0] : p.R) : p.type === 3 ? p.R : p.type === 1 ? Math.max(...p.r) : Math.max(p.ra, p.rb) * Math.max(1, i === 0 ? p.flat : 1); lo[i] = Math.min(lo[i], Math.min(p.a[i], p.b[i]) - e); hi[i] = Math.max(hi[i], Math.max(p.a[i], p.b[i]) + e); }
    const ax = [0, 1, 2].map((i) => { const g: number[] = []; for (let q = lo[i] - h0 * 2.5; q < hi[i] + h0 * 3; ) { g.push(q); let h = h0; for (const f of this.fine) if (f.axis === i) h = Math.min(h, h0 * lerp(f.k, 1, sat(Math.max(f.from - q, q - f.to, 0) / (h0 * 8)))); q += h; } return Float64Array.from(g); });
    const [X, Y, Z] = ax, nx = X.length, ny = Y.length, nz = Z.length, F = new Float32Array(nx * ny * nz), BL = 6, act: number[] = [];
    for (let bz = 0; bz < nz; bz += BL) for (let by = 0; by < ny; by += BL) for (let bx = 0; bx < nx; bx += BL) {
      const x1 = Math.min(nx - 1, bx + BL), y1 = Math.min(ny - 1, by + BL), z1 = Math.min(nz - 1, bz + BL), cx = (X[bx] + X[x1]) / 2, cy = (Y[by] + Y[y1]) / 2, cz = (Z[bz] + Z[z1]) / 2, r = Math.hypot(X[x1] - cx, Y[y1] - cy, Z[z1] - cz);
      const near = P.filter((p) => { const d = Math.hypot(p.c[0] - cx, p.c[1] - cy, p.c[2] - cz) - p.R; return d < r + p.k + 0.012 * tiny; });
      let flat = 0;
      if (!near.some((p) => !p.cut)) flat = 1; else { const c = this.eval(near, cx, cy, cz); if (Math.abs(c) > r * 1.7 + 0.03 * tiny) flat = Math.sign(c); }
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
    const r = rng(77), out: Root[] = [], H = this.hair, P3 = (i: number, o: number): V3 => [data[i * BV + o], data[i * BV + o + 1], data[i * BV + o + 2]], bw = (l: [number, number][]) => { const m = new Map<number, number>(); for (const [i, k] of l) for (let c = 0; c < 4; c++) if (wts[i * 4 + c]) m.set(bones[i * 4 + c], (m.get(bones[i * 4 + c]) ?? 0) + wts[i * 4 + c] * k); const t = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), s = t.reduce((a, b) => a + b[1], 0) || 1; return { bones: t.map((q) => q[0]), wts: t.map((q) => Math.round((q[1] / s) * 255)) }; };
    if (H && !this.plume) {
      const cum: number[] = [], tri: number[] = []; let sum = 0;
      for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t], index[t + 1], index[t + 2]]; if (data[a * BV + 10] !== M.fur || data[b * BV + 10] !== M.fur || data[c * BV + 10] !== M.fur) continue; const l = data[a * BV + 9]; if (l < 0.0006) continue; const p = P3(a, 0), n = P3(a, 3), x = cross(sub(P3(b, 0), p), sub(P3(c, 0), p)), k = this.thick(p, n, names[bones[a * 4]]); if (k <= 0) continue; sum += Math.hypot(...x) * k; cum.push(sum); tri.push(t); }
      for (let q = 0; q < H.n && sum > 0; q++) {
        const want = r() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < want) lo = m + 1; else hi = m; } const t = tri[lo]; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const k = [1 - u - v, u, v], id = [index[t], index[t + 1], index[t + 2]], mx = (o: number): V3 => { let s: V3 = [0, 0, 0]; id.forEach((i, c) => (s = add(s, P3(i, o), k[c]))); return s; }, s1 = (o: number) => id.reduce((s, i, c) => s + data[i * BV + o] * k[c], 0);
        const p = mx(0), eyeD = Math.min(9, ...this.eyes.map((e) => Math.hypot(...sub(p, e.pos)) / e.r)); if (eyeD < 1.28) continue; const n = norm(mx(3)), B = bw(id.map((i, c) => [i, k[c]])), bn = names[B.bones[0]], c = id[0] >= pcol.length || pcol[id[0]] ? mx(6) : this.paint(p, n, bn), ao = s1(11), L = s1(9) * (0.72 + 0.5 * r()) * smooth(1.1, 2.4, eyeD);
        out.push({ pos: p, n, d: norm(mx(12)), len: L, w: H.w * (0.75 + 0.5 * r()) * (H.fine ? Math.pow(Math.min(1, s1(9) / this.furLen), H.fine) : 1), col: [c[0] * lerp(0.55, 1, ao), c[1] * lerp(0.55, 1, ao), c[2] * lerp(0.55, 1, ao)], ...B, lift: H.lift, curl: (H.curl ?? 0) * (r() * 2 - 1), ext: [s1(15), s1(16)] });
      }
    }
    if (this.plume) {
      const nv = pcol.length, order = Array.from({ length: nv }, (_, i) => i); for (let i = nv - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } const grid = new Map<string, number[]>(), G = 0.02;
      for (const i of order) { if (data[i * BV + 10] !== M.fur) continue; const p = P3(i, 0), n = P3(i, 3), bn = names[bones[i * 4]], eyeD = Math.min(9, ...this.eyes.map((e) => Math.hypot(...sub(p, e.pos)) / e.r)), L = this.plume(p, n, bn) * smooth(0.9, 2.6, eyeD); if (L <= 0.0008) continue; const d = P3(i, 12), sd = cross(n, d), W = L * 0.62, R = Math.ceil((L * 0.5) / G), g = p.map((q) => Math.floor(q / G)); let ok = true;
        for (let x = -R; x <= R && ok; x++) for (let y = -R; y <= R && ok; y++) for (let z = -R; z <= R && ok; z++) for (const o of grid.get((g[0] + x) + ',' + (g[1] + y) + ',' + (g[2] + z)) ?? []) { const e = sub(out[o].pos, p), a = dot(e, d) / (L * 0.4), b = dot(e, sd) / (W * 0.56); if (a * a + b * b < 1 && Math.hypot(...e) < L) { ok = false; break; } }
        if (!ok) continue; const key = g.join(','); grid.set(key, [...(grid.get(key) ?? []), out.length]); const c = this.paint(p, n, bn), ao = data[i * BV + 11]; out.push({ pos: p, n, d, len: L * (0.92 + 0.16 * r()), w: -W, col: [c[0] * lerp(0.6, 1, ao), c[1] * lerp(0.6, 1, ao), c[2] * lerp(0.6, 1, ao)], ...bw([[i, 1]]), lift: 0.1 + 0.05 * r(), curl: r() * 2 - 1, ext: [data[i * BV + 15], data[i * BV + 16]] });
      }
    }
    // Hand-placed hairs (whiskers, tufts) come first: they stay longest with distance.
    const all = [...this.roots, ...out], o = new Uint32Array(all.length * RW), fl = new Float32Array(o.buffer), s8 = (x: number) => Math.round(clamp(x, -1, 1) * 127) & 255, u8 = (x: number) => Math.round(clamp(x, 0, 1) * 255);
    all.forEach((q, i) => { const k = i * RW; fl[k] = q.pos[0]; fl[k + 1] = q.pos[1]; fl[k + 2] = q.pos[2]; o[k + 3] = s8(q.n[0]) | (s8(q.n[1]) << 8) | (s8(q.n[2]) << 16) | (s8(q.lift) << 24); o[k + 4] = s8(q.d[0]) | (s8(q.d[1]) << 8) | (s8(q.d[2]) << 16) | (s8(q.curl) << 24); o[k + 5] = f16(q.len) | (f16(q.w) << 16); o[k + 6] = u8(Math.sqrt(q.col[0])) | (u8(Math.sqrt(q.col[1])) << 8) | (u8(Math.sqrt(q.col[2])) << 16) | (Math.floor(r() * 255) << 24); for (let c = 0; c < 4; c++) { o[k + 7] |= (q.bones[c] ?? 0) << (c * 8); o[k + 8] |= (q.wts[c] ?? 0) << (c * 8); } o[k + 9] = f16(q.ext[0]) | (f16(q.ext[1]) << 16); });
    return o;
  }
  private skin(pos: Float32Array, idx: number[], h: number): BodyMesh {
    const n0 = pos.length / 3, NB = this.joints.length, P = this.prims, W = new Float32Array(n0 * NB), nrm = new Float32Array(n0 * 3), col: number[] = [], misc: number[] = [], mat = new Float32Array(n0), pcol: (RGB | null)[] = [], fur = new Float32Array(n0), ao = new Float32Array(n0);
    for (let i = 0; i < n0; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const sm = clamp(this.meta.size ?? 1, 0.05, 1), near = P.filter((p) => Math.hypot(p.c[0] - x, p.c[1] - y, p.c[2] - z) - p.R < p.k + (this.snug || this.defMat === M.wet ? 0.12 * sm : 0.09) + h * 2), e = Math.min(0.004, h * 0.3);
      let gx = 0, gy = 0, gz = 0;
      for (let it = 0; it < 2; it++) {
        const d = this.eval(near, x, y, z); gx = this.eval(near, x + e, y, z) - this.eval(near, x - e, y, z); gy = this.eval(near, x, y + e, z) - this.eval(near, x, y - e, z); gz = this.eval(near, x, y, z + e) - this.eval(near, x, y, z - e);
        const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; const s = clamp(d, -h * 0.6, h * 0.6); x -= gx * s; y -= gy * s; z -= gz * s;
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nrm[i * 3] = gx; nrm[i * 3 + 1] = gy; nrm[i * 3 + 2] = gz;
      let best = 1e9, bp: Prim | null = null, sw = 0; const ds: number[] = [];
      for (const p of near) { const d = p.cut ? 1e9 : Body.one(p, x, y, z); ds.push(d); const d2 = p.cut ? Math.abs(Body.one(p, x, y, z)) * (p.col ? 0.8 : 9) : d; if (d2 < best) { best = d2; bp = p; } }
      let dm = 1e9; for (const d of ds) dm = Math.min(dm, d);
      near.forEach((p, q) => { if (p.cut) return; const w = Math.exp(-(ds[q] - dm) / (0.018 * sm + (p.loft ? p.r[0] : p.R) * 0.09)); if (p.loft) { const [si, st] = Body.seg(p.loft, y * p.loft.s + z * p.loft.a), e = st * st * (3 - 2 * st); W[i * NB + p.loft.bone[si]] += w * (1 - e); W[i * NB + p.loft.bone[si + 1]] += w * e; } else if (p.slab) { const S = p.slab, u = (x - S.o[0]) * S.X[0] + (y - S.o[1]) * S.X[1] + (z - S.o[2]) * S.X[2], B = S.bones; let q = 0; while (q < B.length - 1 && u > B[q + 1][1]) q++; const e = q < B.length - 1 ? smooth(B[q][1], B[q + 1][1], u) : 0; W[i * NB + B[q][0]] += w * (1 - e); if (e) W[i * NB + B[q + 1][0]] += w * e; } else W[i * NB + p.bone] += w; sw += w; });
      for (let b = 0; b < NB; b++) W[i * NB + b] /= sw || 1;
      mat[i] = bp?.mat ?? 0; pcol.push(bp?.col ?? null); fur[i] = bp?.fur ?? 1;
      let o = 0; for (const s of [0.02, 0.05, 0.11]) { const q = s * Math.max(0.05, Math.min(2.4, this.meta.size ?? 1)); o += Math.max(0, q - this.eval(near, x + gx * q, y + gy * q, z + gz * q)) / q; } ao[i] = sat(1 - o * 0.42);
    }
    // Spread weights over the skin so limbs blend widely into the body.
    const nb: number[][] = Array.from({ length: n0 }, () => []); for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) nb[idx[t + a]].push(idx[t + ((a + 1) % 3)]);
    const rounds = Math.round(clamp((0.05 * (this.meta.size ?? 1)) / h, 1, 10)); let A = W, B = new Float32Array(W.length);
    for (let r = 0; r < rounds; r++) { for (let i = 0; i < n0; i++) { const q = nb[i], f = 1 / (q.length + 1); for (let b = 0; b < NB; b++) { let s = A[i * NB + b]; for (const m of q) s += A[m * NB + b]; B[i * NB + b] = s * f; } } [A, B] = [B, A]; }
    const nT = n0 + this.ex.length, bones = new Uint8Array(nT * 4), wts = new Uint8Array(nT * 4), data = new Float32Array(nT * BV), names = this.joints.map((j) => j.name);
    const flow = this.joints.map((j, i) => { const ch = this.joints.find((q) => q.parent === i); const n = j.name; if (/^(hips|spine|chest|root)/.test(n)) return [0, -0.25, -1] as V3; if (/^(neck|head|jaw|ear|eye|lid)/.test(n)) { const up = this.joints[Math.max(0, j.parent)].pos; return norm(add(sub(up, j.pos), [0, -0.02, -0.03])); } return norm(ch ? sub(ch.pos, j.pos) : sub(j.pos, this.joints[Math.max(0, j.parent)].pos)); });
    for (let i = 0; i < n0; i++) {
      const top: [number, number][] = []; for (let b = 0; b < NB; b++) { const w = A[i * NB + b]; if (w > 0.004) top.push([w, b]); } top.sort((a, b) => b[0] - a[0]); top.length = Math.min(4, top.length);
      const s = top.reduce((a, b) => a + b[0], 0) || 1; let left = 255; top.forEach(([w, b], k) => { const q = k === top.length - 1 ? left : Math.min(left, Math.round((w / s) * 255)); bones[i * 4 + k] = b; wts[i * 4 + k] = q; left -= q; });
      const p: V3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], n: V3 = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], bn = names[top[0]?.[1] ?? 0], c = pcol[i] ?? this.paint(p, n, bn);
      let f: V3 = [0, 0, 0]; const cb = this.comb(p, n, bn); if (cb) f = cb; else for (const [w, b] of top) f = add(f, flow[b], w / s); f = norm(sub(f, [n[0] * dot(f, n), n[1] * dot(f, n), n[2] * dot(f, n)]));
      data.set([...p, ...n, ...c, mat[i] === M.fur ? fur[i] * this.coat(p, n, bn) * this.furLen : 0, mat[i], ao[i], ...f, ...this.mark(p, n, bn)], i * BV);
    }
    let fa: V3 | undefined, fi = 0; const follow = (at: V3) => { if (at !== fa) { fa = at; let m = 1e9; for (let i = 0; i < n0; i++) { const d = (pos[i * 3] - at[0]) ** 2 + (pos[i * 3 + 1] - at[1]) ** 2 + (pos[i * 3 + 2] - at[2]) ** 2; if (d < m) { m = d; fi = i; } } } return fi; };
    this.ex.forEach((e, k) => { const i = n0 + k; if (e.at) { const q = follow(e.at) * 4; bones.copyWithin(i * 4, q, q + 4); wts.copyWithin(i * 4, q, q + 4); } else if (e.bw) { let left = 255; for (let c = e.bw.length - 1; c >= 0; c--) { const q = c ? Math.min(left, Math.round(e.bw[c][1] * 255)) : left; bones[i * 4 + c] = e.bw[c][0]; wts[i * 4 + c] = q; left -= q; } } else { bones[i * 4] = e.bone; wts[i * 4] = 255; } data.set([...e.pos, ...e.n, ...e.col, e.fur, e.mat, e.ao, ...(e.d ?? [0, 0, 0]), ...(e.ext ?? [0, 0, 0, 1])], i * BV); });
    void col; void misc; void smooth;
    const all = new Uint32Array(idx.length + this.exI.length); all.set(idx); this.exI.forEach((q, k) => (all[idx.length + k] = q + n0));
    const roots = this.fine0 ? this.grow(data, bones, wts, all, pcol, names) : new Uint32Array(0);
    return { data, bones, weights: wts, index: all, furIndex: idx.length, joints: this.joints, meta: { ...this.meta, furLen: this.furLen, feathers: this.plume ? 1 : 0 }, roots };
  }
}
/** Floats per vertex: position 3, normal 3, colour 3, fur length (or eye angle), material, occlusion, fur direction 3, extra 4 (pattern kind, pattern strength, breathing, detail scale; feather cards: along, across, width/length). */
export const BV = 19;
export interface BodyMesh { data: Float32Array; bones: Uint8Array; weights: Uint8Array; index: Uint32Array; furIndex: number; joints: Joint[]; meta: Record<string, number>; /** RW words per strand, in random order, so any first part covers the body evenly. */ roots: Uint32Array }
/** Words per strand. */
export const RW = 10;
