import { Body, M, add, cross, dot, mixV, norm, sub, type RGB, type Sec, type V3 } from './sdf';
import { headSpace, sight } from './beast';
import { lerp, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const hash = (i: number, j = 0) => { const q = Math.sin(i * 127.1 + j * 311.7 + 3.3) * 43758.5453; return q - Math.floor(q); };
/** Soft noise in space, about 0..1; f = lumps per metre. */
const cloud = (p: V3, f: number): number => { const q = p.map((v) => v * f), i = q.map(Math.floor), t = q.map((v, k) => { const u = v - i[k]; return u * u * (3 - 2 * u); }); let s = 0; for (let c = 0; c < 8; c++) { const a = [c & 1, (c >> 1) & 1, c >> 2]; s += hash(i[0] + a[0] + 57 * (i[1] + a[1]), i[2] + a[2]) * a.reduce((m, b, k) => m * (b ? t[k] : 1 - t[k]), 1); } return s; };
/** Smooth curve through equally spaced points. */
const spline = (P: number[][], t: number): number[] => { const n = P.length - 1, x = sat(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, g = (k: number) => P[Math.max(0, Math.min(n, k))]; return P[0].map((_, c) => { const a = g(i - 1)[c], b = g(i)[c], d = g(i + 1)[c], e = g(i + 2)[c]; return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))); }); };
/** Value of a table [x, y][] at x, straight between its rows. */
const table = (T: [number, number][], x: number) => { let i = 0; while (i < T.length - 2 && x > T[i + 1][0]) i++; return lerp(T[i][1], T[i + 1][1], sat((x - T[i][0]) / (T[i + 1][0] - T[i][0]))); };

/** Beaks, casques, toes and claws: rings [half width, up, down, squareness] along a curve, too sharp for the voxel grid. dent hollows the upper side. */
function sweep(b: Body, bone: string, P: V3[], Q: [number, number, number, number][], up: V3, col: (t: number, a: number, p: V3) => RGB, o: { sides?: number; rings?: number; mat?: number; ext?: number[]; dent?: (t: number) => number; /** Uneven growth of old horn. */ worn?: number; /** Cutting edge: depth and number of the teeth. */ saw?: number; teeth?: number; /** 1 or -1: the upper or lower half stays wide to its edge, where the two mandibles meet. */ seam?: number; /** Blunt, rounded end instead of a point. */ cap?: number } = {}) {
  const S = o.sides ?? 20, N = o.rings ?? 24, G: V3[] = [], D: V3[] = [], id = b.id(bone), s0 = b.ex.length;
  for (let k = 0; k <= N; k++) {
    const t = k / N, c = spline(P, t) as V3, d = norm(sub(spline(P, t + 0.01) as V3, spline(P, t - 0.01) as V3)), u = norm(add(up, d, -dot(up, d))), s = cross(u, d), [w0, hu0, hd0, n0] = spline(Q, t).map((v) => Math.max(v, 1e-5)); D.push(d);
    for (let i = 0; i <= S; i++) { const a = (i / S) * 6.28318, cs = Math.cos(a), sn = Math.sin(a), n = (o.seam ?? 0) * sn > 0 ? 7 : n0, g = o.worn ? 1 + o.worn * (cloud([cs * 1.6 + 5, sn * 1.6 + t * 5, t * 11], 1) - 0.5 + 0.35 * Math.sin(t * 75 + 3 * cs)) * smooth(1, 0.85, t) : 1, w = w0 * g, tooth = o.saw && Math.abs(sn) < 0.6 && (o.seam ?? 0) * sn >= 0 ? 1 - o.saw * (1 - (t * o.teeth!) % 1) * (0.4 + 0.9 * hash(Math.floor(t * o.teeth!), 17)) * smooth(0.12, 0.25, t) * smooth(0.97, 0.85, t) : 1, hu = hu0 * g, hd = hd0 * g, x = tooth * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / n), y = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n) * (sn > 0 ? hu : hd) - (sn > 0 ? (o.dent?.(t) ?? 0) * hu * (1 - x * x) : 0); G.push(add(add(c, s, x * w), u, y)); }
  }
  const ext = o.ext ?? [0.5, 2, 0, 1], along = (t: number) => (ext[1] === 2 ? [ext[0], 2 + 0.4 * t, 0, ext[3]] : ext), at = (k: number, i: number) => G[Math.max(0, Math.min(N, k)) * (S + 1) + ((i + S) % S)];
  for (let k = 0; k <= N; k++) for (let i = 0; i <= S; i++) { const p = at(k, i); let n = cross(sub(at(k + 1, i), at(k - 1, i)), sub(at(k, i + 1), at(k, i - 1))); const c = spline(P, k / N) as V3; if (dot(n, sub(p, c)) < 0) n = [-n[0], -n[1], -n[2]]; b.vert(p, Math.hypot(...n) < 1e-12 ? D[k] : norm(n), col(k / N, (i / S) * 6.28318, p), o.mat ?? M.horn, id, 0, 1, D[k], along(k / N)); }
  for (let k = 0; k < N; k++) for (let i = 0; i < S; i++) { const a = s0 + k * (S + 1) + i; b.exI.push(a, a + S + 1, a + 1, a + 1, a + S + 1, a + S + 2); }
  if (o.cap) { const c = spline(P, 1) as V3, d = D[N], s1 = b.ex.length, F = [0, 0.35, 0.68, 0.88, 0.98]; for (const [j, f] of F.entries()) for (let i = 0; i <= S; i++) { const e = at(N, i), r = sub(e, c), h = o.cap * Math.sqrt(Math.max(0, 1 - f * f)); b.vert(add(add(c, r, f || 0.01), d, h), norm(add(d, norm(r), f * f * 0.9)), col(1, (i / S) * 6.28318, e), o.mat ?? M.horn, id, 0, 1, D[N], along(1)); if (j) { const q = s1 + j * (S + 1) + i; if (i < S) b.exI.push(q - S - 1, q, q - S, q - S, q, q + 1); } } const q0 = s0 + N * (S + 1), q1 = s1 + 4 * (S + 1); for (let i = 0; i < S; i++) b.exI.push(q1 + i, q0 + i, q1 + i + 1, q1 + i + 1, q0 + i, q0 + i + 1); }
}

/** Round nostril: a soft rim and a dark hole, on the skin at p. */
function nostril(b: Body, p: V3, n: V3, r: number, col: RGB) {
  const id = b.id('head'), a = norm(cross(n, [0, 1, 0.1])), c = cross(n, a), R: [number, number, number][] = [[1.9, -0.12, 0], [1.5, 0.1, 0], [1.15, 0.16, 0.1], [0.95, 0.04, 0.8], [0.7, -0.05, 1], [0.02, -0.08, 1]], s0 = b.ex.length, S = 16;
  for (const [q, h, d] of R) for (let i = 0; i <= S; i++) { const t = (i / S) * 6.28318, o = add([a[0] * Math.cos(t), a[1] * Math.cos(t), a[2] * Math.cos(t)], c, Math.sin(t) * 0.85); b.vert(add(add(p, o, q * r), n, h * r), norm(add(n, o, q > 1 ? 0.5 : -0.5)), mix(col, [0.05, 0.046, 0.048], d), M.skin, id, 0, 1 - 0.5 * d, a, [0, 0, 0, 0.3]); }
  for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < S; i++) { const q = s0 + k * (S + 1) + i; b.exI.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2); }
}

interface Quill { /** Root, middle and tip of the shaft. */ p: [V3, V3, V3]; /** Upper side. */ n: V3; w: number; /** Side of the narrow outer vane. */ lead: V3; col: (t: number, s: number) => RGB; /** How much of the pattern colour the lower side takes. */ under?: number; asym?: number; /** Where the tip starts to round off and how blunt it is. */ tip?: number; blunt?: number; segs?: number; ao?: number; cup?: number; /** How much the outer part narrows: leaves slots between the spread primaries. */ slot?: number; /** Joint of the outer half; joints and shares that carry the whole feather besides its own. */ bend?: string; more?: [string, number][] }
const ACROSS = [-1, -0.84, -0.42, 0, 0.42, 0.84, 1], FEW = [-1, -0.7, 0, 0.7, 1];
/** One feather with a shaft, two vanes and a round tip. */
function quill(b: Body, bone: string, q: Quill) {
  const id = b.id(bone), b2 = q.bend ? b.id(q.bend) : -1, more = q.more?.map(([n, k]) => [b.id(n), k] as [number, number]), N = q.segs ?? 9, [p0, pm, p2] = q.p, c2 = add(add(p0, pm, -2), p2), at = (t: number): V3 => add(add(p0, add(sub(pm, p0), sub(p2, pm)), t), c2, 2 * t * t - 2 * t), L = Math.hypot(...sub(p2, p0)), s0 = b.ex.length, asym = q.asym ?? 0.45, tip = q.tip ?? 0.72, cup = q.cup ?? 0.1, sd = Math.round((p0[1] * 7919 + p0[2] * 104729 + p2[1] * 1299709) * 10) % 9973, X = N < 8 ? FEW : ACROSS, W = X.length; let flip = false;
  for (let k = 0; k <= N; k++) {
    const t = 1 - Math.pow(1 - k / N, 1.35), T = norm(sub(at(Math.min(1, t + 0.02)), at(Math.max(0, t - 0.02)))), n = norm(add(q.n, T, -dot(q.n, T))), e0 = cross(T, n), e: V3 = dot(e0, q.lead) < 0 ? [-e0[0], -e0[1], -e0[2]] : e0, x = sat((t - tip) / (1 - tip)), prof = lerp(0.4, 1, smooth(0, 0.22, t)) * Math.pow(Math.max(0, 1 - x * x), q.blunt ?? 0.5) * (1 - (q.slot ?? 0) * smooth(0.46, 0.66, t)), wt = b2 >= 0 ? smooth(0.32, 0.9, t) : 0;
    for (const s of X) { const j = hash(sd + k, Math.sign(s)), hw = q.w * (s > 0 ? asym : 1 - asym) * prof * (Math.abs(s) > 0.8 ? 1 - (j > 0.93 ? 0.34 : 0.16 * j) : 1), /* worn, uneven edge */ pos = add(add(at(t), e, s * hw), n, -cup * q.w * s * s * prof); b.vert(pos, norm(add(n, e, s * cup * 2.4)), q.col(t, s), M.feather, id, q.under ?? 0, lerp(q.ao ?? 0.6, 1, smooth(0.0, 0.6, t)), T, [t, s, L, 2]); b.ex[b.ex.length - 1].more = wt ? [[b2, wt]] : more; }
    if (k === 1) { const a = b.ex[s0].pos; flip = dot(cross(sub(b.ex[s0 + W + (W >> 1)].pos, a), sub(b.ex[s0 + W - 1].pos, a)), n) < 0; }
  }
  b.fans.push({ at: b.exI.length, n: N * (W - 1) * 6, s0, N, W, flip });
  for (let k = 0; k < N; k++) for (let i = 0; i < W - 1; i++) { const a = s0 + k * W + i, B = a + 1, c = a + W, d = c + 1; if (flip) b.exI.push(a, B, c, B, d, c); else b.exI.push(a, c, B, B, c, d); }
}

