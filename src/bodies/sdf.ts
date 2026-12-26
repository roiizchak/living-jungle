import { clamp, lerp, sat, smooth } from '../sim/rng';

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
interface Prim { type: 0 | 1; bone: number; a: V3; b: V3; ra: number; rb: number; r: V3; m: number[] | null; k: number; mat: number; col: RGB | null; fur: number; c: V3; R: number; cut: boolean; flat: number }
interface Extra { pos: V3; n: V3; col: RGB; mat: number; bone: number; fur: number; ao: number }
export interface Opt { k?: number; mat?: number; col?: RGB; fur?: number; flat?: number; cut?: boolean }

export class Body {
  joints: Joint[] = []; prims: Prim[] = []; ex: Extra[] = []; exI: number[] = [];
  /** Colour of the coat at a rest-pose point. */
  paint: (p: V3, n: V3, bone: string) => RGB = () => [0.4, 0.3, 0.2];
  /** Fur length factor at a rest-pose point. */
  coat: (p: V3, n: V3, bone: string) => number = () => 1;
  /** Default surface kind for new shapes. */ defMat: number = M.fur;
  furLen = 0.012; voxel = 0.016; fine: { axis: 0 | 1 | 2; from: number; to: number; k: number }[] = [];
  eyes: { bone: number; pos: V3; r: number; dir: V3; iris: RGB; slit: number; lid: number }[] = [];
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
  /** Runs f for the right (+x) and left side; names get R / L. */
  both(f: (s: 1 | -1, S: 'R' | 'L') => void) { f(1, 'R'); f(-1, 'L'); }

