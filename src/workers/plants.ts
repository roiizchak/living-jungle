import { B, KINDS, L, PERCHES, perchLimb, trunkAxis, type Kind } from '../sim/flora';
import { hash, lerp, rng, sat, smooth, type Rng } from '../sim/rng';
import { MAT } from './paint';

/** Builds plant meshes. Vertex = position 3, normal 3 + flutter, uv 2 + texture layer + occlusion. */
export const VERT = 11;
type V3 = [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export class Mesh {
  v: number[] = []; i: number[] = [];
  get n() { return this.v.length / VERT; }
  vert(p: V3, n: V3, flut: number, u: number, v: number, layer: number, ao: number) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], flut, u, v, layer, ao); }
}
export interface PlantLod { leaf: Mesh; bark: Mesh }

const BARK = { [B.smooth]: MAT.barkSmooth, [B.rough]: MAT.barkRough, [B.palm]: MAT.barkPalm, [B.mossy]: MAT.barkMossy, [B.rock]: MAT.rock } as Record<number, number>;

function tube(m: Mesh, path: V3[], rad: number[], sides: number, layer: number, tile = 1.1, mod?: (th: number, k: number) => number, ao: (k: number) => number = () => 1) {
  const s0 = m.n, nU = Math.max(1, Math.round((6.2832 * rad[0]) / tile));
  let len = 0, ref: V3 = [1, 0, 0.13];
  for (let k = 0; k < path.length; k++) {
    const d = nrm(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]));
    if (k) len += Math.hypot(...sub(path[k], path[k - 1]));
    if (Math.abs(d[0] * ref[0] + d[1] * ref[1] + d[2] * ref[2]) > 0.95) ref = [0.1, 0, 1];
    const a = nrm(crs(d, ref)), b = crs(d, a);
    for (let j = 0; j <= sides; j++) {
      const th = ((j % sides) / sides) * 6.28318, f = mod ? mod(th, k) : 1, c = Math.cos(th), s = Math.sin(th), n = nrm([a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]);
      let nn = n;
      if (mod) { const e = 0.08, g = (mod(th + e, k) - mod(th - e, k)) / (2 * e * f), t: V3 = [-a[0] * s + b[0] * c, -a[1] * s + b[1] * c, -a[2] * s + b[2] * c]; nn = nrm(add(n, t, -g)); }
      m.vert(add(path[k], n, rad[k] * f), nn, 0, (j / sides) * nU, len / tile, layer, ao(k));
    }
  }
  const w = sides + 1;
  for (let k = 0; k < path.length - 1; k++) for (let j = 0; j < sides; j++) { const p = s0 + k * w + j; m.i.push(p, p + 1, p + w, p + 1, p + w + 1, p + w); }
}

