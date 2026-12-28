import { Body, M, add, cross, dot, mixV, norm, sub, type RGB, type Sec, type V3 } from './sdf';
import { beast, headSpace, hoof, shiftX, sight } from './beast';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';

export const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const LEGS = /^(rad|car|toe|tib|tar|pto)/, HEAD = /^(head|jaw|eye|lid|ear|nose)/, TRUNK = /^(spine|chest|hips)/;
export const HOOFED: Record<string, Def> = {};
/** The flow g laid on the skin. */
export const lay = (g: V3, n: V3): V3 => norm(add(g, n, -dot(g, n)));
/** Smooth curve through points, t = 0..1. */
export const curve = (P: V3[], t: number): V3 => { const n = P.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)]; return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)) as V3; };
/** Ear rolled like a leaf round a curved midrib: a closed tube at the root, open further up. face = where it opens to, w = half width, wid = outline, roll = half angle of the roll. */
export function leaf(b: Body, bone: string, rib: V3[], face: V3, w: number, wid: (t: number) => number, roll: (t: number) => number, o: { out: RGB; inn: RGB; rim: RGB; fur: number; edge?: number; thick?: number; /** Hair on the inside too. */ hairy?: boolean; /** Size of the fleshy root. */ root?: number; /** Hair ends before the edge, which would look like a saw. */ soft?: boolean }) {
  b.cone(bone, rib[0], curve(rib, 0.2), w * (o.root ?? 0.62), w * 0.34, { k: w * 0.6 }); // flesh at the root: the shell grows out of the head
  const T = 22, U = 18, id = b.id(bone), e0 = o.edge ?? 0.8, L = rib.slice(1).reduce((s, p, i) => s + Math.hypot(...sub(p, rib[i])), 0);
  const F = Array.from({ length: T + 1 }, (_, k) => { const t = k / T, a = norm(sub(curve(rib, Math.min(1, t + 0.02)), curve(rib, Math.max(0, t - 0.02)))), f = lay(face, a); return { c: curve(rib, t), a, f, s: cross(a, f) }; });
  const at = (k: number, i: number): V3 => { const t = k / T, q = F[k], g = roll(t), W = w * wid(t), R = W / g, th = ((i / U) * 2 - 1) * g; return add(add(q.c, q.s, R * Math.sin(th)), q.f, R * (1 - Math.cos(th))); };
  for (const side of [1, -1]) {
    const s0 = b.ex.length;
    for (let k = 0; k <= T; k++) for (let i = 0; i <= U; i++) {
      const t = k / T, u = (i / U) * 2 - 1, au = Math.abs(u), q = F[k], th = u * roll(t); let n = norm(cross(sub(at(Math.min(T, k + 1), i), at(Math.max(0, k - 1), i)), sub(at(k, Math.min(U, i + 1)), at(k, Math.max(0, i - 1))))); const m = add([q.f[0] * Math.cos(th), q.f[1] * Math.cos(th), q.f[2] * Math.cos(th)], q.s, -Math.sin(th)); if (dot(n, m) * side < 0) n = [-n[0], -n[1], -n[2]];
      const e = Math.max(smooth(e0, 0.99, au), smooth(1 - (1 - e0) * w / L * 1.4, 1, t)), bare = !o.hairy && side > 0 && e < 0.12 && t < 0.86, c = side > 0 ? mix(mix(o.inn, o.out, 0.5 * smooth(0.35, 0, t)), o.rim, e) : mix(o.out, o.rim, e * 0.75);
      b.vert(add(at(k, i), n, (o.thick ?? 0.08) * w * Math.sqrt(Math.max(0, 1 - au * au)) * (1 - t * 0.7)), n, c, bare ? M.skin : M.fur, id, o.fur * (side > 0 ? 0.8 : 1) * (o.soft ? 1 - smooth(0.55, 0.9, au) : 1), side > 0 ? lerp(0.35, 1, Math.max(t, au * au)) : 1, q.a, [-1, 0, 0, 1]);
    }
    for (let k = 0; k < T; k++) for (let i = 0; i < U; i++) { const q = s0 + k * (U + 1) + i; b.exI.push(q, q + 1, q + U + 1, q + U + 1, q + 1, q + U + 2); }
  }
  /** Point on the edge, for a fringe: side -1 or 1. */
  return (t: number, s: number) => at(Math.round(t * T), s > 0 ? U : 0);
}
/** Thick ear of real flesh: flat lumps along a curved midrib, hollowed on the side it opens to. wid(t) = half width in metres, th = half thickness. */
export function fleshEar(b: Body, bone: string, rib: V3[], face: V3, wid: (t: number) => number, th: number, mat: number = M.fur) {
  const n = 9, len = rib.slice(1).reduce((s, p, i) => s + Math.hypot(...sub(p, rib[i])), 0), put = (t: number, w: number, d: number, l: number, off: number, cut: boolean) => { const a = norm(sub(curve(rib, Math.min(1, t + 0.03)), curve(rib, Math.max(0, t - 0.03)))), f = lay(face, a), s = cross(a, f); b.ell(bone, add(curve(rib, t), f, off), [w, d, l], [0, 0, 0.001], cut ? { cut: true, k: th * 1.2, mat } : { k: th * 1.6, mat }); b.prims[b.prims.length - 1].m = [...s, ...f, ...a]; };
  for (let i = 0; i < n; i++) { const t = i / (n - 1); put(t * 0.95, Math.max(th * 0.8, wid(t)), th * lerp(1.15, 0.7, t), (len / n) * 1.25, 0, false); }
  for (let i = 1; i < n - 2; i++) { const t = i / (n - 1), w = wid(t) * 0.72; if (w > th) put(t * 0.95, w, th * 1.1, (len / n) * 1.2, th * 1.15, true); }
}
/** Ear outline: opens from r0 at the root to full width at m, then a round tip (p = 2) or a drawn-out one (p below 1). */
export const oval = (r0: number, m: number, p = 2, end = 0) => (t: number) => (t < m ? lerp(r0, 1, Math.sin((t / m) * 1.5708)) : lerp(end, 1, p > 1 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - m) / (1 - m), p))) : Math.pow(1 - (t - m) / (1 - m), 1 / p)));
/** Thigh and gaskin run into the heel in one line; the front arm into the knee. r in shoulder heights. */
export function taper(b: Body, S: number, h0: number, h1: number, back: number) { b.both((_s, N) => { const kn = b.at('tib' + N), ho = b.at('tar' + N), fe = b.at('fem' + N); b.cone('tib' + N, add(mixV(kn, ho, 0.12), [0, 0.02 * S, -back * S]), add(ho, [0, 0.01 * S, -0.004 * S]), h0 * S, h1 * S, { k: 0.05 * S }); b.cone('fem' + N, add(mixV(fe, kn, 0.45), [0, 0, -back * 1.25 * S]), add(mixV(kn, ho, 0.12), [0, 0.02 * S, -back * S]), h0 * 1.35 * S, h0 * S, { k: 0.07 * S }); b.cone('fem' + N, [kn[0] * 0.65, kn[1] + 0.11 * S, kn[2] - 0.05 * S], add(kn, [0, 0, -0.03 * S]), 0.1 * S, h0 * 1.05 * S, { k: 0.1 * S }); }); }
/** Slow noise over the skin, 0..1: size = metres per blotch. */
export const mott = (p: V3, size: number) => { const x = p[0] / size, y = p[1] / size, z = p[2] / size; return 0.5 + 0.25 * Math.sin(x * 5.1 + 2.3 * Math.sin(y * 3.7 + z * 1.3)) + 0.25 * Math.sin(z * 4.7 + 1.9 * Math.sin(x * 4.1 - y * 2.9) + y * 3.1); };
/** Lower leg of a hoofed animal: bone with the tendon behind it, square knee, heel point, fetlock and a sloping pastern. r = half width of the bone, fet = height of the fetlock. */
export function shank(b: Body, S: number, r: number, fet: number, knob = 1) {
  b.both((_s, N) => { for (const [a, e, hind] of [['car', 'toe', 0], ['tar', 'pto', 1]] as [string, string, number][]) {
    const p = b.at(a + N), t = b.at(e + N), R = r * S, bone = a + N, f: V3 = [t[0], fet * S, t[2] - 0.026 * S], o = (k: number) => ({ k: k * R });
    b.cone(bone, p, f, R * 1.02, R * 0.92, o(0.5)); b.cone(bone, add(p, [0, -R * 0.4, -R * 1.25]), add(f, [0, R * 0.6, -R * 0.95]), R * 0.6, R * 0.62, o(0.35)); b.ell(bone, f, [R * 1.18 * knob, R * 1.3, R * 1.3 * knob], [0.4, 0, 0], o(0.5)); b.cone(bone, f, t, R * 0.88, R * 0.95, o(0.5));
    if (hind) { b.ell(bone, add(p, [0, 0, R * 0.1]), [R * 1.3, R * 1.9, R * 1.45], [0.25, 0, 0], o(0.6)); b.ell(bone, add(p, [0, R * 1.5, -R * 1.45]), [R * 0.72, R * 1.5, R * 0.75], [0.3, 0, 0], o(0.7)); } else { b.ell(bone, add(p, [0, 0, R * 0.25]), [R * 1.45 * knob, R * 1.75, R * 1.2 * knob], [0, 0, 0], o(0.7)); b.ell(bone, add(p, [0, R * 0.4, -R * 1.15]), [R * 0.7, R * 0.9, R * 0.6], [0, 0, 0], o(0.6)); }
  } });
}
/** Hollows and bones that show under the skin of the flank, given as [height, z, half height, half length, depth] in shoulder heights; depth below 0 = a bump. */
export function relief(b: Body, S: number, l: [string, number, number, number, number, number, /** Blend radius: small = the edge shows. */ number?, /** Leans forward. */ number?][]) { b.both((s) => { for (const [bone, u, z, ry, rz, d, k, lean] of l) { const p = b.hit([s * 0.6 * S, u * S, z * S], [-s, 0, 0]), rx = (d > 0 ? 0.09 : 0.05) * S; b.ell(bone, [p[0] + s * (d > 0 ? rx - d * S : -rx - d * S), p[1], p[2]], [rx, ry * S, rz * S], [lean ?? 0, 0, 0], d > 0 ? { cut: true, k: (k ?? 0.05) * S } : { k: (k ?? 0.06) * S }); } }); }
/** Antler branch: grooves along it, pearls near the root, a pale worn tip. */
function horn(b: Body, pts: V3[], r0: number, r1: number, seed: number, o: { rings?: number; sides?: number; burr?: number; base?: number } = {}) {
  const N = o.rings ?? 44, S = o.sides ?? 18, id = b.id('head'), s0 = b.ex.length, len = pts.slice(1).reduce((s, p, i) => s + Math.hypot(...sub(p, pts[i])), 0), bs = o.base ?? 0; let a: V3 = [0.3, 0.1, 1];
  const rad = (t: number, h: number) => { const g = Math.sin(h * 5 + seed + Math.sin(t * 5 + seed) * 1.3) * 0.5 + Math.sin(h * 9 - seed * 2 + t * 7) * 0.32 + Math.sin(h * 13 + t * 11 + seed) * 0.18, pearl = Math.sin(h * 7 + t * len * 190 + seed) * Math.sin(t * len * 260 - h * 3) * smooth(0.45, 0.05, t + bs), brr = o.burr ? Math.exp(-(((t * len) / o.burr - 0.55) ** 2) * 9) : 0; return { r: lerp(r0, r1, Math.pow(t, 0.85)) * Math.sqrt(Math.max(0.0004, 1 - Math.pow(smooth(0.86, 1, t), 2) * 0.97)) * (1 + (0.075 * g + 0.075 * pearl) * smooth(1, 0.75, t) + brr * (0.36 + 0.07 * Math.sin(h * 7 + seed) + 0.05 * Math.sin(h * 4 + 1))), g: g * 0.5 + 0.5, brr }; };
  for (let k = 0; k <= N; k++) { const t = k / N, p = curve(pts, t), d = norm(sub(curve(pts, Math.min(1, t + 0.01)), curve(pts, Math.max(0, t - 0.01)))); a = lay(a, d); const c = cross(d, a);
    for (let i = 0; i < S; i++) { const h = (i / S) * 6.28318, q = rad(t, h), dh = (rad(t, h + 0.1).r - q.r) / 0.1 / Math.max(q.r, 1e-5), dt = (rad(Math.min(1, t + 0.01), h).r - rad(Math.max(0, t - 0.01), h).r) / 0.02 / len, u = add([a[0] * Math.cos(h), a[1] * Math.cos(h), a[2] * Math.cos(h)], c, Math.sin(h)), v = add([-a[0] * Math.sin(h), -a[1] * Math.sin(h), -a[2] * Math.sin(h)], c, Math.cos(h)); const tt = t + bs * (1 - t), pale: RGB = mix([0.25, 0.185, 0.125], [0.58, 0.51, 0.4], smooth(0.7, 1, tt)); b.vert(add(p, u, q.r), norm(add(add(u, v, -dh), d, -dt)), mix([0.06, 0.038, 0.024], pale, 0.15 + 0.45 * smooth(0.2, 0.9, q.g) + 0.4 * smooth(0.3, 0.95, tt)), M.horn, id, 0, lerp(0.7, 1, smooth(0.1, 0.6, q.g)), d, [-2, q.r, 0, 1]); } }
  for (let k = 0; k < N; k++) for (let i = 0; i < S; i++) { const p = s0 + k * S + i, q = s0 + k * S + ((i + 1) % S); b.exI.push(p, p + S, q, q, p + S, q + S); }
}
/** Head space with a shorter (young) muzzle: everything in front of z = 0.42 moves back. */
export function face(o: V3, L: number, pitch: number, m: number) { const h = headSpace(o, L, pitch), z1 = (z: number) => (z < 0.42 ? z : 0.42 + (z - 0.42) * m); return { ...h, H: (x: number, v: number, z: number) => h.H(x, v, z1(z)), sec: (z: number, t: number, bt: number, w: number, n = 2.2, bone = 'head') => h.sec(z1(z), t, bt, w, n, bone), rel: (p: V3): V3 => { const q = h.rel(p); return [q[0], q[1], q[2] < 0.42 ? q[2] : 0.42 + (q[2] - 0.42) / m]; } }; }
/** One random value per hair (roots never share a place); the skin gets the middle. */
export const grain = (b: Body, p: V3) => { if (!b.perHair) return 0.5; const s = Math.sin(p[0] * 9127.1 + p[1] * 4311.7 + p[2] * 7474.7) * 43758.5453; return s - Math.floor(s); };
/** A finer grid in all three directions round the face. */
export const fineFace = (b: Body, h: { H: (x: number, v: number, z: number) => V3 }, L: number, S: number, k: number, z0: number) => { const n = h.H(0, 0, 0.95), o = h.H(0, 0, 0.1); b.fine = [{ axis: 2, from: h.H(0, 0, 0.12)[2], to: 9, k: 0.28 }, { axis: 2, from: h.H(0, 0, z0)[2], to: 9, k }, { axis: 1, from: 0, to: 0.09 * S, k: 0.42 }, { axis: 0, from: -0.16 * L, to: 0.16 * L, k: 0.45 }, { axis: 1, from: n[1] - 0.16 * L, to: o[1] + 0.2 * L, k: 0.45 }]; };
/** Stiff hairs in a line along the middle of the back, from z0 to z1. The skin line is measured once, not per hair. */
export function crest(b: Body, r: () => number, n: number, z0: number, z1: number, wide: number, len: (u: number) => number, col: (k: number) => RGB, w: number, lift: number, d: (k: number) => V3) {
  const N = 60, y = Array.from({ length: N + 1 }, (_, i) => b.hit([0, 1.6 * b.meta.sh, lerp(z0, z1, i / N)], [0, -1, 0])[1]);
  for (let i = 0; i < n; i++) { const u = r(), z = lerp(z0, z1, u), f = u * N, j = Math.min(N - 1, Math.floor(f)), x = (r() + r() - 1) * wide, s = ((y[j + 1] - y[j]) * N) / (z1 - z0), nn = norm([x / wide * 0.3, 1, -s]); b.roots.push({ pos: [x, lerp(y[j], y[j + 1], f - j) - (x * x) / (0.3 * b.meta.sh), z], n: nn, d: norm(d(r())), len: len(u) * (0.45 + 0.8 * r()), w: w * (0.8 + 0.4 * r()), col: col(r()), bones: [], wts: [], lift, curl: (r() - 0.5) * 1.1, ext: [0, 0] }); }
}
export const eyeDist = (b: Body, p: V3) => Math.min(9, ...b.eyes.map((e) => Math.hypot(...sub(p, e.pos)) / e.r));
/** Hair by hair, with uneven length, colour and bend. */
export const tuft = (b: Body, seed: number, thin: number) => { const r = rng(seed); return { r, hair: (bone: string, p: V3, d: V3, l: number, c: RGB, w = 0.0009, lift = 0.3) => b.strand(bone, p, d, l * (0.45 + 0.8 * r()), w * thin, mix(c, [c[0] * 0.6, c[1] * 0.55, c[2] * 0.5], r() * 0.7), lift, (r() - 0.5) * 1.1) }; };

