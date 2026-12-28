import { Body, M, add, cross, mixV, norm, sub, type RGB, type Sec, type V3 } from './sdf';
import { headSpace, sight } from './beast';
import { clamp, lerp, sat, smooth } from '../sim/rng';
import type { Def } from './species';

/** Fish, river dolphin and turtles. Outlines are measured on photos: x runs from the tail to the snout, y down, in hundredths of the picture's width. */
export const SWIM: Record<string, Def> = {};
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Smooth curve through rows [x, a, b, ..], the same one that Body.loft draws. */
const curve = (rows: number[][]) => {
  const X = rows.map((r) => r[0]), n = X.length, m = rows.map((r, i) => r.map((_, k) => { const a = rows[Math.max(0, i - 1)], c = rows[Math.min(n - 1, i + 1)], d = (c[k] - a[k]) / (c[0] - a[0]); if (i === 0 || i === n - 1) return d; const l = (r[k] - a[k]) / (r[0] - a[0]), q = (c[k] - r[k]) / (c[0] - r[0]); return l * q <= 0 ? 0 : Math.sign(d) * Math.min(Math.abs(d), 3 * Math.abs(l), 3 * Math.abs(q)); }));
  return (x: number, k: number) => { let i = 0; while (i < n - 2 && x > X[i + 1]) i++; const h = X[i + 1] - X[i], t = clamp((x - X[i]) / h, 0, 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * rows[i][k] + (t3 - 2 * t2 + t) * h * m[i][k] + (3 * t2 - 2 * t3) * rows[i + 1][k] + (t3 - t2) * h * m[i + 1][k]; };
};
/** Point at share t of an open line, rounded through its corners. */
const along = (P: V3[], t: number): V3 => { const n = P.length - 1, u = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i, q = [-1, 0, 1, 2].map((k) => P[clamp(i + k, 0, n)]); return [0, 1, 2].map((c) => 0.5 * (2 * q[1][c] + (q[2][c] - q[0][c]) * f + (2 * q[0][c] - 5 * q[1][c] + 4 * q[2][c] - q[3][c]) * f * f + (3 * q[1][c] - q[0][c] - 3 * q[2][c] + q[3][c]) * f * f * f)) as V3; };
/** Length along an ellipse from its top to the angle of the point. */
const arc = (x: number, y: number, w: number, h: number) => { const a = Math.atan2(Math.abs(x) / w, y / h); let s = 0; for (let i = 0; i < 14; i++) { const q = ((i + 0.5) / 14) * a; s += Math.hypot(w * Math.cos(q), h * Math.sin(q)); } return (s * a) / 14; };

/** Thin skin on rays between a base line and an edge line. w(s, t) = bone weights at share s of the base and t of the ray. */
interface Fin { base: V3[]; edge: V3[]; rays: number; col: (s: number, t: number) => RGB; w: (s: number, t: number) => [string, number][]; /** Rays bend backwards by this share of their length. */ bow?: number; /** 0 glassy .. 1 solid */ solid: number; rag?: number; n?: [number, number] }
function fin(b: Body, f: Fin, lod: number) {
  const [S0, T0] = f.n ?? [Math.min(30, f.rays * 2), 8], k = lod < 1.5 ? 1 : lod < 3 ? 0.45 : 0.2, S = Math.max(4, Math.round(S0 * k)), T = Math.max(3, Math.round(T0 * k)), s0 = b.ex.length, P: V3[] = [];
  for (let i = 0; i <= S; i++) for (let j = 0; j <= T; j++) { const s = i / S, t = j / T, a = along(f.base, s), e = along(f.edge, s), d = sub(e, a), m = Math.hypot(...d), side = norm(sub(along(f.base, Math.min(1, s + 0.06)), along(f.base, Math.max(0, s - 0.06)))); P.push(add(add(a, d, t), side, -Math.sin(t * Math.PI) * m * (f.bow ?? 0.06))); }
  const at = (i: number, j: number) => P[clamp(i, 0, S) * (T + 1) + clamp(j, 0, T)];
  for (let i = 0; i <= S; i++) for (let j = 0; j <= T; j++) { const s = i / S, t = j / T, ds = sub(at(i + 1, j), at(i - 1, j)), dt = sub(at(i, j + 1), at(i, j - 1)), id = b.vert(at(i, j), norm(cross(ds, dt)), f.col(s, t), M.feather, 0, 0, lerp(0.7, 1, sat(t * 3)), norm(dt), [t, s * f.rays, f.rag ?? 0.12, f.solid]); b.ex[id].bw = f.w(s, t).filter((q) => q[1] > 0.004).sort((p, q) => q[1] - p[1]).map(([n, w]) => [b.id(n), w]); }
  for (let i = 0; i < S; i++) for (let j = 0; j < T; j++) { const a = s0 + i * (T + 1) + j; b.exI.push(a, a + 1, a + T + 1, a + 1, a + T + 2, a + T + 1); }
}
/** Lids and lips made by the shared eye code get the skin of the head. */
const ownSkin = (b: Body, from: number, ext: (p: V3) => number[]) => { for (let i = from; i < b.ex.length; i++) { const e = b.ex[i]; if (e.mat === M.skin || e.mat === M.wet) { e.mat = M.scale; e.ext = ext(e.pos); } } };

type P2 = [number, number];
interface MedFin { base: P2[]; edge: P2[]; rays: number; col: (s: number, t: number) => RGB; solid: number; bow?: number; rag?: number }
interface PairFin extends Omit<MedFin, 'base' | 'edge'> { base: P2[]; /** x, y, distance out from the skin */ edge: [number, number, number][] }
interface Fish {
  L: number; /** Tail tip, snout tip, middle line. */ box: [number, number, number];
  /** [x, back, belly, half width, squareness]; ahead of the mouth corner the third number is the lip. */ body: number[][]; jaw: number[][]; cap: [number, number, number];
  /** Joints: root, neck, jaw hinge. */ at: [number, number, number, number]; tailX: number; nTail: number;
  eye: { at: P2; r: number; iris: RGB; irisR?: number; dir?: V3; lid: RGB; deep?: number; open?: number };
  /** Rear edge of the gill cover, from top to throat. */ gill: P2[]; cheek: [number, number, number, number];
  /** Length of a scale at the thickest place, scale rows from back to belly. */ scale: [number, number];
  dors: MedFin; adi?: MedFin; anal: MedFin; caud: MedFin; pec: PairFin; pel: PairFin;
  paint: (x: number, y: number, n: V3, head: number, bone: string) => RGB; voxel: number; pat: number; dark: RGB; more?: (b: Body, h: FishTools) => void; lat?: number;
}
interface FishTools { s: number; Z: (x: number) => number; Y: (y: number) => number; skin: (x: number, y: number, side: number, bone?: 'head' | 'jaw') => V3; jw: Body }
function fish(id: string, o: Fish) {
  const [x0, x1, ym] = o.box, s = o.L / (x1 - x0), xc = (x0 + x1) / 2, Z = (x: number) => (x - xc) * s, Y = (y: number) => (ym - y) * s, prof = curve(o.body), jprof = curve(o.jaw);
  SWIM[id] = { pattern: o.pat, dark: o.dark, rough: 1, gait: {}, build() {
    const b = new Body(); b.defMat = M.scale; b.furLen = 0; b.voxel = o.voxel; b.meta.size = Math.min(1, o.L * 0.4); b.meta.sh = o.L / 3.15; b.meta.fishL = o.L; b.mark = () => [0, 0, 0, 0];
    const [hx, gx, jx, jy] = o.at, N = o.nTail, P = (x: number, y: number, out = 0): V3 => [out * s, Y(y), Z(x)], mid = (x: number) => (prof(x, 1) + prof(x, 2)) / 2;
    b.j('hips', null, P(hx, mid(hx))); b.j('head', 'hips', P(gx, mid(gx))); b.j('jaw', 'head', P(jx, jy)); b.j('mouth', 'head', P(x1 - 1, prof(x1 - 2, 2)));
    const tx = (i: number) => lerp(hx, o.tailX, (i - 0.45) / N); let pr = 'hips'; for (let i = 1; i <= N; i++) { b.j('tail' + i, pr, P(tx(i), mid(tx(i)))); pr = 'tail' + i; }
    b.j('caud1', pr, P(o.tailX - 0.5, mid(o.tailX))); b.j('caud2', 'caud1', P(lerp(o.tailX, x0, 0.45), mid(o.tailX)));
    const bone = (x: number) => { let i = 0; if (x > (gx + hx) / 2) return 'head'; while (i < N && x < (tx(i + 1) + (i === 0 ? hx : tx(i))) / 2) i++; return i === 0 ? 'hips' : 'tail' + i; };
    const soft = (x: number): [string, number][] => { const h = 3.2, m = new Map<string, number>(); for (const [d, w] of [[-h, 0.25], [0, 0.5], [h, 0.25]]) { const n = bone(x + d); m.set(n, (m.get(n) ?? 0) + w); } return [...m]; };
    const sec = (c: (x: number, k: number) => number, r: number[], bn: string): Sec => ({ bone: bn, p: [Y((c(r[0], 1) + c(r[0], 2)) / 2), Z(r[0])], w: r[3] * s, t: ((r[2] - r[1]) / 2) * s, b: ((r[2] - r[1]) / 2) * s, n: r[4] ?? 2.1 });
    /** Ahead of the jaw hinge head and jaw are half shapes, widest at the lip, so that the closed mouth is one smooth head. */ const half = (c: (x: number, k: number) => number, r: number[], bn: string, up: boolean): Sec => { const l = c(r[0], up ? 2 : 1); return { bone: bn, p: [Y(l), Z(r[0])], w: r[3] * s, t: (up ? l - r[1] : 0.6) * s, b: (up ? 0.6 : r[2] - l) * s, n: r[4] ?? 2.25 }; };
    const jw = b.part(); b.loft(0, o.body.map((r) => (r[0] > jx - 0.6 ? half(prof, r, 'head', true) : sec(prof, r, bone(r[0])))), o.cap[0] * s, o.cap[1] * s, { k: 0.8 * s }); jw.loft(0, o.jaw.map((r, i) => half(jprof, r, i === 0 ? 'head' : 'jaw', false)), 2 * s, o.cap[2] * s, { k: 0.5 * s });
    const skin = (x: number, y: number, side: number, bn: 'head' | 'jaw' = 'head'): V3 => { const B = bn === 'jaw' ? jw : b, c = curve(bn === 'jaw' ? o.jaw : o.body), m = (c(x, 1) + c(x, 2)) / 2; for (let i = 0; i < 20; i++) { const p = B.hit([side * o.L * 0.3, Y(lerp(y, m, i / 20)), Z(x)], [-side, 0, 0], o.L * 0.3); if (p[0] * side > 0.02 * s) return p; } return [side * 0.1 * s, Y(m), Z(x)]; };
    // gill cover: a plate that lifts at its rear edge, with a real groove behind it
    b.both((q, Q) => { const [cx, cy, rx, ry] = o.cheek, c = skin(cx, cy, q); b.j('gill' + Q, 'head', skin(cx + rx * 0.85, cy, q)); b.ell('gill' + Q, [c[0] - q * 1.1 * s, c[1], c[2]], [1.5 * s, ry * s, rx * s], [0, q * -0.05, 0], { k: 1.6 * s });
      for (let i = 0; i < 9; i++) { const g = (k: number) => { const e = along(o.gill.map(([x, y]) => [x, y, 0] as V3), k / 9), p = skin(e[0] - 0.35, e[1], q); return add(p, [q, 0, 0], 0.18 * s); }; b.cone('head', g(i), g(i + 1), 0.42 * s, 0.42 * s, { cut: true, k: 0.5 * s }); } });
    const n0 = b.ex.length, e = o.eye, ep = skin(e.at[0], e.at[1], 1); sight(b, ep, e.dir ?? [0.97, 0.12, 0.12], (e.r / 0.66) * s, { iris: e.iris, slit: 0, lid: e.lid, open: [0.76, 0.76], irisR: 1, wide: 0.82, round: 1.3, deep: e.deep ?? 0.74, socket: 0.62, rim: mix(e.lid, [0.02, 0.02, 0.02], 0.5) }); ownSkin(b, n0, () => [0, 0, 0, 1]);
    b.both((q, Q) => { const mk = (f: PairFin, j: string) => { const base = f.base.map(([x, y]) => add(skin(x, y, q), [-q, 0, 0], 0.5 * s)), c = base[base.length >> 1], tip = along(f.edge.map(([x, y, z]) => [c[0] + q * z * s, Y(y), Z(x)] as V3), 0.4); b.j(j + Q, bone(f.base[0][0]) === 'head' ? 'hips' : bone(f.base[0][0]), c); b.j(j + '2' + Q, j + Q, mixV(c, tip, 0.45)); return { base, c }; }; const A = mk(o.pec, 'pec'), B = mk(o.pel, 'pel'); (b as any)['pf' + Q] = [A, B]; });
    b.j('dors', bone(o.dors.base[1][0]), P(...o.dors.base[0])); b.j('anal', bone(o.anal.base[1][0]), P(...o.anal.base[0])); const h: FishTools = { s, Z, Y, skin, jw }; o.more?.(b, h);
    b.late = (lod) => {
      const med = (f: MedFin, j: string | null) => fin(b, { ...f, base: f.base.map(([x, y]) => P(x, y)), edge: f.edge.map(([x, y]) => P(x, y)), w: (u, t) => { const x = along(f.base.map(([a, c]) => [a, c, 0] as V3), u)[0], k = j ? t * 0.6 : 0; return [...soft(x).slice(0, 2).map(([n, w], _i, a) => [n, (w / a.reduce((q, r) => q + r[1], 0)) * (1 - k)] as [string, number]), ...(j ? [[j, k] as [string, number]] : [])]; } }, lod);
      med(o.dors, 'dors'); med(o.anal, 'anal'); if (o.adi) med(o.adi, null);
      fin(b, { ...o.caud, base: o.caud.base.map(([x, y]) => P(x, y)), edge: o.caud.edge.map(([x, y]) => P(x, y)), n: [36, 10], w: (_u, t) => { const a = smooth(0, 0.35, t), c = smooth(0.35, 1, t); return [['tail' + N, 1 - a], ['caud1', a * (1 - c)], ['caud2', a * c]]; } }, lod);
      b.both((q, Q) => { const [A, B] = (b as any)['pf' + Q]; [[o.pec, 'pec', A], [o.pel, 'pel', B]].forEach(([f, j, a]: any) => fin(b, { ...f, base: a.base, edge: f.edge.map(([x, y, z]: number[]) => [a.c[0] + q * z * s, Y(y), Z(x)]), w: (_u, t) => { const c = smooth(0.15, 1, t); return [[j + Q, 1 - c], [j + '2' + Q, c]]; } }, lod)); });
    };
    // scale rows: v from the back line to the belly, u towards the tail; scales shrink with the body
    const girth = (x: number) => (prof(x, 2) - prof(x, 1)) / 2 + prof(x, 3), gm = Math.max(...o.body.map((r) => girth(r[0]))), U: number[] = []; let u = 0; for (let i = 0; i <= 200; i++) { const x = lerp(x1, x0, i / 200); U.push(u); u += (x1 - x0) / 200 / (o.scale[0] * Math.pow(Math.max(0.12, girth(x) / gm), 0.75)); }
    const G = o.gill.map(([x, y]) => [x, y, 0] as V3), GP = Array.from({ length: 25 }, (_, i) => along(G, i / 24)), gillD = (x: number, y: number) => { let d = 1e9, sg = 1; for (let i = 0; i < 24; i++) { const a = GP[i], c = GP[i + 1], ex = c[0] - a[0], ey = c[1] - a[1], t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey), 0, 1), dx = x - a[0] - ex * t, dy = y - a[1] - ey * t, m = Math.hypot(dx, dy); if (m < d) { d = m; sg = Math.sign(dx * ey - dy * ex) || 1; } } return d * sg; };
    const px = (p: V3): P2 => [p[2] / s + xc, ym - p[1] / s];
    b.mark = (p) => { const [x, y] = px(p), i = clamp(((x1 - x) / (x1 - x0)) * 200, 0, 199.99), k = Math.floor(i), w = Math.max(0.3, prof(x, 3)), t = (prof(x, 2) - prof(x, 1)) / 2, c = (prof(x, 2) + prof(x, 1)) / 2; return [(arc(p[0] / s, c - y, w, t) / arc(0, -1, w, t)) * o.scale[1], lerp(U[k], U[k + 1], i - k), 0, clamp(gillD(x, y) / 4, -1, 1)]; };
    b.paint = (p, n, bn) => { const [x, y] = px(p); return o.paint(x, y, n, smooth(-0.5, 0.5, gillD(x, y)), bn); }; jw.paint = b.paint; jw.mark = (p) => { const m = b.mark(p, [0, 1, 0], 'jaw'); return [m[0], m[1], 0, 1]; };
    const fx = o.gill[1][0] - 3; b.fine = [{ axis: 2, from: Z(fx), to: 9, k: 0.6 }]; return b;
  } };
}
/** Teeth along the lip. */
const teeth = (b: Body, bone: string, pts: V3[], len: number, r: number, dir: V3, col: RGB) => { for (const p of pts) b.tube(bone, [add(p, dir, -len * 0.3), add(p, dir, len * 0.4), add(p, dir, len)], [r, r * 0.72, r * 0.06], col, M.horn, 6); };