interface Bird {
  /** Joints between neck2 and head, for a long neck. */ mid?: [string, [number, number]][];
  /** Real sizes in centimetres: standing, feet at y = 0. */
  sh: number; voxel: number; joints: Record<'hips' | 'chest' | 'neck1' | 'neck2' | 'head', [number, number]>;
  /** Slope of the trunk; neck slope. */ pitch: number; rise: number;
  /** [bone, y, z, half height, half width] from tail to breast. */ trunk: [string, number, number, number, number][]; /** [bone, y, z, half width, back, front] upwards. */ neck: [string, number, number, number, number, number][];
  leg: { hip: [number, number, number]; ankle: [number, number]; thigh: [number, number]; /** Share of the thigh that has feathers; without it they reach the shank. */ bare?: number; shin: number; r: number; toe: number; /** Toes: angle, length. */ toes: [number, number][]; col: RGB; claw: RGB };
  wing: { /** Wrist to tip of the folded wing. */ c: number; wrist: [number, number]; slope: number; /** Distance from the middle plane at a point along the folded wing. */ x: [number, number][]; round: number; broad: number; /** Stretch across the folded wing; length of the shoulder feathers. */ deep: number; scapL: number; /** Width of the shoulder feathers, 1 = broad. */ scapW?: number; /** Length of the middle coverts. */ med: number; /** kind: 0 tertial, 1 secondary, 2 primary; g = place from the inside (0..1). */ quill: (kind: number, g: number, t: number, s: number) => RGB; great: (kind: number, g: number, t: number, s: number) => RGB; median: (kind: number, g: number, t: number, s: number) => RGB; lesser: (a: number, h: number, t: number, s: number) => RGB; scap: (row: number, i: number, t: number, s: number) => RGB; below: RGB; under: number; point: number; slot?: number };
  tail: { at: [number, number]; slope: number; n: number; /** How far the outer feathers sink below the middle pair. */ roof: number; len: (i: number) => number; w: number; col: (i: number, t: number, s: number) => RGB; fan: number; tip: number; blunt: number; up: (i: number, t: number, s: number) => RGB; upLen: number; down: (i: number, t: number, s: number) => RGB; downLen: number; under: number };
}
/** Trunk, neck, legs, tail and wings; the head is built by the caller. u = metres per centimetre. */
function bird(b: Body, q: Bird, u: number) {
  const P = ([y, z]: [number, number], x = 0): V3 => [x * u, y * u, z * u], J = q.joints, pt = (a: number, d: number): V3 => [0, Math.sin(a) * d, Math.cos(a) * d]; void pt;
  b.voxel = q.voxel * u; b.furLen = 0.0001; b.meta.size = q.sh; b.meta.sh = q.sh; b.meta.wing = q.wing.c * 1.5 * u; b.meta.pitch = q.pitch; b.meta.rise = q.rise; b.mark = () => [0, 0, 0, 1];
  b.j('hips', null, P(J.hips)); b.j('chest', 'hips', P(J.chest)); b.j('neck1', 'chest', P(J.neck1)); b.j('neck2', 'neck1', P(J.neck2)); let nk = 'neck2'; for (const [n, p] of q.mid ?? []) { b.j(n, nk, P(p)); nk = n; } b.j('head', nk, P(J.head));
  b.loft(q.pitch, q.trunk.map(([bone, y, z, h, w]): Sec => ({ bone, p: [y * u, z * u], w: w * u, t: h * u, b: h * u })), 1.5 * u, q.trunk[q.trunk.length - 1][3] * 0.6 * u, { k: 2.2 * u });
  b.loft(q.rise, q.neck.map(([bone, y, z, w, t, f]): Sec => ({ bone, p: [y * u, z * u], w: w * u, t: t * u, b: f * u })), 1.5 * u, 1.2 * u, { k: 2.2 * u });
  // ---- wings, laid on the trunk before the thighs exist ----
  const w = q.wing, c = w.c * u, A: V3 = [0, -Math.sin(w.slope), -Math.cos(w.slope)], Hh: V3 = [0, Math.cos(w.slope), -Math.sin(w.slope)], W0 = P(w.wrist);
  const store = new Map<string, number>(), flat = (a: number, h: number): V3 => add(add(W0, A, a * c), Hh, h * c * w.deep), xAt = (a: number, h: number): number => { const key = a.toFixed(3) + ',' + h.toFixed(3), got = store.get(key); if (got !== undefined) return got; const p = flat(a, h), t = b.hit([0.4 * u * 100, p[1], p[2]], [-1, 0, 0], 0.4 * u * 100)[0], roof = sat((h - 0.02) / 0.15), x = Math.max(table(w.x, a) * u * Math.sqrt(1 - w.round * roof * roof), t + 0.013 * c); store.set(key, x); return x; };
  const ACOL = 22, S0: [number, number] = [0.05, 0.14], E0: [number, number] = [0.3, 0.137], D0: [number, number] = [0.185, -0.017], ml = (p: [number, number], r: [number, number], t: number): [number, number] => [lerp(p[0], r[0], t), lerp(p[1], r[1], t)];
  b.both((s, S) => {
    /** Point of the folded wing: a along it, h across, o = height above the skin (all in wing lengths). */
    const at = (a: number, h: number, o: number): V3 => { const p = flat(a, h), q0: V3 = [xAt(a, h) * s, p[1], p[2]]; return o ? add(q0, nor(a, h), o * c) : q0; }, nor = (a: number, h: number): V3 => { const e = 0.03, n = cross(sub(at(a + e, h, 0), at(a - e, h, 0)), sub(at(a, h + e, 0), at(a, h - e, 0))); return norm(n[0] * s < 0 ? [-n[0], -n[1], -n[2]] : n); };
    const down: V3 = [0, -Hh[1], -Hh[2]], jo = (n: string, par: string, pos: V3, wing: any) => { b.j(n + S, par, pos); b.joints[b.joints.length - 1].wing = wing; };
    /** Lays a feather on the folded wing. */
    const lay = (bone: string, r: [number, number], e: [number, number], o: number, wd: number, col: Quill['col'], x: Partial<Quill> = {}, lift = 0.004) => { const q0 = hash(r[0] * 977 + e[1] * 331, r[1] * 613 + wd * 97), q1 = hash(e[0] * 457, r[1] * 883), j = x.segs === 12 ? 0.25 : 1; /* no two feathers lie alike */ e = [e[0] + (e[0] - r[0]) * 0.13 * (q0 - 0.5) * j, e[1] + (e[0] - r[0]) * 0.16 * (q1 - 0.5) * j]; wd *= 1 + 0.24 * (q1 - 0.5) * j; const m = ml(r, e, 0.5); quill(b, bone + S, { p: [at(r[0], r[1], o), at(m[0], m[1], o + lift * 0.6), at(e[0], e[1], o + lift)], n: norm(add(add(nor(m[0], m[1]), down, 0.2 * (q0 - 0.5) * j), A, 0.18 * (q1 - 0.6) * j)), w: wd * c, lead: down, cup: 0.1 + 0.1 * j, col, ...x }); };
    const bones: [string, [number, number], [number, number]][] = [['wA', S0, E0], ['wB', E0, [0, 0]], ['wC', [0, 0], D0]];
    bones.forEach(([n, r, e], i) => { const p = at(r[0], r[1], -0.04), z = at(e[0], e[1], -0.035); jo(n, 'chest', p, { seg: 4, t: i, phi: 0, back: Math.hypot(...sub(z, p)), lay: 0, d: norm(sub(z, p)), n: nor(r[0], r[1]) }); });
    /** Rounded front edge from a to e, shared between two joints. */
    const nose = (ja: string, je: string, a: V3, e: V3, dir: V3, n: V3, r0: number, r1: number) => { const s0 = b.ex.length, A0 = b.id(ja), E1 = b.id(je), K = 10, V = 12; for (let k = 0; k <= K; k++) for (let i = 0; i <= V; i++) { const t = k / K, th = (i / V) * 6.28318, r = lerp(r0, r1, t) * c, o = add([dir[0] * Math.cos(th) * 1.7, dir[1] * Math.cos(th) * 1.7, dir[2] * Math.cos(th) * 1.7], n, Math.sin(th)); b.vert(add(mixV(a, e, t), o, r), norm(add([dir[0] * Math.cos(th), dir[1] * Math.cos(th), dir[2] * Math.cos(th)], n, Math.sin(th) * 1.7)), Math.sin(th) > -0.2 ? w.lesser(0.05, 0.1, 0.5, 0) : w.below, M.feather, A0, 0, 1, dir, [0.6, 0.3, 0.02, 2]); if (ja !== je) b.ex[b.ex.length - 1].more = [[E1, t]]; } for (let k = 0; k < K; k++) for (let i = 0; i < V; i++) { const q = s0 + k * (V + 1) + i; b.exI.push(q, q + V + 1, q + 1, q + 1, q + V + 1, q + V + 2); } };
    // small coverts on the skin between shoulder, elbow and wrist
    const CL: [number, number][] = [[0.1, 0.1], [0.1, 0.4], [0.08, 0.72], [0.4, 0.1], [0.36, 0.36], [0.4, 0.55], [0.7, 0.08], [0.68, 0.28]], own = (e: number, x: number): Partial<Quill> => { const k = Math.max(0, Math.min(1, e)), m = Math.max(0, Math.min(1 - k, x)); return { more: [['wpE' + S, k], ['wpW' + S, m]] }; }, tri = (e: number, x: number): [number, number] => [S0[0] * (1 - e - x) + E0[0] * e, S0[1] * (1 - e - x) + E0[1] * e];
    // the same turn for all three corners: the shares alone stretch the skin from the folded to the open triangle
    const md = tri(0.33, 0.33), dm = norm(sub(at(md[0] + 0.1, md[1], 0), at(md[0], md[1], 0))); for (const [n, e, x] of [['wpS', 0, 0], ['wpE', 1, 0], ['wpW', 0, 1]] as [string, number, number][]) { const r = tri(e, x); jo(n, 'chest', at(r[0], r[1], 0), { seg: 3, t: e, u: x, phi: 0, back: 0, lay: 0.004, d: dm, n: nor(md[0], md[1]) }); }
    { const nm = nor(md[0], md[1]); const hem = (ja: string, je: string, a: V3, e: V3, back: V3, n: V3, r0: number, r1: number, N: number) => {
        nose(ja + S, je + S, a, e, back, n, r0 * 0.86, r1 * 0.86); // small feathers wrapped round the edge, above and below
        for (let i = 0; i <= N; i++) for (const sg of [1, -1]) for (const row of [1, 0]) { const t = sat((i + 0.5 * row + 0.9 * (hash(i, row + sg) - 0.5)) / N), r = lerp(r0, r1, t) * c, o = mixV(a, e, t), on1 = (d: number): V3 => { const th = (row * 38 + d - 12) * 0.01745; return add(add(o, back, -Math.cos(th) * 1.7 * r), n, Math.sin(th) * r * sg * 1.06); }, m = on1(48), k: [string, number][] | undefined = ja === je ? undefined : [[je + S, t]]; quill(b, ja + S, { p: [on1(0), m, on1(100 + 14 * hash(i, 3))], n: norm(add([0, 0, 0], sub(m, add(o, back, 0.4 * r)))), w: lerp(0.052, 0.034, t) * (0.8 + 0.6 * hash(i, row * 3 + sg)) * c, lead: norm(sub(e, a)), col: (x, q0) => (sg > 0 ? w.lesser(0.05, 0.1, x, q0) : mix(w.below, w.lesser(0.05, 0.1, x, q0), 0.3)), segs: 5, asym: 0.5, tip: 0.5, more: k }); }
      };
      hem('wpS', 'wpW', at(S0[0], S0[1], -0.004), at(0, 0, -0.006), dm, nm, 0.02, 0.013, 13); hem('wC', 'wC', at(0, 0, -0.026), at(D0[0], D0[1], -0.03), [-down[0], -down[1], -down[2]], nor(0.09, 0), 0.013, 0.006, 8); }
    for (const [e, x] of CL) { const r = tri(e, x); lay('wpS', [r[0] - 0.03, r[1]], [r[0] + 0.13, r[1] - 0.004], 0.003 + 0.06 * Math.max(0, r[0] - 0.08), 0.15, (t, q0) => w.lesser(r[0], r[1], t, q0), { segs: 5, under: w.under, asym: 0.5, tip: 0.4, ...own(e, x) }, 0.018); for (const j of [0, 1]) lay('wpS', [r[0] - 0.01 + 0.05 * j, r[1] + 0.02 * j], [r[0] + 0.09 + 0.05 * j, r[1] + 0.02 * j], -0.034 - 0.003 * j, 0.09, (t) => mix(w.below, [w.below[0] * 0.75, w.below[1] * 0.75, w.below[2] * 0.75], t), { segs: 5, asym: 0.5, tip: 0.4, ...own(e, x) }, -0.004); }
    const R = 11; for (let i = 0; i <= R; i++) for (let j = 0; j <= R - i; j++) { const k = i * 17 + j, e = (i + 0.5 * hash(k, 1) - 0.25) / R, x = (j + 0.5 * hash(k, 2) - 0.25) / R, r = tri(e, x); const sz = lerp(0.6, 1, sat(r[0] / 0.16)) * (0.9 + 0.2 * hash(k, 3)); lay('wpS', [r[0] - 0.03, r[1]], [r[0] - 0.03 + 0.085 * sz, r[1] - 0.008 + 0.01 * (hash(k, 4) - 0.5)], 0.007 + 0.003 * hash(k, 5) + 0.07 * Math.max(0, r[0] - 0.08), 0.06 * sz, (t, q0) => w.lesser(r[0], r[1], t, q0), { segs: 5, asym: 0.5, tip: 0.45, under: w.under, ...own(e, x) }, 0.024); }
    for (let g = 0; g < ACOL; g++) {
      const kind = g < 3 ? 0 : g < 12 ? 1 : 2, i = kind === 0 ? g : kind === 1 ? g - 3 : g - 12, tt = kind === 0 ? [0.5, 0.72, 0.94][i] : kind === 1 ? (i + 0.5) / 9 : (i + 0.5) / 10, v = kind === 0 ? i / 2 : kind === 1 ? i / 8 : i / 9, r = kind === 0 ? ml(S0, E0, tt) : kind === 1 ? ml(E0, [0, 0], tt) : ml([0, 0], D0, tt), bl = w.broad;
      const e: [number, number] = kind === 0 ? [[0.6, 0.67, 0.73][i] + bl * 0.6, [0.13, 0.105, 0.085][i]] : kind === 1 ? [lerp(0.77, 0.62, v) + bl, lerp(0.068, -0.012, v)] : [table([[0, 0.67 + bl], [0.35, 0.86 + bl * 0.4], [0.62, 0.985], [0.78, 1], [0.9, lerp(0.93, 0.985, w.point)], [1, lerp(0.8, 0.94, w.point)]], v), -0.02 - 0.004 * v], o = kind === 0 ? 0.03 - 0.002 * i : kind === 1 ? lerp(0.024, 0.012, v) : lerp(0.011, 0.0, v), n = 'f' + (g + 1), p0 = at(r[0], r[1], o), p2 = at(e[0], e[1], o), nm = nor((r[0] + e[0]) / 2, (r[1] + e[1]) / 2);
      jo(n, 'chest', p0, { seg: kind, t: tt, phi: kind === 0 ? -0.06 : kind === 1 ? lerp(-0.02, 0.17, v) : lerp(0.27, 1.44, Math.pow(v, 0.95)), back: 0, lay: (ACOL - g) * 0.0011, d: norm(sub(p2, p0)), n: nm });
      const wd = kind === 0 ? 0.1 : kind === 1 ? 0.1 : lerp(0.108, 0.088, v) * lerp(1.18, 1, w.point), sh = (d: number, dh = 0): [number, number] => { const L = Math.hypot(e[0] - r[0], e[1] - r[1]); return [r[0] + ((e[0] - r[0]) * d) / L, r[1] + ((e[1] - r[1]) * d) / L + dh]; };
      if (kind === 2) { const mid = ml(r, e, 0.45); jo(n.replace('f', 'ft'), n + S, at(mid[0], mid[1], o), { seg: 5, t: v, phi: 0, back: 0, lay: 0, d: norm(sub(p2, p0)), n: nm }); }
      lay(n, r, e, o, wd, (t, q0) => w.quill(kind, v, t, q0), { segs: 12, asym: kind === 2 ? lerp(0.42, 0.27, v) : 0.44, tip: kind === 2 ? lerp(lerp(0.82, 0.7, v), lerp(0.7, 0.55, v), w.point) : 0.8, blunt: kind === 2 ? lerp(0.45, 0.62, w.point) : 0.5, under: w.under, slot: kind === 2 ? (w.slot ?? 0.26) * smooth(0.05, 0.6, v) : 0, bend: kind === 2 ? 'ft' + (g + 1) + S : undefined }, 0.003);
      // rows of coverts above and below, each on its own flight feather
      const gl = kind === 2 ? lerp(0.24, 0.17, v) : kind === 1 ? 0.27 : 0.33, ml0 = kind === 2 ? 0.1 : w.med; lay(n, sh(-0.012), sh(gl), o + 0.004, 0.088, (t, q0) => w.great(kind, v, t, q0), { segs: 8, tip: 0.6, asym: 0.46, under: 0 });
      for (const d of [-0.5, 0.5]) { const j = d * 0.022; lay(n, sh(-0.02, j), sh(ml0 * (1 + 0.06 * hash(g, d)), j), o + 0.0075 + d * 0.0015, 0.066, (t, q0) => w.median(kind, v, t, q0), { segs: 6, tip: 0.55, asym: 0.5 }, 0.006); lay(n, sh(-0.028, j * 0.8), sh(ml0 * 0.58, j * 0.8), o + 0.0105 + d * 0.0015, 0.056, (t, q0) => w.lesser(r[0], r[1], t, q0), { segs: 5, tip: 0.45, asym: 0.5 }, 0.007); }
      const low: Quill['col'] = (t) => mix(w.below, [w.below[0] * 0.8, w.below[1] * 0.8, w.below[2] * 0.8], hash(g) * smooth(0.4, 1, t)); lay(n, sh(-0.01), sh(gl * 0.9), o - 0.007, 0.085, low, { segs: 6, tip: 0.6, asym: 0.5 }, -0.003); lay(n, sh(-0.02), sh(ml0 * 0.9), o - 0.012, 0.075, low, { segs: 5, tip: 0.5, asym: 0.5 }, -0.004);
    }
  });
  // shoulder feathers grow on the back and cover the upper edge of the folded wing
  const ta: V3 = [0, Math.sin(q.pitch), Math.cos(q.pitch)], tv: V3 = [0, Math.cos(q.pitch), -Math.sin(q.pitch)], sh0 = q.trunk.find((t) => t[0] === 'chest')!, on = (d: number, th: number, s: number, o: number): V3 => { const out: V3 = [Math.sin(th) * s, tv[1] * Math.cos(th), tv[2] * Math.cos(th)], ax = add(P([sh0[1], sh0[2]]), ta, d * c); return add(b.hit(add(ax, out, 0.45 * c), [-out[0], -out[1], -out[2]], 0.45 * c), out, o * c); };
  b.both((s) => { for (let row = 0; row < 4; row++) for (let i = 0; i < 6; i++) { const k = row * 7 + i, d = 0.12 - row * 0.055 - 0.015 * hash(k, 6), th = 0.42 + i * 0.13 + 0.05 * hash(k, 7) - row * 0.02, L = w.scapL * lerp(0.6, 1, row / 3) * (0.92 + 0.16 * hash(k, 8)), r = on(d, th, s, 0.006), m = on(d - L * 0.5, th + 0.05, s, 0.026), e = on(d - L, th + 0.06, s, 0.036); quill(b, 'chest', { p: [r, m, e], n: norm(sub(m, add(P([sh0[1], sh0[2]]), ta, (d - L * 0.5) * c))), w: 0.075 * (w.scapW ?? 1) * c, lead: [s, 0, 0], col: (t, x) => w.scap(row / 3, i / 5, t, x), segs: 7, asym: 0.5, tip: 0.55, cup: 0.12 }); } });
  // ---- tail: every feather on its own joint, the middle pair on top ----
  const T = q.tail, T0 = P(T.at), td: V3 = [0, -Math.sin(T.slope), -Math.cos(T.slope)], tn: V3 = [0, Math.cos(T.slope), -Math.sin(T.slope)]; b.j('tail1', 'hips', add(T0, td, -1.5 * u));
  for (let i = 0; i < T.n; i++) b.both((s, S) => { const n = 'wt' + (i + 1), off = (0.18 + 0.32 * i) * u, o = -(0.8 * i + 0.1 * i * i) * T.roof * u, L = T.len(i) * u, a = 0.012 * i + 0.006, root: V3 = add(add(T0, tn, o), [s * off, 0, 0]), dir = norm(add(td, [s, 0, 0], a)), nn = norm(add(tn, [s, 0, 0], T.roof * i)); /* like a low roof, so the tail shows from the side */ b.j(n + S, 'tail1', root); b.joints[b.joints.length - 1].wing = { seg: 6, t: i / (T.n - 1), phi: T.fan, back: 0, lay: 0, d: dir, n: nn }; quill(b, n + S, { p: [root, add(add(root, dir, L * 0.5), tn, -0.012 * L), add(add(root, dir, L), tn, -0.05 * L)], n: nn, w: T.w * u, lead: [s, 0, 0], col: (t, x) => T.col(i, t, x), under: T.under, segs: 14, asym: 0.36, tip: T.tip, blunt: T.blunt, ao: 0.75 }); });
  for (let i = 0; i < 9; i++) { const x = (i - 4) / 4, r = hash(i, 9); for (const [k, L, f] of [[1, T.upLen, T.up], [-1, T.downLen, T.down]] as [number, number, typeof T.up][]) for (const row of [0, 1]) { const l = L * u * (row ? 0.62 : 1) * (1 - 0.25 * x * x) * (0.9 + 0.2 * r), root = add(add(T0, tn, k * (0.35 + 0.4 * row + 0.5 * (1 - x * x)) * u), [x * 1.5 * u, 0, 0]), dir = norm(add(td, [x, 0, 0], 0.1)); quill(b, 'tail1', { p: [add(root, td, -0.8 * u), add(add(root, dir, l * 0.5), tn, k * 0.1 * u), add(root, dir, l)], n: [tn[0], tn[1] * k, tn[2] * k], w: 1.9 * u * (q.sh / 0.4), lead: [x < 0 ? -1 : 1, 0, 0], col: (t, s) => f(i, t, s), segs: 7, asym: 0.5, tip: 0.6, cup: 0.16 }); } }
  // ---- legs: feathered thigh, short scaly shank, gripping toes ----
  const G = q.leg; b.both((s, S) => {
    const hp = P([G.hip[0], G.hip[1]], G.hip[2] * s), an = P(G.ankle, G.hip[2] * s), to: V3 = [G.hip[2] * s * u, G.r * 0.95 * u, 0]; b.j('fem' + S, 'hips', hp); b.j('tib' + S, 'fem' + S, an); b.j('toe' + S, 'tib' + S, to); b.j('tcF' + S, 'toe' + S, to); b.j('tcB' + S, 'toe' + S, to);
    const e0 = G.bare ? mixV(hp, an, G.bare * 0.55) : mixV(hp, an, 0.55), e1 = G.bare ? mixV(hp, an, G.bare) : mixV(an, to, 0.12); b.cone('fem' + S, hp, e0, G.thigh[0] * u, lerp(G.thigh[0], G.thigh[1], 0.45) * u, { k: 1.8 * u }); b.cone('fem' + S, G.bare ? mixV(hp, e1, 0.5) : mixV(hp, an, 0.5), e1, lerp(G.thigh[0], G.thigh[1], 0.42) * u, G.thigh[1] * u, { k: 0.8 * u });
    const sc = (t: number, _a: number, p: V3): RGB => mix(G.col, [G.col[0] * 1.5, G.col[1] * 1.5, G.col[2] * 1.5], 0.5 * hash(Math.round(p[2] * 900), Math.round(p[0] * 900)) * (1 - 0.4 * t)), r = G.shin * u, ex = [0, 3, 0, 0.0016 * (q.sh / 0.4)];
    sweep(b, 'tib' + S, [add(an, sub(an, to), G.bare ? 0.03 : 0.35), an, mixV(an, to, 0.55), to], [[r * 0.9, r, r, 2], [r * 0.95, r * 1.05, r * 1.05, 2], [r * 0.85, r * 0.9, r * 0.9, 2], [r * 1.1, r * 0.9, r * 0.9, 2]], [0, 0.2, 1], sc, { mat: M.skin, ext: ex, sides: 16, rings: 14 });
    if (G.bare) { sweep(b, 'fem' + S, [mixV(hp, an, G.bare - 0.12), mixV(hp, an, (G.bare + 1) / 2), mixV(hp, an, 0.94), add(an, sub(an, hp), 0.02)], [[r * 1.15, r * 1.15, r * 1.15, 2], [r * 0.95, r, r, 2], [r * 1.2, r * 1.3, r * 1.35, 2], [r * 0.9, r * 1.0, r * 1.0, 2]], [0, 0.2, 1], sc, { mat: M.skin, ext: ex, sides: 16, rings: 14 }); b.ell('tib' + S, an, [r * 1.35, r * 2.0, r * 1.6], [0, 0, 0], { k: 0.2 * u, mat: M.skin, col: G.col, fur: 0 }); }
    for (const [a0, l0] of G.toes) { const a = a0 * s, L = l0 * u, back = Math.abs(a0) > 1.6, d: V3 = [Math.sin(a), 0, Math.cos(a)], tr = G.r * u, bone = (back ? 'tcB' : 'tcF') + S, pp = (f: number, y: number): V3 => [to[0] + d[0] * L * f, y * tr, to[2] + d[2] * L * f];
      sweep(b, bone, [pp(-0.08, 1.05), pp(0.16, 1.2), pp(0.34, 1.0), pp(0.52, 1.08), pp(0.7, 0.86), pp(0.88, 0.9), pp(1, 0.75)], [[1, 1, 1, 2], [1.02, 1.0, 1.1, 2], [0.86, 0.85, 0.9, 2], [0.98, 0.92, 1.0, 2], [0.78, 0.76, 0.8, 2], [0.88, 0.86, 0.88, 2], [0.45, 0.5, 0.5, 2]].map(([x, y, z, n]) => [x * tr * 0.92, y * tr, z * tr, n]) as [number, number, number, number][], [0, 1, 0], sc, { mat: M.skin, ext: ex, sides: 14, rings: 26 });
      const cl = tr * 2.6; sweep(b, bone, [pp(0.93, 0.95), add(pp(1, 1.12), d, cl * 0.25), add(pp(1, 0.75), d, cl * 0.62), add(pp(1, 0.06), d, cl * 0.8)], [[0.42, 0.5, 0.5, 2], [0.4, 0.5, 0.48, 2], [0.24, 0.3, 0.28, 2], [0.02, 0.02, 0.02, 2]].map(([x, y, z, n]) => [x * tr, y * tr, z * tr, n]) as [number, number, number, number][], [0, 1, 0], () => G.claw, { sides: 10, rings: 12, ext: [0.2, 2, 0, 0.5] }); }
  });
}
/** Lay of the feathers: away from the beak on the head, down the neck, back along the trunk, down the thigh. */
const lie = (q: Bird, face: V3): Body['comb'] => { const tr0: V3 = [0, -Math.sin(q.pitch), -Math.cos(q.pitch)], ne0: V3 = [0, -Math.sin(q.rise), -Math.cos(q.rise)]; return (p, n, bone) => { const r0 = norm(sub(p, face)), k = 95 / (q.sh / 0.4), w = q.mid ? 0.12 : 0.42, r: V3 = /^(fem|tib|toe)/.test(bone) ? r0 : [r0[0] * (q.mid ? 0.15 : 1) + w * (cloud(p, k) - 0.5), r0[1] + w * (cloud([p[1], p[2], p[0]], k) - 0.5), r0[2]], tr = add(tr0, sub(r, r0)), ne = add(ne0, sub(r, r0)); /* feathers part and clump */ if (/^(head|jaw|eye|lid)/.test(bone)) return norm(add(r, [0, -0.25, -0.35])); if (bone === 'neck2') return norm(add(ne, r, 0.5)); if (bone === 'neck1') return norm(mixV(ne, tr, 0.25)); if (/^(fem|tib|toe)/.test(bone)) return [0, -1, -0.12]; return norm(add(tr, [0, -0.35 * smooth(0.2, -0.6, n[1]), 0])); }; };
export const BIRDS: Record<string, Def> = {};
/** 0 at the lids, 1 three eye sizes away: the fine lines in the skin run round the eye. */
const eyeRing = (b: Body, r: number) => { const e = b.at('eyeR'); return (p: V3) => sat((Math.hypot(Math.abs(p[0]) - e[0], p[1] - e[1], p[2] - e[2]) / r - 1) / 3); };
const vary = (c: RGB, i: number, k = 0.16): RGB => { const f = 1 - k / 2 + k * hash(i, 5); return [c[0] * f, c[1] * f, c[2] * f]; };
/** Rings given in head units. */
const rings = (g: number, r: [number, number, number, number][]) => r.map(([w, a, d, n]) => [w * g, a * g, d * g, n] as [number, number, number, number]);
/** Distance inside an outline made of straight edges with rounded corners. */
const inside = (d: number[], k = 4) => -Math.log(d.reduce((a, x) => a + Math.exp(-k * x), 0)) / k;