/** A leafy strip that starts at p, goes along d and droops. */
function strip(m: Mesh, p: V3, d: V3, up: V3, len: number, w: number, seg: number, droop: number, layer: number, ao0: number, ao1: number, flut: number, cup = 0, out?: V3, outK = 0) {
  const s0 = m.n; let q = p, dir = nrm(d);
  const side = nrm(crs(dir, up)), cols = cup ? 3 : 2;
  for (let k = 0; k <= seg; k++) {
    const t = k / seg, n0 = nrm(crs(side, dir)), n = out ? nrm(mix3(n0, out, outK)) : n0;
    for (let c = 0; c < cols; c++) {
      const u = cols === 3 ? c / 2 : c, x = (u - 0.5) * w, lift = cup * w * Math.abs(u - 0.5) * 2;
      const nn = cup ? nrm(add(n, side, -(u - 0.5) * 2 * cup)) : n;
      m.vert(add(add(q, side, x), n0, lift), nn, flut * (0.25 + 0.75 * t), u, t, layer, lerp(ao0, ao1, t));
    }
    q = add(q, dir, len / seg);
    dir = nrm([dir[0], dir[1] - droop / seg, dir[2]]);
  }
  for (let k = 0; k < seg; k++) for (let c = 0; c < cols - 1; c++) { const a = s0 + k * cols + c; m.i.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols); }
}
/** A flat card centred on p. */
function card(m: Mesh, p: V3, n: V3, size: number, rot: number, layer: number, ao: number, flut: number, out: V3) {
  const a0 = nrm(crs(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b0 = crs(n, a0), c = Math.cos(rot), s = Math.sin(rot);
  const a: V3 = [a0[0] * c + b0[0] * s, a0[1] * c + b0[1] * s, a0[2] * c + b0[2] * s], b = crs(n, a), s0 = m.n;
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) m.vert(add(add(p, a, (u - 0.5) * size), b, (v - 0.5) * size), out, flut, u, v, layer, ao);
  m.i.push(s0, s0 + 1, s0 + 2, s0 + 1, s0 + 3, s0 + 2);
}
const bez = (a: V3, b: V3, c: V3, t: number): V3 => add(add([0, 0, 0], a, (1 - t) * (1 - t)), add([b[0] * 2 * t * (1 - t), b[1] * 2 * t * (1 - t), b[2] * 2 * t * (1 - t)], c, t * t));

function tree(K: Kind, ax: ReturnType<typeof trunkAxis>, lod: number): PlantLod {
  const r = ax.r, tx = ax.tx, tz = ax.tz, trunkAt = ax.at;
  const leaf = new Mesh(), bark = new Mesh(), H = K.h, R = K.crown!, bl = BARK[K.bark!], big = K.k! >= 0.5 && K.h > 25, banyan = K.k === 2;
  const rad = (t: number) => K.r * (1 - 0.72 * t) * (1 + 0.55 * Math.exp((-t * H) / (K.r * 2.2)));
  const nb = big || banyan ? 5 + Math.floor(r() * 3) : 0, bph = r() * 6.28, bamp = big ? 1.5 * K.k! + 0.3 : banyan ? 0.9 : 0;
  const segs = [16, 9, 5, 3][lod], sides = [big || banyan ? 28 : 12, big ? 10 : 7, 5, 4][lod];
  const path: V3[] = [], rr: number[] = [], ts: number[] = [];
  for (let k = 0; k <= segs; k++) { const t = Math.pow(k / segs, big && lod < 2 ? 1.9 : 1.25); ts.push(t); path.push(trunkAt(t)); rr.push(rad(t)); }
  path[0][1] = -0.8;
  tube(bark, path, rr, sides, bl, 1.5, nb && lod < 2 ? (th, k) => 1 + bamp * Math.exp((-ts[k] * H) / (K.r * 3.4)) * Math.pow(0.5 + 0.5 * Math.cos(nb * th + bph), 4) + 0.05 * Math.sin(th * 3 + ts[k] * 6) : undefined, (k) => 0.55 + 0.45 * smooth(0, 1.4, ts[k] * H));
  const y0 = K.base! * H, cy = (y0 + H) / 2, ry = (H - y0) / 2 * 1.12, C: V3 = add([tx, 0, tz], [0, cy, 0]);
  const cl: { p: V3; d: V3; ao: number }[] = [], prim = Math.round(lerp(8, 13, sat(R / 12))), cs = lerp(0.92, 1.5, sat((R - 3) / 9)) * (K.leaf === L.small ? 1.12 : 1);
  for (let i = 0; i < prim; i++) {
    const f = (i + 0.5) / prim, az = i * 2.39996 + r() * 0.7, t0 = lerp(K.base! * 0.92, 0.93, Math.pow(f, 0.8)) / 0.9 * 0.97;
    const el = K.k === 1 ? lerp(0.1, 0.75, f * f) : lerp(-0.35, 1.25, f) + (r() - 0.5) * 0.3, q = R * (0.72 + 0.32 * r());
    const a = trunkAt(Math.min(0.97, t0)), e: V3 = [C[0] + Math.cos(az) * Math.cos(el) * q, C[1] + Math.sin(el) * ry * (K.k === 1 ? 0.95 : 0.92), C[2] + Math.sin(az) * Math.cos(el) * q];
    if (e[1] < a[1] - R * 0.1) e[1] = a[1] + R * 0.12;
    const mid: V3 = [lerp(a[0], e[0], 0.55), lerp(a[1], e[1], 0.35) + R * 0.04, lerp(a[2], e[2], 0.55)], br = rad(Math.min(0.95, t0)) * (0.42 + 0.14 * r());
    if (lod < 3) { const n = [6, 4, 2][lod], pp: V3[] = [], pr: number[] = []; for (let k = 0; k <= n; k++) { pp.push(bez(a, mid, e, k / n)); pr.push(br * (1 - 0.85 * (k / n)) + 0.012); } tube(bark, pp, pr, [7, 5, 3][lod], bl, 0.9, undefined, () => 0.7); }
    const ns = Math.max(3, Math.round(R * 0.62));
    for (let j = 0; j < ns; j++) {
      const t = lerp(0.3, 1, (j + 0.6 * r()) / ns), s = bez(a, mid, e, t), sd = j % 2 ? 1 : -1, L2 = R * (0.52 - 0.28 * t) * (0.7 + 0.6 * r());
      const od = nrm(sub(e, a)), pd = nrm(crs(od, [0, 1, 0])), dir = nrm(add(add(mix3(od, [0, 0, 0], 0.35), pd, sd * (0.8 + 0.4 * r())), [0, 1, 0], (r() - 0.25) * 0.7));
      const en = add(s, dir, L2);
      if (lod < 2) tube(bark, [s, add(add(s, dir, L2 * 0.5), [0, 1, 0], L2 * 0.05), en], [br * (1 - 0.8 * t) * 0.5 + 0.01, 0.025 + br * 0.08, 0.01], lod ? 3 : 4, bl, 0.6, undefined, () => 0.6);
      const nc = Math.max(3, Math.round((L2 / cs) * 3.6));
      for (let c = 0; c < nc; c++) {
        const u = (c + 0.7) / nc, p = add(add(s, dir, L2 * u), [(r() - 0.5), (r() - 0.35) * 0.9, (r() - 0.5)], cs * 1.15);
        const o = [(p[0] - C[0]) / R, (p[1] - C[1]) / ry, (p[2] - C[2]) / R] as V3, d = Math.hypot(...o);
        cl.push({ p, d: nrm(add(add(dir, nrm(o), 0.7), [r() - 0.5, (r() - 0.3) * 0.9, r() - 0.5], 0.9)), ao: sat(0.28 + 0.62 * smooth(0.35, 1, d) + 0.22 * o[1]) });
      }
    }
  }
  if (banyan) for (let i = 0; i < (lod < 2 ? 22 : 8); i++) {
    const az = r() * 6.28, d = R * (0.12 + 0.55 * r()), x = Math.cos(az) * d, z = Math.sin(az) * d, w = 0.03 + 0.1 * r() * r(), top = y0 + r() * 3;
    tube(bark, [[x, -0.5, z], [x * 0.96, top * 0.5, z * 0.98], [x * 0.86, top, z * 0.86]], [w * 1.5, w, w * 1.3], lod ? 4 : 6, bl, 0.7);
  }
  if (lod < 3) for (let i = 0; i < PERCHES; i++) { const q = perchLimb(KINDS.indexOf(K), ax.variant, i), at = (t: number): V3 => [q.x + q.dx * q.len * t, q.y + q.len * t * q.rise, q.z + q.dz * q.len * t]; /* past the perch the limb bends up, forks and ends in leaves */ const sd = i % 2 ? 1 : -1, l = q.len, tip = add(at(1.5), [q.dz * sd * l * 0.14, l * 0.16, -q.dx * sd * l * 0.14]), t2 = add(at(1.38), [-q.dz * sd * l * 0.26, l * 0.1, q.dx * sd * l * 0.26]); tube(bark, lod < 2 ? [at(-0.06), at(0.5), at(1), add(at(1.25), [0, l * 0.035, 0]), tip] : [at(0), at(1), tip], lod < 2 ? [q.r * 1.25, q.r * 0.82, q.r * 0.5, q.r * 0.3, 0.006] : [q.r, q.r * 0.5, 0.01], lod ? 4 : 7, bl, 0.8, undefined, () => 0.75); if (lod < 2) { tube(bark, [at(1.02), t2], [q.r * 0.36, 0.006], 4, bl, 0.8, undefined, () => 0.7); for (const [p, o] of [[tip, sub(tip, at(1.2))], [t2, sub(t2, at(1))], [at(1.22), [q.dz * sd, 0.5, -q.dx * sd]]] as [V3, V3][]) { const d = nrm(o); strip(leaf, add(p, d, -cs * 0.25), d, [0, 1, 0], cs * 0.85, cs * 0.85, lod ? 1 : 2, 0.5, K.leaf!, 0.6, 0.95, 1, 0, nrm([d[0], 0.7, d[2]]), 0.5); } } }
  // Fewer, larger clusters at distance, always a subset of the near ones, so the crown keeps its shape.
  const step = [1, 2, 9, 30][lod], grow = [1, 1.45, 3.1, 5.4][lod], far = lod >= 2, lay = far ? (K.leaf === L.small || K.leaf === L.long ? L.clumpFine : L.clump) : K.leaf!;
  for (let i = 0; i < cl.length; i += step) {
    const c = cl[i], o = nrm([(c.p[0] - C[0]) / R, (c.p[1] - C[1]) / ry * 1.1 + 0.25, (c.p[2] - C[2]) / R]), s = cs * grow * (0.8 + 0.45 * r());
    if (far) { card(leaf, mix3(c.p, C, lod === 3 ? 0.12 : 0.03), nrm(add(o, [r() - 0.5, r() - 0.5, r() - 0.5], 1.1)), s * 1.12, r() * 6.28, lay, c.ao, 0.35, o); if (lod === 2) card(leaf, c.p, nrm([r() - 0.5, 0.4 + r(), r() - 0.5]), s, r() * 6.28, lay, c.ao, 0.35, o); continue; }
    const up = nrm([r() - 0.5, 1, r() - 0.5]), p = add(c.p, c.d, -s * 0.45);
    strip(leaf, p, c.d, up, s, s, lod ? 1 : 2, 0.55, lay, c.ao * 0.75, c.ao, 1, 0, o, 0.62);
    if (lod === 0) strip(leaf, add(p, [r() - 0.5, r() - 0.5, r() - 0.5], s * 0.35), nrm(add(c.d, [r() - 0.5, r() - 0.5, r() - 0.5], 1.2)), nrm(crs(c.d, up)), s * 0.9, s * 0.9, 1, 0.4, lay, c.ao * 0.7, c.ao, 1, 0, o, 0.62);
  }
  return { leaf, bark };
}

function fronds(leaf: Mesh, K: Kind, r: Rng, lod: number, at: V3, n: number, len: number, wide: number, el0: number, el1: number, droop: number, cup: number) {
  const step = [1, 1, 2, 3][lod], seg = [6, 3, 2, 1][lod], g = [1, 1.05, 1.35, 1.8][lod];
  for (let i = 0; i < n; i += step) {
    const f = i / n, az = i * 2.39996 + r() * 0.4, el = lerp(el0, el1, f) + (r() - 0.5) * 0.2, d: V3 = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], l = len * (0.8 + 0.35 * r());
    strip(leaf, add(at, d, 0.03 * len), d, [0, 1, 0], l, wide * l * g, seg, droop * (0.8 + 0.5 * r()), K.leaf!, 0.45, 1, 0.8, lod < 2 ? cup : 0);
  }
}