// Red-bellied piranha: a high disc with a blunt head and a heavy lower jaw that stands out in front.
fish('piranha', {
  L: 0.28, box: [4, 96.6, 29], voxel: 0.0019, pat: 41, dark: [0.02, 0.022, 0.026], at: [62, 79, 88, 31], tailX: 18, nTail: 5, cap: [1, 1.7, 2.0], scale: [0.8, 44],
  body: [[14.6, 26.2, 32.2, 0.25], [17, 25.6, 32.8, 0.9], [20, 25.4, 33, 1.3], [25, 24.3, 33.8, 2.0], [30, 21.8, 37.4, 2.9], [35, 19.2, 41.2, 3.8], [40, 15.8, 44.2, 4.6], [45, 12.6, 46.3, 5.2], [50, 10.3, 47.5, 5.7], [55, 8.9, 48.4, 6.1], [60, 8.3, 48.8, 6.4], [65, 8.2, 48.5, 6.5], [70, 8.8, 47.3, 6.5], [75, 10.1, 45, 6.3], [80, 12.5, 41.6, 5.9], [84, 15.1, 37.6, 5.4], [87, 17.4, 33.4, 4.8], [89.5, 19.6, 31, 4.2], [91.5, 21.8, 29.9, 3.6], [93, 24, 29.2, 2.8]],
  jaw: [[80, 31, 41.2, 5.0], [84, 30.6, 39.6, 4.9], [87, 30.4, 38.3, 4.6], [90, 30, 36.9, 4.1], [92.5, 29.2, 35.6, 3.4], [94.6, 28.6, 34, 2.5]],
  eye: { at: [87.5, 24.3], r: 1.65, iris: [0.6, 0.09, 0.025], lid: [0.055, 0.065, 0.08], dir: [0.95, 0.1, 0.28] }, gill: [[77.5, 18.6], [73.5, 20.5], [70.6, 26], [70.4, 32], [72.4, 38], [76.5, 41.6], [82, 42]], cheek: [77.5, 30, 7.2, 10.5],
  dors: { base: [[49, 11.6], [42, 15.6], [34.6, 20.6]], edge: [[45.5, 8], [38.6, 3.6], [34.5, 9.5], [32.3, 17]], rays: 24, col: (s, t) => mix([0.05, 0.055, 0.06], [0.15, 0.15, 0.14], t * (0.3 + s * 0.7)), solid: 0.72, bow: 0.1, rag: 0.1 },
  adi: { base: [[27.5, 23.9], [25, 24.9]], edge: [[26.2, 21.8], [23.4, 23]], rays: 3, col: () => [0.05, 0.055, 0.06], solid: 1, rag: 0 },
  anal: { base: [[44.5, 45.6], [35, 40.4], [24.4, 32.6]], edge: [[42.5, 50], [38.2, 53.4], [31, 45], [22.6, 35.4]], rays: 42, col: (s, t) => mix([0.34, 0.045, 0.015], [0.035, 0.026, 0.03], smooth(0.45, 0.95, t) * 0.9 + 0.2 * s), solid: 0.85, bow: 0.02, rag: 0.08 },
  caud: { base: [[19.5, 25.6], [17.4, 29.2], [19.5, 32.9]], edge: [[13.5, 21], [5.2, 18.6], [6.2, 23], [9.2, 30], [7.6, 37], [8.8, 44.4], [15, 38.4]], rays: 38, col: (_s, t) => mix([0.075, 0.08, 0.085], [0.028, 0.03, 0.036], smooth(0.2, 0.9, t)), solid: 0.8, bow: 0.0, rag: 0.08 },
  pec: { base: [[76, 39.6], [75, 42.4]], edge: [[66, 43.6, 3.6], [64.5, 46, 3.2], [67.5, 47.4, 2.0], [71, 46.4, 1.2]], rays: 18, col: (_s, t) => mix([0.24, 0.05, 0.02], [0.07, 0.045, 0.04], t), solid: 0.6, bow: 0.05 },
  pel: { base: [[59.5, 47.4], [58.6, 48.1]], edge: [[55.4, 52.6, 1.8], [53.4, 52, 1.8], [54.6, 49.4, 1.2]], rays: 7, col: () => [0.36, 0.08, 0.035], solid: 0.7 },
  paint: (x, y, _n, hd, bn) => {
    const up = smooth(23, 10, y - smooth(60, 25, x) * 9), low = smooth(33, 47, y + smooth(50, 84, x) * 7 - smooth(56, 26, x) * 9), side: RGB = mix([0.13, 0.15, 0.13], [0.06, 0.08, 0.085], smooth(66, 24, x)), c = mix(mix(side, [0.05, 0.062, 0.08], up), [0.5, 0.085, 0.018], low * 0.95);
    const head = mix(mix([0.13, 0.13, 0.1], [0.05, 0.065, 0.085], smooth(28, 17, y)), [0.42, 0.1, 0.03], smooth(35, 42, y) * 0.8), lip: RGB = [0.075, 0.09, 0.11]; return mix(c, bn === 'jaw' || x > 90 ? mix(head, lip, smooth(87, 92, x)) : head, hd);
  },
  more: (b, h) => { const { s, skin, jw } = h; b.both((q) => {
    // lips, nostril, saw-like teeth
    const up: V3[] = [90.6, 91.8, 92.9].map((x, i) => skin(x, 29.2 - i * 0.35, q)), lo: V3[] = [89.8, 91.4, 93, 94.4].map((x, i) => skin(x, 31.2 - i * 0.45, q, 'jaw')); for (let i = 0; i < 2; i++) b.cone('head', up[i], up[i + 1], 0.4 * s, 0.45 * s, { k: 0.8 * s }); for (let i = 0; i < 3; i++) jw.cone('jaw', lo[i], lo[i + 1], 0.42 * s, 0.55 * s, { k: 0.9 * s });
    const no = skin(91.1, 23.4, q); b.ell('head', no, [0.5 * s, 0.42 * s, 0.42 * s], [0, 0, 0], { cut: true, k: 0.25 * s, col: [0.02, 0.02, 0.025] });
    teeth(b, 'jaw', [91, 91.9, 92.8, 93.7, 94.5].map((x) => add(skin(x, 30, q, 'jaw'), [-q * 0.55 * s, 0.35 * s, 0])), 0.95 * s, 0.42 * s, [0, 1, 0], [0.5, 0.46, 0.36]); }); },
});