// ------------------------------------------------------------------ scarlet macaw
BIRDS.macaw = {
  pattern: 0, dark: [0.72, 0.2, 0.035], gait: {},
  build(y) {
    const b = new Body(), u = 0.01 * (y ? 0.72 : 1), red: RGB = [0.6, 0.026, 0.014], deep: RGB = [0.36, 0.012, 0.01], yel: RGB = [0.86, 0.5, 0.012], blu: RGB = [0.016, 0.1, 0.44], sky: RGB = [0.13, 0.34, 0.62], grn: RGB = [0.1, 0.2, 0.04];
    const q: Bird = {
      sh: 0.4 * u * 100, voxel: 0.315, pitch: 0.44, rise: 0.95, joints: { hips: [9.9, -4.5], chest: [12.9, 2.6], neck1: [16.6, 6.2], neck2: [19.4, 8.4], head: [22.2, 10.2] },
      trunk: [['hips', 7.2, -13.0, 1.9, 2.1], ['hips', 8.5, -9.0, 3.9, 4.2], ['hips', 9.9, -4.4, 5.5, 5.7], ['chest', 11.6, 0.0, 6.2, 6.2], ['chest', 13.2, 3.6, 6.1, 6.0], ['chest', 14.6, 6.4, 4.9, 4.9]],
      neck: [['chest', 12.4, 2.9, 5.5, 5.4, 5.4], ['neck1', 16.0, 5.9, 4.8, 5.5, 4.7], ['neck1', 19.0, 8.2, 3.9, 4.9, 3.6], ['neck2', 21.2, 9.8, 3.1, 4.2, 2.4], ['head', 22.8, 10.8, 2.5, 3.1, 1.6]],
      leg: { hip: [8.0, -0.6, 3.2], ankle: [2.4, -1.4], thigh: [3.4, 1.45], shin: 0.62, r: 0.52, toe: 5, toes: [[0.12, 5.0], [-0.32, 3.4], [2.9, 3.6], [-2.75, 2.4]], col: [0.085, 0.08, 0.08], claw: [0.03, 0.028, 0.028] },
      wing: {
        c: 35, wrist: [14.2, 7.0], slope: 0.36, round: 0.95, deep: 1.1, scapL: 0.17, med: 0.17, broad: 0, point: 0.6, below: [0.55, 0.05, 0.02], under: 0.9, x: [[0, 2.5], [0.3, 5.4], [0.5, 5.0], [0.7, 3.6], [1, 1.6]],
        quill: (k, g, t, s) => mix(vary(blu, Math.round(g * 20) + k * 40), [0.012, 0.03, 0.12], 0.5 * smooth(-0.1, -0.9, s) + 0.2 * smooth(0.8, 1, t)),
        great: (k, g, t, s) => { if (k === 2) return vary(mix(blu, sky, 0.18), g * 31); const e = t + 0.08 * Math.abs(s), a0 = lerp(0.74, 0.5, k === 1 ? g : 0); return mix(mix(vary(yel, g * 57 + k), [0.12, 0.3, 0.05], smooth(a0, a0 + 0.12, e)), mix(blu, sky, 0.15), smooth(a0 + 0.1, a0 + 0.22, e)); },
        scap: (row, i, t, s) => mix(vary(mix(red, [0.5, 0.12, 0.012], row > 0.6 ? 0.5 * hash(i * 7) : 0), row * 71 + i * 13), deep, 0.4 * smooth(0.7, 1, Math.abs(s))),
        median: (k, g, t, s) => (k === 2 ? mix(blu, sky, 0.25) : mix(vary(yel, g * 91 + k), grn, 0.55 * smooth(0.86, 1, t + 0.05 * Math.abs(s)) * (hash(g * 33) > 0.55 ? 1 : 0))),
        lesser: (a, h, t, s) => { const f = smooth(0.12, 0.2, a - h * 0.35 + 0.03 * hash(a * 911, h * 77)); return mix(vary(mix(red, yel, f), a * 991 + h * 313), deep, 0.35 * smooth(0.75, 1, Math.max(t, Math.abs(s)))); },
      },
      tail: { at: [7.2, -13.0], slope: 0.12, n: 6, roof: 0.3, len: (i) => [55, 49, 40, 31, 23, 16][i], w: 3.3, fan: 0.075, tip: 0.3, blunt: 0.75, under: 0.9, col: (i, t, s) => (i < 3 ? mix(vary(red, i * 7), deep, 0.6 * smooth(0.5, 1, Math.abs(s)) + 0.3 * smooth(0.2, 0, t)) : mix(vary(sky, i * 7), blu, 0.35 + 0.5 * smooth(0.2, -1, s))), upLen: 9, up: (i, t) => mix(vary(sky, i * 3), blu, 0.4 * t), downLen: 7.5, down: (i, t) => mix(vary(sky, i * 5), red, 0.6 * (1 - t)) },
    };
    bird(b, q, u);
    // ---- head in centimetres from the middle between the eyes, measured from a level side photo ----
    const g = u * (y ? 1.0 : 0.88), hs = headSpace([0, 24.7 * u, 12.4 * u], g, 0.12), { H, D, sec, rel } = hs;
    b.loft(-0.1, [sec(-4.6, 2.1, -4.0, 2.9), sec(-2.6, 2.6, -4.2, 2.95), sec(-0.6, 2.45, -3.5, 2.75), sec(1.4, 1.75, -2.9, 2.3), sec(3.0, 0.75, -2.5, 1.7), sec(4.1, -0.35, -2.1, 1.3)], 1.6 * g, 0.5 * g, { k: 1.4 * g });
    b.j('jaw', 'head', H(0, -3.2, -0.6)); b.j('mouth', 'head', H(0, -4.5, 3.2));
    const ivory: RGB = [0.88, 0.68, 0.43], blk: RGB = [0.02, 0.018, 0.018];
    sweep(b, 'head', [H(0, -0.9, 1.6), H(0, -1.6, 2.7), H(0, -2.8, 3.1), H(0, -4.1, 3.05), H(0, -5.2, 2.6), H(0, -6.4, 1.75), H(0, -7.7, 0.35)], rings(g, [[1.35, 1.4, 1.3, 2], [1.6, 1.65, 1.5, 1.95], [1.5, 1.6, 1.6, 1.8], [1.24, 1.42, 1.4, 1.7], [0.88, 1.1, 1.0, 1.7], [0.48, 0.6, 0.5, 1.8], [0.03, 0.04, 0.04, 2]]), D(0, 0.15, 1), (t, a) => { const back = smooth(0.12, -0.5, Math.sin(a) + 0.16 * (hash(Math.round(a * 4), 2) - 0.5)), n = hash(Math.round(t * 24), Math.round(a * 3)); return mix(mix(ivory, [0.3, 0.2, 0.12], 0.2 * n + 0.25 * smooth(0.35, 0.75, t) + 0.45 * smooth(0.48, 0.75, cloud([a * 0.012, t * 0.05, 0], 160)) * smooth(0.1, 0.4, t)), blk, Math.max(smooth(0.78, 0.96, t), back * smooth(0.9, 0.45, t))); }, { sides: 32, rings: 44, worn: 0.02, ext: [0.5, 2, 0, 1] });
    sweep(b, 'jaw', [H(0, -2.7, -2.8), H(0, -3.3, -1.4), H(0, -3.75, -0.1), H(0, -3.95, 1.1), H(0, -3.9, 2.0), H(0, -3.7, 2.5)], rings(g, [[1.4, 1.2, 0.9, 2.2], [1.72, 1.7, 1.4, 2.4], [1.66, 1.75, 1.55, 2.5], [1.4, 1.6, 1.15, 2.4], [1.02, 1.15, 0.62, 2.3], [0.5, 0.5, 0.2, 2.2]]), D(0, 1, 0), (_t, a) => mix([0.03, 0.028, 0.028], [0.13, 0.125, 0.122], 0.6 * smooth(0.2, -0.7, Math.sin(a)) * hash(Math.round(a * 5), 6)), { sides: 24, rings: 26, worn: 0.05, ext: [1, 2, 0, 1] });
    const patch = (z: number, v: number) => { const d = [(z > 0.4 ? 1.35 - (z - 0.4) * 0.72 : 1.35 + (z - 0.4) * 0.05) - v, (z + 2.55 + 0.42 * v) * 0.9, 3.4 - z, (v + 3.6 - 0.45 * Math.max(0, z + 1.6)) * 0.95]; return inside(d) + 0.1 + 0.05 * Math.sin(z * 9) * Math.sin(v * 8); };
    b.kind = (p) => { const [, v, z] = rel(p); return z > -3.6 && v < 2 && v > -4.2 && patch(z, v) > 0 ? M.skin : null; };
    sight(b, H(2.0, 0, 0), D(0.95, 0.06, 0.3), 0.64 * g, { iris: y ? [0.12, 0.09, 0.05] : [0.55, 0.52, 0.24], lid: [0.5, 0.4, 0.37], open: [0.8, 0.82], irisR: 0.9, wide: 1.18, deep: 0.86, round: 1.7, rim: [0.07, 0.045, 0.04] });
    b.fine = [{ axis: 2, from: 7.5 * u, to: 18 * u, k: 0.42 }, { axis: 1, from: 20 * u, to: 28 * u, k: 0.42 }];
    const ax = (p: V3) => ((p[1] / u - 11.6) * Math.sin(0.44) + (p[2] / u) * Math.cos(0.44));
    b.paint = (p, n, bone) => { const [, v, z] = rel(p); if (b.kind!(p) !== null) return mix([0.68, 0.53, 0.48], [0.58, 0.4, 0.36], smooth(0.5, 0, patch(z, v))); if (/^(head|jaw|eye|lid)/.test(bone) && z > -3.5) { return mix(mix(red, z > 1 ? deep : [0.68, 0.09, 0.012], z > 1 ? 0.6 * smooth(1, 3.5, z) : 0.8 * smooth(-1.5, -4, z) * smooth(-3, 1, v)), deep, 0.4 * smooth(0.55, 0.85, cloud(p, 95))); } const a = ax(p), wn = cloud(p, 34) * 0.6 + cloud(p, 110) * 0.4; return mix(mix(mix(red, [0.7, 0.085, 0.012], 0.6 * smooth(0.5, 0.8, wn)), deep, 0.75 * smooth(0.47, 0.22, wn)), sky, smooth(-7.5, -10, a) * smooth(-0.2, 0.3, n[1])); };
    b.both((s) => { for (let row = 0; row < 6; row++) for (let i = 0; i < 17; i++) { const z = -2.3 + i * 0.32 + 0.08 * hash(i, row), v = 0.95 - row * 0.62 - 0.05 * (z - 0.4) * (z - 0.4) + 0.05 * hash(row, i), e = Math.hypot(z, v); if (e < 1.15 || patch(z, v) < 0.25) continue; const p = b.hit(H(5 * s, v, z), D(-s, 0, 0), 0.2); b.strand('head', p, D(0.05 * s, -0.25, -1), 0.3 * g, -0.09 * g, deep, 0.05, 0); } });
    const ring = eyeRing(b, 0.64 * g); b.mark = (p) => (b.kind!(p) !== null ? [0.8, 2 + 0.4 * ring(p), 0, 0.0018 * (g / 0.01)] : [1, 0, 0, 1]); b.plumeW = 0.6; b.plumeGap = 0.84; b.ruffle = 0.6;
    b.plume = (p, _n, bone) => { const [, , z] = rel(p); return u * (0.8 + 0.4 * cloud(p, 160)) * (/^(head|jaw)/.test(bone) ? lerp(0.95, 0.3, smooth(-4, 2.4, z)) : /^neck/.test(bone) ? (bone === 'neck2' ? 0.95 : 1.4) : /^(fem|tib)/.test(bone) ? 1.3 : lerp(2.2, 2.8, smooth(2, -8, ax(p)))); };
    b.comb = lie(q, H(0, -3.2, 2.8)); return b;
  },
};