/** Red river hog: deep barrel, highest over the loins, short legs, low wedge head with a broad snout, hanging leaf ears with tassels, white crest. */
function hog(y: boolean): Body {
  const b = new Body(), f = y ? 0.45 : 1, S = 0.68 * f, up = y ? 0.075 : 0, leg = y ? 0.98 : 1, lz = y ? 0.88 : 1; b.voxel = 0.014 * f; b.furLen = y ? 0.02 : 0.031;
  beast(b, { sh: S, zf: 0.37 * lz, zr: -0.4 * lz, hh: 0.96, caps: [0.13, 0.05], k: 0.085, legK: 0.35,
    trunk: ([['hips', -0.55, 0.95, 0.42, 0.178], ['spine', -0.33, 1.035, 0.355, 0.212], ['spine', -0.05, 1.03, 0.305, 0.228], ['chest', 0.2, 0.985, 0.3, 0.212], ['chest', 0.42, 0.935, 0.325, 0.188], ['neck1', 0.58, 0.885, 0.36, 0.18], ['neck2', 0.7, 0.85, 0.4, 0.17], ['head', 0.8, 0.8, 0.44, 0.155]] as [string, number, number, number, number][]).map(([n, z, t, d, w]) => [n, z * lz, t - up * 0.1, d + up, w * (y ? 0.92 : 1)]), neck: [0.7, 0.48 * lz], head: [0.61, 0.74 * lz],
    fore: [0.216, 0.13, 0.09 * leg, 0.068 * leg, 0.042 * leg, 0.031 * leg], hind: [0.224, 0.1, 0.085 * leg, 0.04 * leg, 0.031 * leg], stance: 0.112, hstance: 0.118, fy: [0.41, 0.165, 0.055], hy: [0.43, 0.235, 0.055], fz: [0.08, -0.045, 0.0, 0.035], hz: [0.06, -0.085, -0.045],
    tail: { n: 6, y: 0.86, z: -0.69 * lz, len: 0.56, r0: 0.02, r1: 0.01, dir: [0, -1, -0.1] } }); taper(b, S, 0.098, 0.042, 0.11); shank(b, S, 0.032 * leg, 0.1);
  relief(b, S, [['chest', 0.74, 0.37 * lz, 0.16, 0.08, -0.022], ['chest', 0.7, 0.2 * lz, 0.18, 0.05, 0.016], ['chest', 0.74, 0.56 * lz, 0.14, 0.04, 0.02], ['hips', 0.7, -0.44 * lz, 0.16, 0.11, -0.022], ['spine', 0.68, -0.26 * lz, 0.13, 0.05, 0.022]]);
  const dk: RGB = [0.03, 0.022, 0.018], wh: RGB = [0.5, 0.46, 0.39], red: RGB = y ? [0.2, 0.085, 0.032] : [0.32, 0.12, 0.032], hot: RGB = [0.43, 0.2, 0.065], gry: RGB = [0.125, 0.098, 0.08], pal: RGB = [0.46, 0.33, 0.2];
  for (const N of ['R', 'L']) { hoof(b, 'toe' + N, 0.049 * S * leg, [0.045, 0.037, 0.032], 1); hoof(b, 'pto' + N, 0.046 * S * leg, [0.045, 0.037, 0.032], 1); }
  const L = 0.355 * f * (y ? 1.32 : 1), h = face([0, b.at('head')[1] + 0.01 * S, b.at('head')[2]], L, 0.64, y ? 0.62 : 0.95), { H, R, T, D, sec } = h, k = 0.05 * L;
  b.loft(-0.58, [sec(-0.05, 0.27, -0.29, 0.22), sec(0.12, 0.315, -0.31, 0.24), sec(0.28, 0.3, -0.305, 0.235), sec(0.42, 0.25, -0.285, 0.205), sec(0.56, 0.2, -0.255, 0.168), sec(0.7, 0.165, -0.22, 0.15, 2.5), sec(0.84, 0.14, -0.18, 0.14, 2.5), sec(0.94, 0.125, -0.14, 0.13, 2.3)], 0.08 * L, 0.03 * L, { k: k * 1.6 });
  b.j('jaw', 'head', H(0, -0.14, 0.15)); b.j('mouth', 'head', H(0, -0.13, 0.97));
  b.loft(-0.58, [sec(0.1, -0.1, -0.33, 0.15, 2.2, 'jaw'), sec(0.35, -0.12, -0.325, 0.14, 2.2, 'jaw'), sec(0.6, -0.12, -0.285, 0.11, 2.2, 'jaw'), sec(0.78, -0.11, -0.235, 0.085, 2.2, 'jaw')], 0.08 * L, 0.04 * L, { k: 0.03 * L });
  // snout disc: wider than high, with a raised rim and two nostrils
  const ds = y ? 0.84 : 1; b.ell('head', H(0, 0.0, 0.975), R(0.142 * ds, 0.118 * ds, 0.034), T(-0.12), { k: 0.045 * L, mat: M.skin, col: [0.115, 0.082, 0.072], fur: 0 }); b.ell('head', H(0, 0.004, 1.035), R(0.115 * ds, 0.092 * ds, 0.034), T(-0.12), { cut: true, k: 0.03 * L });
  const { r, hair } = tuft(b, 5, 0.6 + 0.4 * f);
  b.both((q, N) => {
    b.ell('head', H(0.052 * q, -0.008, 1.0), R(0.022, 0.034, 0.04), T(0, 0, q * 0.3), { cut: true, k: 0.012 * L, mat: M.skin, fur: 0, col: [0.012, 0.008, 0.008] });
    // brow, cheek, wart ridge above the snout
    if (!y) b.ell('head', H(0.17 * q, 0.19, 0.36), R(0.045, 0.028, 0.1), T(0.25, q * -0.25, 0), { k: k * 1.5 }); b.ell('head', H(0.17 * q, -0.08, 0.22), R(0.1, 0.16, 0.18), T(), { k: k * 1.4 }); if (!y) b.ell('head', H(0.118 * q, 0.125, 0.63), R(0.04, 0.046, 0.075), T(0.12, q * -0.2, 0), { k: k * 0.8 }); if (!y) for (let i = 0; i < 260; i++) { const u = r(); hair('head', H((0.1 + 0.09 * u) * q, 0.2, 0.3 + 0.12 * r()), D((0.5 + 0.5 * r()) * q, 0.5, 0.15 - 0.5 * r()), 0.13 * L, r() < 0.2 ? pal : wh, 0.0006, 0.35); } b.ell('head', H(0.15 * q, 0.02, 0.56), R(0.03, 0.05, 0.05), T(0.3, q * -0.3, 0), { k: k * 1.2 });
    if (!y) b.tube('head', [H(0.1 * q, -0.17, 0.72), H(0.142 * q, -0.15, 0.735), H(0.165 * q, -0.1, 0.725)], [0.016 * L, 0.013 * L, 0.003 * L], [0.6, 0.53, 0.38], M.horn, 8);
    // ears: up and out from the crown, then the narrow tip bends over and hangs with a long tassel
    const e0 = H(0.17 * q, 0.235, 0.1), E = (x: number, u: number, z: number): V3 => add(e0, [x * q * L, u * L, z * L]), g = y ? 0.75 : 1; b.j('ear' + N, 'head', e0); b.ell('ear' + N, H(0.165 * q, 0.215, 0.07), R(0.04, 0.035, 0.04), T(), { k: k * 1.8 });
    const rib = y ? [E(-0.02, -0.05, 0.02), E(0.07, 0.04, -0.03), E(0.15, 0.085, -0.08), E(0.225, 0.075, -0.13), E(0.28, 0.03, -0.16)] : [E(-0.03, -0.06, 0.02), E(0.08 * g, 0.02 * g, -0.04 * g), E(0.18 * g, 0.035 * g, -0.1 * g), E(0.27 * g, 0.0, -0.155 * g), E(0.34 * g, -0.08 * g, -0.195 * g), E(0.38 * g, -0.18 * g, -0.215 * g)]; // a furred leaf that bends over and hangs
    const rim = leaf(b, 'ear' + N, rib, y ? [0.5 * q, -0.35, 0.75] : [0.45 * q, -0.5, 0.7], (y ? 0.1 : 0.125) * L, y ? oval(0.6, 0.45, 1.5, 0.12) : (t) => lerp(0.6, 1, smooth(0, 0.28, t)) * lerp(1, 0.52, smooth(0.35, 0.78, t)) * lerp(1, 0.18, smooth(0.7, 1, t)), (t) => lerp(2, y ? 1 : 0.85, smooth(0, 0.3, t)), { out: y ? mix(red, dk, 0.35) : mix(red, dk, 0.62), inn: [0.07, 0.045, 0.038], rim: y ? mix(red, dk, 0.4) : mix(gry, red, 0.4), fur: 0.007 * f, edge: 0.9, thick: 0.34, root: 0.15, hairy: true, soft: true });
    if (!y) for (let i = 0; i < 300; i++) { const t = 0.6 + 0.4 * r(), a = norm(sub(curve(rib, Math.min(1, t + 0.04)), curve(rib, t - 0.04))); hair('ear' + N, add(curve(rib, t), [(r() - 0.5) * 0.009, (r() - 0.5) * 0.009, (r() - 0.5) * 0.009]), add(a, [(r() - 0.5) * 0.3, -0.35, (r() - 0.5) * 0.3]), (0.1 + 0.2 * smooth(0.6, 0.95, t)) * L, r() < 0.2 ? dk : wh, 0.00045, 0); }
    for (let i = 0; i < (y ? 260 : 700); i++) { const t = 0.06 + 0.9 * r(), s = r() < 0.5 ? -1 : 1, a = rim(t, s), c = rim(Math.min(1, t + 0.1), s); hair('ear' + N, a, add(norm(sub(c, a)), [0.16 * (r() - 0.5), 0.16 * (r() - 0.5), 0.16 * (r() - 0.5)]), (0.05 + 0.05 * t) * L, y ? mix(red, dk, r()) : r() < 0.35 ? mix(red, dk, r()) : mix(wh, pal, 0.5 * r()), 0.0004, 0.05); }
    // whiskers of the cheek: long, thin, in all directions, thinning out towards the neck
    if (!y) for (let i = 0; i < 1100; i++) { const u = r(), v = r(), p = H((0.22 - 0.03 * v) * q, -0.02 - 0.2 * v - 0.04 * u, 0.13 + 0.24 * u); hair('head', p, D((0.7 + 0.7 * r()) * q, -0.75 + 0.9 * r(), -0.8 + 0.5 * r()), (0.14 + 0.3 * u * r()) * L, r() < 0.3 ? pal : wh, 0.0007, 0.35); }
    for (let i = 0; i < 26; i++) hair('head', H(0.13 * q, -0.05 - 0.12 * r(), 0.6 + 0.25 * r()), D(0.9 * q, -0.4, 0.1), 0.14 * L, wh, 0.0005, 0.5);
  });
  sight(b, H(0.19, 0.13, 0.41), D(0.88, 0.14, 0.46), 0.036 * L * (y ? 1.05 : 1), { deep: y ? 0.92 : 0.76, iris: [0.012, 0.007, 0.005], lid: y ? [0.05, 0.03, 0.02] : [0.035, 0.026, 0.022], open: y ? [0.4, 0.42] : [0.46, 0.44], irisR: 1.1, round: 1.2, tilt: y ? 0.1 : 0.22, lids: { skin: y ? [0.05, 0.03, 0.02] : [0.035, 0.026, 0.022], crease: 0.13, hood: 0.07, bag: 0.06, folds: [1, 2], lash: [18, 0.85, [0.03, 0.022, 0.018]] } });
  if (!y) crest(b, r, 3000, 0.62 * S, -0.64 * S, 0.018 * S, (u) => 0.035 + 0.04 * smooth(0, 0.2, u) * (0.6 + 0.4 * Math.cos(u * 12.5 - 2)) + 0.03 * smooth(0.75, 0.95, u), (q) => mix(wh, pal, q * q * 0.6), 0.0008, 0.45, (q) => [(q - 0.5) * 0.8, 0.35 + 0.55 * r(), -1]); // fullest over the shoulders and the loins
  { const t = b.at('tail6'); for (let i = 0; i < 140; i++) hair('tail6', [t[0], t[1] - 0.09 * S * r(), t[2]], [(r() - 0.5) * 0.5, -1, (r() - 0.5) * 0.5], 0.15 * S, dk, 0.0011, 0.1); }
  fineFace(b, h, L, S, 0.2, 0.88);
  b.paint = (p, n, bone) => {
    if (HEAD.test(bone)) {
      const [x, u, z] = h.rel(p), w = 0.03 * (mott(p, 0.05 * L / 0.35) - 0.5) + 0.012 * (grain(b, p) - 0.5), top = smooth(0.1, 0.17, u), brow = top * smooth(0.135, 0.115, x + w * 0.5) * smooth(0.12, 0.2, z), mask = Math.max(brow, smooth(0.42, 0.54, z + w)); let c = mix(red, mix(dk, gry, smooth(0.5, 0.66, z) * 0.85), mask);
      // white streak from the brow to the bridge of the snout, white below the eye, pale jaw line
      const line = Math.abs(x - lerp(0.15, 0.05, smooth(0.26, 0.56, z))), wl = smooth(0.03, 0.008, line + Math.abs(w) * 0.9) * (0.55 + 0.45 * smooth(0.3, 0.6, grain(b, p))) * top * smooth(0.24, 0.32, z) * smooth(0.72, 0.52, z), eD = eyeDist(b, p), low = smooth(4.6, 3.2, eD) * smooth(1.7, 2.3, eD) * smooth(0.125, 0.06, u), jaw = smooth(-0.13, -0.24, u) * smooth(0.56, 0.4, z) * 0.55;
      c = mix(c, y ? hot : wh, Math.max(wl * 0.85, low * 0.8, jaw) * (y ? 0.6 : 1)); c = mix(c, dk, smooth(2.0, 1.3, eD) * 0.9); c = mix(c, [0.13, 0.096, 0.083], smooth(0.84, 0.93, z)); c = mix(c, [c[0] * 0.45, c[1] * 0.43, c[2] * 0.42], smooth(0.5, 0.62, z) * (0.6 * smooth(0.45, 0.75, mott(p, 0.022)) + 0.5 * smooth(0.6, 0.9, Math.sin(z * 75 + 4 * mott(p, 0.05))) * smooth(0.02, 0.1, u))); const lip = smooth(0.014, 0.005, Math.abs(u + 0.165 - (z - 0.7) * 0.09)) * smooth(0.42, 0.5, z) * smooth(0.97, 0.9, z); return mix(c, [0.012, 0.008, 0.008], lip * 0.9);
    }
    const u = p[1] / S, x = Math.abs(p[0]) / S, z = p[2] / S; if (/^tail/.test(bone)) return mix(gry, dk, 0.4); if (LEGS.test(bone)) return mix(mix(red, [0.12, 0.06, 0.03], smooth(0.44, 0.34, u)), mix(dk, gry, 0.35 + 0.3 * smooth(0.12, 0.04, u)), smooth(0.37, 0.21, u + 0.015 * Math.sin(z * 90))); if (/^(hum|fem)/.test(bone)) return mix(red, dk, 0.3 * smooth(0.46, 0.32, u));
    const gr = grain(b, p), c = mix(mix(mix(red, [0.12, 0.04, 0.014], 0.6 * smooth(0.25, 0, gr)), hot, Math.max(smooth(0.95, 0.5, u) * 0.6, smooth(0.65, 1, gr))), pal, 0.75 * smooth(0.0, -0.65, n[1]) * smooth(0.5, 0.36, u)); return mix(c, wh, y ? 0 : smooth(0.03, 0.012, x + 0.006 * Math.sin(z * 130)) * smooth(0.6, 0.9, n[1]));
  };
  b.mark = (p, n, bone) => { const br = TRUNK.test(bone) ? 1 : 0; if (!y) return [0, 0, br, 0.6]; const u = p[1] / S; return [1, HEAD.test(bone) || LEGS.test(bone) ? 0 : smooth(0.42, 0.55, u) * smooth(0.92, 0.7, n[1]) * 0.85, br, 0.6]; };
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) { const [x, u, z] = h.rel(p); return lerp(0.7, 0.13, smooth(0.2, 0.55, z)) * smooth(0.93, 0.85, z) * (/^ear/.test(bone) ? 0.6 : 1) + (y ? 0 : 0.7 * smooth(0.17, 0.22, x) * smooth(0.1, -0.1, u) * smooth(0.45, 0.25, z)); } const u = p[1] / S; if (/^tail/.test(bone)) return 0.12; if (LEGS.test(bone)) return lerp(0.18, 0.85, smooth(0.22, 0.5, u)); return 0.8 + (y ? 0.4 : TRUNK.test(bone) ? 2.4 : 0.3) * smooth(0.55, 0.36, u) * smooth(0.5, -0.3, n[1]) + 0.35 * smooth(0.45, 0.65, p[2] / S) + (y ? 0.2 : 1.0) * smooth(0.78, 0.45, u) * mott(p, 0.09); };
  b.comb = (p, n, bone) => { if (HEAD.test(bone) || LEGS.test(bone) || /^tail/.test(bone)) return null; const w = Math.sin(p[2] * 23 / f + p[1] * 9 / f) * 0.16; return lay([0, -0.42 + w - 0.5 * smooth(0.2, -0.5, n[1]), -1], n); };
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 2 : 1); b.hair = { n: y ? 100000 : 121500, w: 0.00078 * (0.6 + 0.4 * f), lift: 0.09, curl: 0.4 }; return b;
}
/** Sambar: heavy body on fine legs, thick maned neck, long face with a wide black muzzle, big round ears. The stag carries three-pointed antlers. */
function deer(y: boolean): Body {
  const b = new Body(), f = y ? 0.52 : 1, S = 1.32 * f, up = y ? 0.09 : 0, w = y ? 0.8 : 1, lz = y ? 0.78 : 1; b.voxel = 0.021 * f; b.furLen = y ? 0.013 : 0.024;
  const nk: [number, number] = [0.8, 0.44 * lz], pv: [number, number] = [0.74, 0.37], hd: [number, number] = y ? [1.19, 0.56] : [1.13, 0.83];
  beast(b, { sh: S, zf: 0.35 * lz, zr: -0.42 * lz, hh: 0.97, caps: [0.13, 0.09], k: y ? 0.1 : 0.065, legK: y ? 0.8 : 0.45,
    trunk: ([['hips', -0.5, 0.94, 0.6, 0.14], ['spine', -0.28, 0.985, 0.5, 0.172], ['spine', -0.02, 0.985, 0.45, 0.192], ['chest', 0.2, 0.995, 0.435, 0.18], ['chest', 0.37, 1.015, 0.465, 0.158], ['chest', 0.48, 0.99, 0.57, 0.13]] as [string, number, number, number, number][]).map(([n, z, t, d, q]) => [n, z * lz, t, d + up, q * w]), neck: pv, head: hd,
    fore: [0.155 * w * (y ? 0.72 : 1), 0.1 * w * (y ? 0.8 : 1), 0.085 * w * (y ? 0.92 : 1), 0.05 * w, 0.03, 0.018], hind: [0.175 * w * (y ? 0.7 : 1), 0.085 * w * (y ? 0.85 : 1), 0.078 * w, 0.03, 0.018], stance: 0.095, hstance: 0.1, fy: [0.53, 0.285, 0.045], hy: [y ? 0.6 : 0.56, 0.3, 0.045], fz: [0.09, -0.05, 0.0, 0.02], hz: [0.08, -0.13, -0.1],
    tail: { n: 3, y: 0.87, z: -0.635 * lz, len: y ? 0.14 : 0.21, r0: 0.026, r1: 0.016, dir: [0, -1, -0.32] } }); taper(b, S, y ? 0.046 : 0.066, y ? 0.026 : 0.031, y ? 0.11 : 0.14); shank(b, S, y ? 0.022 : 0.0245, 0.1, y ? 0.84 : 1); const nw = y ? 0.72 : 1;
  if (!y) relief(b, S, [['chest', 0.7, 0.15 * lz, 0.17, 0.04, 0.012], ['spine', 0.78, -0.2 * lz, 0.11, 0.06, 0.016], ['chest', 0.83, 0.33 * lz, 0.12, 0.05, -0.012], ['hips', 0.88, -0.29 * lz, 0.04, 0.05, -0.012], ['hips', 0.72, -0.44 * lz, 0.14, 0.08, -0.01]]);
  const br: RGB = y ? [0.23, 0.13, 0.068] : [0.165, 0.108, 0.072], dk: RGB = [0.07, 0.048, 0.036], ruf: RGB = [0.3, 0.14, 0.06], pal: RGB = [0.4, 0.31, 0.215], blk: RGB = [0.018, 0.014, 0.014];
  for (const N of ['R', 'L']) { hoof(b, 'toe' + N, 0.036 * S, [0.03, 0.026, 0.024], 1); hoof(b, 'pto' + N, 0.034 * S, [0.03, 0.026, 0.024], 1); }
  const L = 0.335 * S * (y ? 1.13 : 1), P = 0.4, o: V3 = [0, hd[0] * S, hd[1] * S], h = face(o, L, P, y ? 0.7 : 0.92), { H, R, T, D, sec } = h, k = 0.05 * L, na = Math.atan2(hd[0] - nk[0], hd[1] - nk[1]), m = y ? 0.67 : 1;
  { const a: V3 = [0, (nk[0] - 0.02) * S, (nk[1] - 0.03) * S], q = (t: number, bone: string, hh: number, mv: number, wd: number): Sec => { const c = mixV(a, o, t); return { bone, p: [c[1] + mv * Math.cos(na) * S, c[2] - mv * Math.sin(na) * S], w: wd * S, t: hh * S, b: hh * S, n: 2.1 }; };
    b.loft(na, [q(-0.2, 'chest', 0.25 * m, -0.03, 0.135 * w), q(0.08, 'neck1', 0.232 * m, -0.015, 0.128 * m), q(0.4, 'neck1', 0.198 * m, -0.005, 0.112 * m), q(0.72, 'neck2', 0.165 * m, -0.005, 0.098 * m), q(1.02, 'head', 0.128 * m, -0.005, 0.08 * m)], 0.05 * S, 0.03 * S, { k: 0.05 * S }); }
  b.loft(-P, [sec(-0.03, 0.17, -0.2, 0.14), sec(0.12, 0.225, -0.265, 0.178), sec(0.28, 0.222, -0.27, 0.186), sec(0.42, 0.182, -0.235, 0.165), sec(0.56, 0.136, -0.19, 0.134 * nw), sec(0.7, 0.108, -0.158, 0.114 * nw, 2.4), sec(0.84, 0.095, -0.142, 0.112 * nw, 2.5), sec(0.95, 0.078, -0.118, 0.1 * nw, 2.4)], 0.06 * L, 0.045 * L, { k: k * 1.6 });
  b.j('jaw', 'head', H(0, -0.1, 0.12)); b.j('mouth', 'head', H(0, -0.12, 0.98));
  b.loft(-P, [sec(0.08, -0.06, -0.31, 0.125, 2.2, 'jaw'), sec(0.32, -0.1, -0.305, 0.115, 2.2, 'jaw'), sec(0.6, -0.1, -0.232, 0.084, 2.2, 'jaw'), sec(0.8, -0.09, -0.185, 0.064, 2.2, 'jaw'), sec(0.9, -0.09, -0.17, 0.056, 2.2, 'jaw')], 0.07 * L, 0.04 * L, { k: 0.045 * L });
  // bare black muzzle between and above the nostrils
  b.ell('head', H(0, 0.0, 0.965), R(0.098 * nw * (y ? 0.86 : 1), y ? 0.046 : 0.06, y ? 0.052 : 0.062), T(0.15), { k: 0.015 * L, mat: M.wet, col: [0.03, 0.025, 0.025], fur: 0 });
  const { r, hair } = tuft(b, 9, 0.6 + 0.4 * f);
  b.both((q, N) => {
    b.ell('head', H(0.076 * nw * q, 0.012, 0.985), R(0.021, 0.032, 0.06), T(0.3, q * 0.7, q * 0.5), { cut: true, k: 0.012 * L, mat: M.wet, fur: 0, col: [0.008, 0.006, 0.006] }); b.ell('head', H(0.08 * nw * q, 0.035, 0.93), R(0.038, 0.034, 0.06), T(0, q * 0.3, 0), { k: 0.03 * L });
    // brow over the socket, cheek bone, jaw muscle, tear gland
    if (!y) b.ell('head', H(0.15 * q, 0.145, 0.35), R(0.04, 0.026, 0.09), T(0.25, q * -0.2, 0), { k: k * 1.5 }); b.ell('head', H(0.145 * q, -0.02, 0.45), R(0.035, 0.03, 0.14), T(0.1, q * -0.25, 0), { k: k * (y ? 2 : 1) }); b.ell('head', H(0.115 * q, -0.12, 0.2), R(0.075, 0.13, 0.14), T(), { k: k * (y ? 2 : 1.3) }); if (!y) b.ell('head', H(0.165 * q, 0.03, 0.535), R(0.012, 0.008, 0.035), T(0.35, q * -0.25, 0), { cut: true, k: 0.02 * L });
    const e0 = H(0.14 * q, 0.09, 0.02), E = (x: number, u: number, z: number): V3 => add(e0, [x * q * L, u * L, z * L]), g = y ? 1.12 : 1, eu = y ? 2 : 1; b.j('ear' + N, 'head', e0); b.ell('ear' + N, H(0.125 * q, 0.085, -0.03), R(0.04, 0.045, 0.04), T(), { k: k * 1.8 });
    const rim = leaf(b, 'ear' + N, [E(-0.02, -0.03, 0.0), E(0.12 * g, 0.035 * g * eu, -0.03), E(0.265 * g, 0.075 * g * eu, -0.055), E(0.4 * g, 0.105 * g * eu, -0.07)], [0.3 * q, -0.1, 1], (y ? 0.12 : 0.138) * L * g, oval(0.5, 0.48, 1.6, 0.02), (t) => lerp(2.2, 1.2, smooth(0, 0.5, t)), { out: mix(br, dk, 0.4), inn: [0.24, 0.15, 0.115], rim: mix(pal, br, y ? 0.8 : 0.55), soft: y, fur: (y ? 0.005 : 0.008) * f, edge: 0.76, thick: y ? 0.22 : 0.14, root: 0.25 });
    for (let i = 0; i < 700; i++) { const t = 0.08 + 0.75 * r(), s = r() < 0.5 ? -1 : 1, a = rim(t, s), c = rim(t, -s), e = rim(Math.min(1, t + 0.2), s); hair('ear' + N, mixV(a, c, 0.03 + 0.3 * r() * r()), add(add(norm(sub(e, a)), norm(sub(c, a)), 0.5 * r()), [0, 0, 0.3]), 0.1 * L, mix(pal, br, (y ? 0.5 : 0) + 0.5 * r()), 0.0005, 0.1); }
    if (!y) { const a0 = H(0.09 * q, 0.2, 0.16), A = (x: number, u: number, z: number): V3 => add(a0, [x * q * S, u * S, z * S]);
      b.ell('head', H(0.085 * q, 0.2, 0.16), R(0.055, 0.08, 0.055), T(0, 0, q * -0.5), { k: k * 1.2 });
      const beam = [A(0, 0.0, 0), A(0.055, 0.055, -0.05), A(0.13, 0.1, -0.125), A(0.205, 0.155, -0.185), A(0.265, 0.24, -0.215), A(0.305, 0.325, -0.21), A(0.345, 0.41, -0.175)]; horn(b, beam, 0.028 * S, 0.007 * S, 1.3 * q, { rings: 80, sides: 30, burr: 0.022 * S });
      horn(b, [curve(beam, 0.07), A(0.05, 0.075, 0.045), A(0.1, 0.105, 0.105), A(0.145, 0.165, 0.135), A(0.155, 0.235, 0.125)], 0.018 * S, 0.006 * S, 2.6 * q, { rings: 34, sides: 16, base: 0.1 }); horn(b, [curve(beam, 0.62), A(0.245, 0.28, -0.25), A(0.215, 0.33, -0.285), A(0.2, 0.39, -0.285)], 0.017 * S, 0.0055 * S, 4.1 * q, { rings: 26, sides: 16, base: 0.55 }); }
    if (!y) for (let i = 0; i < 420; i++) { const u = r(), v = r(), c = mixV(b.at('head'), [0, 0.68 * S, 0.5 * S], 0.12 + 0.88 * u); hair(u < 0.3 ? 'neck2' : 'neck1', [q * (0.02 + 0.09 * v) * S, c[1] - 0.12 * S * (1 - v * 0.6), c[2] + 0.06 * S], [0.35 * q * v, -1, -0.15 + 0.3 * r()], 0.075 * S, mix(dk, ruf, 0.5 * r()), 0.0011, 0.3); }
    if (!y) for (let i = 0; i < 12; i++) hair('jaw', H((0.02 + 0.05 * r()) * q, -0.2, 0.62 + 0.3 * r()), D(0.4 * q, -1, 0.2 * r()), 0.1 * L, mix(pal, dk, r()), 0.0006, 0.5);
  });
  sight(b, H(0.175, 0.1, 0.36), D(0.9, 0.1, 0.38), 0.049 * L * (y ? 0.92 : 1), { deep: y ? 0.9 : 0.76, iris: [0.016, 0.009, 0.006], lid: y ? [0.045, 0.031, 0.024] : [0.03, 0.022, 0.019], open: y ? [0.62, 0.46] : [0.6, 0.5], round: 1.2, irisR: 1.1, tilt: y ? 0.08 : 0.2, lids: { skin: y ? [0.045, 0.031, 0.024] : [0.03, 0.022, 0.019], crease: 0.12, hood: 0.07, bag: 0.05, folds: [1, 1], reach: [1.7, 1.2, 1.5, 1.4], drop: 0.2, margin: 0.24, lash: [24, 1.0, [0.016, 0.012, 0.01]] } });
  { const t = b.at('tail1'); for (let i = 0; i < (y ? 500 : 2400); i++) { const u = r(), bn = 'tail' + (1 + Math.min(2, Math.floor(u * 3))); hair(bn, add(t, [(r() - 0.5) * 0.035 * S, -0.2 * S * u, -0.06 * S * u - 0.012 * S]), [(r() - 0.5) * 1.2, -1, -0.75 + 1.0 * r()], (y ? 0.045 : 0.1) * S, mix(ruf, dk, y ? 0.25 * u : 0.35 + 0.6 * u), 0.0011, 0.2); } }
  fineFace(b, h, L, S, 0.13, 0.86); /* the mane fades out over the shoulder */ const mane = (p: V3) => y ? 0 : smooth(0.18, 0.6, p[2] / S + 0.5 * (p[1] / S - 0.8));
  b.paint = (p, n, bone) => {
    if (HEAD.test(bone)) { const [x, u, z] = h.rel(p), eD = eyeDist(b, p); let c = mix(mix(br, dk, (y ? 0.12 : 0.6) + 0.3 * smooth(0.1, 0.02, x) * smooth(0.05, 0.12, u)), mix(br, pal, 0.35), smooth(0.02, -0.12, u) * smooth(0.75, 0.5, z)); c = mix(c, pal, Math.max(0.75 * smooth(-0.17, -0.22, u) * smooth(0.05, 0.3, z), (y ? 0.12 : 0.5) * smooth(2.9, 2.1, eD) * smooth(1.4, 1.8, eD) * smooth(0.15, 0.06, u))); c = mix(c, blk, smooth(1.5, 1.2, eD)); c = mix(c, dk, (y ? 0.5 : 0.8) * smooth(0.72, 0.86, z)); c = mix(c, blk, (y ? 0 : 0.4) * smooth(0.02, 0.008, Math.abs(u - 0.035 - (0.535 - z) * 0.4)) * smooth(0.46, 0.5, z) * smooth(0.6, 0.56, z) * smooth(0.08, 0.1, x)); c = mix(c, [0.44, 0.37, 0.29], 0.8 * smooth(-0.125, -0.15, u) * smooth(0.7, 0.8, z)); /* pale chin */ const lip = smooth(0.014, 0.004, Math.abs(u + 0.125 - (z - 0.8) * 0.1)) * smooth(y ? 0.66 : 0.52, y ? 0.76 : 0.6, z); return mix(c, blk, lip * (y ? 0.6 : 0.9)); }
    const u = p[1] / S, z = p[2] / S, inn = LEGS.test(bone) || /^(hum|fem)/.test(bone) ? smooth(0.1, -0.7, Math.sign(p[0]) * n[0]) : 0; if (/^tail/.test(bone)) return mix(ruf, dk, 0.5);
    if (LEGS.test(bone)) return mix(mix(mix(br, pal, 0.22), dk, 0.45 * smooth(0.3, 0.9, n[2])), pal, inn * 0.75); const back = smooth(0.55, 0.95, n[1]), rump = smooth(-0.42, -0.6, z), gr = grain(b, p), neck = mix(mix(br, dk, (y ? 0.1 : 0.35) + 0.5 * smooth(0.5, 0, gr)), ruf, 0.35 * back + 0.35 * smooth(0.75, 1, gr)); return mix(mix(mix(mix(br, dk, Math.max(0.25 * smooth(0.15, 0.45, z) * (y ? 0.3 : 1), 0.4 * smooth(0.35, 0, gr))), ruf, Math.max(back * 0.45, rump * 0.75, 0.4 * smooth(0.7, 1, gr))), pal, Math.max(inn * 0.7, (y ? 0.7 : 0.35) * smooth(0, -0.7, n[1]) * smooth(0.65, 0.5, u) * smooth(0.1, -0.3, z))), neck, mane(p));
  };
  b.mark = (_p, _n, bone) => [/^(toe|pto)/.test(bone) ? -2 : 0, 0, TRUNK.test(bone) ? 1 : 0, 0.6];
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) { const [, u, z] = h.rel(p); return lerp(0.75, 0.17, smooth(0.02, 0.5, z)) * (/^ear/.test(bone) ? 0.6 : 1) + 0.25 * smooth(0.0, 0.2, u) * smooth(0.3, 0.1, z); } const u = p[1] / S; if (/^tail/.test(bone)) return 1.2; if (LEGS.test(bone)) return lerp(0.2, 0.75, smooth(0.35, 0.55, u)); return lerp(0.95 + 0.4 * smooth(-0.1, -0.6, n[1]), y ? 1.1 : 2.1 + 0.8 * smooth(0.5, -0.4, n[1]), mane(p)); };
  b.comb = (p, n, bone) => { if (HEAD.test(bone) || LEGS.test(bone) || /^tail/.test(bone) || (y && /^neck/.test(bone))) return null; const w = Math.sin(p[2] * 13 / f + p[1] * 7 / f) * 0.15; const e = smooth(0.25, 0.55, p[2] / S); return lay([0, lerp(-0.4 + w - 0.4 * smooth(0.2, -0.5, n[1]), -1, e), lerp(-1, -0.55 + w, e)], n); };
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 2.6 : /^neck/.test(bone) ? 1.5 : 1); b.hair = { n: 122000, w: 0.0012 * (0.55 + 0.45 * f), lift: 0.15, curl: 0.35 }; return b;
}
/** Three short toes with nails; the tapir's front foot has a fourth, small one outside. */
function toes(b: Body, bone: string, r: number, col: RGB, extra: number) {
  const t = b.at(bone), y = t[1]; b.ell(bone, [t[0], y * 1.1, t[2] + r * 0.1], [r * 0.98, r * 0.85, r * 1.0], [0, 0, 0], { k: r * 0.4 });
  for (const [u, g] of extra ? [[-1, 1], [0, 1.1], [1, 1], [extra * 1.75, 0.62]] : [[-1, 1], [0, 1.1], [1, 1]]) { const x = t[0] + u * r * 0.62, z = t[2] + r * (0.72 - Math.abs(u) * 0.34), q = r * 0.4 * g, y0 = g < 0.9 ? r * 0.35 : 0; b.ell(bone, [x, y0 + r * 0.45, z], [q * 0.95, r * 0.46 * g, r * 0.62 * g], [0.25, u * 0.35, 0], { k: r * 0.1 }); b.loft(-0.55, [{ bone, p: [y0 + r * 0.42, z + r * 0.32 * g], w: q * 0.86, t: r * 0.3 * g, b: r * 0.34 * g }, { bone, p: [y0 + r * 0.16, z + r * 0.66 * g], w: q * 0.8, t: r * 0.2 * g, b: r * 0.26 * g, n: 2.8 }], r * 0.1, r * 0.14, { k: r * 0.03, mat: M.horn, col, fur: 0 }); shiftX(b, x); }
  b.ell(bone, [t[0], -r * 0.5, t[2]], [r * 3.5, r * 0.5, r * 3.5], [0, 0, 0], { cut: true, k: r * 0.05 });
}
/** Lowland tapir: round heavy body, arched neck with a short black crest, long face that runs into a hanging, movable nose. */
function tapir(y: boolean): Body {
  const b = new Body(), f = y ? 0.46 : 1, S = 0.95 * f, up = y ? 0.065 : 0, w = y ? 0.94 : 1, lz = y ? 0.87 : 1; b.voxel = 0.0175 * f; b.furLen = y ? 0.014 : 0.011;
  beast(b, { sh: S, zf: 0.35 * lz, zr: -0.4 * lz, hh: 0.98, caps: [0.15, 0.05], k: 0.08, legK: 0.35,
    trunk: ([['hips', -0.52, 0.965, 0.48, 0.18], ['spine', -0.28, 1.035, 0.43, 0.218], ['spine', 0, 1.02, 0.4, 0.236], ['chest', 0.22, 0.995, 0.405, 0.222], ['chest', 0.42, 0.985, 0.44, 0.192], ['neck1', 0.56, 1.02, 0.54, 0.168], ['neck2', 0.67, 1.07, 0.645, 0.155], ['head', 0.77, 1.1, 0.735, 0.14]] as [string, number, number, number, number][]).map(([n, z, t, d, q]) => [n, z * lz, t, d + up * (d < 0.5 ? 1 : 0.4), q * w]), neck: [0.71, 0.42 * lz], head: [0.94, 0.73 * lz],
    fore: [0.185, 0.115, 0.096, 0.07, 0.05, 0.046], hind: [0.21, 0.1, 0.088, 0.05, 0.046], stance: 0.115, hstance: 0.118, fy: [0.46, 0.235, 0.05], hy: [0.49, 0.28, 0.05], fz: [0.09, -0.05, 0.0, 0.02], hz: [0.085, -0.095, -0.055],
    tail: { n: 1, y: 0.78, z: -0.655 * lz, len: 0.12, r0: 0.024, r1: 0.013, dir: [0, -1, -0.2] } }); taper(b, S, 0.09, 0.046, 0.12);
  relief(b, S, [['chest', 0.68, 0.16 * lz, 0.2, 0.04, 0.012], ['neck1', 0.76, 0.555 * lz, 0.16, 0.03, 0.01], ['spine', 0.7, -0.19 * lz, 0.16, 0.05, 0.015], ['chest', 0.8, 0.35 * lz, 0.13, 0.06, -0.012], ['hips', 0.76, -0.42 * lz, 0.14, 0.09, -0.012]]);
  const g: RGB = y ? [0.17, 0.1, 0.058] : [0.118, 0.09, 0.074], dk: RGB = [0.05, 0.038, 0.034], pal: RGB = [0.34, 0.29, 0.25], nail: RGB = [0.09, 0.075, 0.065], pink: RGB = [0.07, 0.052, 0.048], wh: RGB = [0.62, 0.58, 0.52];
  for (const [N, s] of [['R', 1], ['L', -1]] as const) { toes(b, 'toe' + N, 0.06 * S, nail, s); toes(b, 'pto' + N, 0.058 * S, nail, 0); }
  const L = 0.43 * S * (y ? 1.2 : 1), P = 0.24, h = face([0, b.at('head')[1], b.at('head')[2]], L, P, y ? 0.68 : 1), { H, R, T, D, sec } = h, k = 0.05 * L;
  b.loft(-P, [sec(-0.08, 0.34, -0.32, 0.215), sec(0.08, 0.375, -0.35, 0.24), sec(0.25, 0.355, -0.345, 0.236), sec(0.4, 0.29, -0.325, 0.208), sec(0.54, 0.225, -0.285, 0.172), sec(0.67, 0.175, -0.235, 0.145), sec(0.8, 0.13, -0.19, 0.128), sec(0.9, 0.09, -0.165, 0.112)], 0.09 * L, 0.05 * L, { k: k * 1.6 });
  b.j('jaw', 'head', H(0, -0.16, 0.15)); b.j('nose1', 'head', H(0, 0, 0.84)); b.j('nose2', 'nose1', H(0, -0.06, 0.94)); b.j('mouth', 'nose2', H(0, -0.25, 1.02));
  b.loft(-P, [sec(0.08, -0.08, -0.37, 0.2, 2.2, 'jaw'), sec(0.32, -0.1, -0.37, 0.19, 2.2, 'jaw'), sec(0.54, -0.1, -0.322, 0.158, 2.2, 'jaw'), sec(0.66, -0.1, -0.278, 0.132, 2.3, 'jaw'), sec(0.74, -0.1, -0.25, 0.112, 2.3, 'jaw')], 0.12 * L, 0.05 * L, { k: 0.05 * L });
  // the nose: from the bridge forward, then down over the mouth
  { const N = (v: number, z: number, t: number, wd: number, bone: string): Sec => { const q = H(0, v, z); return { bone, p: [q[1], q[2]], w: wd * L, t: t * L, b: t * L, n: 2.3 }; }; b.loft(-P - 0.62, [N(-0.01, 0.74, 0.14, 0.13, 'head'), N(-0.025, 0.85, 0.125, 0.118, 'nose1'), N(-0.065, 0.94, 0.106, 0.102, 'nose1'), N(-0.12, 0.995, 0.088, 0.086, 'nose2'), N(-0.185, 1.02, 0.07, 0.074, 'nose2')], 0.05 * L, 0.03 * L, { k: 0.05 * L }); }
  b.ell('nose2', H(0, -0.205, 1.03), R(0.07, 0.04, 0.052), T(0.5), { k: 0.05 * L });
  const { r, hair } = tuft(b, 7, 0.6 + 0.4 * f);
  b.both((q, N) => {
    b.ell('nose2', H(0.034 * q, -0.185, 1.083), R(0.017, 0.026, 0.034), T(0.3, q * 0.35, q * 0.4), { cut: true, k: 0.012 * L, mat: M.skin, fur: 0, col: [0.012, 0.009, 0.009] });
    b.ell('head', H(0.165 * q, 0.165, 0.37), R(0.045, 0.02, 0.08), T(0.3, q * -0.2, 0), { k: k * 2 }); b.ell('head', H(0.15 * q, -0.14, 0.22), R(0.1, 0.17, 0.18), T(), { k: k * 1.4 }); 
    const e0 = H(0.165 * q, 0.27, 0.05), E = (x: number, u: number, z: number): V3 => add(e0, [x * q * L, u * L, z * L]), gr = y ? 1.1 : 1; b.j('ear' + N, 'head', e0); b.ell('ear' + N, H(0.165 * q, 0.27, 0.05), R(0.065, 0.075, 0.06), T(0, 0, q * -0.4), { k: k * 2 });
    leaf(b, 'ear' + N, [E(-0.01, -0.04, 0), E(0.055 * gr, 0.085 * gr, -0.025), E(0.115 * gr, 0.18 * gr, -0.05), E(0.15 * gr, 0.265 * gr, -0.065)], [0.75 * q, -0.1, 0.75], 0.128 * L * gr, oval(0.55, 0.55, 2, 0.02), (t) => lerp(2.2, 1.2, smooth(0, 0.55, t)), { out: dk, inn: [0.14, 0.095, 0.085], rim: mix(wh, dk, 0.4), fur: 0.0012 * f, edge: 0.8, thick: 0.24 });
    for (let i = 0; i < 24; i++) hair('jaw', H(0.07 * q, -0.2, 0.55 + 0.25 * r()), D(0.7 * q, -0.8, 0.2), 0.1 * L, pal, 0.0005, 0.5);
  });
  sight(b, H(0.2, 0.115, 0.4), D(0.9, 0.12, 0.4), 0.034 * L * (y ? 1.25 : 1), { deep: 0.76, iris: [0.013, 0.008, 0.006], lid: dk, open: [0.46, 0.44], round: 1.2, irisR: 1.1, tilt: 0.3, lids: { skin: dk, crease: 0.13, hood: 0.07, bag: 0.06, folds: [1, 2], lash: [12, 0.6, [0.02, 0.015, 0.012]] } });
  // short stiff crest from the forehead to the withers
  crest(b, r, y ? 900 : 3200, b.at('head')[2] + 0.3 * L, 0.32 * S, 0.02 * S, (u) => (0.008 + (y ? 0.03 : 0.048) * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.05)), 0.8)) * S, (q) => mix(dk, [0.02, 0.016, 0.015], q), 0.001, 0.9, (q) => [(q - 0.5) * 0.5, 0.85, -0.7]);
  fineFace(b, h, L, S, 0.2, 0.86);
  // creases of thick skin: behind the jaw, round the neck, in front of the shoulder, behind the elbow, before the thigh, across the nose
  const fold = (c: RGB, p: V3, hz: number): RGB => { const u = p[1] / S, z = p[2] / S / lz, q = mott(p, 0.12 * f), line = (d: number, w: number) => smooth(w, w * 0.2, Math.abs(d)); let k = 0; for (const [z0, sl, u0, u1] of [[0.57, 0.3, 0.6, 0.98], [0.2, -0.25, 0.4, 0.62], [0.235, -0.3, 0.42, 0.56], [-0.2, 0.5, 0.42, 0.64], [-0.17, 0.55, 0.44, 0.58]]) k = Math.max(k, line(z - z0 - (u - (u0 + u1) / 2) * sl - 0.018 * (q - 0.5), 0.012) * smooth(u0, u0 + 0.08, u) * smooth(u1, u1 - 0.12, u) * (0.45 + 0.55 * q)); if (hz > 0.78) k = Math.max(k, 0.55 * line(((hz * 34 + 1.6 * q) % 1) - 0.5, 0.3)); return mix(c, [c[0] * 0.3, c[1] * 0.29, c[2] * 0.28], y ? 0 : k * 0.42); };
  const body = (p: V3, n: V3, bone: string): RGB => { const u = p[1] / S; if (LEGS.test(bone)) return mix(g, dk, 0.55 * smooth(0.45, 0.2, u)); const thr = smooth(0.2, -0.5, n[1]) * smooth(0.4, 0.6, p[2] / S); return mix(mix(mix(g, [0.17, 0.135, 0.11], 0.5 * smooth(0.95, 0.6, u)), dk, 0.3 * smooth(0.5, 0.95, n[1])), pal, thr * 0.6); };
  b.paint = (p, n, bone) => {
    if (HEAD.test(bone) || /^neck/.test(bone)) { const [, u, z] = h.rel(p), eD = eyeDist(b, p), low = smooth(0.12, -0.1, u + 0.03 * Math.sin(z * 25)) * smooth(0.8, 0.52, z) * smooth(-0.5, 0.15, z); let c = mix(mix(g, dk, 0.55 * smooth(0.12, 0.28, u)), pal, low * (y ? 0.5 : 0.8) * (bone === 'jaw' ? 0.55 : 1)); c = mix(c, pink, smooth(-0.16, -0.23, u) * smooth(0.95, 1.0, z)); c = mix(c, dk, Math.max(0.5 * smooth(0.8, 1.0, z) * smooth(-0.24, -0.15, u), 0.9 * smooth(2.1, 1.25, eD))); const lip = smooth(0.016, 0.005, Math.abs(u + 0.205 - (z - 0.7) * 0.12)) * smooth(0.62, 0.7, z) * smooth(0.86, 0.8, z); return mix(fold(mix(body(p, n, bone), c, smooth(-0.6, 0, z)), p, z), [0.015, 0.01, 0.01], lip * 0.9); }
    return fold(body(p, n, bone), p, -9);
  };
  b.mark = (p, n, bone) => { const br = TRUNK.test(bone) ? 1 : 0; if (!y) return [0, 0, br, 0.6]; return [/^(neck1|spine|chest|hips|scap|fem|hum)/.test(bone) ? 1 : 0.4, HEAD.test(bone) || bone === 'neck2' ? 0 : smooth(1, 0.94, n[1]) * smooth(0.05, 0.12, p[1] / S), br, 0.6]; };
  b.coat = (p, _n, bone) => { if (HEAD.test(bone)) { const [, , z] = h.rel(p); return lerp(0.8, 0.25, smooth(0.2, 0.7, z)) * smooth(-0.14, -0.09, h.rel(p)[1] + smooth(1, 0.94, z)) * (/^ear/.test(bone) ? 0.4 : 1); } return LEGS.test(bone) ? 0.6 : 1; };
  b.comb = (_p, n, bone) => (HEAD.test(bone) || LEGS.test(bone) || /^tail/.test(bone) ? null : lay([0, -0.4 - 0.4 * smooth(0.2, -0.5, n[1]), -1], n));
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 2 : 1); b.hair = { n: 122000, w: 0.0012 * (0.55 + 0.45 * f), lift: 0.08, curl: 0.2 }; return b;
}
// rough below 1 = short smooth hair: even roots, soft edge of the sunlight.
HOOFED.hog = { rough: 0.5, pattern: 0, dark: [0.75, 0.6, 0.4], gait: { stagger: [0.09, -0.13], bow: 0.05, spine: 0.6, tail: { up: -0.2, sway: 0.3, droop: 0.3 } }, build: hog };
HOOFED.hogYoung = { ...HOOFED.hog, pattern: 15, dark: [0.42, 0.28, 0.14] };
HOOFED.deer = { rough: 0.5, pattern: 0, dark: [0, 0, 0], gait: { stagger: [-0.06, 0.12], bow: 0.14, paddle: 1.3, spine: 0.7, tail: { up: 0, sway: 0.12, droop: 0 } }, build: deer };
HOOFED.tapir = { rough: 0.5, pattern: 0, dark: [0.72, 0.66, 0.55], gait: { stagger: [0.08, -0.12], bow: 0.13, spine: 0.6, bounce: 0.8, tail: { up: 0, sway: 0.1, droop: 0 } }, build: tapir };
HOOFED.tapirYoung = { ...HOOFED.tapir, pattern: 14, dark: [0.46, 0.36, 0.25] };