// Arapaima: a long thick log, flat bony head, all the fins at the far end.
fish('arapaima', {
  L: 2.2, box: [2.6, 98.2, 14.2], voxel: 0.0095, pat: 42, dark: [0.55, 0.06, 0.03], at: [63, 79, 88.5, 18.4], tailX: 9.5, nTail: 7, cap: [0.8, 1.1, 1.2], scale: [1.75, 15],
  body: [[7.6, 16.4, 20.2, 0.25], [9, 15.5, 21, 0.6], [12, 13.4, 22, 1.1], [15, 11.6, 23, 1.6], [20, 9, 23.7, 2.4], [25, 7.3, 23.8, 3.3], [30, 6.3, 23.4, 4.1], [35, 5.7, 22.9, 4.8], [42, 5.2, 22.4, 5.5], [50, 5, 22, 5.9], [57, 5.3, 21.7, 6.0], [63, 6.1, 21.4, 5.9], [69, 7.4, 21, 5.6], [74, 8.9, 20.7, 5.2], [78, 10.5, 20.5, 4.9], [82, 12.0, 20.3, 4.5], [85.5, 13.0, 20, 4.0, 2.4], [88.5, 13.8, 19.2, 3.5, 2.5], [91, 14.6, 18.3, 3.0, 2.6], [93.5, 15.3, 17.7, 2.5, 2.7], [95.5, 15.8, 17.3, 2.0, 2.7], [96.6, 16.05, 17.1, 1.6, 2.6]],
  jaw: [[84, 18.4, 20.3, 3.7], [87, 18.3, 20.2, 3.5], [90, 17.9, 20, 3.1], [92.5, 17.4, 19.7, 2.75], [94.8, 17.0, 19.1, 2.3], [96.6, 16.7, 18.3, 1.7]],
  eye: { at: [90.7, 16], r: 0.55, iris: [0.2, 0.17, 0.1], lid: [0.09, 0.085, 0.065], dir: [0.9, 0.3, 0.2] }, gill: [[82.5, 12.4], [79.2, 13.4], [77.3, 16], [77.4, 18.4], [79.4, 20.4], [83, 20.6]], cheek: [81.8, 16.6, 3.8, 3.4],
  dors: { base: [[26, 8.2], [17, 11.2], [9.5, 15.8]], edge: [[22.5, 6.2], [15.5, 6], [9, 7.6], [4.2, 11.4]], rays: 50, col: (s, t) => mix([0.09, 0.08, 0.07], mix([0.26, 0.04, 0.02], [0.05, 0.022, 0.02], t), 0.35 + 0.65 * s), solid: 0.97, bow: 0.03, rag: 0.05 },
  anal: { base: [[31, 22.7], [19, 22.6], [9.5, 20.4]], edge: [[27.5, 25.3], [18, 27.4], [10.5, 28.3], [4.8, 25.8]], rays: 44, col: (s, t) => mix([0.08, 0.065, 0.06], mix([0.24, 0.036, 0.02], [0.04, 0.02, 0.02], t), 0.35 + 0.65 * s), solid: 0.97, bow: 0.03, rag: 0.05 },
  caud: { base: [[9.6, 15.9], [8.9, 18.2], [9.6, 20.6]], edge: [[6, 12.8], [3.3, 15], [2.7, 18.4], [3.4, 22], [6.2, 24.4]], rays: 34, col: (_s, t) => mix([0.38, 0.06, 0.025], [0.12, 0.02, 0.014], t), solid: 0.95, rag: 0.06 },
  pec: { base: [[77.4, 18.4], [75.6, 19.6]], edge: [[72, 23.4, 4.6], [69.6, 24.6, 3.6], [69.8, 22.8, 2.2], [72.5, 21.4, 1.2]], rays: 18, col: (_s, t) => mix([0.2, 0.2, 0.17], [0.1, 0.095, 0.09], t), solid: 0.85, bow: 0.08 },
  pel: { base: [[45, 21.4], [43.6, 22]], edge: [[40, 24.6, 2.6], [38, 24.8, 2], [39, 23, 1]], rays: 7, col: () => [0.13, 0.11, 0.1], solid: 0.9 },
  paint: (x, y, n, hd, bn) => { const back = smooth(0.1, 0.85, n[1]), bel = smooth(-0.35, -0.85, n[1]), rear = smooth(58, 12, x), c = mix(mix([0.135, 0.15, 0.135], [0.085, 0.085, 0.062], back), [0.26, 0.26, 0.21], bel * (1 - rear)), r = mix(c, [0.062, 0.05, 0.052], rear * 0.75), head = mix(mix([0.12, 0.112, 0.08], [0.09, 0.08, 0.052], back), [0.36, 0.36, 0.25], Math.max(smooth(18.4, 19.4, y) * smooth(0.35, -0.15, n[1]), bn === 'jaw' ? smooth(17.8, 18.8, y) : 0)); return mix(r, head, hd); },
  more: (b, h) => { const { s, skin, jw, Y, Z } = h; b.both((q) => {
    const X = [88.8, 90.5, 92.3, 94, 95.6, 96.9], ly = (x: number) => lerp(18.4, 16.75, smooth(88, 97, x)), up = X.map((x) => add(skin(Math.min(x, 96.5), ly(Math.min(x, 96.5)) - 0.3, q), [0, 0, x > 96.6 ? 0.5 * s : 0])), lo = X.map((x) => skin(x, ly(x) + 0.35, q, 'jaw')); for (let i = 0; i < 5; i++) { b.cone('head', up[i], up[i + 1], 0.24 * s, 0.27 * s, { k: 0.3 * s }); jw.cone('jaw', lo[i], lo[i + 1], 0.24 * s, 0.32 * s, { k: 0.35 * s }); }
    // two short tubes of the nostrils
    const no = b.hit([q * 1.0 * s, Y(8), Z(95.3)], [0, -1, 0], 1); b.tube('head', [add(no, [0, -0.1 * s, 0]), add(no, [0, 0.3 * s, 0.15 * s])], [0.14 * s, 0.1 * s], [0.4, 0.3, 0.2], M.horn, 6); }); },
});