// ------------------------------------------------------------------ grey parrot
BIRDS.parrot = {
  pattern: 11, dark: [0.21, 0.217, 0.235], gait: {},
  build(y) {
    const b = new Body(), u = 0.01 * (y ? 0.75 : 1), gr: RGB = [0.165, 0.172, 0.195], dk: RGB = [0.085, 0.088, 0.1], pale: RGB = [0.42, 0.43, 0.45], red: RGB = [0.5, 0.012, 0.012];
    const q: Bird = {
      sh: 0.28 * u * 100, voxel: 0.24, pitch: 0.66, rise: 1.08, joints: { hips: [7.0, -2.6], chest: [9.8, 1.2], neck1: [13.6, 3.6], neck2: [16.2, 4.9], head: [18.3, 5.8] },
      trunk: [['hips', 3.8, -7.0, 1.7, 1.9], ['hips', 5.2, -5.0, 3.3, 3.5], ['hips', 7.0, -2.6, 4.6, 4.6], ['chest', 9.0, 0.0, 5.1, 4.9], ['chest', 10.9, 2.2, 4.9, 4.7], ['chest', 12.3, 3.9, 3.9, 3.9]],
      neck: [['chest', 10.4, 2.0, 4.4, 4.5, 4.3], ['neck1', 13.4, 3.8, 4.0, 4.6, 3.8], ['neck1', 15.8, 5.2, 3.45, 4.2, 3.4], ['neck2', 17.7, 6.1, 2.85, 3.6, 2.6], ['head', 19.0, 6.7, 2.3, 2.7, 1.4]],
      leg: { hip: [4.8, -0.4, 2.2], ankle: [1.7, -0.9], thigh: [2.4, 1.1], shin: 0.5, r: 0.4, toe: 4, toes: [[0.14, 3.7], [-0.36, 2.6], [2.9, 2.7], [-2.7, 1.9]], col: [0.15, 0.15, 0.158], claw: [0.035, 0.034, 0.036] },
      wing: {
        c: 22.5, wrist: [10.4, 5.0], slope: 0.56, round: 0.95, deep: 1.35, scapL: 0.18, med: 0.17, broad: 0.03, point: 0.45, below: [0.36, 0.365, 0.38], under: 0.85, x: [[0, 1.8], [0.3, 4.4], [0.5, 4.1], [0.7, 2.9], [1, 1.2]],
        quill: (k, g, t, s) => mix(mix(vary(dk, Math.round(g * 20) + k * 40), [0.03, 0.031, 0.037], k === 2 ? 0.85 : 0.6), pale, 0.16 * smooth(0.75, 0.95, s) * (1 - t * 0.6)),
        great: (k, g, t, s) => mix(vary(mix(dk, gr, 0.35), g * 31 + k * 7), pale, 0.35 * smooth(0.8, 1, Math.max(Math.abs(s), smooth(0.6, 1, t)))), median: (k, g, t, s) => mix(vary(mix(dk, gr, 0.55), g * 57 + k), pale, 0.4 * smooth(0.8, 1, Math.max(Math.abs(s), smooth(0.6, 1, t)))),
        lesser: (a, h, t, s) => mix(vary(mix(gr, dk, 0.35), a * 991 + h * 313), pale, 0.4 * smooth(0.75, 1, Math.max(Math.abs(s), smooth(0.55, 1, t)))), scap: (row, i, t, s) => mix(vary(mix(gr, dk, 0.4), row * 71 + i * 13), pale, 0.35 * smooth(0.8, 1, Math.max(Math.abs(s), smooth(0.6, 1, t)))),
      },
      tail: { at: [3.9, -7.0], slope: 0.3, n: 6, roof: 0.09, len: (i) => [10, 10, 9.9, 9.7, 9.4, 9][i], w: 2.5, fan: 0.15, tip: 0.82, blunt: 0.5, under: 0, col: (i, t, s) => mix(vary(red, i * 7), [0.3, 0.004, 0.006], 0.5 * smooth(0.6, 1, Math.abs(s)) + 0.3 * smooth(0.3, 0, t)), upLen: 3.8, up: (i, t, s) => mix(vary([0.33, 0.34, 0.36], i * 3), pale, 0.5 * smooth(0.6, 1, Math.max(t, Math.abs(s)))), downLen: 5, down: (i, t) => mix(pale, vary([0.42, 0.01, 0.012], i * 5), smooth(0.1, 0.4, t)) },
    };
    bird(b, q, u);
    // ---- head in centimetres from the eye, from a level side photo ----
    const g = u * (y ? 1.1 : 1), hs = headSpace([0, 19.8 * u, 7.7 * u], g, 0.12), { H, D, sec, rel } = hs;
    b.loft(-0.12, [sec(-3.4, 1.5, -2.8, 2.0), sec(-2.0, 2.3, -2.9, 2.15), sec(-0.5, 2.6, -2.7, 2.05), sec(0.8, 2.45, -2.3, 1.8), sec(1.7, 1.95, -1.9, 1.45), sec(2.35, 1.2, -1.6, 1.1)], 1.2 * g, 0.35 * g, { k: 1.0 * g });
    b.j('jaw', 'head', H(0, -1.2, 0.9)); b.j('mouth', 'head', H(0, -1.6, 3.2));
    // cere: a swollen white pad over the beak with round nostrils
    b.both((s) => { b.ell('head', H(0.5 * s, 0.78, 2.3), [0.62 * g, 0.42 * g, 0.36 * g], [0.3, 0.35 * s, 0], { k: 0.3 * g }); });
    b.both((s) => { const n0 = norm(D(0.72 * s, 0.35, 0.6)); nostril(b, b.hit(add(H(0.6 * s, 0.72, 2.3), n0, 1.5 * g), [-n0[0], -n0[1], -n0[2]]), n0, 0.11 * g, [0.55, 0.55, 0.58]); });
    const blk: RGB = [0.026, 0.025, 0.027], powder: RGB = [0.15, 0.148, 0.155];
    sweep(b, 'head', [H(0, 0.1, 1.5), H(0, 0.0, 2.4), H(0, -0.35, 3.15), H(0, -0.95, 3.65), H(0, -1.55, 3.9), H(0, -2.15, 3.95)], rings(g, [[0.88, 0.75, 0.9, 1.9], [0.86, 0.88, 1.0, 1.75], [0.7, 0.82, 0.72, 1.65], [0.5, 0.6, 0.52, 1.65], [0.26, 0.32, 0.3, 1.8], [0.02, 0.03, 0.03, 2]]), D(0, 1, 0.5), (t, a) => mix(mix(blk, powder, 0.75 * smooth(0.5, 0.0, t) * (0.5 + 0.5 * hash(Math.round(a * 6), 4)) + 0.3 * smooth(0.6, 1, Math.sin(a))), blk, smooth(-0.3, -0.8, Math.sin(a))), { sides: 28, rings: 32, worn: 0.035, ext: [1, 2, 0, 1] });
    sweep(b, 'jaw', [H(0, -0.7, 0.4), H(0, -0.88, 1.2), H(0, -1.02, 1.9), H(0, -1.08, 2.55), H(0, -0.98, 3.1), H(0, -0.85, 3.4)], rings(g, [[0.8, 0.6, 0.6, 2.2], [0.94, 0.75, 0.95, 2.4], [0.86, 0.66, 1.02, 2.5], [0.7, 0.5, 0.78, 2.4], [0.46, 0.3, 0.44, 2.3], [0.2, 0.08, 0.1, 2.2]]), D(0, 1, 0), (t, a) => mix(blk, powder, 0.55 * smooth(0.35, -0.6, Math.sin(a)) * smooth(0.9, 0.4, t)), { sides: 24, rings: 20, worn: 0.04, ext: [1, 2, 0, 1] });
    const patch = (z: number, v: number) => inside([(0.95 + 0.26 * Math.max(0, z - 0.3)) - v, z + 1.55 - 0.2 * v, 0.9 + v + 0.05 * z, 4 - z], 3) + 0.2 + 0.05 * Math.sin(z * 13) * Math.sin(v * 11);
    b.kind = (p) => { const [, v, z] = rel(p); return z > -2.4 && v < 2.2 && v > -2.2 && patch(z, v) > 0 ? M.skin : null; };
    sight(b, H(1.4, 0, 0), D(0.95, 0.06, 0.3), 0.53 * g, { iris: y ? [0.1, 0.1, 0.1] : [0.66, 0.58, 0.26], lid: [0.42, 0.43, 0.47], open: [0.8, 0.82], irisR: 0.9, wide: 1.18, deep: 0.86, round: 1.7, rim: [0.06, 0.045, 0.045] });
    b.fine = [{ axis: 2, from: 5 * u, to: 12 * u, k: 0.42 }, { axis: 1, from: 17 * u, to: 24.5 * u, k: 0.42 }];
    const ax = (p: V3) => ((p[1] / u - 9.9) * Math.sin(0.66) + (p[2] / u) * Math.cos(0.66));
    b.paint = (p, n, bone) => { const [, v, z] = rel(p); if (b.kind!(p) !== null) return mix(mix([0.66, 0.655, 0.67], [0.5, 0.5, 0.56], 0.6 * smooth(1.0, 0.55, Math.hypot(z, v * 1.1))), [0.52, 0.52, 0.55], smooth(0.35, 0, patch(z, v))); if (/^(head|jaw|eye|lid)/.test(bone)) return mix(mix(gr, [0.13, 0.135, 0.15], 0.35), [0.5, 0.5, 0.53], smooth(-0.55, 0, patch(z, v))); if (/^(fem|tib)/.test(bone)) return [0.31, 0.318, 0.34]; const a = ax(p); const wn = 0.86 + 0.32 * (cloud(p, 45) * 0.6 + cloud(p, 150) * 0.4); return mix(mix([gr[0] * wn, gr[1] * wn, gr[2] * wn], [0.33, 0.34, 0.37], smooth(0.1, -0.6, n[1]) * smooth(3, -3, a)), pale, smooth(-4.5, -6.5, a)); };
    const ring = eyeRing(b, 0.53 * g); b.mark = (p, _n, bone) => (b.kind!(p) !== null ? [0.4, 2 + 0.4 * ring(p), 0, 0.0009 * (g / 0.01)] : [/^(fem|tib)/.test(bone) ? 0.7 : /^(hips|chest)/.test(bone) ? 0.4 * smooth(14, 8, p[1] / u) + 0.25 + 0.5 * cloud(p, 70) : 0.1 + 0.3 * cloud(p, 90), 0, 0, 1]); b.plumeW = 0.88; b.plumeGap = 0.82; b.ruffle = 0.7;
    b.plume = (p, _n, bone) => { const [, , z] = rel(p); return u * (0.68 + 0.64 * cloud(p, 230)) * (/^(head|jaw)/.test(bone) ? lerp(0.24, 0.78, smooth(0, -2.0, patch(z, rel(p)[1]))) : /^neck/.test(bone) ? (bone === 'neck2' ? 0.75 : 0.95) : /^(fem|tib)/.test(bone) ? 0.9 : 1.25); };
    b.comb = lie(q, H(0, -1.0, 2.0)); return b;
  },
};