function build(kind: number, variant: number, lod: number): PlantLod {
  const K = KINDS[kind], r = rng(hash(kind, variant, 99)), leaf = new Mesh(), bark = new Mesh(), H = K.h, bl = BARK[K.bark ?? 0];
  const none = { leaf, bark };
  switch (K.form) {
    case 'tree': return tree(K, trunkAxis(kind, variant), lod);
    case 'palm': case 'treefern': {
      const b = r() * 6.28, le = H * 0.1 * r(), n = [10, 6, 3, 2][lod], top: V3 = [Math.cos(b) * le, H, Math.sin(b) * le], pp: V3[] = [], pr: number[] = [];
      for (let k = 0; k <= n; k++) { const t = k / n; pp.push([top[0] * t * t, H * t - (k ? 0 : 0.4), top[2] * t * t]); pr.push(K.r * (1.15 - 0.3 * t + 0.5 * Math.exp(-t * H * 2.5))); }
      tube(bark, pp, pr, [10, 7, 5, 4][lod], bl, K.form === 'palm' ? 0.8 : 0.4);
      const tf = K.form === 'treefern', raf = K.name === 'raffia';
      fronds(leaf, K, r, lod, top, K.k!, K.crown!, tf ? 0.42 : raf ? 0.36 : 0.52, tf ? -0.1 : -0.25, raf ? 1.35 : 1.15, tf ? 1.0 : raf ? 1.15 : 1.5, 0.14);
      if (!tf && lod < 2) for (let i = 0; i < 3; i++) fronds(leaf, { ...K, tint: undefined }, r, 2, add(top, [0, -0.25, 0]), 1, K.crown! * 0.6, 0.35, -1.1, -1.1, 0.5, 0);
      return none;
    }
    case 'bamboo': {
      const n = [K.k!, K.k!, 9, 5][lod];
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, d = 0.13 * Math.sqrt(i) + 0.1, h = H * (0.7 + 0.4 * r()), be = 0.8 + 2.4 * r(), x = Math.cos(a) * d, z = Math.sin(a) * d, pp: V3[] = [], pr: number[] = [], m = [8, 5, 3, 2][lod];
        for (let k = 0; k <= m; k++) { const t = k / m; pp.push([x + Math.cos(a) * be * Math.pow(t, 2.5), h * t * (1 - 0.06 * t * t) - (k ? 0 : 0.3), z + Math.sin(a) * be * Math.pow(t, 2.5)]); pr.push(0.045 * (1 - 0.75 * t) * [1, 1, 1.3, 1.8][lod]); }
        tube(bark, pp, pr, [8, 5, 3, 3][lod], MAT.cane, 0.38);
        const c = [13, 8, 5, 4][lod];
        for (let k = 0; k < c; k++) { const t = lerp(0.35, 1, (k + r()) / c), q = Math.min(m - 0.001, t * m), p = mix3(pp[q | 0], pp[(q | 0) + 1], q % 1), g = r() * 6.28, d2: V3 = nrm([Math.cos(g), 0.35 - r() * 0.5, Math.sin(g)]), s = [0.95, 1.25, 1.7, 2.3][lod]; strip(leaf, p, d2, [0, 1, 0], s, s * 0.9, lod ? 1 : 2, 0.9, K.leaf!, 0.55 + 0.4 * t, 0.6 + 0.4 * t, 1, 0, nrm([d2[0], 0.6, d2[2]]), 0.5); }
      }
      return none;
    }
    case 'snag': {
      const n = [9, 6, 3, 2][lod], pp: V3[] = [], pr: number[] = [], a = r() * 6.28;
      for (let k = 0; k <= n; k++) { const t = k / n; pp.push([Math.cos(a) * t * t * 0.7, H * t - (k ? 0 : 0.5), Math.sin(a) * t * t * 0.7]); pr.push(K.r * (1 - 0.45 * t) * (k === n ? 0.55 : 1)); }
      tube(bark, pp, pr, [11, 7, 5, 4][lod], bl, 1, lod < 2 ? (th, k) => 1 + 0.12 * Math.sin(th * 3 + k) + (k === n ? 0.5 * Math.sin(th * 5) : 0) : undefined);
      const c = [46, 26, 14, 7][lod];
      for (let i = 0; i < c; i++) { const t = Math.pow(r(), 0.8) * 0.95, g = r() * 6.28, o: V3 = [Math.cos(g), 0.15, Math.sin(g)], p: V3 = [Math.cos(a) * t * t * 0.7 + o[0] * K.r * 0.8, H * t + 0.5, Math.sin(a) * t * t * 0.7 + o[2] * K.r * 0.8], s = [0.8, 1.05, 1.4, 2][lod]; strip(leaf, p, nrm([o[0] * 0.5, -1, o[2] * 0.5]), o, s, s * 0.8, 1, -0.3, K.leaf!, 0.7, 0.9, 0.7, 0, o, 0.5); }
      return none;
    }
    case 'liana': {
      const m = [3, 3, 2, 1][lod];
      for (let i = 0; i < m; i++) {
        const n = [16, 9, 5, 3][lod], pp: V3[] = [], pr: number[] = [], a = r() * 6.28, b = 0.3 + r() * 0.8, f = 1 + r() * 2;
        for (let k = 0; k <= n; k++) { const t = k / n, s = Math.sin(t * Math.PI); pp.push([Math.cos(a) * b * s + 0.22 * Math.sin(t * 9 * f) * s, H * t - 0.2, Math.sin(a) * b * s + 0.22 * Math.cos(t * 7 * f) * s]); pr.push([0.035, 0.022, 0.015][i] * [1, 1.1, 1.5, 2][lod]); }
        tube(bark, pp, pr, [6, 4, 3, 3][lod], bl, 0.4);
        const c = [15, 9, 6, 4][lod];
        for (let k = 0; k < c; k++) { const t = lerp(0.18, 1, r()), q = Math.min(n - 0.001, t * n), p = mix3(pp[q | 0], pp[(q | 0) + 1], q % 1), g = r() * 6.28, s = [0.75, 1, 1.35, 1.9][lod], o: V3 = [Math.cos(g), 0.3, Math.sin(g)]; strip(leaf, p, nrm([o[0] * 0.6, -0.9, o[2] * 0.6]), o, s, s * 0.7, 1, 0.1, K.leaf!, 0.65, 0.9, 1, 0, o, 0.4); }
      }
      return none;
    }
    case 'log': {
      const n = [10, 6, 3, 2][lod], pp: V3[] = [], pr: number[] = [];
      for (let k = 0; k <= n; k++) { const t = k / n; pp.push([(t - 0.5) * H, K.r * 0.72, 0.12 * Math.sin(t * 4 + variant * 2)]); pr.push(K.r * (1 - 0.28 * t)); }
      tube(bark, pp, pr, [14, 9, 6, 4][lod], bl, 1.3, lod < 2 ? (th, k) => 1 + 0.07 * Math.sin(th * 4 + k * 0.7) : undefined, () => 0.85);
      for (const e of [0, n]) { // broken ends
        const s0 = bark.n, c = pp[e], sd = e ? 1 : -1, q = [14, 9, 6, 4][lod];
        bark.vert(add(c, [sd * -0.12, 0, 0]), [sd, 0, 0], 0, 0.5, 0.5, MAT.barkRough, 0.35);
        for (let j = 0; j <= q; j++) { const th = (j / q) * 6.2832; bark.vert(add(c, [0, Math.cos(th) * pr[e], Math.sin(th) * pr[e]]), [sd, 0, 0], 0, 0.5 + 0.4 * Math.cos(th), 0.5 + 0.4 * Math.sin(th), MAT.barkRough, 0.6); }
        for (let j = 0; j < q; j++) bark.i.push(s0, s0 + 1 + j, s0 + 2 + j);
      }
      const c = [16, 9, 5, 0][lod];
      for (let i = 0; i < c; i++) { const t = r(), g = r() * 6.28, s = [0.42, 0.5, 0.75, 1][lod]; strip(leaf, [(t - 0.5) * H, K.r * 1.6, (r() - 0.5) * K.r], nrm([Math.cos(g), 0.9, Math.sin(g)]), [0, 1, 0], s, s * 0.45, lod ? 1 : 3, 1.6, K.leaf!, 0.6, 1, 0.8); }
      return none;
    }
    case 'rock': {
      const N = [12, 7, 4, 2][lod], sx = 0.8 + 0.5 * r(), sz = 0.8 + 0.5 * r(), sy = K.k ? 0.34 : 0.72, o1 = r() * 50, o2 = r() * 50;
      const cut: [V3, number][] = Array.from({ length: 13 }, () => [nrm([r() - 0.5, (r() - 0.35) * 0.9, r() - 0.5]), 0.66 + 0.24 * r()]); // broken faces
      const pos = (d: V3): V3 => {
        let q = 1 + 0.12 * Math.sin(d[0] * 3 + o1) * Math.sin(d[2] * 3.3 + o2) + 0.05 * Math.sin(d[1] * 9 + o1) * Math.sin(d[0] * 8);
        for (const [n, h] of cut) { const dt = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (dt * q > h) q = lerp(q, h / dt, 0.96); }
        return [d[0] * q * K.r * sx, d[1] * q * K.r * sy + K.r * sy * 0.35, d[2] * q * K.r * sz];
      };
      for (let f = 0; f < 6; f++) {
        const s0 = bark.n;
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
          const u = Math.tan(((i / N) * 2 - 1) * 0.7854), v = Math.tan(((j / N) * 2 - 1) * 0.7854), q = ([[1, v, -u], [-1, v, u], [u, 1, -v], [u, -1, v], [u, v, 1], [-u, v, -1]] as V3[])[f], d = nrm(q);
          const t1 = nrm(crs(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t2 = crs(d, t1), e = 0.09, p = pos(d), n = nrm(crs(sub(pos(nrm(add(d, t2, e))), pos(nrm(add(d, t2, -e)))), sub(pos(nrm(add(d, t1, e))), pos(nrm(add(d, t1, -e))))));
          const s = n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0 ? -1 : 1;
          bark.vert(p, [n[0] * s, n[1] * s, n[2] * s], 0, (i / N) * 0.45 + f * 0.31, (j / N) * 0.45 + f * 0.17, bl, 0.45 + 0.55 * smooth(-0.1, 0.5, p[1]));
        }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = s0 + j * (N + 1) + i; bark.i.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
      }
      return none;
    }
    case 'fern': case 'dwarfpalm': fronds(leaf, K, r, lod, [0, 0, 0], K.k!, K.crown! * 1.15, K.form === 'fern' ? 0.4 : 0.5, 0.35, 1.25, 1.5, 0.12); return none;
    case 'brom': fronds(leaf, K, r, lod, [0, 0, 0], K.k!, K.crown! * 1.2, 0.55, 0.15, 1.3, 0.7, 0.35); return none;
    case 'broad': {
      const n = K.k!, ear = K.leaf === L.ear, gin = K.name === 'ginger';
      for (let i = 0; i < n; i += [1, 1, 2, 2][lod]) {
        const f = i / n, az = i * 2.39996 + r() * 0.5, sl = gin ? H * (0.25 + 0.75 * f) : H * (0.45 + 0.4 * r()), o: V3 = [Math.cos(az), 0, Math.sin(az)];
        const tip: V3 = gin ? [Math.cos(i % 2 ? 0.4 : 3.5) * 0.05, sl, 0.1 * f] : [o[0] * sl * 0.3, sl, o[2] * sl * 0.3];
        if (lod < 2 && (!gin || i === n - 1)) tube(leaf, [[0, 0, 0], mix3([0, 0, 0], [tip[0] * 0.4, tip[1], tip[2] * 0.4], 0.6), tip], [K.name === 'banana' ? 0.05 : 0.016, K.name === 'banana' ? 0.03 : 0.012, 0.008], 4, L.solid, 1, undefined, () => 0.16);
        const l = K.crown! * (0.85 + 0.35 * r()) * [1, 1, 1.25, 1.4][lod], el = ear ? -0.35 + 0.3 * r() : lerp(0.35, 1.15, f), d: V3 = [o[0] * Math.cos(el), Math.sin(el), o[2] * Math.cos(el)];
        strip(leaf, ear ? add(tip, d, -l * 0.22) : tip, d, [0, 1, 0], l, l * (ear ? 0.95 : 0.95), [6, 3, 1, 1][lod], ear ? 0.45 : 1.35, K.leaf!, 0.65, 1, 0.6, lod < 2 ? 0.13 : 0);
      }
      return none;
    }
    case 'shrub': {
      const n = K.k!;
      if (lod < 2) for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); tube(bark, [[0, -0.05, 0], [Math.cos(a) * 0.08 * H, H * 0.45, Math.sin(a) * 0.08 * H], [Math.cos(a) * 0.2 * H, H * 0.85, Math.sin(a) * 0.2 * H]], [0.014, 0.01, 0.005], 3, MAT.barkSmooth, 0.4); }
      for (let i = 0; i < n; i += [1, 1, 2, 3][lod]) { const f = (i + 0.5) / n, az = i * 2.39996, q = K.crown! * 0.5 * Math.sin(Math.PI * (0.15 + 0.8 * f)), p: V3 = [Math.cos(az) * q * 0.4, H * lerp(0.12, 0.82, f), Math.sin(az) * q * 0.4], d = nrm([Math.cos(az), lerp(0.1, 1.1, f), Math.sin(az)]), s = K.crown! * 0.95 * (0.8 + 0.4 * r()) * [1, 1.05, 1.4, 1.8][lod]; strip(leaf, p, d, [0, 1, 0], s, s, lod ? 1 : 2, 0.9, K.leaf!, 0.45 + 0.3 * f, 0.7 + 0.3 * f, 0.9); }
      return none;
    }
    case 'grass': for (let i = 0; i < [K.k!, 4, 2, 1][lod]; i++) { const a = i * 1.05 + r() * 0.5, c = Math.cos(a), s = Math.sin(a), h = H * (0.8 + 0.4 * r()); strip(leaf, [(r() - 0.5) * 0.18 - s * 0.05, -0.02, (r() - 0.5) * 0.18 + c * 0.05], nrm([s * 0.25, 1, -c * 0.25]), [s, 0.3, -c], h, h * 1.15, lod ? 1 : 3, -0.05, K.leaf!, 0.35, 1, 1.1, 0, [0, 1, 0], 0.5); } return none;
    case 'cover': case 'litter': for (let i = 0; i < [K.k!, 3, 2, 1][lod]; i++) { const a = r() * 6.28, q = K.crown! * 0.55 * r(), dead = K.form === 'litter', s = K.crown! * (0.8 + 0.6 * r()) * [1, 1.2, 1.5, 2][lod], y = dead ? 0.045 + 0.02 * i : H * (0.35 + 0.75 * r()); card(leaf, [Math.cos(a) * q, y, Math.sin(a) * q], nrm([(r() - 0.5) * (dead ? 0.2 : 0.65), 1, (r() - 0.5) * (dead ? 0.2 : 0.65)]), s, r() * 6.28, K.leaf!, 0.85, dead ? 0 : 0.4, [0, 1, 0]); } return none;
    case 'flower': for (let i = 0; i < [4, 3, 2, 1][lod]; i++) { const a = i * 0.8 + r() * 0.3, c = Math.cos(a), s = Math.sin(a), h = H * (0.85 + 0.3 * r()); strip(leaf, [0, 0, 0], nrm([s * 0.12, 1, -c * 0.12]), [s, 0, -c], h, h * 0.95, 1, 0, K.leaf!, 0.5, 1, 1); } return none;
    case 'shroom': {
      if (lod > 1) return none;
      for (let i = 0; i < K.k!; i++) {
        const a = i * 2.4, d = 0.05 * Math.sqrt(i) * 1.6, h = H * (0.45 + 0.7 * r()), c = K.crown! * 0.3 * (0.6 + 0.8 * r()), x = Math.cos(a) * d, z = Math.sin(a) * d, n = lod ? 6 : 10;
        const prof: [number, number][] = [[0.22, 0], [0.18, 0.8], [1, 0.72], [0.95, 0.86], [0.62, 1.06], [0.01, 1.14]];
        tube(leaf, prof.map(([, y]) => [x, h * y, z] as V3), prof.map(([q]) => q * c), n, L.solid, 1, undefined, (k) => [0.5, 0.6, 0.55, 1, 1, 0.9][k]);
      }
      return none;
    }
  }
  return none;
}

export interface PlantOut { leafV: Float32Array; leafI: Uint32Array; barkV: Float32Array; barkI: Uint32Array }
export function buildPlant(kind: number, variant: number, lod: number): PlantOut {
  const p = build(kind, variant, lod);
  return { leafV: new Float32Array(p.leaf.v), leafI: new Uint32Array(p.leaf.i), barkV: new Float32Array(p.bark.v), barkI: new Uint32Array(p.bark.i) };
}