// Goliath tigerfish: a silver torpedo with a head like a trap.
fish('tigerfish', {
  L: 1.4, box: [2, 98.2, 24], voxel: 0.0068, pat: 43, dark: [0.03, 0.032, 0.036], at: [63, 81, 91.4, 30.6], tailX: 17.5, nTail: 6, cap: [1, 0.9, 1.0], scale: [1.4, 16],
  body: [[13, 19, 25.6, 0.25], [15.5, 18.1, 26.6, 0.9], [18.5, 17.9, 26.2, 1.5], [22, 17.3, 26.2, 2.1], [26, 16.1, 27.6, 2.8], [30, 14.9, 29.8, 3.6], [35, 13.8, 32.4, 4.6], [40, 13, 34.1, 5.5], [46, 12.3, 35.4, 6.4], [52, 11.8, 36.5, 7.1], [58, 11.6, 37.4, 7.5], [64, 12.2, 37.7, 7.6], [70, 13.6, 37.2, 7.3], [75, 15.5, 36.3, 6.7], [79, 17.3, 35.6, 6.1], [83, 19.6, 35, 5.4], [86, 21.4, 34.4, 4.7], [89, 23.1, 32.6, 3.95], [91.5, 24.7, 30.6, 3.3], [93.5, 26, 30.1, 2.7], [95.4, 27.2, 29.9, 2.15], [96.8, 27.9, 29.8, 1.7]],
  jaw: [[87, 30.6, 34.3, 3.9], [89.5, 30.9, 33.9, 3.6], [92, 30.9, 33.6, 3.0], [94, 30.7, 33.3, 2.5], [96, 30.5, 32.9, 2.05], [97.1, 30.3, 32.5, 1.8]],
  eye: { at: [90.8, 26.7], r: 1.0, iris: [0.4, 0.38, 0.25], lid: [0.22, 0.2, 0.15], dir: [0.95, 0.2, 0.22] }, gill: [[85.6, 21.7], [82, 24], [79.8, 27.4], [79.9, 30.4], [81.4, 33.6], [85.2, 35]], cheek: [84.6, 29, 4.6, 5],
  dors: { base: [[57.6, 12.4], [51, 12.8], [45, 13.4]], edge: [[52, 8.2], [39.8, 3.4], [44, 8.4], [43, 12]], rays: 18, col: (_s, t) => mix([0.2, 0.18, 0.17], [0.13, 0.12, 0.12], t), solid: 0.55, bow: 0.05, rag: 0.14 },
  adi: { base: [[28, 16.2], [24.6, 17.3]], edge: [[25.6, 13.6], [22, 14.6]], rays: 4, col: () => [0.05, 0.05, 0.055], solid: 1, rag: 0 },
  anal: { base: [[34.6, 31.6], [29, 28.6], [23.8, 26]], edge: [[31.5, 36], [25.2, 39.6], [26.6, 33], [22.8, 28.8]], rays: 26, col: (_s, t) => mix([0.26, 0.21, 0.13], [0.15, 0.115, 0.065], t), solid: 0.6, bow: 0.05, rag: 0.1 },
  caud: { base: [[17.8, 18], [15.4, 22.2], [17.8, 26.4]], edge: [[10, 10.4], [2.4, 4.4], [6.6, 14.6], [10.6, 22], [6.6, 29.6], [2.4, 39.4], [10.4, 33.6]], rays: 40, col: (s, t) => mix([0.2, 0.18, 0.17], mix([0.14, 0.13, 0.13], [0.45, 0.04, 0.02], smooth(0.52, 0.62, s) * smooth(1, 0.93, s)), smooth(0.25, 0.75, t)), solid: 0.62, rag: 0.14 },
  pec: { base: [[79, 33.2], [78, 35]], edge: [[69, 37.6, 5.6], [67.4, 38.6, 4.6], [71, 38.2, 2.8], [74.5, 37, 1.4]], rays: 22, col: (_s, t) => mix([0.24, 0.23, 0.22], [0.14, 0.145, 0.16], t), solid: 0.6, bow: 0.05 },
  pel: { base: [[56.8, 36.4], [54.6, 36.8]], edge: [[47.4, 42.8, 3], [45.2, 43.4, 2.6], [48.4, 40, 1.6], [50.4, 38, 0.8]], rays: 18, col: (_s, t) => mix([0.26, 0.21, 0.13], [0.15, 0.115, 0.065], t), solid: 0.6 },
  paint: (_x, y, n, hd) => { const back = smooth(0.05, 0.85, n[1]), bel = smooth(-0.25, -0.8, n[1]), c = mix(mix([0.2, 0.195, 0.19], [0.085, 0.09, 0.1], back), [0.4, 0.38, 0.3], bel), head = mix(mix([0.3, 0.25, 0.145], [0.2, 0.18, 0.125], back), [0.42, 0.37, 0.24], Math.max(bel, smooth(31, 34, y) * 0.8)); return mix(c, head, hd); },
  more: (b, h) => { const { s, skin, jw } = h; b.both((q) => {
    const cl = (x: number) => Math.min(x, 96.7); // gums swell between the teeth
    for (let i = 0; i < 9; i++) { const x = lerp(92.6, 97, i / 8); b.ell('head', add(skin(cl(x), 29.5, q), [-q * 0.35 * s, 0, x > 96.7 ? 0.4 * s : 0]), [0.5 * s, 0.6 * s, 0.36 * s], [0, 0, 0], { k: 0.4 * s }); if (i % 2 === 0) jw.ell('jaw', add(skin(x, 31.1, q, 'jaw'), [-q * 0.35 * s, 0, 0]), [0.5 * s, 0.5 * s, 0.6 * s], [0, 0, 0], { k: 0.45 * s }); }
    const col: RGB = [0.62, 0.5, 0.24]; [92.9, 93.7, 94.6, 95.5, 96.3, 97].forEach((x, i) => teeth(b, 'head', [add(skin(cl(x), 29.8, q), [-q * 0.22 * s, 0.25 * s, x > 96.7 ? 0.3 * s : 0])], [1.0, 1.4, 1.5, 1.7, 1.9, 1.5][i] * s, 0.2 * s, [0, -1, 0.12], col)); [93.3, 94.2, 95.1, 96, 96.8, 97.6].forEach((x, i) => teeth(b, 'jaw', [add(skin(x, 30.9, q, 'jaw'), [-q * 0.12 * s, -0.25 * s, 0])], [0.9, 1.2, 1.4, 1.6, 1.8, 1.7][i] * s, 0.19 * s, [0, 1, 0.12], col));
    const no = skin(93.7, 26.9, q); b.ell('head', no, [0.3 * s, 0.26 * s, 0.3 * s], [0, 0, 0], { cut: true, k: 0.2 * s, col: [0.12, 0.08, 0.05] }); }); },
});