// ------------------------------------------------------------------ great hornbill
BIRDS.hornbill = {
  pattern: 0, dark: [0.03, 0.029, 0.03], gait: {},
  build(y) {
    const b = new Body(), u = 0.01 * (y ? 0.72 : 1), bk: RGB = [0.016, 0.0155, 0.018], br: RGB = [0.05, 0.042, 0.04], wh: RGB = [0.8, 0.74, 0.62], yel: RGB = [0.86, 0.44, 0.03], cream: RGB = [0.82, 0.68, 0.42];
    const q: Bird = {
      sh: 0.6 * u * 100, voxel: 0.51, pitch: 0.75, rise: 1.2, joints: { hips: [17.0, -5.6], chest: [24.0, 2.2], neck1: [31.0, 7.8], neck2: [38.0, 10.4], head: [44.0, 12.0] },
      trunk: [['hips', 10.4, -15.4, 3.2, 3.8], ['hips', 13.8, -11.0, 6.6, 7.0], ['hips', 17.6, -5.6, 9.9, 10.1], ['chest', 22.0, -0.5, 11.2, 11.1], ['chest', 26.2, 3.8, 10.8, 10.6], ['chest', 29.4, 7.2, 8.4, 8.5]],
      neck: [['chest', 24.5, 2.8, 8.6, 8.4, 8.8], ['neck1', 31.0, 7.2, 7.8, 8.2, 7.8], ['neck1', 36.5, 9.9, 5.9, 7.0, 5.9], ['neck2', 41.0, 11.6, 4.6, 6.3, 4.3], ['head', 45.0, 12.7, 3.6, 5.6, 3.0]],
      leg: { hip: [14.6, -1.8, 4.7], ankle: [7.4, -3.4], thigh: [5.2, 1.7], shin: 1.0, r: 1.05, toe: 8, toes: [[0.0, 7.4], [-0.34, 5.8], [0.36, 6.2], [3.0, 5.2]], col: [0.1, 0.098, 0.085], claw: [0.03, 0.028, 0.025] },
      wing: {
        slot: 0.44, c: 50, wrist: [24.2, 9.6], slope: 0.6, round: 0.95, deep: 1.2, scapL: 0.12, med: 0.125, broad: 0.09, point: 0.15, below: [0.022, 0.021, 0.023], under: 0, x: [[0, 4], [0.3, 7.8], [0.5, 7.4], [0.7, 5.4], [1, 2.6]],
        quill: (k, g, t, s) => mix(mix(vary(bk, Math.round(g * 20) + k * 40), br, 0.3 * smooth(0.5, 1, s)), wh, Math.max(smooth(k === 2 ? 0.87 : 0.82, k === 2 ? 0.9 : 0.86, t + 0.03 * hash(g * 77)), k === 2 ? smooth(0.27, 0.23, t) * smooth(0.12, 0.15, t) : 0)),
        great: (k, g, t, s) => (k === 2 ? mix(vary(bk, g * 31), wh, smooth(0.72, 0.8, t + 0.05 * Math.abs(s))) : mix(vary(bk, g * 37), mix(cream, yel, 0.75 * smooth(0.5, 1, k === 1 ? g : 0)), smooth(k ? 0.42 : 0.56, k ? 0.5 : 0.62, t + 0.05 * Math.abs(s) + 0.06 * hash(g * 51)))),
        median: (k, g, t, s) => mix(vary(bk, g * 91 + k), br, 0.5 * smooth(0.75, 1, Math.max(Math.abs(s), t))), lesser: (a, h, t, s) => mix(vary(bk, a * 991 + h * 313), br, 0.55 * smooth(0.7, 1, Math.max(Math.abs(s), t))), scap: (row, i, t, s) => mix(vary(bk, row * 71 + i * 13), br, 0.55 * smooth(0.7, 1, Math.max(Math.abs(s), t))),
      },
      tail: { at: [10.4, -15.4], slope: 0.13, n: 5, roof: 0.15, len: (i) => [43, 42.5, 41, 39, 36.5][i], w: 9.4, fan: 0.12, tip: 0.86, blunt: 0.5, under: 0, col: (i, t, s) => mix(mix(wh, cream, 0.25 * hash(i, 3)), mix(bk, [0.02, 0.024, 0.024], 0.5), smooth(0.545, 0.56, (t * [43, 42.5, 41, 39, 36.5][i]) / 43 + 0.01 * hash(i, 8)) * smooth(0.77, 0.755, (t * [43, 42.5, 41, 39, 36.5][i]) / 43 + 0.01 * hash(i, 9) + 0.004 * s)), upLen: 13, up: (i, t) => mix(wh, cream, 0.3 * hash(i) + 0.1 * t), downLen: 12, down: (i) => vary(wh, i) },
    };
    bird(b, q, u);
    // ---- head and bill in centimetres from the eye ----
    const g = u * (y ? 1.02 : 1.14), hs = headSpace([0, 47.4 * u, 15.5 * u], g, 0.36), { H, D, sec, rel } = hs, k0 = y ? 0.55 : 1;
    b.loft(-0.36, [sec(-6.0, 1.2, -4.6, 3.1), sec(-3.6, 2.5, -5.6, 3.7), sec(-0.8, 3.0, -5.8, 3.5), sec(1.8, 3.2, -4.4, 2.9), sec(4.2, 3.0, -1.9, 2.2)], 1.8 * g, 0.8 * g, { k: 2.0 * g });
    b.j('jaw', 'head', H(0, -1.2, 0.8)); b.j('mouth', 'head', H(0, 2.6, 18));
    const og: RGB = [0.86, 0.27, 0.01], rd: RGB = [0.72, 0.13, 0.03], iv: RGB = [0.84, 0.72, 0.46];
    sweep(b, 'head', [H(0, 2.4, 0.4), H(0, 4.2, 4.0), H(0, 5.5, 7.4), H(0, 6.3, 11.2), H(0, 6.5, 15.0), H(0, 5.6, 19.2), H(0, 4.1, 22.8), H(0, 2.4, 25.0)], rings(g, [[2.3, 2.0, 1.9, 2.2], [2.45, 2.5, 2.3, 2.1], [2.25, 2.4, 2.3, 1.9], [1.85, 1.95, 1.95, 1.75], [1.4, 1.45, 1.4, 1.7], [0.95, 1.05, 1.0, 1.75], [0.5, 0.6, 0.6, 2], [0.03, 0.05, 0.05, 2]]), D(0, 1, 0), (t, a) => mix(mix(mix(yel, og, smooth(0.1, 0.7, t) * (0.6 + 0.4 * Math.sin(a))), rd, smooth(0.72, 0.97, t)), bk, Math.max(0.95 * smooth(0.22, 0.14, t - 0.05 * Math.sin(a)), 0.95 * smooth(-0.4, -0.66, Math.sin(a) + 0.12 * Math.sin(t * 60)) * smooth(0.62, 0.42, t), 0.4 * smooth(0.75, 0.95, Math.sin(t * 210)) * smooth(0.22, 0.25, t) * smooth(0.4, 0.34, t) * smooth(0.5, -0.2, Math.sin(a)))), { sides: 28, rings: 66, seam: -1, saw: 0.045, teeth: 21, worn: 0.03, ext: [0.4, 2, 0, 1.6] });
    sweep(b, 'jaw', [H(0, 0.0, 0.6), H(0, 1.3, 4.2), H(0, 2.7, 8.6), H(0, 4.0, 13.0), H(0, 4.35, 17.2), H(0, 3.7, 20.8), H(0, 2.4, 24.2)], rings(g, [[2.0, 1.4, 1.3, 2.2], [1.95, 1.6, 1.35, 2.3], [1.6, 1.6, 1.3, 2.2], [1.2, 1.4, 1.15, 2.1], [0.85, 1.0, 0.85, 2], [0.5, 0.6, 0.5, 2], [0.03, 0.05, 0.05, 2]]), D(0, 1, 0), (t) => mix(mix(bk, iv, smooth(0.25, 0.4, t)), yel, 0.75 * smooth(0.55, 0.9, t)), { sides: 24, rings: 44, seam: 1, worn: 0.03, ext: [0.4, 2, 0, 1.6] });
    // casque: a broad hollow-topped slab that ends in a blunt double corner
    sweep(b, 'head', [H(0, 0.0, -8.2), H(0, 1.9, -4.8), H(0, 4.4, -1.0), H(0, 6.6 - 1.6 * (1 - k0), 2.4), H(0, 8.4 - 2.6 * (1 - k0), 5.6), H(0, 8.9 - 2.6 * (1 - k0), 7.6), H(0, 7.6 - 1.4 * (1 - k0), 9.8)], rings(g, [[1.6, 0.5, 0.5, 2.4], [3.1, 1.8, 2.2, 3], [3.6, 2.4 * k0, 3.0, 4.2], [3.6, 2.3 * k0, 3.0, 5], [3.4, 2.0 * k0, 2.7, 5.4], [2.9, 1.7 * k0, 2.0, 4.4], [1.8, 0.5 * k0, 0.8, 3]]), D(0, 1, 0), (t, a, p) => { const [x] = rel(p), top = smooth(0.1, 0.9, Math.sin(a)); const c0 = mix(mix(yel, og, 0.45 * smooth(0.2, 0.9, t) + 0.55 * smooth(1.2, 3.0, x)), rd, 0.7 * smooth(0.2, 0.05, t)); return mix(mix(c0, [0.42, 0.15, 0.02], 0.3 * smooth(2.2, 0.6, x) * top), bk, Math.max(smooth(0.27, 0.17, t + 0.03 * Math.sin(a * 3)), smooth(-0.3, -0.62, Math.sin(a) + 0.1 * Math.sin(t * 23)), 0.85 * smooth(0.86, 0.95, t) * smooth(-0.1, -0.5, Math.sin(a)))); }, { sides: 36, rings: 44, cap: 0.1 * g, dent: (t) => 0.6 * smooth(0.12, 0.45, t), worn: 0.02, ext: [0.35, 2, 0, 1.6] });
    sight(b, H(2.6, 0, 0), D(0.96, 0.04, 0.26), 0.78 * g, { iris: [0.24, 0.022, 0.014], lid: [0.07, 0.045, 0.045], open: [0.76, 0.78], irisR: 0.88, wide: 1.18, deep: 0.86, round: 1.7, rim: [0.03, 0.02, 0.02] });
    b.both((s, S) => { const e = b.at('eye' + S); for (let i = 0; i < 16; i++) { const a = -0.9 + (i / 15) * 1.9, r = 0.95 * g; b.strand('head', add(e, D((0.55 + 0.1 * hash(i)) * s, Math.cos(a) * 0.95, Math.sin(a) * 0.95), r), D(0.75 * s, 0.7, Math.sin(a) * 0.6), (0.9 + 0.4 * hash(i, 2)) * g, 0.0006, [0.02, 0.018, 0.018], 0.7, 0.1); } });
    b.fine = [{ axis: 2, from: 9 * u, to: 22 * u, k: 0.42 }, { axis: 1, from: 40 * u, to: 52 * u, k: 0.42 }];
    const ax = (p: V3) => ((p[1] / u - 22) * Math.sin(0.75) + (p[2] / u) * Math.cos(0.75));
    b.paint = (p, n, bone) => {
      const [, v, z] = rel(p), Y = p[1] / u, Z = p[2] / u; if (/^(head|jaw|eye|lid)/.test(bone) || (bone === 'neck2' && z > -4 && v > -6.2)) return mix(mix(bk, [0.036, 0.034, 0.04], smooth(0.4, 0.75, cloud(p, 120))), yel, smooth(-3.0, -4.4, z + 0.25 * (v + 1) + 1.4 * (cloud(p, 170) - 0.5)) * smooth(0.6, -1.0, v));
      const nk = Y - 0.62 * Z; if (/^neck/.test(bone) || (bone === 'chest' && Y > 30)) { const st = sat(0.85 * smooth(0.75, -0.5, n[2]) * smooth(30, 40, Y) + 0.55 * smooth(33, 40, Y) + 0.5 * (cloud(p, 60) - 0.35)); return mix(bk, mix(vary(cream, Math.round(p[0] * 900) + Math.round(p[1] * 700) * 31, 0.2), yel, st), smooth(30.2, 31.6, Y + 0.12 * nk + 3.2 * (cloud(p, 110) - 0.5))); }
      if (/^(fem|tib)/.test(bone)) return wh; const a = ax(p); return mix(bk, wh, smooth(-5.0, -7.5, a + 4.5 * smooth(-0.2, 0.5, n[1]) + 4 * (cloud(p, 90) - 0.5)));
    };
    b.mark = () => [0.9, 0, 0, 1]; b.plumeW = 0.42; b.plumeGap = 0.85; b.ruffle = 0.5;
    b.plume = (p, _n, bone) => { const [, , z] = rel(p); return u * (/^(head|jaw)/.test(bone) ? lerp(1.6, 0.8, smooth(-4, 3, z)) : /^neck/.test(bone) ? (bone === 'neck2' ? 2.3 : 3.0) : /^(fem|tib)/.test(bone) ? 2.6 : 4.0); };
    b.comb = lie(q, H(0, 1.0, 6.0)); return b;
  },
};