  private static one(p: Prim, x: number, y: number, z: number): number {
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
  vert(pos: V3, n: V3, col: RGB, mat: number, bone: number, fur = 0, ao = 1) { this.ex.push({ pos, n, col, mat, bone, fur, ao }); return this.ex.length - 1; }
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
    for (let k = 0; k <= segs; k++) { const t = k / segs, wd = w * (t < taper ? lerp(0.62, 1, Math.min(1, t * 3)) : Math.sqrt(Math.max(0, 1 - ((t - taper) / (1 - taper)) ** 2))); for (const s of [-1, 0, 1]) this.vert(add(add(add(root, d, len * t), sd, s * wd * 0.5), n, curve * len * t * t + (s ? 0 : w * 0.07)), norm(add(n, sd, s * 0.35)), col(t, s), mat, b, 0, lerp(0.75, 1, t)); }
    for (let k = 0; k < segs; k++) for (const o of [0, 1]) { const a = s0 + k * 3 + o; this.exI.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  /** Cupped ear: base point, axis to the tip, direction it opens to; half width w. round 1 = disc, 0 = pointed. */
  ear(bone: string, base: V3, axis: V3, face: V3, len: number, w: number, out: RGB, inn: RGB, round = 0.6, cup = 0.45, tip?: RGB) {
    const b = this.id(bone), a = norm(axis), f0 = sub(face, [a[0] * dot(face, a), a[1] * dot(face, a), a[2] * dot(face, a)]), f = norm(f0), s = cross(a, f), T = 7, U = 6;
    for (const side of [1, -1]) {
      const s0 = this.ex.length;
      for (let k = 0; k <= T; k++) for (let i = 0; i <= U; i++) {
        const t = k / T, u = (i / U) * 2 - 1, pr = lerp(Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * 0.97 + 0.03), 0.62)), 0.75), Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.45) / 0.55), 2))) * (0.72 + 0.28 * Math.min(1, t * 2.2)), round);
        const p = add(add(add(base, a, len * t), s, u * w * pr), f, (u * u - 0.55) * w * cup * (1 - t * 0.35) - (side < 0 ? w * 0.09 : 0) - t * t * len * 0.08), n = norm(add(f, s, -u * cup * 1.5));
        const edge = Math.max(Math.abs(u), t > 0.85 ? (t - 0.85) * 6 : 0), c = side > 0 ? mixV(inn, out, smooth(0.6, 0.95, edge)) : out, cc = tip ? mixV(c, tip, smooth(0.66, 0.8, t)) : c;
        this.vert(p, side > 0 ? n : [-n[0], -n[1], -n[2]], cc, M.feather, b, 0, side > 0 ? lerp(0.35, 0.9, Math.max(t, Math.abs(u))) : 0.95);
      }
      for (let k = 0; k < T; k++) for (let i = 0; i < U; i++) { const q = s0 + k * (U + 1) + i; this.exI.push(q, q + 1, q + U + 1, q + 1, q + U + 2, q + U + 1); }
    }
  }
  /** Eyeball at skin depth with a moving upper lid. lidBone and eyeBone must exist as joints at the eye centre. */
  eye(S: 'R' | 'L', dir: V3, r: number, iris: RGB, slit: number, lidCol: RGB, open = 0.5) {
    const c = this.at('eye' + S), d = norm(dir), up: V3 = [0, 1, 0], x = norm(cross(up, d)), y = cross(d, x), eb = this.id('eye' + S), lb = this.id('lid' + S), hb = this.joints[eb].parent;
    const N = 14, K = 11, dome = (R: number, bone: number, lo: number, hi: number, f: (th: number, ph: number) => { col: RGB; mat: number; ao: number }) => {
      const s0 = this.ex.length;
      for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) {
        const ph = lerp(lo, hi, k / K), th = (i / N) * 6.28318, n = add(add([d[0] * Math.cos(ph), d[1] * Math.cos(ph), d[2] * Math.cos(ph)], x, Math.sin(ph) * Math.cos(th)), y, Math.sin(ph) * Math.sin(th)), q = f(th, ph);
        this.vert(add(c, n, R), n, q.col, q.mat, bone, ph, q.ao);
      }
      for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = s0 + k * (N + 1) + i; this.exI.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    };
    // Eyeball: the shader draws iris and pupil from the angle stored in the fur slot; ao carries the angle around the axis.
    dome(r, eb, 0, 1.9, (th) => ({ col: iris, mat: M.eye + slit * 0.4, ao: th / 6.28318 }));
    // Lids: half shells turned about the sideways axis.
    const lid = (sign: number, bone: number, a0: number, a1: number) => { const s0 = this.ex.length, P = 9, Q = 5; for (let k = 0; k <= Q; k++) for (let i = 0; i <= P; i++) { const b = lerp(-1.45, 1.45, i / P), e = lerp(a0, a1, k / Q) * sign, n = norm(add(add([x[0] * Math.sin(b), x[1] * Math.sin(b), x[2] * Math.sin(b)], d, Math.cos(b) * Math.cos(e)), y, Math.cos(b) * Math.sin(e))); this.vert(add(c, n, r * (1.07 + (k === 0 ? 0.03 : 0))), n, k === 0 ? [lidCol[0] * 0.35, lidCol[1] * 0.35, lidCol[2] * 0.35] : lidCol, M.skin, bone, 0, 0.9); } for (let k = 0; k < Q; k++) for (let i = 0; i < P; i++) { const a = s0 + k * (P + 1) + i; this.exI.push(a, a + 1, a + P + 1, a + 1, a + P + 2, a + P + 1); } };
    lid(1, lb, open, open + 1.7); lid(-1, hb, open * 0.85, open + 1.5);
    this.eyes.push({ bone: eb, pos: c, r, dir: d, iris, slit, lid: lb });
  }

  /** Surface nets on a grid that is finer where the body needs detail. */
  mesh(scale = 1): BodyMesh {
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9], P = this.prims, h0 = this.voxel * scale;
    for (const p of P) if (!p.cut) for (let i = 0; i < 3; i++) { const e = p.type === 1 ? Math.max(...p.r) : Math.max(p.ra, p.rb) * Math.max(1, i === 0 ? p.flat : 1); lo[i] = Math.min(lo[i], Math.min(p.a[i], p.b[i]) - e); hi[i] = Math.max(hi[i], Math.max(p.a[i], p.b[i]) + e); }
    const ax = [0, 1, 2].map((i) => { const g: number[] = []; for (let q = lo[i] - h0 * 2.5; q < hi[i] + h0 * 3; ) { g.push(q); let h = h0; for (const f of this.fine) if (f.axis === i) h = Math.min(h, h0 * lerp(f.k, 1, sat(Math.max(f.from - q, q - f.to, 0) / (h0 * 8)))); q += h; } return Float64Array.from(g); });
    const [X, Y, Z] = ax, nx = X.length, ny = Y.length, nz = Z.length, F = new Float32Array(nx * ny * nz), BL = 6, act: number[] = [];
    for (let bz = 0; bz < nz; bz += BL) for (let by = 0; by < ny; by += BL) for (let bx = 0; bx < nx; bx += BL) {
      const x1 = Math.min(nx - 1, bx + BL), y1 = Math.min(ny - 1, by + BL), z1 = Math.min(nz - 1, bz + BL), cx = (X[bx] + X[x1]) / 2, cy = (Y[by] + Y[y1]) / 2, cz = (Z[bz] + Z[z1]) / 2, r = Math.hypot(X[x1] - cx, Y[y1] - cy, Z[z1] - cz);
      const near = P.filter((p) => { const d = Math.hypot(p.c[0] - cx, p.c[1] - cy, p.c[2] - cz) - p.R; return d < r + p.k + 0.012; });
      let flat = 0;
      if (!near.some((p) => !p.cut)) flat = 1; else { const c = this.eval(near, cx, cy, cz); if (Math.abs(c) > r * 1.7 + 0.03) flat = Math.sign(c); }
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
    return this.skin(new Float32Array(pos), idx, h0);
  }

  private skin(pos: Float32Array, idx: number[], h: number): BodyMesh {
    const n0 = pos.length / 3, NB = this.joints.length, P = this.prims, W = new Float32Array(n0 * NB), nrm = new Float32Array(n0 * 3), col: number[] = [], misc: number[] = [], mat = new Float32Array(n0), pcol: (RGB | null)[] = [], fur = new Float32Array(n0), ao = new Float32Array(n0);
    for (let i = 0; i < n0; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const near = P.filter((p) => Math.hypot(p.c[0] - x, p.c[1] - y, p.c[2] - z) - p.R < p.k + 0.09 + h * 2), e = Math.min(0.004, h * 0.3);
      let gx = 0, gy = 0, gz = 0;
      for (let it = 0; it < 2; it++) {
        const d = this.eval(near, x, y, z); gx = this.eval(near, x + e, y, z) - this.eval(near, x - e, y, z); gy = this.eval(near, x, y + e, z) - this.eval(near, x, y - e, z); gz = this.eval(near, x, y, z + e) - this.eval(near, x, y, z - e);
        const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; const s = clamp(d, -h * 0.6, h * 0.6); x -= gx * s; y -= gy * s; z -= gz * s;
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nrm[i * 3] = gx; nrm[i * 3 + 1] = gy; nrm[i * 3 + 2] = gz;
      let best = 1e9, bp: Prim | null = null, sw = 0; const ds: number[] = [];
      for (const p of near) { const d = p.cut ? 1e9 : Body.one(p, x, y, z); ds.push(d); const d2 = p.cut ? Math.abs(Body.one(p, x, y, z)) * (p.col ? 0.8 : 9) : d; if (d2 < best) { best = d2; bp = p; } }
      let dm = 1e9; for (const d of ds) dm = Math.min(dm, d);
      near.forEach((p, q) => { if (p.cut) return; const w = Math.exp(-(ds[q] - dm) / (0.018 + p.R * 0.09)); W[i * NB + p.bone] += w; sw += w; });
      for (let b = 0; b < NB; b++) W[i * NB + b] /= sw || 1;
      mat[i] = bp?.mat ?? 0; pcol.push(bp?.col ?? null); fur[i] = bp?.fur ?? 1;
      let o = 0; for (const s of [0.02, 0.05, 0.11]) { const q = s * Math.max(0.5, Math.min(2.4, this.meta.size ?? 1)); o += Math.max(0, q - this.eval(near, x + gx * q, y + gy * q, z + gz * q)) / q; } ao[i] = sat(1 - o * 0.42);
    }
    // Spread weights over the skin so limbs blend widely into the body.
    const nb: number[][] = Array.from({ length: n0 }, () => []); for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) nb[idx[t + a]].push(idx[t + ((a + 1) % 3)]);
    const rounds = Math.round(clamp((0.05 * (this.meta.size ?? 1)) / h, 1, 7)); let A = W, B = new Float32Array(W.length);
    for (let r = 0; r < rounds; r++) { for (let i = 0; i < n0; i++) { const q = nb[i], f = 1 / (q.length + 1); for (let b = 0; b < NB; b++) { let s = A[i * NB + b]; for (const m of q) s += A[m * NB + b]; B[i * NB + b] = s * f; } } [A, B] = [B, A]; }
    const nT = n0 + this.ex.length, bones = new Uint8Array(nT * 4), wts = new Uint8Array(nT * 4), data = new Float32Array(nT * BV), names = this.joints.map((j) => j.name);
    const flow = this.joints.map((j, i) => { const ch = this.joints.find((q) => q.parent === i); const n = j.name; if (/^(hips|spine|chest|root)/.test(n)) return [0, -0.25, -1] as V3; if (/^(neck|head|jaw|ear|eye|lid)/.test(n)) { const up = this.joints[Math.max(0, j.parent)].pos; return norm(add(sub(up, j.pos), [0, -0.02, -0.03])); } return norm(ch ? sub(ch.pos, j.pos) : sub(j.pos, this.joints[Math.max(0, j.parent)].pos)); });
    for (let i = 0; i < n0; i++) {
      const top: [number, number][] = []; for (let b = 0; b < NB; b++) { const w = A[i * NB + b]; if (w > 0.004) top.push([w, b]); } top.sort((a, b) => b[0] - a[0]); top.length = Math.min(4, top.length);
      const s = top.reduce((a, b) => a + b[0], 0) || 1; let left = 255; top.forEach(([w, b], k) => { const q = k === top.length - 1 ? left : Math.min(left, Math.round((w / s) * 255)); bones[i * 4 + k] = b; wts[i * 4 + k] = q; left -= q; });
      const p: V3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], n: V3 = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], bn = names[top[0]?.[1] ?? 0], c = pcol[i] ?? this.paint(p, n, bn);
      let f: V3 = [0, 0, 0]; for (const [w, b] of top) f = add(f, flow[b], w / s); f = norm(sub(f, [n[0] * dot(f, n), n[1] * dot(f, n), n[2] * dot(f, n)]));
      data.set([...p, ...n, ...c, mat[i] === M.fur ? fur[i] * this.coat(p, n, bn) * this.furLen : 0, mat[i], ao[i], ...f], i * BV);
    }
    this.ex.forEach((e, k) => { const i = n0 + k; bones[i * 4] = e.bone; wts[i * 4] = 255; data.set([...e.pos, ...e.n, ...e.col, e.fur, e.mat, e.ao, 0, 0, 0], i * BV); });
    void col; void misc; void smooth;
    const all = new Uint32Array(idx.length + this.exI.length); all.set(idx); this.exI.forEach((q, k) => (all[idx.length + k] = q + n0));
    return { data, bones, weights: wts, index: all, furIndex: idx.length, joints: this.joints, meta: { ...this.meta, furLen: this.furLen } };
  }
}
/** Floats per vertex: position 3, normal 3, colour 3, fur length (or eye angle), material, occlusion, fur direction 3. */
export const BV = 15;
export interface BodyMesh { data: Float32Array; bones: Uint8Array; weights: Uint8Array; index: Uint32Array; furIndex: number; joints: Joint[]; meta: Record<string, number> }