// Giant carp: high shoulders behind a sloping head, thick lips with barbels, scales like coins.
fish('carp', {
  L: 1.2, box: [0.6, 98.8, 17.5], voxel: 0.0062, pat: 44, dark: [0.05, 0.043, 0.025], at: [64, 80, 91, 24.4], tailX: 14.5, nTail: 6, cap: [1, 1.0, 0.9], scale: [2.25, 13],
  body: [[11, 13.6, 23.2, 0.3], [13, 12.8, 24, 0.9], [16, 12.6, 24, 1.6], [20, 12.5, 24, 2.3], [25, 11.9, 24.9, 3.2], [30, 10.4, 26.4, 4.2], [35, 8.4, 28.2, 5.1], [40, 6.6, 29.6, 6.0], [46, 4.8, 30.8, 6.8], [52, 3.4, 31.7, 7.5], [58, 2.5, 32.3, 8.0], [64, 2.2, 32.6, 8.3], [70, 2.7, 32.5, 8.2], [75, 4.1, 32.1, 7.8], [79, 6.2, 31.4, 7.4], [83, 9.2, 30.3, 6.9], [86, 11.4, 29.4, 6.3], [89, 13.3, 27.6, 5.5], [91.5, 14.9, 25.3, 4.8], [94, 16.7, 24, 4.0], [96, 18.5, 23.3, 3.2], [97.5, 20.2, 22.9, 2.5]],
  jaw: [[84, 25, 30, 5.7], [87.5, 24.8, 29.1, 5.2], [90.5, 24.6, 28.4, 4.5], [93, 24.2, 27.7, 3.7], [95, 23.9, 27.0, 3.0], [96.4, 23.7, 26.3, 2.4]],
  eye: { at: [87.6, 17.6], r: 1.2, iris: [0.5, 0.3, 0.1], lid: [0.09, 0.075, 0.04], dir: [0.93, 0.15, 0.3] }, gill: [[82, 11.6], [78.4, 13.6], [75.9, 18], [75.7, 22], [77.2, 26.6], [81, 29.8], [86, 30]], cheek: [80.6, 20.8, 5.4, 7.6],
  dors: { base: [[62.5, 3.2], [46, 5.6], [29, 11.6]], edge: [[60.4, -1.2], [55, -4.4], [46, 0.2], [36, 4.4], [25.6, 8.8]], rays: 34, col: (_s, t) => mix([0.11, 0.085, 0.035], [0.2, 0.115, 0.045], t), solid: 0.72, bow: 0.05, rag: 0.09 },
  anal: { base: [[36, 28], [32, 26.6], [28.6, 25.2]], edge: [[31.4, 33], [25.4, 33.6], [25, 29.4], [25.6, 26.6]], rays: 16, col: (_s, t) => mix([0.32, 0.16, 0.045], [0.4, 0.1, 0.02], t), solid: 0.72, bow: 0.05, rag: 0.12 },
  caud: { base: [[15.4, 12.8], [13, 18.4], [15.4, 23.8]], edge: [[8, 7.6], [1, 2.6], [5, 10.4], [8.6, 18.3], [5, 26.4], [1, 34], [8, 29.2]], rays: 40, col: (s, t) => mix([0.15, 0.11, 0.045], mix([0.17, 0.09, 0.04], [0.36, 0.1, 0.03], smooth(0.4, 0.9, s)), t), solid: 0.72, rag: 0.12 },
  pec: { base: [[76.6, 27.4], [75, 30]], edge: [[68, 31.6, 7], [64.6, 34.4, 6.4], [66, 36, 4.4], [70, 35.4, 2.4]], rays: 24, col: (_s, t) => mix([0.22, 0.15, 0.065], [0.18, 0.08, 0.035], t), solid: 0.7, bow: 0.06 },
  pel: { base: [[60, 31.4], [57.6, 32]], edge: [[52.4, 38, 4.4], [49.6, 38.6, 3.8], [51, 35.6, 2], [53, 34, 1]], rays: 17, col: (_s, t) => mix([0.3, 0.17, 0.055], [0.32, 0.1, 0.025], t), solid: 0.72 },
  paint: (x, y, n, hd, bn) => { const back = smooth(0.1, 0.8, n[1]), bel = smooth(-0.1, -0.75, n[1]), c = mix(mix([0.4, 0.255, 0.085], [0.17, 0.12, 0.042], back), [0.56, 0.4, 0.18], bel), head = mix(mix([0.19, 0.14, 0.06], [0.065, 0.054, 0.028], Math.max(back, smooth(20, 13, y - (x - 85) * 0.5))), [0.5, 0.37, 0.19], smooth(24, 28.5, y)); return mix(c, bn === 'jaw' || x > 94 ? mix(head, [0.4, 0.25, 0.13], smooth(92, 96, x) * smooth(19.5, 22.5, y)) : head, hd); },
  more: (b, h) => { const { s, skin, jw } = h; b.both((q) => {
    const X = [92.4, 94, 95.6, 97.2], up = X.map((x) => add(skin(x, lerp(24.2, 22.4, (x - 92.4) / 4.8), q), [0, 0, x > 97 ? 0.6 * s : 0])), lo = [92.4, 94, 95.4, 96.4].map((x) => skin(x, lerp(25, 24.4, (x - 92.4) / 4), q, 'jaw')); for (let i = 0; i < 3; i++) { b.cone('head', up[i], up[i + 1], 0.4 * s, 0.7 * s, { k: 0.9 * s }); jw.cone('jaw', lo[i], lo[i + 1], 0.35 * s, 0.6 * s, { k: 0.8 * s }); }
    const bar = (x: number, y: number, l: number) => { const p = skin(x, y, q); const C: V3[] = [[-0.3, 0, 0], [0.25, -0.2, -0.1], [0.55, -0.45, -0.1], [0.6, -0.7, 0.05], [0.5, -0.88, 0.3], [0.3, -1, 0.6]]; b.tube('head', C.map((c) => add(p, [q * c[0] * s, c[1] * l * s, c[2] * s])), [0.27, 0.24, 0.19, 0.15, 0.1, 0.03].map((r) => r * s), [0.36, 0.22, 0.09], M.wet, 9); }; bar(93.2, 23.4, 3); bar(95.4, 21.9, 1.6);
    const no = skin(92.6, 17.6, q); b.ell('head', no, [0.5 * s, 0.4 * s, 0.5 * s], [0, 0, 0], { cut: true, k: 0.3 * s, col: [0.05, 0.045, 0.03] }); }); },
});