// ------------------------------------------------------------------ toco toucan
BIRDS.toucan = {
  pattern: 0, dark: [0.03, 0.029, 0.031], gait: {},
  build(y) {
    const b = new Body(), u = 0.01 * (y ? 0.74 : 1), bk: RGB = [0.0125, 0.012, 0.0145], br: RGB = [0.06, 0.06, 0.078], wh: RGB = [0.86, 0.8, 0.68], blu: RGB = [0.045, 0.11, 0.5], og: RGB = [0.86, 0.13, 0.006], yl: RGB = [0.93, 0.36, 0.01], rd: RGB = [0.55, 0.02, 0.01];
    const sheen = (c: RGB, s: number, t: number): RGB => mix(c, br, 0.6 * smooth(0.65, 1, Math.max(Math.abs(s), t)));
    const q: Bird = {
      sh: 0.4 * u * 100, voxel: 0.315, pitch: 0.72, rise: 1.2, joints: { hips: [9.7, -3.4], chest: [13.7, 1.8], neck1: [17.8, 3.8], neck2: [20.8, 4.6], head: [23.4, 5.2] },
      trunk: [['hips', 5.6, -9.2, 1.9, 2.1], ['hips', 7.5, -6.4, 3.9, 4.0], ['hips', 10.0, -2.9, 5.4, 5.4], ['chest', 12.7, 0.6, 5.9, 5.7], ['chest', 15.0, 3.0, 5.4, 5.2], ['chest', 16.6, 4.6, 4.2, 4.3]],
      neck: [['chest', 14.5, 2.2, 4.7, 4.8, 4.7], ['neck1', 18.3, 3.9, 3.9, 4.7, 4.2], ['neck1', 21.2, 4.6, 3.3, 4.5, 3.8], ['neck2', 23.4, 5.2, 2.9, 4.0, 2.9], ['head', 25.0, 5.8, 2.5, 3.0, 1.8]],
      leg: { hip: [7.6, -0.4, 2.5], ankle: [3.7, -1.7], thigh: [3.0, 1.2], shin: 0.5, r: 0.46, toe: 5, toes: [[0.14, 4.4], [-0.34, 3.2], [2.95, 3.6], [-2.75, 2.4]], col: [0.17, 0.24, 0.3], claw: [0.04, 0.038, 0.04] },
      wing: {
        slot: 0.4, c: 24, wrist: [14.6, 6.3], slope: 0.64, round: 0.95, deep: 1.25, scapL: 0.2, med: 0.15, broad: 0.08, point: 0.12, below: [0.026, 0.025, 0.028], under: 0, x: [[0, 2.4], [0.3, 4.9], [0.5, 4.5], [0.7, 3.2], [1, 1.5]],
        quill: (k, g, t, s) => sheen(vary(bk, Math.round(g * 20) + k * 40, 0.4), s, t), great: (k, g, t, s) => sheen(vary(bk, g * 31 + k * 7, 0.4), s, t), median: (k, g, t, s) => sheen(vary(bk, g * 57 + k, 0.4), s, t),
        lesser: (a, h, t, s) => sheen(vary(bk, a * 991 + h * 313, 0.4), s, t), scap: (row, i, t, s) => sheen(vary(bk, row * 71 + i * 13, 0.4), s, t),
      },
      tail: { at: [5.7, -9.2], slope: 0.42, n: 5, roof: 0.14, len: (i) => [15, 15, 14.6, 13.8, 12.6][i], w: 3.7, fan: 0.13, tip: 0.84, blunt: 0.5, under: 0, col: (i, t, s) => sheen(vary(bk, i * 7, 0.4), s, t), upLen: 5.6, up: (i) => vary(wh, i, 0.1), downLen: 5.2, down: (i, t) => mix(vary([0.5, 0.014, 0.012], i * 5, 0.3), wh, 0.5 * smooth(0.25, 0, t)) },
    };
    bird(b, q, u);
    // ---- head and bill in centimetres from the eye, from a level side photo ----
    const g = u * (y ? 1.02 : 1), hs = headSpace([0, 25.2 * u, 7.9 * u], g, 0.16), { H, D, sec, rel } = hs, bl = y ? 0.72 : 1, Z = (z: number) => 1.2 + (z - 1.2) * bl;
    b.loft(-0.16, [sec(-5.4, 0.4, -4.6, 2.2), sec(-3.6, 2.2, -5.2, 2.8), sec(-1.4, 3.05, -5.2, 2.85), sec(0.6, 2.95, -4.7, 2.5), sec(1.9, 2.6, -4.0, 2.05)], 1.5 * g, 0.5 * g, { k: 1.4 * g });
    b.j('jaw', 'head', H(0, -1.7, 0.2)); b.j('mouth', 'head', H(0, -3.4, Z(17)));
    /** Black mark on the tip: a slanting oval. */
    const spot = (z: number, v: number) => { const a = 1.2 + (z - 1.2) / bl - 17.9, d = v + 2.95, c = 0.8, s = 0.6; return Math.hypot((a * c - d * s) / 3.4, (a * s + d * c) / 1.45); };
    sweep(b, 'head', [[0.85, 1.0], [0.92, 5.6], [0.5, 9.3], [-0.3, 13.1], [-1.55, 16.6], [-2.85, 19.0], [-4.1, 20.3], [-5.15, 20.65]].map(([v, z]) => H(0, v, Z(z))), rings(g, [[2.0, 2.5, 2.5, 2.3], [1.95, 2.6, 2.6, 2.2], [1.75, 2.4, 2.4, 2.1], [1.5, 2.1, 2.15, 2.05], [1.2, 1.75, 1.85, 2], [0.82, 1.25, 1.2, 2], [0.42, 0.62, 0.62, 2], [0.03, 0.05, 0.05, 2]]), D(0, 1, 0), (t, a, p) => {
      const [, v, z0] = rel(p), z = 1.2 + (z0 - 1.2) / bl, sn = Math.sin(a), marks = 0.55 * smooth(0.35, 0.85, Math.sin(z * 4.6 + 1.5 * Math.sin(z * 1.3) + 0.6 * v)) * smooth(0.6, -0.6, v + 0.08 * z) * smooth(3.4, 5, z) * smooth(15, 12.5, z);
      return mix(mix(mix(mix(yl, og, 0.95 * smooth(0.85, -0.5, sn) + 0.45 * smooth(5, 15, z)), [0.72, 0.13, 0.008], marks), rd, 0.85 * smooth(0.86, 0.98, sn) * smooth(3, 9, z)), bk, Math.max(smooth(3.3, 3.2, z + 0.1 * Math.sin(v * 2)), smooth(1.02, 0.97, spot(z0, v)) * (sn < 0.93 ? 1 : smooth(1, 0.93, sn)))); }, { sides: 40, rings: 88, seam: -1, saw: 0.05, teeth: 20, worn: 0.012, ext: [0.22, 2, 0, 1.3] });
    sweep(b, 'jaw', [[-2.8, 0.7], [-2.95, 4.0], [-2.98, 7.6], [-3.1, 11.2], [-3.55, 14.6], [-4.3, 17.6], [-4.95, 19.7]].map(([v, z]) => H(0, v, Z(z))), rings(g, [[1.9, 1.5, 1.15, 2.3], [1.88, 1.6, 1.2, 2.4], [1.7, 1.45, 1.15, 2.4], [1.42, 1.25, 0.95, 2.3], [1.08, 0.95, 0.7, 2.2], [0.68, 0.6, 0.4, 2], [0.05, 0.05, 0.05, 2]]), D(0, 1, 0), (t, a, p) => { const [, v, z0] = rel(p), z = 1.2 + (z0 - 1.2) / bl; return mix(mix(og, [0.66, 0.045, 0.008], 0.75 * smooth(0.5, -0.8, Math.sin(a))), bk, smooth(0.12, -0.05, z - 4.3 + 0.55 * (v + 2.2) + 0.25 * (v + 3) * (v + 3))); }, { sides: 28, rings: 44, seam: 1, worn: 0.015, ext: [0.22, 2, 0, 1.3] });
    const patch = (z: number, v: number) => 1 - Math.hypot((z + 0.55) / 2.05, (v - 0.3) / 1.85) + 0.03 * Math.sin(z * 5 + v * 4);
    b.kind = (p) => { const [, v, z] = rel(p); return z > -3 && z < 3 && Math.abs(v) < 3 && patch(z, v) > 0 ? M.skin : null; };
    sight(b, H(2.0, 0, 0), D(0.96, 0.05, 0.26), 0.58 * g, { iris: [0.035, 0.022, 0.016], lid: blu, open: [0.8, 0.82], irisR: 0.9, wide: 1.16, deep: 0.86, round: 1.7, rim: [0.02, 0.03, 0.09] });
    b.fine = [{ axis: 2, from: 3 * u, to: 12 * u, k: 0.42 }, { axis: 1, from: 21 * u, to: 30 * u, k: 0.42 }];
    /** Inside of the white bib, in centimetres. */
    const bib = (z: number, v: number, p: V3) => inside([-0.7 - v + 0.35 * Math.min(0, z), z + 3.4 + 0.52 * Math.min(0, v + 2.3), (p[1] / u - 14.6) * 0.8], 3) + 0.25 * (cloud(p, 200) - 0.5);
    const ax = (p: V3) => ((p[1] / u - 12) * Math.sin(0.72) + (p[2] / u) * Math.cos(0.72));
    b.paint = (p, n, bone) => { const [, v, z] = rel(p); if (b.kind!(p) !== null) return mix(mix([0.93, 0.36, 0.02], [0.9, 0.2, 0.012], smooth(-0.2, -1.6, v)), blu, smooth(1.15, 0.95, Math.hypot(z, v))); if (!/^(fem|tib)/.test(bone) && bib(z, v, p) > 0) return mix(wh, [0.86, 0.6, 0.2], 0.55 * smooth(17.5, 14.6, p[1] / u)); const a = ax(p); return mix(mix(bk, br, 0.5 * smooth(0.45, 0.8, cloud(p, 60))), a < -6.5 ? (n[1] > 0 ? wh : [0.45, 0.013, 0.012]) : bk, smooth(-6.5, -7.6, a)); };
    const ring = eyeRing(b, 0.58 * g); b.mark = (p) => (b.kind!(p) !== null ? [0.45 * smooth(0.05, 0.4, ring(p)), 2 + 0.4 * ring(p), 0, 0.0011 * (g / 0.01)] : [0.92, 0, 0, 1]); b.plumeW = 0.5; b.plumeGap = 0.84; b.ruffle = 0.3;
    b.plume = (p, _n, bone) => { const [, v, z] = rel(p); return u * (0.75 + 0.5 * cloud(p, 180)) * (/^(head|jaw)/.test(bone) ? lerp(1.3, 0.55, smooth(-3.5, 1.5, z)) : bib(z, v, p) > -0.2 ? 0.85 : /^neck/.test(bone) ? 1.6 : /^(fem|tib)/.test(bone) ? 1.5 : 2.4); };
    b.comb = lie(q, H(0, -1.5, 3)); return b;
  },
};