// Amazon river dolphin. Hundredths of its length from the fluke notch (0) to the tip of the beak (100); y up from the middle line.
SWIM.dolphin = { pattern: 40, dark: [0.17, 0.18, 0.21], rough: 1, gait: {}, build(young) {
  const f = young ? 0.5 : 1, L = 2.3 * f, s = L / 100, hs = young ? 1.22 : 1, bk = young ? 0.72 : 1, b = new Body(), Z = (x: number) => (x - 50) * s, P = (x: number, y: number, z: number): V3 => [x * s, y * s, Z(z)]; b.defMat = M.scale; b.furLen = 0; b.voxel = 0.0115 * f; b.meta.size = f; b.meta.sh = L / 2.92; b.meta.fishL = L; const k = 2 * s, fat = young ? 1.06 : 1;
  /** Head: everything ahead of the neck grows with hs, the beak shrinks with bk. */ const hz = (z: number) => 79 + (Math.min(z, 91.6) - 79) * hs + Math.max(0, z - 91.6) * hs * bk, hy = (y: number) => y * hs;
  b.j('hips', null, P(0, -0.4, 46)); b.j('chest', 'hips', P(0, -0.4, 60)); b.j('neck1', 'chest', P(0, -0.4, 73)); b.j('head', 'neck1', P(0, -0.2, 80)); b.j('jaw', 'head', P(0, hy(-0.7), hz(84.4))); b.j('mouth', 'head', P(0, hy(-1.4), hz(99))); const T = [38, 30.5, 23.5, 17, 11, 5.5]; let pr = 'hips'; T.forEach((z, i) => { b.j('tail' + (i + 1), pr, P(0, -0.3, z)); pr = 'tail' + (i + 1); }); b.j('fluke1', pr, P(0, -0.1, 1.5)); b.j('blow', 'head', P(0, hy(4.6), hz(84.5)));
  const sec = (bone: string, z: number, t: number, bt: number, w: number, n = 2.15): Sec => ({ bone, p: [((t + bt) / 2) * s, Z(z)], w: w * s, t: ((t - bt) / 2) * s, b: ((t - bt) / 2) * s, n });
  b.loft(0, [sec('tail6', 2.5, 1.0, -1.15, 1.05), sec('tail6', 6, 1.75, -2.1, 0.95), sec('tail5', 11, 2.7, -3.2, 1.35), sec('tail4', 17, 3.9, -4.6, 2.2), sec('tail3', 24, 5.2 * fat, -6.3 * fat, 3.6), sec('tail2', 31, 6.5 * fat, -7.9 * fat, 5.1 * fat), sec('tail1', 38, 7.6 * fat, -9.1 * fat, 6.5 * fat), sec('hips', 46, 8.4 * fat, -9.9 * fat, 7.6 * fat), sec('hips', 54, 8.7 * fat, -10.1 * fat, 8.1 * fat), sec('chest', 61, 8.4, -9.7, 8.1), sec('chest', 67, 7.7, -9.0, 7.6), sec('neck1', 72, 6.8, -8.1, 6.8), sec('neck1', 76, 6.0, -7.3, 6.0), sec('head', 79.5, 5.6 * hs, -6.6 * hs, 5.5 * hs)], 2 * s, 3 * s, { k });
  // the round forehead overhangs the beak; the lip line runs from below the eye to the tip
  const lip = (z: number) => -0.75 - 0.055 * (z - 85) + 0.5 * smooth(87, 83.4, z), two = (bone: string, z: number, t: number, bt: number, w: number, n: number): Sec => ({ bone, p: [hy(lip(z)) * s, Z(hz(z))], w: w * hs * s, t: t * hs * s, b: bt * hs * s, n }), H = (z: number, t: number, w: number, n = 2.3): Sec => two('head', z, t - lip(z), 0.3, w, n), J = (z: number, bt: number, w: number, n = 2.25): Sec => two(z < 84 ? 'head' : 'jaw', z, 0.3, lip(z) - bt, w, n), jw = b.part();
  b.loft(0, [sec('head', hz(80), hy(5.5), hy(-3.5), 5.5 * hs), H(82, 5.3, 5.3), H(84, 5.3, 4.9), H(86, 5.35, 4.4), H(87.6, 5.05, 3.8), H(89, 4.3, 3.1), H(90.2, 3.1, 2.45), H(91.4, 1.75, 1.95), H(93, 1.0, 1.55), H(95.5, 0.55, 1.28), H(98, 0.22, 1.1), H(99.4, 0.02, 0.98)], 2 * s, 0.75 * s * hs, { k: 0.7 * k });
  jw.loft(0, [J(79.5, -6.5, 5.3), J(82, -6.2, 5.0), J(84.4, -5.7, 4.5), J(86.6, -4.9, 3.8), J(88.6, -3.9, 2.95), J(90.4, -3.2, 2.2), J(92, -2.85, 1.7), J(95, -2.7, 1.3), J(98, -2.75, 1.1), J(99.3, -2.72, 0.95)], 2 * s, 0.7 * s * hs, { k: 0.5 * k });
  b.both((q) => { b.ell('head', P(3.4 * q * hs, hy(0.6), hz(84.6)), [2.1 * s * hs, 2.1 * s * hs, 3.2 * s * hs], [0, q * -0.25, 0], { k }); b.ell('head', P(1.9 * q * hs, hy(3.4), hz(87.2)), [2.4 * s * hs, 2.0 * s * hs, 2.2 * s * hs], [0, 0, 0], { k }); });
  // long low ridge on the back
  b.slab([['tail2', -6 * s], ['tail1', 1 * s], ['hips', 7 * s]], { o: P(0, 7.2, 38), X: [0, 0, 1], Y: [0, 1, 0] }, ([[-10, -2.5], [-6.5, 0.2], [-3.4, 2.6], [-1.4, 3.5], [1.4, 3.1], [6, 2.2], [12, 1.4], [17, -1.5]] as P2[]).map(([x, y]) => [x * s, y * s]), 0.16 * s, 0.9 * s, 3.2 * s, { k: 1.6 * k });
  // flukes: broad, swept back, with a notch
  const half: P2[] = [[-5, 0.5], [-1.6, 1.5], [1.0, 4.2], [3.2, 7.4], [5.6, 10.4], [8.4, 12.6], [9.3, 12.5], [8.6, 10.4], [7.2, 7.0], [6.3, 3.6], [6.0, 1.2]], fl = [...half, [5.0, 0] as P2, ...half.slice().reverse().map(([x, y]) => [x, -y] as P2)];
  b.slab([['tail6', -2 * s], ['fluke1', 2.5 * s]], { o: P(0, -0.1, 4), X: [0, 0, -1], Y: [1, 0, 0] }, fl.map(([x, y]) => [x * s, y * s]), 0.27 * s, 0.8 * s, 3.2 * s, { k: 0.8 * k });
  // flippers: big paddles with a wavy rear edge, carried out, down and back
  b.both((q, Q) => { const o = P(5.6 * q, -6.6, 69), X = norm([q * 0.72, -0.46, -0.52]), Y0 = norm([q * 0.45, 0.02, 0.9]), nb = add(o, X, 8 * s); b.j('pec' + Q, 'chest', o); b.j('pec2' + Q, 'pec' + Q, nb);
    b.slab([['chest', -2 * s], ['pec' + Q, 0.8 * s], ['pec' + Q, 5 * s], ['pec2' + Q, 11 * s]], { o, X, Y: Y0 }, ([[-3, 2.2], [1.5, 2.6], [6, 3.0], [10.5, 2.3], [14.5, 0.4], [17.6, -2.6], [18.2, -4], [16.6, -4.6], [13, -4.6], [9.5, -4.4], [6, -4.1], [2, -2.9], [-3, -2.2]] as P2[]).map(([x, y]) => [x * s, y * s]), 0.3 * s, 1.0 * s, 2.4 * s, { k: 1.1 * k, bow: (q * 0.05) / (17 * s) }); });
  const n0 = b.ex.length, hd = (p: V3) => smooth(76, 81, p[2] / s + 50); sight(b, P(5 * hs, hy(0.55), hz(82.5)), [0.96, 0.05, 0.26], (young ? 0.62 : 0.5) * s, { iris: [0.03, 0.025, 0.03], slit: 0, lid: [0.42, 0.33, 0.34], open: [0.62, 0.5], irisR: 0.96, tilt: -0.05, wide: 1.25, deep: 0.85, socket: 1.5, rim: [0.2, 0.15, 0.16] }); ownSkin(b, n0, (p) => [hd(p), 9, 0, 0]);
  b.ell('blow', P(-0.35, hy(5.55), hz(84.6)), [0.85 * s, 0.35 * s, 0.22 * s], [0, 0, 0], { cut: true, k: 0.4 * s, col: [0.1, 0.07, 0.08] });
  // pegs: fine ones in front, broader ones behind; the lower row stands between the upper
  b.both((q) => { for (let i = 0; i < 26; i++) { const z = lerp(86.4, 99.6, i / 25), up = i % 2 === 0, w = z > 99.2 ? 0.75 : curve([[82, 4.2], [86, 3.35], [88.6, 2.6], [91.4, 1.75], [95.5, 1.12], [99.4, 0.85]])(z, 1), g = P(q * w * hs, hy(lip(z) + (up ? -0.15 : 0.05)), hz(z)); teeth(b, up ? 'head' : 'jaw', [add(g, [-q * 0.22 * s * hs, 0, 0])], 0.36 * s * hs, 0.17 * s * hs, [q * 0.1, up ? -1 : 1, 0.05], [0.13, 0.09, 0.05]); } });
  b.tube('jaw', [P(0, hy(-1.2), hz(84)), P(0, hy(-1.3), hz(90)), P(0, hy(-1.5), hz(94))], [2.2 * s, 1.2 * s, 0.5 * s], [0.62, 0.3, 0.3], M.mouth, 8, 0.4);
  // few stiff bristles on the beak
  b.fine = [{ axis: 2, from: Z(hz(82)), to: 9, k: 0.52 }, { axis: 1, from: -5 * s * hs, to: 1.6 * s, k: 0.75 }, { axis: 2, from: -9, to: Z(2), k: 0.8 }];
  const PINK: RGB = [0.62, 0.29, 0.3], GREY: RGB = [0.2, 0.19, 0.22];
  b.paint = (p, n, bone) => { const z = p[2] / s + 50, y = p[1] / s, back = smooth(-1.5, 7, y + n[1] * 2.5), beak = smooth(89, 93, z), melon = smooth(1.5, 4.5, y) * smooth(80, 85, z), g = Math.max(back * 0.85, melon * 0.75) * (1 - beak * 0.75) * (young ? 1 : 1); let c = mix(PINK, GREY, clamp(g + (young ? 0.45 : 0), 0, 1)); if (/^(tail6|fluke|pec)/.test(bone)) c = mix(c, [0.5, 0.36, 0.36], 0.5); const inside = bone === 'jaw' ? n[1] > 0.7 && z > 84 : n[1] < -0.7 && z > 85 && Math.abs(y / hs - lip(84 + (z - 84) / hs)) < 0.5; return inside ? [0.62, 0.32, 0.32] : c; };
  b.mark = (p, _n, bone) => { const z = p[2] / s + 50, y = p[1] / s / hs, zz = 79 + (z - 79) / hs; return [hd(p), clamp(y - lip(zz), -8, 8), /^(pec|fluke)/.test(bone) || z < 40 ? 0 : 0.7 * smooth(80, 74, z), smooth(-6, 9, p[1] / s)]; }; jw.paint = b.paint; jw.mark = b.mark; return b;
} };

/** Turtles. Lengths in shell lengths; z = 0 in the middle of the shell. */
interface Turtle {
  C: number; pat: number; dark: RGB; /** Rim height, ridge height, half width along the shell from rear (-0.5) to front (0.5). */ shell: number[][]; /** Dome: exponent across, steepness at the rim. */ dome: [number, number]; under: number; keel: number;
  /** Neck root, head joint; neck radius at both; head length. */ neck: { a: [number, number]; h: [number, number]; r: [number, number]; pitch: number }; head: number; snout: 'snorkel' | 'pig' | 'up';
  leg: number; foot: number; shellCol: (a: number, z: number) => RGB; belly: RGB; skin: (bone: string, p: V3, n: V3, h: [number, number, number] | null) => RGB; iris: RGB; eye: number; tail: number; young: { head: number; high: number };
}
function turtle(id: string, o: Turtle) {
  SWIM[id] = { pattern: o.pat, dark: o.dark, rough: 1, gait: {}, build(young) {
    const f = young ? 0.5 : 1, C = o.C * f, b = new Body(), hi = young ? o.young.high : 1, hs = young ? o.young.head : 1, S = (v: number) => v * C, P = (x: number, y: number, z: number): V3 => [S(x), S(y), S(z)], sh = curve(o.shell.map(([z, r, t, w]) => [z, r * hi, t * hi, w])); b.defMat = M.scale; b.furLen = 0; b.voxel = 0.0095 * C; b.meta.size = C * 1.4; b.meta.sh = S(0.44); b.meta.shellL = C; const k = S(0.03);
    b.j('hips', null, P(0, 0.17 * hi, 0)); b.j('shell', 'hips', P(0, 0.25 * hi, 0)); const [ny, nz] = o.neck.a, [ey, ez] = o.neck.h, N = (t: number): [number, number] => [lerp(ny, ey, t), lerp(nz, ez, t)]; b.j('neck1', 'hips', P(0, ...N(0))); b.j('neck2', 'neck1', P(0, ...N(0.36))); b.j('neck3', 'neck2', P(0, ...N(0.7))); b.j('head', 'neck3', P(0, ...N(1)));
    // trunk inside the shell: its lower side is the breast plate
    const tr = (z: number, w: number): Sec => { const t = (sh(z, 1) + 0.045) * C, bt = (o.under + 0.03 * smooth(0.3, 0.46, Math.abs(z))) * C; return { bone: 'shell', p: [(t + bt) / 2, S(z)], w: S(sh(z, 3) * w), t: (t - bt) / 2, b: (t - bt) / 2, n: 2.9 }; };
    b.loft(0, [tr(-0.44, 0.55), tr(-0.36, 0.74), tr(-0.22, 0.88), tr(0, 0.93), tr(0.2, 0.9), tr(0.34, 0.74), tr(0.43, 0.5)], S(0.02), S(0.02), { k });
    const [r0, r1] = o.neck.r, na = Math.atan2(ey - ny, ez - nz), ns = (t: number, r: number, bone: string): Sec => { const [y, z] = N(t); return { bone, p: [S(y), S(z)], w: S(r * 1.06), t: S(r * 0.95), b: S(r * 0.95) }; }; b.loft(na, [ns(-0.5, r0 * 1.15, 'shell'), ns(-0.05, r0 * 1.08, 'neck1'), ns(0.3, r0, 'neck2'), ns(0.66, lerp(r0, r1, 0.7), 'neck3'), ns(1, r1, 'head')], S(0.03), S(0.02), { k });
    // ---- head ----
    const L = S(o.head) * hs, h = headSpace(b.at('head'), L, o.neck.pitch), { H, R, T, D } = h; b.j('jaw', 'head', H(0, -0.14, 0.18)); b.j('mouth', 'head', H(0, -0.12, 1)); const n0 = b.ex.length, sn = o.snout, jw = b.part(), lip = (z: number) => -0.13 - 0.05 * smooth(0.95, 0.5, z) + 0.035 * smooth(0.4, 0.2, z) + (sn === 'up' ? 0.09 : 0.05) * smooth(0.55, 1, z);
    const W0 = sn === 'snorkel' ? 0.86 : 1, two = (bone: string, z: number, t: number, bt: number, w: number, n: number): Sec => { const q = H(0, lip(z), z); return { bone, p: [q[1], q[2]], w: w * W0 * L, t: t * L, b: bt * L, n }; }, hh = (z: number, t: number, w: number, n = 2.35): Sec => two('head', z, t - lip(z), 0.04, w, n), jj = (z: number, bt: number, w: number, n = 2.3): Sec => two(z < 0.15 ? 'head' : 'jaw', z, 0.03, lip(z) - bt, w * 0.985, n);
    b.loft(-o.neck.pitch, sn === 'snorkel' ? [h.sec(-0.15, 0.24, -0.26, 0.27), hh(0.05, 0.26, 0.31), hh(0.25, 0.27, 0.32), hh(0.45, 0.25, 0.28), hh(0.62, 0.21, 0.225), hh(0.78, 0.13, 0.16), hh(0.9, 0.055, 0.11)] : [h.sec(-0.15, 0.25, -0.3, 0.33), hh(0.05, 0.28, 0.37), hh(0.25, 0.3, 0.375), hh(0.45, 0.29, 0.335), hh(0.62, 0.255, 0.28), hh(0.78, 0.2, 0.22), hh(0.9, 0.145, 0.16, 2.4)], 0.1 * L, 0.06 * L, { k: 0.1 * L });
    jw.loft(-o.neck.pitch, [jj(-0.12, -0.36, 0.31), jj(0.06, -0.38, 0.345), jj(0.25, -0.375, 0.345), jj(0.45, -0.345, 0.3), jj(0.62, -0.305, 0.245), jj(0.78, -0.255, 0.185), jj(0.88, -0.215, 0.135)], 0.1 * L, 0.05 * L, { k: 0.05 * L });
    b.both((q) => { b.ell('head', H(0.29 * W0 * q, -0.02, 0.12), R(0.11, 0.17, 0.2), T(0, q * -0.1, 0), { k: 0.12 * L }); b.ell('head', H(0.17 * W0 * q, 0.2, 0.62), R(0.1, 0.075, 0.13), T(0, q * -0.3, 0), { k: 0.08 * L }); });
    if (sn === 'snorkel') { b.cone('head', H(0, 0.02, 0.85), H(0, 0.02, 1.13), 0.085 * L, 0.062 * L, { k: 0.06 * L }); b.both((q) => b.ell('head', H(0.028 * q, 0.022, 1.2), R(0.02, 0.026, 0.05), T(), { cut: true, k: 0.01 * L, col: [0.02, 0.018, 0.015] })); } else { const up = sn === 'up', a: [number, number] = up ? [0.13, 0.86] : [0.12, 0.88], c: [number, number] = up ? [0.185, 1.02] : [0.135, 1.0]; b.cone('head', H(0, ...a), H(0, ...c), 0.1 * L, 0.078 * L, { k: 0.08 * L }); b.both((q) => b.ell('head', H(0.035 * q, c[0] + 0.012, c[1] + 0.075), R(0.024, 0.03, 0.05), T(), { cut: true, k: 0.012 * L, col: [0.015, 0.013, 0.012] })); }
    sight(b, H(sn === 'snorkel' ? 0.2 : 0.25, 0.16, sn === 'snorkel' ? 0.66 : 0.63), D(0.86, 0.3, 0.42), o.eye * L * (young ? 1.12 : 1), { iris: o.iris, slit: -0.1, lid: o.skin('lid', [0, 0, 0], [1, 0, 0], [0.25, 0.17, 0.63]), open: [0.78, 0.62], irisR: 0.86, wide: 1.32, deep: 0.62, socket: 1.0, rim: [0.05, 0.05, 0.045] }); ownSkin(b, n0, (p) => { const [, v, z] = h.rel(p); return [v, z, 0, 1]; });
    // ---- legs: upper joint, elbow, wrist, a webbed foot with claws ----
    const g = o.leg; b.both((q, Q) => { const Pq = (x: number, y: number, z: number) => P(x * q, y, z);
      const hu = Pq(0.2, 0.175, 0.29), el = Pq(0.355, 0.165, 0.37), wr = Pq(0.41, 0.05, 0.47), fe = Pq(0.18, 0.165, -0.3), kn = Pq(0.345, 0.165, -0.25), an = Pq(0.4, 0.05, -0.37); b.j('hum' + Q, 'hips', hu); b.j('rad' + Q, 'hum' + Q, el); b.j('toe' + Q, 'rad' + Q, wr); b.j('fem' + Q, 'hips', fe); b.j('tib' + Q, 'fem' + Q, kn); b.j('pto' + Q, 'tib' + Q, an);
      b.cone('hum' + Q, hu, el, S(0.075 * g), S(0.058 * g), { k }); b.cone('rad' + Q, el, wr, S(0.06 * g), S(0.042 * g), { k: k * 0.5 }); b.ell('rad' + Q, add(mixV(el, wr, 0.35), [q * S(0.008), 0, 0]), [S(0.05 * g), S(0.07 * g), S(0.05 * g)], [0.4, 0, 0], { k: k * 0.6 }); b.cone('fem' + Q, fe, kn, S(0.085 * g), S(0.066 * g), { k }); b.cone('tib' + Q, kn, an, S(0.066 * g), S(0.044 * g), { k: k * 0.5 });
      for (const [n, c, yaw, wide, len] of [['toe' + Q, wr, 0.45, 0.8, 1], ['pto' + Q, an, 0.75, 1, 1.12]] as [string, V3, number, number, number][]) { const F = S(0.15 * o.foot) * len, fw = F * 0.55 * wide, X = norm([q * Math.sin(yaw), 0, Math.cos(yaw)]), Yf: V3 = [X[2], 0, -X[0]], og: V3 = [c[0], S(0.017), c[2]]; b.slab([[n, 0]], { o: og, X, Y: Yf }, ([[-0.3, 0.3], [0.1, 0.55], [0.55, 0.92], [0.86, 1.0], [0.92, 0.62], [1.0, 0.36], [0.97, 0.02], [1.02, -0.3], [0.94, -0.62], [0.86, -0.96], [0.5, -0.85], [0.1, -0.55], [-0.3, -0.3]] as P2[]).map(([x, y]) => [x * F, y * fw]), S(0.006), S(0.02 * g), F * 0.28, { k: k * 0.35 }); b.cone(n, c, add(og, X, F * 0.3), S(0.04 * g), S(0.022 * g), { k: k * 0.6 });
        for (let i = 0; i < 5; i++) { const u = (i - 2) / 2, tip = add(add(og, X, F * (0.98 - 0.1 * u * u)), Yf, u * fw * 0.84), rt = add(add(og, X, F * 0.25), Yf, u * fw * 0.3); b.cone(n, [rt[0], S(0.022), rt[2]], tip, S(0.016 * g), S(0.0095 * g), { k: k * 0.22 }); const d = norm(sub(tip, rt)); b.tube(n, [add(tip, d, -S(0.004)), add(add(tip, d, S(0.02)), [0, S(0.004), 0]), add(add(tip, d, S(0.045)), [0, -S(0.009), 0])], [S(0.0085), S(0.007), S(0.0012)], (t) => mix([0.2, 0.17, 0.13], [0.5, 0.45, 0.35], t), M.horn, 6); } } });
    const tl = o.tail; b.j('tail1', 'hips', P(0, 0.17, -0.4)); b.j('tail2', 'tail1', P(0, 0.13, -0.4 - tl * 0.5)); b.cone('tail1', P(0, 0.17, -0.38), P(0, 0.13, -0.4 - tl * 0.5), S(0.05 * g), S(0.028 * g), { k }); b.cone('tail2', P(0, 0.13, -0.4 - tl * 0.5), P(0, 0.095, -0.4 - tl), S(0.028 * g), S(0.006), { k: k * 0.4 });
    // ---- the shell: an upper sheet to the rim, a lower one back in under it ----
    b.late = (lod) => { const nz = lod < 1.5 ? 60 : lod < 3 ? 26 : 12, nx = lod < 1.5 ? 48 : lod < 3 ? 20 : 10, id0 = b.id('shell'), [pw, st] = o.dome, wm = Math.max(...o.shell.map((r) => r[3])), th = o.pat === 46 ? 0.012 : 0.017;
      const pt = (i: number, j: number, low: boolean): V3 => { const z = 0.5 * Math.sin((i / nz - 0.5) * Math.PI), a = Math.sin((j / nx - 0.5) * Math.PI), aa = Math.abs(a), w = sh(z, 3) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z * 2), 2.6)), 0.42) * (1), rm = sh(z, 1), top = sh(z, 2), dm = Math.pow(Math.max(0, 1 - Math.pow(aa, pw)), st), kl = o.keel * (young ? 3 : 1) * Math.exp(-Math.abs(a * w) / 0.02) * smooth(0.5, 0.3, Math.abs(z)); return [S(a * w), S(low ? rm - th * smooth(0, 0.08, 1 - aa) + 0.045 * smooth(0.0, 0.5, 1 - aa) : rm + (top - rm) * dm + kl), S(z)]; };
      for (const low of [false, true]) { const s0 = b.ex.length; for (let i = 0; i <= nz; i++) for (let j = 0; j <= nx; j++) { const p = pt(i, j, low), e = 1, c = clamp(i, 0, nz); let n = norm(cross(sub(pt(Math.min(nz, c + e), j, low), pt(Math.max(0, c - e), j, low)), sub(pt(c, Math.min(nx, j + e), low), pt(c, Math.max(0, j - e), low)))); if ((n[1] < 0) !== low) n = [-n[0], -n[1], -n[2]]; if (i === 0 || i === nz) n = norm([0, low ? -0.6 : 0.8, i ? 0.6 : -0.6]); const u = p[0] / S(wm), v = p[2] / S(0.5); b.vert(p, n, low ? mix(o.belly, o.shellCol(1, v), 0.55) : o.shellCol(Math.abs(u), v), M.scale, id0, 0, low ? 0.45 : 1, [0, 0, 1], low ? [0, 0, 0, 3] : [u, v, 0, 2]); }
        for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) { const a = s0 + i * (nx + 1) + j; b.exI.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); } } };
    b.fine = [{ axis: 2, from: h.H(0, 0, 0.1)[2], to: 9, k: 0.42 }, { axis: 1, from: 0, to: S(0.045), k: 0.5 }, { axis: 1, from: S(ey) - L * 0.4, to: S(ey) + L * 0.6, k: 0.55 }, { axis: 0, from: -0.4 * L, to: 0.4 * L, k: 0.6 }];
    const LEG = /^(hum|rad|toe|fem|tib|pto|tail)/;
    b.paint = (p, n, bone) => { const q = h.rel(p), hd = /^(head|jaw|eye|lid|neck)/.test(bone); if (bone === 'shell' || bone === 'hips') return p[1] < S(sh(clamp(p[2] / C, -0.5, 0.5), 1)) && n[1] < 0.3 ? o.belly : o.skin('body', p, n, null); return o.skin(bone, p, n, hd ? q : null); };
    b.mark = (p, _n, bone) => { const [, v, z] = h.rel(p); if (LEG.test(bone)) return [p[1] / C, p[2] / C, 0, -0.5]; if (bone === 'shell' || bone === 'hips') return [p[0] / C, p[2] / C, 0, -1]; return [v, z, 0, smooth(-0.35, 0.05, z)]; }; jw.paint = b.paint; jw.mark = b.mark; return b;
  } };
}
const under = (n: V3) => smooth(0.15, -0.6, n[1]);
// Yellow-spotted river turtle: a dark, low dome with a flat rear rim; yellow patches on the head.
turtle('podocnemis', { C: 0.42, pat: 45, dark: [0.55, 0.36, 0.03], dome: [2.1, 0.82], under: 0.045, keel: 0.004, shell: [[-0.5, 0.225, 0.23, 0.42], [-0.4, 0.2, 0.29, 0.43], [-0.25, 0.175, 0.365, 0.425], [-0.05, 0.17, 0.42, 0.405], [0.15, 0.18, 0.425, 0.385], [0.32, 0.215, 0.375, 0.37], [0.42, 0.25, 0.325, 0.36], [0.5, 0.275, 0.285, 0.35]],
  neck: { a: [0.205, 0.42], h: [0.36, 0.64], r: [0.085, 0.072], pitch: -0.12 }, head: 0.215, snout: 'pig', leg: 0.95, foot: 1, belly: [0.17, 0.15, 0.1], iris: [0.3, 0.28, 0.07], eye: 0.085, tail: 0.07, young: { head: 1.4, high: 1.06 },
  shellCol: (a, z) => mix([0.075, 0.074, 0.066], [0.1, 0.09, 0.066], smooth(0.3, 1, a * a + z * z * 0.4)), skin: (bone, _p, n, h) => mix(h && bone !== 'neck1' ? [0.045, 0.047, 0.045] : [0.042, 0.042, 0.042], [0.12, 0.115, 0.095], under(n) * 0.7) });