// ------------------------------------------------------------------ grey heron
BIRDS.heron = {
  pattern: 0, dark: [0.1, 0.106, 0.12], gait: {},
  build(y) {
    const b = new Body(), u = 0.01 * (y ? 0.8 : 1), wh: RGB = y ? [0.42, 0.42, 0.42] : [0.78, 0.76, 0.71], gr: RGB = y ? [0.2, 0.195, 0.2] : [0.25, 0.28, 0.325], pale: RGB = y ? [0.3, 0.27, 0.24] : [0.5, 0.52, 0.55], dk: RGB = [0.04, 0.045, 0.058], bk: RGB = [0.014, 0.015, 0.022], rim = (c: RGB, s: number, t: number): RGB => mix(c, pale, 0.4 * smooth(0.65, 1, Math.max(Math.abs(s), t)));
    const q: Bird = {
      sh: 0.85 * u * 100, voxel: 0.54, pitch: 0.5, rise: 1.5708, joints: { hips: [45, -7], chest: [50.5, 3], neck1: [51.5, 10.8], neck2: [58, 17.8], head: [79.6, 12.0] }, mid: [['neck3', [65.8, 17.4]], ['neck4', [73, 11.2]]],
      trunk: [['hips', 37, -20, 2.2, 2.6], ['hips', 40.5, -14.5, 4.8, 5.0], ['hips', 45, -7.5, 7.4, 6.8], ['chest', 49, -0.5, 8.2, 7.2], ['chest', 51.8, 5.0, 7.2, 6.4], ['chest', 53, 9.0, 5.2, 4.8]],
      neck: [['chest', 50, 9.0, 4.2, 4.6, 4.4], ['neck1', 54, 14.2, 3.1, 4.4, 3.5], ['neck2', 58.5, 17.4, 2.25, 3.6, 2.7], ['neck2', 62.5, 18.2, 1.8, 2.6, 2.4], ['neck3', 66.5, 16.9, 1.6, 2.6, 2.4], ['neck4', 70.5, 13.6, 1.5, 2.7, 2.5], ['neck4', 74, 11.5, 1.55, 2.2, 2.2], ['neck4', 77, 11.0, 1.75, 2.15, 2.1], ['head', 80, 12.4, 1.8, 2.2, 1.9]],
      leg: { hip: [42, -2.5, 3.5], ankle: [22, -5.2], thigh: [4.4, 1.25], bare: 0.6, shin: 0.72, r: 0.58, toe: 8, toes: [[0.05, 8.2], [-0.55, 6.6], [0.52, 7.0], [3.0, 5.2]], col: y ? [0.16, 0.16, 0.12] : [0.3, 0.19, 0.095], claw: [0.04, 0.035, 0.03] },
      wing: {
        slot: 0.42, c: 45, wrist: [52.5, 9.6], slope: 0.45, round: 0.95, deep: 1.05, scapL: 0.46, scapW: 0.62, med: 0.13, broad: 0.09, point: 0.2, below: [0.24, 0.26, 0.29], under: 0.8, x: [[0, 5], [0.3, 7.6], [0.5, 7.2], [0.7, 5.4], [1, 2.4]],
        quill: (k, g, t, s) => rim(k === 0 ? vary(mix(gr, dk, 0.3), g * 9) : vary(dk, Math.round(g * 20) + k * 40, 0.3), s * 0.8, t * 0.7), great: (k, g, t, s) => (k === 2 ? mix(wh, vary(dk, g * 31), smooth(0.25, 0.45, t + 0.3 * g)) : rim(vary(gr, g * 31 + k * 7), s, t)), median: (k, g, t, s) => (k === 2 ? mix(wh, gr, 0.3 + 0.5 * g) : rim(vary(gr, g * 57 + k), s, t)),
        lesser: (a, h, t, s) => mix(rim(vary(gr, a * 991 + h * 313), s, t), wh, 0.85 * smooth(0.05, 0.015, h + 0.02 * hash(a * 77)) * smooth(0.3, 0.2, a)), scap: (row, i, t, s) => rim(mix(vary(mix(gr, pale, 0.35 * row), row * 71 + i * 13), wh, 0.45 * smooth(0.3, 0.9, t) * hash(i, row * 9)), s, t),
      },
      tail: { at: [37.2, -20], slope: 0.42, n: 6, roof: 0.1, len: (i) => [15, 15, 14.8, 14.4, 13.8, 13][i], w: 4, fan: 0.08, tip: 0.86, blunt: 0.5, under: 0, col: (i, t, s) => rim(vary(gr, i * 7), s, t), upLen: 8, up: (i, t, s) => rim(vary(gr, i * 3), s, t), downLen: 9, down: (i) => vary(wh, i, 0.1) },
    };
    bird(b, q, u);
    // ---- head and dagger bill in centimetres from the eye, from level side photos ----
    const g = u, hs = headSpace([0, 81.6 * u, 15.0 * u], g, 0.03), { H, D, sec, rel } = hs, bl = y ? 0.95 : 1.2;
    b.loft(-0.03, [sec(-5.0, 0.5, -1.6, 1.15), sec(-3.2, 1.65, -2.2, 1.75), sec(-1.0, 1.95, -2.2, 1.85), sec(1.0, 1.45, -1.85, 1.5), sec(2.6, 0.75, -1.6, 1.0)], 1.0 * g, 0.5 * g, { k: 0.9 * g });
    b.j('jaw', 'head', H(0, -0.8, -0.2)); b.j('mouth', 'head', H(0, -0.7, 12 * bl));
    const bill: RGB = y ? [0.32, 0.24, 0.08] : [0.8, 0.33, 0.035], horn: RGB = [0.1, 0.085, 0.06];
    sweep(b, 'head', [[-0.05, 1.4], [-0.1, 3.2], [-0.24, 6.0], [-0.42, 9.0], [-0.62, 12.2], [-0.82, 14.8]].map(([v, z]) => H(0, v, z * bl)), rings(g, [[0.95, 1.0, 0.8, 2], [0.7, 0.9, 0.7, 1.8], [0.5, 0.66, 0.5, 1.7], [0.34, 0.42, 0.33, 1.7], [0.24, 0.25, 0.2, 1.8], [0.02, 0.03, 0.03, 2]]), D(0, 1, 0), (t, a) => mix(mix(bill, [0.66, 0.5, 0.08], smooth(0.3, 0.1, t)), horn, 0.92 * smooth(0.3, 0.75, Math.sin(a) + 0.12 * Math.sin(t * 40)) + 0.25 * smooth(0.75, 1, t)), { sides: 20, rings: 36, seam: -1, worn: 0.02, ext: [0.4, 2, 0, 1] });
    sweep(b, 'jaw', [[-1.1, 1.0], [-1.12, 3.2], [-1.06, 6.0], [-1.0, 9.0], [-0.96, 12.0], [-0.95, 14.5]].map(([v, z]) => H(0, v, z * bl)), rings(g, [[0.9, 0.6, 0.75, 2], [0.67, 0.55, 0.66, 1.9], [0.48, 0.42, 0.48, 1.8], [0.38, 0.26, 0.32, 1.8], [0.2, 0.15, 0.18, 1.8], [0.02, 0.03, 0.03, 2]]), D(0, 1, 0), (t) => mix(bill, [0.78, 0.5, 0.1], 0.6 * smooth(0.4, 0.1, t)), { sides: 20, rings: 32, seam: 1, worn: 0.02, ext: [0.4, 2, 0, 1] });
    const lore = (z: number, v: number) => inside([z + 0.35, 0.4 - v - 0.04 * z, v + 0.62 - 0.05 * z, 3.4 - z], 5) + 0.1;
    b.kind = (p) => { const [, v, z] = rel(p); return z > -2 && z < 4 && Math.abs(v) < 2 && lore(z, v) > 0 ? M.skin : null; };
    sight(b, H(1.4, 0, 0), D(0.93, 0.02, 0.36), 0.5 * g, { iris: [0.78, 0.55, 0.05], lid: [0.4, 0.38, 0.2], open: [0.78, 0.8], irisR: 0.92, wide: 1.18, deep: 0.86, round: 1.7, rim: [0.05, 0.05, 0.03] });
    b.fine = [{ axis: 1, from: 76 * u, to: 86 * u, k: 0.36 }, { axis: 1, from: 56 * u, to: 76 * u, k: 0.62 }];
    /** Black band over the eye, white crown between the two bands. */
    const band = (x: number, v: number, z: number) => smooth(0.3, 0.42, v + 0.1 * Math.min(0, z)) * smooth(0.5, 0.65, x + 0.4 * smooth(-1.5, -4.5, z)) * smooth(2.0, 1.5, z);
    b.paint = (p, n, bone) => {
      const [x, v, z] = rel(p), Y = p[1] / u, X = p[0] / u; if (b.kind!(p) !== null) return mix([0.36, 0.36, 0.2], [0.5, 0.4, 0.1], smooth(0.5, 2.4, z)); if (/^(head|jaw|eye|lid)/.test(bone)) return y ? mix(gr, wh, smooth(0, -1.2, v)) : mix(wh, bk, band(x, v, z)); if (/^(fem|tib)/.test(bone)) return mix(wh, gr, 0.25);
      const front = smooth(0.35, 0.8, n[2]), neck = /^neck/.test(bone) || Y > 55;
      if (neck) return mix(wh, mix(gr, pale, 0.6), smooth(0.2, -0.6, n[2]) * (0.35 + 0.5 * smooth(66, 56, Y)));
      const low = smooth(0.1, -0.5, n[1]), side = Math.abs(X), ax0 = (Y - 48) * Math.sin(0.5) + (p[2] / u) * Math.cos(0.5); return mix(mix(gr, wh, Math.max(low, front)), bk, smooth(2.2, 3.0, side) * low * smooth(-14, -9, ax0) * smooth(8, 5, side) * 0.9);
    };
    b.mark = (p) => (b.kind!(p) !== null ? [0.35, 2, 0, 0.0008 * (g / 0.01)] : [0.9, 0, 0, 1]); b.plumeW = 0.42; b.plumeGap = 0.85; b.ruffle = 0.15;
    b.plume = (p, _n, bone) => { const [, , z] = rel(p); return u * (0.75 + 0.5 * cloud(p, 120)) * (/^(head|jaw)/.test(bone) ? lerp(0.95, 0.42, smooth(-3, 1.5, z)) : /^neck/.test(bone) ? lerp(1.0, 1.5, smooth(72, 56, p[1] / u)) : /^(fem|tib)/.test(bone) ? 2.0 : 4.0); };
    b.comb = lie(q, H(0, -0.7, 3));
    // two rows of black dashes down the front of the neck, each its own small feather
    const NB: [string, number][] = [['neck1', 53], ['neck2', 60], ['neck3', 66.5], ['neck4', 73]]; b.both((s) => { for (let i = 0; i < 38; i++) { const Y = 75 - i * 0.66 + 0.4 * hash(i, 45), h = hash(i, s > 0 ? 41 : 42), x0 = (0.35 + 0.55 * h + 0.35 * smooth(66, 54, Y)) * s * u, r = b.hit([x0, Y * u, 34 * u], [0, 0, -1], 0.4), e = b.hit([x0 * 1.05, (Y - 0.8 - 0.8 * h) * u, 34 * u], [0, 0, -1], 0.4), m = b.hit([x0, (Y - 0.4 - 0.4 * h) * u, 34 * u], [0, 0, -1], 0.4), k = Math.max(0, NB.findLastIndex((q) => q[1] <= Y)), nx = NB[k + 1]; if (hash(i, s > 0 ? 43 : 44) > 0.16) quill(b, NB[k][0], { p: [r, add(m, [0, 0, 1], 0.12 * u), add(e, [0, 0, 1], 0.1 * u)], n: [0.25 * s, 0, 1], w: (0.26 + 0.2 * h) * u, lead: [s, 0, 0], col: (t) => mix(bk, gr, 0.15 + 0.35 * h * t), segs: 5, asym: 0.5, tip: 0.35, blunt: 0.8, cup: 0.25, more: nx ? [[nx[0], sat((Y - NB[k][1]) / (nx[1] - NB[k][1])) * 0.9]] : undefined }); } });
    // ---- crest, breast and shoulder plumes: narrow feathers that hang free ----
    const wisp = (bone: string, p0: V3, d: V3, sag: V3, L: number, w: number, c: RGB, n: V3) => quill(b, bone, { p: [p0, add(add(p0, d, L * 0.5), sag, L * 0.12), add(add(p0, d, L), sag, L * 0.42)], n, w: w * u, lead: [p0[0] < 0 ? -1 : 1, 0, 0], col: (t) => vary(c, L * 9000, 0.2).map((v) => v * (0.8 + 0.25 * t)) as RGB, segs: 9, asym: 0.5, tip: 0.25, blunt: 0.9, cup: 0.15 });
    b.both((s) => { if (!y) for (let i = 0; i < 4; i++) wisp('head', H((0.8 - 0.2 * i) * s, 1.2 - 0.28 * i, -3.2 - 0.5 * i), norm(D(0.05 * s, -0.12 - 0.09 * i, -1)), [0, -1, 0], [14, 11, 8, 5][i] * u, 0.48, bk, D(0.3 * s, 1, 0.2));
      for (let i = 0; i < 26; i++) { const h0 = hash(i, 21), h1 = hash(i, 22), Y = 58.5 - 8 * h0, x0 = (0.15 + (1.1 + 1.9 * h0) * h1) * s * u, r = b.hit([x0, Y * u, 30 * u], [0, 0, -1], 0.4), d: V3 = norm([0.05 * s, -1, -0.3 - 0.25 * h1]); wisp(Y > 53 ? 'neck1' : 'chest', add(r, [0, 0, 1], -0.25 * u), d, [0, 0, -1], (11 + 9 * hash(i, 23)) * u * (y ? 0.45 : 1), 0.5, mix(wh, pale, 0.25 * h1), [0.2 * s, 0.1, 1]); }
      for (let i = 0; i < 20; i++) { const h0 = hash(i, 31), h1 = hash(i, 32), z0 = 4 - 11 * h0, r = b.hit([(1.2 + 3.6 * h1) * s * u, 75 * u, z0 * u], [0, -1, 0], 0.5), d: V3 = norm([0.1 * s, -0.5, -0.87]); wisp('chest', add(r, [0, 1, 0], 0.55 * u), d, [0, -1, 0], (12 + 8 * hash(i, 33)) * u * (y ? 0.45 : 1), 0.62, mix(mix(gr, pale, 0.7), wh, 0.6 * h1 * h1), norm([0.45 * s, 0.85, -0.3])); } });
    return b;
  },
};