// African softshell: a leathery disc, long thick neck, a snorkel for a nose.
turtle('softshell', { C: 0.8, pat: 46, dark: [0.42, 0.33, 0.1], dome: [2.0, 1.12], under: 0.03, keel: 0.0, shell: [[-0.5, 0.085, 0.095, 0.4], [-0.38, 0.085, 0.13, 0.425], [-0.2, 0.09, 0.185, 0.435], [0, 0.1, 0.225, 0.425], [0.2, 0.115, 0.225, 0.395], [0.35, 0.135, 0.2, 0.36], [0.45, 0.15, 0.18, 0.33], [0.5, 0.155, 0.165, 0.31]],
  neck: { a: [0.135, 0.42], h: [0.185, 0.645], r: [0.095, 0.066], pitch: 0.02 }, head: 0.2, snout: 'snorkel', leg: 1.0, foot: 1.25, belly: [0.5, 0.45, 0.36], iris: [0.3, 0.24, 0.07], eye: 0.075, tail: 0.05, young: { head: 1.35, high: 1.0 },
  shellCol: (a, z) => mix([0.095, 0.08, 0.045], [0.065, 0.055, 0.032], smooth(0.2, 0.9, Math.hypot(a, z))), skin: (_b, _p, n) => mix([0.075, 0.066, 0.038], [0.5, 0.45, 0.36], under(n)) });
// River terrapin: a smooth, egg-shaped olive shell, grey wrinkled skin, a turned-up nose.
turtle('terrapin', { C: 0.55, pat: 47, dark: [0.3, 0.28, 0.2], dome: [2.3, 0.7], under: 0.05, keel: 0.004, shell: [[-0.5, 0.255, 0.265, 0.36], [-0.4, 0.225, 0.33, 0.385], [-0.25, 0.18, 0.4, 0.4], [-0.05, 0.155, 0.45, 0.4], [0.12, 0.155, 0.455, 0.395], [0.28, 0.19, 0.42, 0.375], [0.4, 0.24, 0.365, 0.35], [0.5, 0.29, 0.31, 0.32]],
  neck: { a: [0.23, 0.43], h: [0.43, 0.63], r: [0.095, 0.078], pitch: -0.3 }, head: 0.21, snout: 'up', leg: 1.0, foot: 1, belly: [0.4, 0.32, 0.17], iris: [0.45, 0.4, 0.14], eye: 0.085, tail: 0.13, young: { head: 1.4, high: 1.08 },
  shellCol: (a, z) => mix([0.15, 0.13, 0.075], [0.185, 0.155, 0.09], smooth(0.3, 1, Math.hypot(a, z))), skin: (_b, _p, n, h) => mix(h && h[2] > -0.1 ? [0.085, 0.092, 0.06] : [0.115, 0.11, 0.088], [0.27, 0.25, 0.18], under(n) * 0.8) });
