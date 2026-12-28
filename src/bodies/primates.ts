import { Body, M, add, cross, mixV, norm, sub, type RGB, type Sec, type V3 } from './sdf';
import { headSpace, sight } from './beast';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Value at v of a line through points [v, w], falling in v. */
const line = (l: [number, number][], v: number) => { if (v >= l[0][0]) return l[0][1]; for (let i = 1; i < l.length; i++) if (v >= l[i][0]) return lerp(l[i][1], l[i - 1][1], (v - l[i][0]) / (l[i - 1][0] - l[i][0])); return l[l.length - 1][1]; };
const HEAD = /^(head|jaw|eye|lid|ear)/, HAND = /^(toe|pto|fin)/;

// ------------------------------------------------------------------ parts
/** One finger or toe: a round tube through its joints with a soft tip and a nail. bones run from root to tip; up = back of the finger. */
function digit(b: Body, bones: string[], pts: V3[], rad: number[], up: V3, col: RGB, nail: RGB, ds = 0.3) {
  const N = 16, K = 12, s0 = b.ex.length, n = pts.length - 1, ids = bones.map((q) => b.id(q)), cr = (f: (i: number) => number, t: number) => { const i = Math.min(n - 1, Math.floor(t)), u = t - i, a = f(Math.max(0, i - 1)), c = f(i), d = f(i + 1), e = f(Math.min(n, i + 2)); return c + 0.5 * u * (d - a + u * (2 * a - 5 * c + 4 * d - e + u * (3 * (c - d) + e - a))); }, at = (t: number): V3 => [0, 1, 2].map((k) => cr((i) => pts[i][k], t)) as V3;
  let end: { c: V3; d: V3; s: V3; u: V3; r: number } | null = null; const bid = (t: number) => ids[Math.min(ids.length - 1, Math.floor(t * ids.length))];
  for (let k = 0; k <= N + 3; k++) {
    const t = Math.min(1, k / N) * n, cap = Math.max(0, k - N) / 3, d = norm(sub(at(Math.min(n, t + 0.05)), at(Math.max(0, t - 0.05)))), s = norm(cross(d, up)), u = cross(s, d), r0 = cr((i) => rad[i], t), r = r0 * Math.sqrt(Math.max(0, 1 - cap * cap)) + 1e-5, c = add(at(t), d, r0 * cap * 0.9); if (k === N) end = { c, d, s, u, r: r0 };
    for (let i = 0; i <= K; i++) { const a = (i / K) * 6.28318, dir = add([s[0] * Math.cos(a), s[1] * Math.cos(a), s[2] * Math.cos(a)], u, Math.sin(a) * 0.92), nn = norm(add(dir, d, cap * 1.6)), back = Math.sin(a) * 0.5 + 0.5; b.vert(add(c, dir, r), nn, mix(col, [col[0] * 1.25 + 0.01, col[1] * 1.15 + 0.006, col[2] * 1.15 + 0.006], 1 - back), M.skin, bid(k / (N + 3)), 0, lerp(0.45, 1, back) * lerp(0.7, 1, Math.min(1, k / 5)), norm(cross(d, dir)), [0.35, -1.9, 0, ds]); }
  }
  for (let k = 0; k < N + 3; k++) for (let i = 0; i < K; i++) { const a = s0 + k * (K + 1) + i, c = a + K + 1; b.exI.push(a, c, a + 1, a + 1, c, c + 1); }
  // the nail: a small curved plate on the last joint
  const e = end!, s1 = b.ex.length, bone = ids[ids.length - 1]; for (let k = 0; k <= 5; k++) for (let i = 0; i <= 6; i++) { const v = k / 5, a = (i / 6 - 0.5) * 2.1 * (1 - 0.25 * Math.pow(Math.abs(v - 0.5) * 2, 3)), nn = norm(add([e.s[0] * Math.sin(a), e.s[1] * Math.sin(a), e.s[2] * Math.sin(a)], e.u, Math.cos(a))), l = lerp(-0.75, 0.95, v); b.vert(add(add(e.c, e.d, l * e.r), nn, e.r * (1.03 + 0.03 * v) * (v < 0.3 || Math.abs(l) < 0.6 ? 1 : Math.sqrt(Math.max(0.2, 1 - Math.pow((l - 0.5) * 1.3, 2))))), nn, mix(nail, [nail[0] * 1.5, nail[1] * 1.45, nail[2] * 1.4], smooth(0.75, 1, v)), M.horn, bone, 0, 1, e.d); }
  for (let k = 0; k < 5; k++) for (let i = 0; i < 6; i++) { const a = s1 + k * 7 + i; b.exI.push(a, a + 1, a + 7, a + 1, a + 8, a + 7); }
}
/** Outer ear as a real shell: rolled rim, groove, inner fold, deep bowl, flap in front, lobe. c = root at the skull, back = where the free edge points, out = side it faces. peak = pointed tip. */
function pinna(b: Body, bone: string, c: V3, up: V3, back: V3, h: number, w: number, col: RGB, inn: RGB, o: { peak?: number; lobe?: number; ds?: number; fur?: number; flare?: number } = {}) {
  const id = b.id(bone), u = norm(up), bk = norm(sub(back, [u[0] * (back[0] * u[0] + back[1] * u[1] + back[2] * u[2]), u[1] * (back[0] * u[0] + back[1] * u[1] + back[2] * u[2]), u[2] * (back[0] * u[0] + back[1] * u[1] + back[2] * u[2])])), sg = c[0] < 0 ? -1 : 1; let f = cross(u, bk); if (f[0] * sg < 0) f = [-f[0], -f[1], -f[2]];
  const A = 40, R = 14, P: V3[][] = [[], []], hg = (x: number, m: number, s: number) => Math.exp(-((x - m) ** 2) / (2 * s * s));
  // th 0 = up, runs over the free edge down to the lobe and back along the skull
  for (let side = 0; side < 2; side++) for (let k = 0; k <= R; k++) for (let i = 0; i <= A; i++) { const th = (i / A) * 6.28318, q = k / R, ct = Math.cos(th), st = Math.sin(th), free = smooth(-0.35, 0.5, st), rx = st > 0 ? w * (0.94 + 0.06 * Math.cos(2 * th)) * (1 - 0.22 * smooth(0.1, -1, ct)) : w * 0.3, ry = h * 0.5 * (1 + (o.peak ?? 0) * Math.pow(Math.max(0, Math.cos(th - 0.55)), 7)) * (ct < 0 ? 1 + 0.1 * (o.lobe ?? 0) : 1), y = ct * ry * q, z = st * rx * q;
    const helix = hg(q, 0.93, 0.055) * free * lerp(0.35, 1, smooth(-0.95, -0.4, ct)), groove = -hg(q, 0.79, 0.07) * free * smooth(-0.8, -0.2, ct), fold = hg(q, 0.62, 0.085) * free * smooth(-0.9, 0.1, ct + 0.4), bowl = -smooth(0.56, 0.2, Math.hypot(q * ct + 0.12, q * st * 1.1 - 0.1)), flap = hg(q * ct, -0.1, 0.13) * hg(q * st, -0.62, 0.22);
    const lift = (o.flare ?? 0.42) * w * q * Math.max(0, st), hgt = w * (0.17 * helix + 0.1 * groove + 0.13 * fold + 0.34 * bowl + 0.22 * flap); let p = add(add(c, u, y), bk, z + w * 0.12); p = add(p, f, lift + (side ? Math.min(hgt * 0.75, 0.05 * w) - w * 0.09 * Math.sqrt(Math.max(0, 1 - q * q)) - w * 0.02 : hgt)); P[side].push(p); }
  for (let side = 0; side < 2; side++) { const s0 = b.ex.length, at = (k: number, i: number) => P[side][Math.max(0, Math.min(R, k)) * (A + 1) + ((i + A) % A)];
    for (let k = 0; k <= R; k++) for (let i = 0; i <= A; i++) { const q = k / R, th = (i / A) * 6.28318; let n = k === 0 ? f : norm(cross(sub(at(k + 1, i), at(k - 1, i)), sub(at(k, i + 1), at(k, i - 1)))); if ((n[0] * f[0] + n[1] * f[1] + n[2] * f[2]) * (side ? -1 : 1) < 0) n = [-n[0], -n[1], -n[2]]; const deep = side ? 0 : smooth(0.5, 0.15, Math.hypot(q * Math.cos(th) + 0.12, q * Math.sin(th) - 0.1)), ho = side ? 0 : smooth(0.22, 0.05, Math.hypot(q * Math.cos(th) + 0.16, q * Math.sin(th) + 0.02)); let c0 = mix(side ? col : mix(inn, col, smooth(0.6, 0.9, q)), [0.012, 0.008, 0.007], 0.55 * deep + 0.4 * ho); if (!side) c0 = mix(c0, [c0[0] * 0.5, c0[1] * 0.45, c0[2] * 0.45], hg(q, 0.79, 0.06) * 0.7); b.vert(at(k, i), n, c0, M.skin, id, (side ? 1 : q > 0.86 ? 0.7 : 0) * (o.fur ?? 0) * smooth(1, 0.75, side ? q : 0), side ? 0.9 : lerp(1, 0.22, deep) * (1 - 0.35 * hg(q, 0.79, 0.06)), norm(sub(at(k, i + 1), at(k, i - 1))), [0.3, -1.5, 0, o.ds ?? 0.3]); }
    for (let k = 0; k < R; k++) for (let i = 0; i < A; i++) { const a = s0 + k * (A + 1) + i; b.exI.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1); } }
}

// ------------------------------------------------------------------ the body
/** Horizontal cut through head or face: height v, front z, back z, half width, squareness. */
type Cut = [number, number, number, number, number?];
/** Cuts of a rounded top from the last one, base, up to v = top at z = zt; p 2 = round, lower = pointed. */
const dome = (base: Cut, top: number, zt: number, p: number): Cut[] => [0.3, 0.52, 0.7, 0.83, 0.92, 0.975, 0.996].map((t) => { const s = Math.pow(1 - Math.pow(t, p), 1 / p); return [lerp(base[0], top, t), lerp(zt, base[1], s), lerp(zt, base[2], s), base[3] * s, lerp(base[4] ?? 2.2, 2, t)]; });
/** An ape or monkey on all fours. Lengths in S (height of the shoulder joint), head in L (chin to crown). */
interface Ape {
  /** Length of the trunk against the adult: young bodies are short. */ stub?: number; S: number; L: number; voxel: number; k: number;
  /** [bone, z, top, bottom, half width, squareness]: tail root to throat. */ trunk: [string, number, number, number, number, number?][]; tilt: number;
  hips: [number, number]; chest: [number, number]; /** y, z, radius of neck1, neck2 and head joint. */ neck: [number, number, number][];
  /** x, y, z of shoulder, elbow, wrist, knuckles; hip, knee, ankle, ball of the foot. */ arm: V3[]; leg: V3[];
  /** Radii: deltoid, upper arm, elbow, forearm, wrist. */ ra: number[]; /** Buttock, thigh, knee, calf, ankle. */ rl: number[];
  tail?: { n: number; y: number; z: number; len: number; r0: number; r1: number; dir: V3 };
  hand: Hand; foot: Hand; skin: RGB; nail: RGB; ds: number;
}
interface Hand { /** Whole length and half width of the palm. */ L: number; w: number; r: number; /** Finger length and thumb length as a share of L. */ fing: number; thumb: number; knuckle?: boolean; /** Fingers arched like a hook, 0..1. */ hook?: number }
const tilt = (a: V3, b: V3): V3 => { const d = sub(a, b), s = d[1] < 0 ? -1 : 1; return [Math.atan2(d[2] * s, d[1] * s), 0, Math.atan2(-d[0] * s, Math.hypot(d[1], d[2]))]; };
const far = (a: V3, b: V3) => Math.hypot(...sub(a, b));

function frame(b: Body, q: Ape) {
  if (q.stub) { const s = q.stub, z = (v: V3): V3 => [v[0], v[1], v[2] * s]; q = { ...q, stub: 0, trunk: q.trunk.map(([n, u, ...r]) => [n, u * s, ...r]), hips: [q.hips[0], q.hips[1] * s], chest: [q.chest[0], q.chest[1] * s], neck: q.neck.map(([y, u, r]) => [y, u * s, r]), arm: q.arm.map(z), leg: q.leg.map((v) => [v[0], v[1], v[2] + q.leg[0][2] * (s - 1)]), tail: q.tail && { ...q.tail, z: q.tail.z * s } }; }
  const S = q.S, k = q.k * S, Y = (v: V3, s = 1): V3 => [v[0] * S * s, v[1] * S, v[2] * S]; b.voxel = q.voxel; const h: V3 = [0, q.hips[0] * S, q.hips[1] * S], c: V3 = [0, q.chest[0] * S, q.chest[1] * S], [n1, n2, hd] = q.neck.map((e): V3 => [0, e[0] * S, e[1] * S]), nr = q.neck.map((e) => e[2] * S);
  b.j('hips', null, h); b.j('spine', 'hips', mixV(h, c, 0.36)); b.j('chest', 'spine', mixV(h, c, 0.72)); b.j('neck1', 'chest', n1); b.j('neck2', 'neck1', n2); b.j('head', 'neck2', hd);
  b.loft(q.tilt, q.trunk.map(([bone, z, t, bt, w, n]): Sec => ({ bone, p: [((t + bt) / 2) * S, z * S], w: w * S, t: ((t - bt) / 2) * S, b: ((t - bt) / 2) * S, n })), 0.06 * S, 0.06 * S, { k });
  b.cone('neck1', add(n1, sub(n1, n2), 0.5), n2, nr[0], nr[1], { k: k * 1.3 }); b.cone('neck2', n2, hd, nr[1], nr[2], { k });
  if (q.tail) { const T = q.tail; let t: V3 = [0, T.y * S, T.z * S], pr = 'hips'; const d = norm(T.dir), r = (i: number) => lerp(T.r0, T.r1, Math.pow(i / T.n, 0.8)) * S; for (let i = 1; i <= T.n; i++) { b.j('tail' + i, pr, t); pr = 'tail' + i; const nx = add(t, d, (T.len * S) / T.n); b.cone(pr, t, nx, r(i - 1), r(i), { k: i === 1 ? k : 0.008 * S }); t = nx; } }
  b.both((s, N) => {
    const [hu, el, wr, to] = q.arm.map((v) => Y(v, s)), [rd, ru, re, rf, rw] = q.ra.map((r) => r * S), la = far(hu, el), lf = far(el, wr), sc = add(hu, [-hu[0] * 0.5, 0.07 * S, -0.05 * S]), o = (v: number) => ({ k: k * v });
    b.j('scap' + N, 'chest', sc); b.j('hum' + N, 'scap' + N, hu); b.j('rad' + N, 'hum' + N, el); b.j('car' + N, 'rad' + N, wr); b.j('toe' + N, 'car' + N, to);
    // shoulder blade, deltoid, chest muscle, triceps, biceps, elbow, forearm in two bellies
    b.ell('scap' + N, add(mixV(sc, hu, 0.4), [0, -0.03 * S, -rd * 0.45]), [rd * 0.95, rd * 1.15, rd * 1.5], [0.35, 0, s * 0.35], o(1.5)); b.ell('hum' + N, add(hu, [s * rd * 0.12, -rd * 0.28, 0]), [rd * 0.88, rd * 1.4, rd * 1.08], tilt(hu, el), o(0.9)); b.ell('chest', add(hu, [-hu[0] * 0.42, -rd * 0.62, rd * 0.35]), [rd * 1.05, rd * 0.95, rd * 0.8], [0.3, 0, s * -0.5], o(0.9));
    b.cone('hum' + N, hu, el, ru * 0.9, re, o(0.6)); b.ell('hum' + N, add(mixV(hu, el, 0.52), [s * ru * 0.08, 0, -ru * 0.38]), [ru * 0.86, la * 0.4, ru * 0.84], tilt(hu, el), o(0.6)); b.ell('hum' + N, add(mixV(hu, el, 0.55), [0, 0, ru * 0.34]), [ru * 0.74, la * 0.34, ru * 0.68], tilt(hu, el), o(0.6));
    b.cone('rad' + N, el, wr, re * 0.95, rw, o(0.5)); b.ell('rad' + N, add(mixV(el, wr, 0.27), [s * rf * 0.2, 0, rf * 0.12]), [rf * 0.86, lf * 0.36, rf], tilt(el, wr), o(0.5)); b.ell('rad' + N, add(mixV(el, wr, 0.33), [-s * rf * 0.22, 0, -rf * 0.18]), [rf * 0.72, lf * 0.34, rf * 0.76], tilt(el, wr), o(0.5)); b.ell('rad' + N, add(el, [0, re * 0.1, -re * 0.55]), [re * 0.55, re * 0.75, re * 0.6], [0, 0, 0], o(0.4));
    hand(b, q, 'car' + N, 'toe' + N, 'fin' + N, wr, to, s, q.hand, rw);
    const [fe, kn, an, ba] = q.leg.map((v) => Y(v, s)), [rb, rt, rk, rc, ra] = q.rl.map((r) => r * S), lt = far(fe, kn), ls = far(kn, an);
    b.j('fem' + N, 'hips', fe); b.j('tib' + N, 'fem' + N, kn); b.j('tar' + N, 'tib' + N, an); b.j('pto' + N, 'tar' + N, ba);
    // buttock, thigh front and back, knee cap, calf, heel tendon
    b.ell('fem' + N, add(fe, [0, -rb * 0.1, -rb * 0.3]), [rb * 0.82, rb * 1.1, rb], [0.3, 0, 0], o(1.1)); b.cone('fem' + N, fe, kn, rt, rk, o(0.8)); b.ell('fem' + N, add(mixV(fe, kn, 0.48), [s * rt * 0.12, 0, rt * 0.22]), [rt * 0.86, lt * 0.46, rt * 0.86], tilt(fe, kn), o(0.8)); b.ell('fem' + N, add(mixV(fe, kn, 0.5), [0, 0, -rt * 0.5]), [rt * 0.72, lt * 0.44, rt * 0.7], tilt(fe, kn), o(0.8)); b.ell('fem' + N, add(kn, [0, 0, rk * 0.25]), [rk * 0.78, rk * 0.95, rk * 0.8], [0, 0, 0], o(0.4));
    b.cone('tib' + N, kn, an, rk * 0.9, ra, o(0.5)); b.ell('tib' + N, add(mixV(kn, an, 0.34), [0, 0, -rc * 0.35]), [rc * 0.86, ls * 0.34, rc * 0.92], tilt(kn, an), o(0.5));
    foot(b, q, N, an, ba, s, q.foot, ra);
  });
  b.meta.size = S / 0.62; b.meta.sh = S * 1.1;
}
/** Palm with four fingers and a thumb. On the knuckles the fingers fold back under the palm. */
function hand(b: Body, q: Ape, wb: string, pb: string, fb: string, wr: V3, to: V3, s: number, o: Hand, rw: number) {
  const S = q.S, L = o.L * S, w = o.w * S, r = o.r * S, hk = o.hook ?? 0, skin = { mat: M.skin, k: 0.35 * r }, y0 = to[1]; b.j(fb, pb, [to[0], y0, to[2] + (o.knuckle ? 0 : L * 0.16)]);
  if (o.knuckle) {
    const mc = (u: number): V3 => [to[0] + u * w * 0.76, y0 + r * 1.25 - Math.abs(u + 0.25 * s) * r * 0.35, to[2] + r * 0.2]; b.cone(wb, wr, add(to, [0, r * 1.6, -r * 0.3]), rw * 0.98, rw * 0.92, { k: rw * 0.4, flat: 1.12 }); b.ell(pb, add(to, [0, r * 1.7, -r * 0.55]), [w * 0.92, r * 2.6, r * 1.15], [0.08, 0, 0], skin);
    for (let i = 0; i < 4; i++) { const u = (i - 1.5) / 1.5, m = mc(u), rr = r * (1 - 0.1 * Math.abs(u)); b.ell(pb, m, [rr * 0.95, rr * 0.9, rr * 0.95], [0, 0, 0], skin); digit(b, [pb, pb, fb], [add(m, [0, rr * 0.2, -rr * 0.2]), add(m, [u * r * 0.08, -rr * 1.2, rr * 0.85]), [m[0] + u * r * 0.12, rr * 0.98, m[2] + rr * 1.15], [m[0] + u * r * 0.1, rr * 0.9, m[2] - rr * 0.6], [m[0], rr * 1.7, m[2] - rr * 1.75], [m[0], rr * 2.6, m[2] - rr * 1.6]], [rr * 0.92, rr * 0.98, rr * 1.06, rr * 0.94, rr * 0.84, rr * 0.66], [0, 0.25, 1], q.skin, q.nail, q.ds); }
    const t0: V3 = add(wr, [-s * w * 0.62, -L * 0.16, r * 0.6]); digit(b, [wb, pb], [t0, add(t0, [-s * r * 0.8, -L * 0.14, r * 0.7]), add(t0, [-s * r * 0.95, -L * 0.27, r * 1.05])], [r * 0.86, r * 0.76, r * 0.55], [-s, 0, 0.5], q.skin, q.nail, q.ds); return;
  }
  b.cone(wb, wr, add(to, [0, 0, -L * 0.06]), rw * 0.95, rw * 0.72, { k: rw * 0.6, flat: 1.15 }); b.ell(pb, add(to, [0, -y0 * 0.12, -L * 0.02]), [w, y0 * 0.78, L * 0.24], [0.12, 0, 0], { ...skin, k: rw * 0.5 });
  for (let i = 0; i < 4; i++) { const u = ((i - 1.5) / 1.5) * s, l = L * o.fing * [0.88, 1, 0.98, 0.8][i], a: V3 = [to[0] + u * w * 0.72, y0 * 0.92, to[2] + L * (0.14 - 0.03 * Math.abs(u))], dx = u * l * 0.2; b.ell(pb, a, [r * 1.05, r * 1.05, r * 1.5], [0.1, 0, 0], { ...skin, k: r * 0.6 }); digit(b, [pb, fb, fb, fb], [add(a, [0, 0, -r * 0.8]), add(a, [dx * 0.2, r * (0.18 + hk * 0.7), l * 0.12]), add(a, [dx * 0.55, r * (0.55 + hk * 1.8), l * 0.42]), [a[0] + dx * 0.82, r * (1.25 + hk * 1.7), a[2] + l * (0.75 - hk * 0.02)], [a[0] + dx, r * 0.72, a[2] + l * (1 - hk * 0.22)]], [r * 0.95, r, r * 1.04, r * 0.88, r * 0.7], [0, 1, 0.2], q.skin, q.nail, q.ds); }
  if (o.thumb) { const l = L * o.thumb, a: V3 = add(to, [-s * w * 0.7, -y0 * 0.2, -L * 0.12]); digit(b, [pb, pb], [a, add(a, [-s * l * 0.42, -y0 * 0.15, l * 0.4]), [a[0] - s * l * 0.62, r * 0.8, a[2] + l * 0.95]], [r * 1.1, r * 0.98, r * 0.7], [-s * 0.3, 1, 0], q.skin, q.nail, q.ds); }
}
/** Flat grasping foot: heel, sole, four toes and a big toe that stands off like a thumb. */
function foot(b: Body, q: Ape, N: string, an: V3, ba: V3, s: number, o: Hand, ra: number) {
  const S = q.S, L = o.L * S, w = o.w * S, r = o.r * S, fb = 'finF' + N, pb = 'pto' + N, tb = 'tar' + N, y0 = ba[1], sk = { mat: M.skin, k: 0.5 * r }; b.j(fb, pb, [ba[0], y0 * 0.9, ba[2] + L * 0.1]);
  b.cone(tb, an, add(ba, [0, y0 * 0.05, -L * 0.05]), ra * 0.95, y0 * 0.85, { k: ra * 0.7, flat: 1.15 }); b.ell(tb, [an[0], L * 0.105, an[2] - L * 0.1], [w * 0.74, L * 0.115, L * 0.16], [-0.15, 0, 0], { ...sk, k: ra * 0.8 }); b.cone(tb, [an[0], L * 0.075, an[2] - L * 0.02], [ba[0], y0 * 0.75, ba[2]], L * 0.072, y0 * 0.72, { ...sk, flat: 1.35, k: ra * 0.6 }); b.ell(pb, [ba[0], y0 * 0.78, ba[2]], [w, y0 * 0.78, L * 0.15], [0.1, 0, 0], sk);
  for (let i = 0; i < 4; i++) { const u = ((i - 1.5) / 1.5) * s, l = L * o.fing * [0.95, 1, 0.94, 0.8][i], a: V3 = [ba[0] + u * w * 0.72, y0 * 0.82, ba[2] + L * (0.11 - 0.035 * (i / 3))], dx = u * l * 0.16; b.ell(pb, a, [r * 1.02, r * 1.0, r * 1.5], [0.1, 0, 0], sk); digit(b, [pb, fb, fb, fb], [add(a, [0, 0, -r * 0.8]), add(a, [dx * 0.2, r * 0.1, l * 0.14]), add(a, [dx * 0.6, r * 0.4, l * 0.5]), [a[0] + dx * 0.85, r * 1.15, a[2] + l * 0.8], [a[0] + dx, r * 0.72, a[2] + l]], [r * 0.95, r, r * 1.04, r * 0.88, r * 0.72], [0, 1, 0.2], q.skin, q.nail, q.ds); }
  const l = L * o.thumb, a: V3 = [ba[0] - s * w * 0.75, y0 * 0.72, ba[2] - L * 0.2]; b.ell(tb, a, [r * 1.35, r * 1.2, L * 0.13], [0, -s * 0.5, 0], { ...sk, k: r }); digit(b, [tb, pb, pb], [a, add(a, [-s * l * 0.32, 0, l * 0.36]), [a[0] - s * l * 0.5, r * 1.25, a[2] + l * 0.72], [a[0] - s * l * 0.5, r * 0.9, a[2] + l]], [r * 1.3, r * 1.32, r * 1.2, r * 0.95], [0, 1, 0.2], q.skin, q.nail, q.ds);
}

// ------------------------------------------------------------------ the head
interface Face {
  o: V3; L: number; pitch: number; skull: Cut[]; /** Rounding below and above. */ caps: [number, number]; /** Upper jaw with the bridge of the nose, down to the lip line. */ muz: Cut[]; jaw: Cut[]; /** Height of the lip line in the middle, rise at the corner, half width. */ lip: [number, number, number];
  eye: { at: [number, number]; r: number; open: [number, number]; wide: number; iris: RGB; irisR: number; lid: RGB; tilt: number; rim: RGB; deep: number; dir?: number };
  /** Half width of the bare face by height, top first; bare only in front of z0. */ bare: [number, number][]; z0: number; /** How far the hairline arches over the eyes. */ arch?: number; /** Flat cheek pads of an old male: middle and half size of the disc. */ pad?: { at: V3; r: V3; yaw: number };
}
/** Tools to shape a face on what is already there. */
function sculpt(b: Body, f: Face) {
  const h = headSpace(f.o, f.L, f.pitch), { H, R, T, D } = h, L = f.L, e = 0.002 * Math.min(1, L * 4), fw = D(0, 0, -1), nrm = (p: V3): V3 => norm([b.dist([p[0] + e, p[1], p[2]]) - b.dist([p[0] - e, p[1], p[2]]), b.dist([p[0], p[1] + e, p[2]]) - b.dist([p[0], p[1] - e, p[2]]), b.dist([p[0], p[1], p[2] + e]) - b.dist([p[0], p[1], p[2] - e])]);
  /** Point of the face seen from the front. */ const on = (x: number, v: number) => b.hit(H(x, v, 1.3), fw, 2 * L);
  const run = (pts: [number, number][], w: number, d: number, cut: boolean, bone: string, soft: number) => b.both((s) => { const q = pts.map(([x, v]) => { const p = on(x * s, v), n = nrm(p); return add(p, n, (cut ? w - d : d - w) * L); }); for (let i = 0; i < q.length - 1; i++) { const t = (j: number) => Math.sin(Math.PI * (0.12 + (0.76 * j) / (q.length - 1))), m = Math.min(1, 0.35 + t(i)), m1 = Math.min(1, 0.35 + t(i + 1)); b.cone(bone, q[i], q[i + 1], w * L * m, w * L * m1, { cut, k: soft * L }); } });
  return { ...h, on, nrm, fold: (pts: [number, number][], w: number, d: number, bone = 'head', soft = 0.012) => run(pts, w, d, true, bone, soft), ridge: (pts: [number, number][], w: number, d: number, bone = 'head', soft = 0.03) => run(pts, w, d, false, bone, soft),
    ell: (x: number, v: number, z: number, r: V3, rot: V3 = [0, 0, 0], k = 0.05, cut = false, bone = 'head') => b.both((s) => b.ell(bone, H(x * s, v, z), R(...r), T(rot[0], rot[1] * s, rot[2] * s), { k: k * L, cut })), mid: (v: number, z: number, r: V3, rx = 0, k = 0.05, cut = false, bone = 'head') => b.ell(bone, H(0, v, z), R(...r), T(rx), { k: k * L, cut }) };
}
type Sculpt = ReturnType<typeof sculpt>;
/** Skull, upper jaw, lower jaw as stacked cuts; shape adds what makes the species, then the eyes are set in. */
function face(b: Body, f: Face, shape: (s: Sculpt) => void, after: (s: Sculpt) => void) {
  const L = f.L, s = sculpt(b, f), { H, D } = s, up = Math.PI / 2 - f.pitch, sec = (bone: string) => ([v, fr, bk, w, n]: Cut): Sec => { const p = H(0, v, (fr + bk) / 2); return { bone, p: [p[1], p[2]], w: w * L, t: ((fr - bk) / 2) * L, b: ((fr - bk) / 2) * L, n: n ?? 2.2 }; }, asc = (c: Cut[]) => [...c].sort((a, q) => a[0] - q[0]);
  b.loft(up, asc(f.skull).map(sec('head')), f.caps[0] * L, f.caps[1] * L, { k: 0.12 * L }); b.loft(up, asc(f.muz).map(sec('head')), 0.02 * L, 0.05 * L, { k: 0.07 * L });
  const J = asc(f.jaw), jf = J[J.length - 1]; b.j('jaw', 'head', H(0, f.lip[0] + 0.14, 0.08)); b.j('mouth', 'head', H(0, f.lip[0], jf[1] + 0.02));
  b.loft(up, J.map(sec('jaw')), 0.035 * L, 0.02 * L, { k: 0.014 * L });
  shape(s); const e = f.eye; sight(b, H(e.at[0], e.at[1], 0.5), D(e.dir ?? 0.27, 0, 1), e.r * L, { slit: -1.2, iris: e.iris, irisR: e.irisR, lid: e.lid, open: e.open, wide: e.wide, tilt: e.tilt, rim: e.rim, deep: e.deep, socket: 0.98, round: 1.35 }); lidFolds(b, f); after(s); return s;
}
/** Folds of real skin round the eye: only the edge of the moving lid shows, so the ball sits in the face and not on it. */
function lidFolds(b: Body, f: Face, up = 0.24, low = 0.2) {
  const e = f.eye, [ou, ol] = e.open, w = e.wide; for (const q of b.eyes.slice()) { const d = q.dir, sg = q.pos[0] < 0 ? -1 : 1, x0 = norm(cross([0, 1, 0], d)), y0 = cross(d, x0), c = Math.cos(e.tilt * sg), s = Math.sin(e.tilt * sg), x = add([x0[0] * c, x0[1] * c, x0[2] * c], y0, s), y = cross(d, x), r = q.r, N = 9;
    for (const [sign, op, t] of [[1, ou, up], [-1, ol, low]] as const) { const P = Array.from({ length: N + 1 }, (_, i): V3 => { const a = lerp(-w * 1.22, w * 1.22, i / N), m = Math.abs(a) < w ? Math.pow(Math.max(0, Math.cos((a / w) * 1.5708)), 0.75) : 0, el = (op * m + t * 1.12 + 0.1) * sign, k = r * 0.93; return add(add(add(q.pos, x, Math.sin(a) * k), d, Math.cos(a) * Math.cos(el) * k), y, Math.cos(a) * Math.sin(el) * k); }); for (let i = 0; i < N; i++) b.cone('head', P[i], P[i + 1], r * t * 0.92, r * t * 0.92, { k: r * 0.3 }); } }
}
/** 1 on the bare face, 0 in the hair. */
const bareAt = (f: Face, x: number, v: number, z: number) => { const e = 0.06, w = line(f.bare, v), top = f.bare[0][0] + (f.arch ?? 0) * (smooth(0.0, 0.09, x) * smooth(0.25, 0.15, x) - 0.5); const m = smooth(w + e, w - e, x) * smooth(f.z0 - 0.08, f.z0 + 0.08, z) * smooth(top + e * 0.8, top - e * 0.8, v), d = f.pad; return d ? Math.max(m, smooth(1.12, 0.98, Math.hypot((x - d.at[0]) / d.r[0], (v - d.at[1]) / d.r[1])) * smooth(-0.02, 0.02, z - d.at[2] + Math.tan(d.yaw) * (x - d.at[0]))) : m; };
/** Hair of the head runs away from the face in all directions; on bare skin the same field steers the wrinkles: rings round the eyes, upright lines on the lips. */
function lay(f: Face, h: Sculpt, p: V3, fringe = 0): V3 {
  const [x, v, z] = h.rel(p), sg = p[0] < 0 ? -1 : 1, [ex, ev] = f.eye.at, bare = bareAt(f, x, v, z), dx = x - ex, dv = v - ev, de = Math.hypot(dx, dv), out = norm([x * 1.1, v + 0.1, (z - 0.55) * 0.8 - 0.25]);
  if (bare < 0.5 && fringe && v > 0.06) { const k = fringe * smooth(0.06, 0.13, v - 0.35 * smooth(0.16, 0.3, x)) * smooth(-0.5, -0.12, z); return h.D(lerp(out[0] + 0.05, x * 2.6, k) * sg, lerp(out[1], -0.6, k), lerp(out[2], 0.7, k)); }
  if (bare < 0.5) return h.D((out[0] + 0.05) * sg, out[1] - 0.25 * smooth(0.1, -0.2, v) - 1.1 * smooth(-0.17, -0.28, v), out[2]);
  const ring: V3 = [-dv / (de + 1e-4), dx / (de + 1e-4), 0], lip = smooth(f.lip[0] + 0.14, f.lip[0] + 0.04, v), w = smooth(3.6 * f.eye.r, 2 * f.eye.r, de), g: V3 = [lerp(lerp(0.8, 0.1, lip), ring[0], w), lerp(lerp(0.45, 1, lip), ring[1], w), -0.1]; return h.D(g[0] * sg, g[1], g[2]);
}

// ------------------------------------------------------------------ species
export const PRIMATES: Record<string, Def> = {};
/** Soft blotches, 0..1; f = their size in metres. */
const blot = (p: V3, f: number) => { const x = p[0] / f, y = p[1] / f, z = p[2] / f; return sat(0.5 + 0.22 * Math.sin(x * 5.1 + 1.7 * Math.sin(y * 3.7 + z * 2.1)) + 0.2 * Math.sin(y * 6.3 + 2.1 * Math.sin(z * 4.1 - x * 2.9)) + 0.18 * Math.sin(z * 7.7 + 1.9 * Math.sin(x * 5.3 + y * 1.7))); };
/** Locks of one shade: long along the hair of back and flank, narrow across; w = their width in metres. */
const streak = (p: V3, w: number) => { const a = (p[1] * 0.83 - p[2] * 0.55) / w, l = (p[2] * 0.83 + p[1] * 0.55) / (w * 7), k = p[0] / (w * 1.6), i = Math.floor(l + 0.5 * Math.sin(a * 1.3 + k * 2)); return sat(0.5 + 0.34 * Math.sin(a * 3.1 + i * 2.4 + 1.7 * Math.sin(k * 2.3 + i)) + 0.3 * Math.sin(k * 3.7 + i * 1.9 + 1.3 * Math.sin(a * 1.9))); };
/** Random value per hair: salt and pepper. */
const grain = (p: V3) => { const q = Math.sin(p[0] * 9127.1 + p[1] * 7311.7 + p[2] * 5174.7) * 43758.5453; return q - Math.floor(q); };
/** Distance to the nearest eye in eyeballs. */
const eyeD = (b: Body, p: V3) => Math.min(9, ...b.eyes.map((e) => Math.hypot(p[0] - e.pos[0], p[1] - e.pos[1], p[2] - e.pos[2]) / e.r));

/** Coat, bare skin and hair lay shared by all primates. Colours as in a photo. */
interface Cover {
  S: number; F: Face; s: Sculpt; ds: number; /** Hair colour; for the head with head coordinates; g = random value of this hair, 0.5 for the skin below. */ coat: (p: V3, n: V3, bone: string, g: number) => RGB; crown: (x: number, v: number, z: number, p: V3, g: number) => RGB; /** Skin of the bare face. */ face: (x: number, v: number, z: number, p: V3) => RGB; hand: RGB;
  /** Hair length on body and head, in furLen. */ len: (p: V3, n: V3, bone: string) => number; headLen: (x: number, v: number, z: number) => number; /** Share of bare skin on the chest. */ chest?: (p: V3, n: V3, bone: string) => number; gloss?: (x: number, v: number, z: number) => number; crease: number; /** Pores, whisker bumps and mottled colour, 0..1. */ rugged?: (x: number, v: number, z: number) => number; fringe?: number; /** Loose upright hairs on the head of a young one: how many, length in head units. */ wisps?: [number, number]; lipCol: RGB; under: RGB; /** Length and width of stray hairs. */ stray: [number, number];
}
function cover(b: Body, c: Cover) {
  strays(b, c, 600, c.stray[0], c.stray[1]);
  if (c.wisps) { const r = rng(57), L = c.F.L; for (let i = 0; i < c.wisps[0]; i++) { const a = (r() - 0.5) * 2.9, d: V3 = [Math.sin(a), Math.cos(a), 0], p = b.hit(add(c.s.H(0, 0.1, 0.28 - 0.62 * r()), d, L), [-d[0], -d[1], 0], L); if (bareAt(c.F, ...c.s.rel(p)) < 0.3) b.strand('head', p, [d[0] + (r() - 0.5) * 1.1, d[1], (r() - 0.6) * 1.2], c.wisps[1] * L * (0.35 + r()), c.stray[1] * 0.6, c.crown(...c.s.rel(p), p, r()), 0.85, (r() - 0.5) * 1.2); } }
  const { F, s } = c, bare = (p: V3) => { const [x, v, z] = s.rel(p); return bareAt(F, x, v, z); }, chest = c.chest ?? (() => 0); b.surf = (p, n, bone) => (HEAD.test(bone) || HAND.test(bone) || chest(p, n, bone) > 0.5 ? M.skin : null);
  /* the colour of the crown runs on over the nape */ const hairAt = (p: V3, n: V3, bone: string, g: number) => { const head = HEAD.test(bone); if (!head && !/^neck/.test(bone)) return c.coat(p, n, bone, g); const [x, v, z] = s.rel(p), k = head ? 1 : smooth(-0.1, 0.15, v) * smooth(-0.75, -0.45, z); return k > 0.99 ? c.crown(x, v, z, p, g) : mix(c.coat(p, n, bone, g), c.crown(x, v, z, p, g), k); }; b.tint = (p, n, bone) => hairAt(p, n, bone, grain(p));
  b.paint = (p, n, bone) => {
    if (HAND.test(bone)) return c.hand; if (!HEAD.test(bone)) return mix(hairAt(p, n, bone, 0.25 + 0.5 * grain(p)), c.hand, Math.max(chest(p, n, bone), /^tar/.test(bone) ? smooth(0.115, 0.06, p[1] / c.S) : 0));
    const [x, v, z] = s.rel(p), my = F.lip[0] + F.lip[1] * smooth(0.05, F.lip[2], x), lip = smooth(0.012, 0.003, Math.abs(v - my)) * smooth(F.lip[2] + 0.03, F.lip[2], x) * smooth(0.35, 0.45, z); return mix(mix(mix(c.crown(x, v, z, p, 0.5), c.under, 0.6), c.face(x, v, z, p), bare(p)), c.lipCol, lip);
  };
  b.mark = (p, n, bone) => { if (HEAD.test(bone)) { const [x, v, z] = s.rel(p), g = c.gloss?.(x, v, z) ?? 0, k = bare(p); return [(0.35 + 0.5 * g) * k, -1 - c.crease * (1 - 0.5 * g) * lerp(0.5, 1, k) - (c.rugged?.(x, v, z) ?? 0) * k, 0, c.ds]; } return HAND.test(bone) ? [0.3, -1.8, 0, c.ds] : [0.3, chest(p, n, bone) > 0.3 ? -1.4 : 0, /^(spine|chest|hips)/.test(bone) ? 1 : 0, 0.7]; };
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) { const [x, v, z] = s.rel(p); return (1 - bare(p)) * c.headLen(x, v, z) * (c.wisps ? 0.6 + 0.8 * blot(p, 0.22 * F.L) : 1); } return HAND.test(bone) ? (/^toe/.test(bone) ? 0.4 * smooth(0.35, 0.75, n[1]) : 0) : (0.72 + 0.56 * blot(p, 0.16 * c.S)) * c.len(p, n, bone) * (1 - 0.88 * chest(p, n, bone)) * (/^(hips|spine)/.test(bone) ? lerp(1, 0.45, smooth(-0.4, -0.54, p[2] / c.S)) : 1); };
  b.comb = (p, n, bone) => { if (HEAD.test(bone)) return lay(F, s, p, c.fringe); if (HAND.test(bone)) return [0, -0.1, 1]; if (/^rad/.test(bone)) return norm([Math.sign(p[0]) * 0.1, -0.8, -0.75]); if (/^(hips|spine|chest|scap|neck)/.test(bone)) return norm([Math.sign(p[0]) * 0.15 * Math.abs(n[0]), -0.35 - 0.6 * Math.abs(n[0]), -0.8]); return null; };
}
/** Single long hairs that stand out from the coat of back, flanks and crown. */
function strays(b: Body, c: Cover, n: number, len: number, w: number) {
  const r = rng(31), S = c.S, L = c.F.L; for (let i = 0; i < n; i++) { const head = i % 3 === 0, a = (r() - 0.5) * (head ? 3.4 : 4.2), z = head ? 0 : lerp(-0.3, 0.36, r()), o: V3 = head ? c.s.H(0, 0.12, 0.05 - 0.3 * r()) : [0, 0.8 * S, z * S], d: V3 = [Math.sin(a), Math.cos(a), 0], R = head ? L : S; if (!head && Math.abs(a) > (z > 0.05 || z < -0.15 ? 0.7 : 1.5)) continue; /* not on the limbs: they would pull the hairs apart */
    const p = b.hit(add(o, d, R), [-d[0], -d[1], 0], R); if (Math.abs(b.dist(p)) > 0.004 * S) continue; const bone = head ? 'head' : z > 0.12 ? 'chest' : z > -0.32 ? 'spine' : 'hips'; b.strand(bone, p, [d[0] * 0.45 + (r() - 0.5) * 0.6, d[1] * 0.25 - 0.15, -1 + (r() - 0.5) * 0.6], len * (head ? 0.62 : 1) * (0.4 + r()), w * 0.8, head ? c.crown(...c.s.rel(p), p, r()) : c.coat(p, d, bone, r()), 0.32, (r() - 0.5) * 0.7); }
}
/** Drops the few placed hairs whose root did not land on the skin. */
const tidy = (b: Body) => { b.roots = b.roots.filter((r) => Math.abs(b.dist(r.pos)) < 0.0025); return b; };
/** Where hands and feet lose their hair: 0 at the wrist, 1 above it. */
const cuff = (bone: string, u: number, wrist: number, ankle: number) => (/^car/.test(bone) ? smooth(wrist * 0.55, wrist, u) : /^tar/.test(bone) ? smooth(ankle * 0.65, ankle * 1.3, u) : 1);

/** Western lowland silverback: huge arms and shoulders, sloping back, head low before the shoulders, high crest, bare black face and chest. */
function gorilla(y: boolean): Body {
  const b = new Body(), f = y ? 0.44 : 1, S = f, skin: RGB = y ? [0.072, 0.06, 0.056] : [0.05, 0.045, 0.045], L = 0.42 * f * (y ? 1.32 : 1), sl = y ? 0.78 : 1;
  frame(b, { stub: y ? 0.84 : 0, S, L, voxel: 0.0205 * f * (y ? 1.18 : 1), k: 0.075, tilt: 0.3, skin, nail: [0.06, 0.05, 0.045], ds: 0.32 * (0.5 + 0.5 * f),
    trunk: [['hips', -0.56, 0.78, 0.56, 0.1 * sl], ['hips', -0.46, 0.89, 0.5, 0.195 * sl], ['spine', -0.28, 0.985, 0.445, 0.25 * sl], ['spine', -0.04, 1.085, 0.45, 0.295 * sl], ['chest', 0.17, 1.17, 0.52, 0.32 * sl], ['chest', 0.34, 1.19, 0.63, 0.285 * sl], ['neck1', 0.46, 1.16, 0.75, 0.21 * sl]],
    hips: [0.7, -0.34], chest: [0.9, 0.3], neck: [[1.02, 0.36, 0.2 * sl], [1.06, 0.45, 0.185 * sl], [1.08, 0.52, 0.17]],
    arm: [[0.3 * sl, 0.97, 0.3], [0.365 * sl, 0.61, 0.235], [0.335 * sl, 0.235, 0.315], [0.335 * sl, 0.074, 0.345]], leg: [[0.14, 0.67, -0.35], [0.205, 0.375, -0.215], [0.175, 0.105, -0.385], [0.19, 0.047, -0.25]],
    ra: [0.135 * sl, 0.108 * sl, 0.083, 0.103 * sl, 0.08], rl: [0.155, 0.13, 0.095, 0.1, 0.072], hand: { L: 0.27, w: 0.086, r: 0.0265, fing: 0.5, thumb: 0.4, knuckle: true }, foot: { L: 0.28, w: 0.062, r: 0.0185, fing: 0.32, thumb: 0.4 } });
  const o: V3 = [0, (y ? 1.12 : 1.09) * S, 0.52 * S * (y ? 0.86 : 1)], F: Face = { o, L, pitch: 0.1, caps: [0.08, 0.008],
    skull: y ? [[-0.4, 0.33, -0.14, 0.2], [-0.3, 0.4, -0.25, 0.27], [-0.14, 0.45, -0.36, 0.33], [0, 0.465, -0.41, 0.345], [0.1, 0.5, -0.43, 0.34], [0.18, 0.475, -0.43, 0.335], ...dome([0.18, 0.475, -0.43, 0.335], 0.47, -0.02, 1.9)]
      : [[-0.3, 0.4, -0.3, 0.27], [-0.12, 0.455, -0.4, 0.315], [0, 0.465, -0.45, 0.33], [0.1, 0.53, -0.47, 0.32], [0.165, 0.505, -0.475, 0.305], ...dome([0.165, 0.505, -0.475, 0.305], 0.52, -0.12, 1.78)],
    muz: y ? [[0.04, 0.485, 0.2, 0.05], [-0.06, 0.515, 0.2, 0.085], [-0.14, 0.555, 0.2, 0.125], [-0.21, 0.58, 0.2, 0.155], [-0.27, 0.59, 0.2, 0.165], [-0.325, 0.575, 0.2, 0.165]]
      : [[0.05, 0.5, 0.2, 0.055], [-0.05, 0.545, 0.2, 0.09], [-0.12, 0.595, 0.2, 0.135], [-0.19, 0.635, 0.2, 0.18], [-0.26, 0.655, 0.2, 0.2], [-0.325, 0.645, 0.2, 0.205]],
    jaw: y ? [[-0.325, 0.565, 0, 0.155], [-0.37, 0.56, 0, 0.155], [-0.42, 0.52, 0, 0.135], [-0.455, 0.46, 0.05, 0.1]] : [[-0.325, 0.63, -0.05, 0.2, 2.3], [-0.375, 0.625, -0.05, 0.2, 2.3], [-0.435, 0.585, -0.05, 0.175], [-0.48, 0.52, 0, 0.13]],
    lip: [-0.327, -0.03, 0.17], eye: { at: [y ? 0.112 : 0.1, 0.005], r: y ? 0.055 : 0.046, open: y ? [0.42, 0.42] : [0.3, 0.38], wide: 1.12, iris: y ? [0.045, 0.024, 0.014] : [0.08, 0.043, 0.02], irisR: 0.8, lid: mix(skin, [0.02, 0.016, 0.015], 0.4), tilt: 0.08, rim: [0.012, 0.009, 0.009], deep: 0.98 },
    bare: [[y ? 0.13 : 0.15, 0.17], [0.09, 0.2], [0.0, 0.205], [-0.1, 0.19], [-0.2, 0.2], [-0.3, 0.215], [-0.38, 0.17], [-0.44, 0.1], [-0.5, 0.0]], z0: 0.3 };
  const s = face(b, F, (h) => {
    // heavy bar over the eyes, sockets below it, cheek bones, jaw muscle, crest muscle, throat
    if (!y) { h.ell(0.09, 0.098, 0.485, [0.11, 0.04, 0.06], [0, 0.15, 0.1], 0.07); h.ell(0.17, 0.09, 0.455, [0.08, 0.036, 0.06], [0, 0.45, -0.25], 0.07); } else h.ell(0.12, 0.09, 0.435, [0.09, 0.02, 0.045], [0, 0.3, -0.05], 0.05);
    h.ell(0.105, -0.005, 0.54, [0.075, 0.052, 0.07], [0, 0.2, 0], 0.045, true); if (!y) h.ell(0.2, -0.085, 0.37, [0.085, 0.055, 0.1], [0, -0.4, 0], 0.07); h.ell(0.2, -0.2, 0.18, [0.13, 0.2, 0.2], [0, 0, 0], 0.12);
    h.mid(-0.42, 0.25, [0.15, 0.09, 0.22], 0, 0.1, false, 'jaw');
    // nose: broad pads round the nostrils, joined in the middle
    const nz = y ? 0.565 : 0.625, w = y ? 0.82 : 1; h.ell(0.07 * w, -0.128, nz - 0.052, [0.066 * w, 0.045 * w, 0.045], [0.35, 0.4, -0.5], y ? 0.035 : 0.02); h.ell(0.097 * w, -0.172, nz - 0.04, [0.036 * w, 0.045 * w, 0.045], [0, 0.4, 0.15], y ? 0.03 : 0.018); h.mid(-0.15, nz - 0.022, [0.03 * w, 0.045 * w, 0.035], 0.3, 0.03);
    h.ell(0.056 * w, -0.156, nz + 0.012, [0.036 * w, 0.025 * w, 0.05], [-0.45, 0.35, -0.5], 0.018, true); h.fold([[0.03, -0.075], [0.085, -0.085], [0.135, -0.13], [0.145, -0.185], [0.115, -0.225]], 0.012, y ? 0.007 : 0.014); if (!y) { h.fold([[0.0, -0.2], [0.035, -0.215], [0.075, -0.228], [0.115, -0.225]], 0.01, 0.01, 'head', 0.01); h.fold([[0.05, -0.05], [0.115, -0.06], [0.17, -0.11], [0.185, -0.17]], 0.01, 0.009, 'head', 0.01); for (const v of [-0.035, -0.06]) h.fold([[0.0, v], [0.03, v + 0.006], [0.06, v - 0.006]], 0.008, 0.006, 'head', 0.008); for (const x of [0.04, 0.1, 0.155]) h.fold([[x, -0.245], [x * 1.08, -0.28], [x * 1.1, -0.312]], 0.009, 0.005, 'head', 0.01); }
    // deep line from the nose round the mouth, lips
    h.fold([[0.145, -0.12], [0.18, -0.19], [0.2, -0.27], [0.19, -0.34]], 0.018, 0.013); h.fold([[0.0, -0.388], [0.07, -0.39], [0.13, -0.38]], 0.022, 0.009, 'jaw', 0.02); h.ridge([[0.0, -0.31], [0.08, -0.311], [0.15, -0.323]], 0.017, 0.009, 'head', 0.014); h.ridge([[0.0, -0.345], [0.08, -0.347], [0.14, -0.355]], 0.018, 0.012, 'jaw', 0.014);
    h.ell(y ? 0.19 : 0.2, -0.33, y ? 0.25 : 0.3, [y ? 0.09 : 0.075, 0.14, y ? 0.24 : 0.2], [0.2, -0.25, 0], 0.07);
    b.cone('head', h.H(0, -0.21, nz + 0.04), h.H(0, -0.3, nz + 0.045), 0.006 * L, 0.004 * L, { cut: true, k: 0.02 * L });
  }, (h) => {
    // bags and creases under and beside the eyes, frown lines
    const [ex, ev] = F.eye.at, arc = (r: number, a0: number, a1: number, q = 0.72): [number, number][] => Array.from({ length: 6 }, (_, i) => { const a = lerp(a0, a1, i / 5); return [ex + Math.cos(a) * r, ev + Math.sin(a) * r * q]; });
    for (const [r, d] of [[0.07, 0.006], [0.09, 0.007], [0.112, 0.005]]) h.fold(arc(r, -2.6, -0.35), 0.007, d, 'head', 0.012); h.ridge(arc(0.073, -2.5, -0.5), 0.012, 0.004, 'head', 0.015); h.fold([[0.03, 0.03], [0.038, -0.02], [0.05, -0.06]], 0.008, 0.004); h.fold(arc(0.052, 0.5, 2.6, 0.95), 0.006, 0.004, 'head', 0.01);
    if (!y) for (const x of [0.012, 0.05]) h.fold([[x, 0.13], [x * 1.15, 0.1], [x * 1.3, 0.06]], 0.008, 0.004);
  }), { H } = s;
  b.both((q, N) => { const e = H(0.325 * q, y ? 0.0 : 0.035, -0.02); b.j('ear' + N, 'head', e); pinna(b, 'ear' + N, b.hit(H(0.8 * q, y ? 0.0 : 0.035, -0.02), [-q, 0, 0], L), [0.12 * q, 1, -0.12], [0.6 * q, 0, -0.85], 0.19 * L * (y ? 1.2 : 1), 0.095 * L * (y ? 1.25 : 1), skin, mix(skin, [0.1, 0.06, 0.05], 0.4), { ds: 0.2 }); });
  b.fine = [{ axis: 2, from: o[2] + 0.25 * L, to: o[2] + 0.75 * L, k: y ? 0.3 : 0.26 }, { axis: 1, from: o[1] - 0.5 * L, to: o[1] + 0.17 * L, k: 0.3 }, { axis: 0, from: -0.24 * L, to: 0.24 * L, k: 0.3 }, { axis: 1, from: 0, to: 0.1 * S, k: 0.4 }];

  const blk: RGB = [0.036, 0.032, 0.032], brn: RGB = [0.095, 0.055, 0.037], sil: RGB = [0.25, 0.24, 0.235], nose = (x: number, v: number, z: number) => smooth(0.16, 0.08, Math.hypot(x, (v + 0.15) * 1.1)) * smooth(0.5, 0.56, z);
  cover(b, { S, F, s, ds: 0.32 * (0.5 + 0.5 * f), hand: skin, crease: y ? 0.5 : 1, rugged: y ? undefined : (_x, v, z) => 0.4 + 0.5 * smooth(-0.18, -0.26, v) * smooth(0.4, 0.5, z), wisps: y ? [900, 0.12] : undefined, stray: [0.075 * f, 0.0009 * (0.45 + 0.55 * f)], lipCol: [0.012, 0.007, 0.007], under: [0.03, 0.026, 0.025], gloss: nose,
    crown: (_x, v, z, _p, g) => mix(blk, brn, (y ? 0.4 : 0.6 + 0.4 * g) * smooth(0.12, 0.3, v) * smooth(-0.6, -0.25, z)),
    coat: (p, n, bone, g) => { const z = p[2] / S, u = p[1] / S, sad = y ? 0 : /^(hips|spine|chest|scap|fem)/.test(bone) ? smooth(0.16, -0.16, z + 0.16 * (g - 0.5) + 0.2 * (blot(p, 0.3) - 0.5) + 0.2 * (streak(p, 0.02) - 0.5)) * smooth(0.45, 0.85, u + 0.2 * (blot(p, 0.22) - 0.5)) * (/^fem/.test(bone) ? 0.75 : smooth(-0.85, 0.0, n[1])) : 0; return mix(mix(blk, brn, 0.3 * blot(p, 0.35)), mix(sil, brn, 0.35 * smooth(-0.1, 0.2, z)), sat(sad * (0.3 + 0.75 * g) * (0.4 + 0.95 * streak(p, 0.022)))); },
    face: (x, v, z, p) => mix(mix(skin, [0.075, 0.07, 0.072], nose(x, v, z)), [0.02, 0.016, 0.015], 0.6 * smooth(1.9, 1.2, eyeD(b, p))),
    chest: (p, n, bone) => (/^(chest|spine|neck)/.test(bone) ? smooth(0.2, 0.7, n[2] * 0.8 - n[1] * 0.45) * smooth(0.2, 0.1, Math.abs(p[0]) / S) * smooth(0.62, 0.72, p[1] / S) : 0),
    headLen: (_x, v, z) => lerp(y ? 0.5 : 0.3, y ? 1.15 : 0.62, smooth(y ? 0.48 : 0.42, 0.05, z)) + 0.55 * smooth(-0.1, -0.35, v) * smooth(0.2, 0.05, z),
    len: (p, _n, bone) => (/^rad/.test(bone) ? 1.9 : /^hum/.test(bone) ? 1.6 : /^(tib|tar)/.test(bone) ? 1.5 : /^(fem|car)/.test(bone) ? 1.15 : /^neck/.test(bone) ? 1.1 : 1.15) * cuff(bone, p[1] / S, 0.19, 0.08) });
  b.furLen = 0.036 * (y ? 0.85 : 1); b.aoK = 0.6; b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 6 : 1); b.hair = { n: y ? 127000 : 129000, clump: [0.034 * f, 0.85], w: 0.0016 * (0.45 + 0.55 * f), lift: y ? 0.75 : 0.26, curl: y ? 0.7 : 0.16 }; b.slim = (_p, _n, bone) => (HEAD.test(bone) ? (y ? 0.6 : 0.42) : 1); return tidy(b);
}
PRIMATES.gorilla = { pattern: 0, dark: [0, 0, 0], rough: 0.45, gait: { spine: 0.4, bounce: 0.7, stride: 0.9, kneeOut: 0.3, knuckle: true }, build: gorilla };

/** Points of an arc round the eye. */
const arcOf = (F: Face, q: number) => (r: number, a0: number, a1: number, k = q): [number, number][] => Array.from({ length: 6 }, (_, i) => { const a = lerp(a0, a1, i / 5); return [F.eye.at[0] + Math.cos(a) * r, F.eye.at[1] + Math.sin(a) * r * k]; });

/** Chimpanzee: knuckle walker with long arms, two brow arches, large standing ears, long lips, thin black coat, half bald forehead. The young one has a pale face and a white tuft at the rump. */
function chimp(y: boolean): Body {
  const b = new Body(), f = y ? 0.5 : 1, S = 0.65 * f, skin: RGB = y ? [0.34, 0.215, 0.165] : [0.1, 0.08, 0.072], L = 0.247 * f * (y ? 1.3 : 1), sl = y ? 0.85 : 1, ds = 0.2 * (0.5 + 0.5 * f), hd: RGB = y ? [0.2, 0.135, 0.112] : [0.066, 0.053, 0.05];
  frame(b, { stub: y ? 0.86 : 0, S, L, voxel: 0.0148 * f * (y ? 1.2 : 1), k: 0.07, tilt: 0.2, skin: hd, nail: [0.07, 0.056, 0.05], ds,
    trunk: [['hips', -0.57, 0.88, 0.66, 0.085], ['hips', -0.47, 0.97, 0.57, 0.155], ['spine', -0.28, 1.075, 0.5, 0.2], ['spine', -0.04, 1.135, 0.485, 0.228], ['chest', 0.17, 1.145, 0.545, 0.238 * sl], ['chest', 0.34, 1.16, 0.66, 0.212 * sl], ['neck1', 0.46, 1.14, 0.78, 0.16 * sl]],
    hips: [0.76, -0.36], chest: [0.92, 0.32], neck: [[1.02, 0.38, 0.152 * sl], [1.05, 0.47, 0.138 * sl], [1.07, 0.55, 0.125]],
    arm: [[0.225 * sl, 0.98, 0.32], [0.285 * sl, 0.6, 0.23], [0.255 * sl, 0.225, 0.325], [0.255 * sl, 0.066, 0.36]], leg: [[0.12, 0.74, -0.37], [0.205, 0.41, -0.19], [0.155, 0.105, -0.41], [0.17, 0.043, -0.275]],
    ra: [0.108 * sl, 0.086 * sl, 0.066 * sl, 0.079 * sl, 0.056], rl: [0.138, 0.11 * sl, 0.074 * sl, 0.077 * sl, 0.053], hand: { L: 0.3, w: 0.069, r: 0.0215, fing: 0.5, thumb: 0.34, knuckle: true }, foot: { L: 0.32, w: 0.058, r: 0.0185, fing: 0.34, thumb: 0.42 } });
  const short = ([v, z, k, w, n]: Cut): Cut => [v, y ? lerp(0.46, z, 0.62) : z, k, y ? w * 0.92 : w, n], o: V3 = [0, (y ? 1.12 : 1.08) * S, 0.56 * S * (y ? 0.87 : 1)], top: Cut = y ? [0.17, 0.455, -0.44, 0.325] : [0.155, 0.475, -0.455, 0.292], F: Face = { o, L, pitch: 0.1, caps: [0.08, 0.008],
    skull: [[-0.3, 0.38, -0.27, y ? 0.25 : 0.22], [-0.14, 0.445, -0.38, y ? 0.31 : 0.285], [0, 0.46, -0.43, y ? 0.328 : 0.3], [0.09, y ? 0.475 : 0.51, -0.45, y ? 0.33 : 0.3], top, ...dome(top, y ? 0.49 : 0.435, -0.05, 1.9)],
    muz: ([[0.03, 0.48, 0.2, 0.045], [-0.07, 0.525, 0.2, 0.085], [-0.14, 0.595, 0.2, 0.145], [-0.22, 0.66, 0.2, 0.19], [-0.29, 0.69, 0.2, 0.208], [-0.35, 0.68, 0.2, 0.205]] as Cut[]).map(short), jaw: ([[-0.35, 0.67, -0.05, 0.2, 2.3], [-0.405, 0.66, -0.05, 0.196, 2.3], [-0.46, 0.61, -0.05, 0.166], [-0.505, 0.53, 0, 0.12]] as Cut[]).map(short),
    lip: [-0.352, -0.028, 0.18], eye: { at: [y ? 0.115 : 0.1, 0], r: y ? 0.06 : 0.048, open: y ? [0.4, 0.43] : [0.32, 0.4], wide: 1.12, iris: y ? [0.075, 0.037, 0.017] : [0.11, 0.055, 0.023], irisR: 0.8, lid: mix(skin, [0.02, 0.016, 0.015], 0.35), tilt: 0.08, rim: [0.014, 0.01, 0.01], deep: 0.98 },
    bare: [[y ? 0.145 : 0.17, 0.18], [0.09, 0.225], [0, 0.24], [-0.08, 0.225], [-0.17, 0.22], [-0.28, 0.23], [-0.38, 0.205], [-0.45, 0.14], [-0.52, 0]], z0: 0.3 }, nz = lerp(0.46, 0.6, y ? 0.62 : 1);
  const s = face(b, F, (h) => {
    // one arch over each eye with a dip between, sockets, cheek bones, jaw muscle
    if (!y) { h.ell(0.108, 0.094, 0.476, [0.075, 0.033, 0.055], [0, 0.05, 0.0], 0.035); h.ell(0.175, 0.07, 0.44, [0.055, 0.032, 0.055], [0, 0.7, -0.5], 0.045); } else h.ell(0.115, 0.088, 0.435, [0.085, 0.021, 0.045], [0, 0.28, 0], 0.045);
    h.ell(0.104, -0.004, 0.53, [0.072, 0.052, 0.065], [0, 0.2, 0], 0.042, true); if (!y) h.ell(0.175, -0.095, 0.35, [0.075, 0.05, 0.1], [0, -0.4, 0], 0.09); h.ell(0.18, -0.21, 0.16, [0.115, 0.19, 0.19], [0, 0, 0], 0.12);
    // small flat nose: a heart of two pads, nostrils open to the front
    h.mid(-0.105, nz - 0.042, [0.034, 0.045, 0.034], 0.45, 0.035); h.ell(0.036, -0.135, nz - 0.024, [0.034, 0.03, 0.034], [0.2, 0.35, -0.35], 0.022); h.ell(0.028, -0.147, nz + 0.012, [0.019, 0.0145, 0.045], [-0.45, 0.25, -0.35], 0.009, true);
    h.fold([[0.03, -0.18], [0.075, -0.15], [0.12, -0.165], [0.17, -0.22]], 0.013, 0.006); h.fold([[0.155, -0.2], [0.195, -0.27], [0.21, -0.34]], 0.02, 0.009); h.ell(0.19, -0.35, y ? 0.24 : 0.3, [y ? 0.085 : 0.07, 0.13, y ? 0.23 : 0.19], [0.2, -0.25, 0], 0.07);
    h.ridge([[0, -0.336], [0.08, -0.337], [0.155, -0.348]], 0.016, 0.009, 'head', 0.016); h.ridge([[0, -0.369], [0.08, -0.371], [0.145, -0.38]], 0.019, 0.013, 'jaw', 0.016); if (!y) { h.mid(-0.392, 0.655, [0.12, 0.026, 0.045], 0.35, 0.03, false, 'jaw'); h.fold([[0.0, -0.43], [0.08, -0.432], [0.15, -0.415]], 0.018, 0.012, 'jaw', 0.014); for (const [x, t] of [[0.03, 0], [0.085, 0.01], [0.135, 0.025]]) h.fold([[x, -0.235], [x * 1.1, -0.28], [x * 1.15, -0.325 - t]], 0.008, 0.0045, 'head', 0.01); h.fold([[0.18, -0.29], [0.225, -0.35], [0.22, -0.42]], 0.016, 0.012); } else h.fold([[0, -0.41], [0.07, -0.412], [0.13, -0.4]], 0.02, 0.008, 'jaw', 0.02);
  }, (h) => {
    const arc = arcOf(F, 0.75); for (const [r, d] of [[0.072, 0.009], [0.092, 0.011], [0.115, 0.009]]) h.fold(arc(r, -2.6, -0.3), 0.007, y ? d * 0.6 : d, 'head', 0.012); h.fold(arc(0.058, 0.5, 2.6, 0.95), 0.006, 0.004, 'head', 0.01);
    if (!y) { h.fold([[0.03, 0.03], [0.036, -0.02], [0.05, -0.07]], 0.008, 0.008); h.fold([[0.175, -0.06], [0.205, -0.14], [0.225, -0.24]], 0.014, 0.009); h.fold([[0.05, -0.255], [0.1, -0.265], [0.15, -0.29]], 0.012, 0.005); h.fold([[0.014, 0.12], [0.017, 0.08], [0.02, 0.05]], 0.008, 0.005); for (const v of [0.165, 0.2]) h.fold([[0, v], [0.07, v + 0.012], [0.14, v - 0.004]], 0.008, 0.004); }
  });
  const ear: RGB = y ? [0.42, 0.255, 0.2] : [0.17, 0.115, 0.095]; b.both((q, N) => { const e = b.hit(s.H(0.8 * q, 0.03, -0.03), [-q, 0, 0], L); b.j('ear' + N, 'head', e); pinna(b, 'ear' + N, e, [0.24 * q, 1, -0.1], [0.92 * q, 0, -0.42], 0.31 * L, 0.165 * L, ear, mix(ear, [0.12, 0.05, 0.04], 0.35), { ds: 0.17, flare: 0.3 }); });
  b.fine = [{ axis: 2, from: o[2] + 0.25 * L, to: o[2] + 0.73 * L, k: y ? 0.26 : 0.21 }, { axis: 1, from: o[1] - 0.52 * L, to: o[1] + 0.17 * L, k: y ? 0.27 : 0.23 }, { axis: 0, from: -0.24 * L, to: 0.24 * L, k: y ? 0.27 : 0.23 }, { axis: 1, from: 0, to: 0.1 * S, k: 0.38 }];
  const blk: RGB = [0.019, 0.0185, 0.021], brn: RGB = [0.052, 0.04, 0.035], gray: RGB = [0.3, 0.28, 0.26], white: RGB = [0.55, 0.52, 0.47];
  cover(b, { S, F, s, ds, hand: hd, crease: y ? 0.55 : 1, rugged: y ? undefined : (_x, v, z) => 0.35 + 0.65 * smooth(-0.1, -0.2, v) * smooth(0.4, 0.5, z), wisps: y ? [900, 0.12] : undefined, stray: [0.07 * f, 0.0006 * (0.5 + 0.5 * f)], lipCol: y ? [0.14, 0.07, 0.055] : [0.03, 0.017, 0.016], under: y ? [0.17, 0.115, 0.092] : [0.06, 0.05, 0.047], gloss: (x, v, z) => 0.6 * smooth(0.07, 0.03, Math.hypot(x, v + 0.12)) * smooth(0.45, 0.5, z),
    crown: (_x, v, z, _p, g) => mix(mix(blk, brn, 0.35 * g), gray, y ? 0 : smooth(-0.22, -0.38, v) * smooth(0.0, 0.25, z) * (0.35 + 0.65 * g)),
    coat: (p, _n, bone, g) => { const c = mix(blk, brn, 0.15 + 0.35 * g * blot(p, 0.3)); return y && /^hips/.test(bone) ? mix(c, white, smooth(-0.43, -0.5, p[2] / S) * smooth(0.62, 0.75, p[1] / S)) : /^(hips|spine|fem)/.test(bone) && !y ? mix(c, gray, 0.3 * g * smooth(-0.1, -0.4, p[2] / S)) : c; },
    face: (x, v, z, p) => { const bl = blot(p, 0.04 * f), e = eyeD(b, p), muz = smooth(-0.1, -0.2, v) * smooth(0.45, 0.55, z); let c = y ? mix(skin, [0.44, 0.29, 0.22], muz * 0.8) : mix(mix(mix(skin, [0.05, 0.042, 0.04], 0.6 * blot(p, 0.017)), [0.19, 0.12, 0.095], 0.6 * bl), [0.095, 0.08, 0.075], muz * 0.45); c = mix(c, y ? [0.42, 0.21, 0.165] : [0.17, 0.095, 0.08], 0.55 * smooth(0.03, 0.012, Math.abs(v + 0.362)) * smooth(0.18, 0.13, x)); return mix(c, y ? [0.11, 0.07, 0.058] : [0.02, 0.015, 0.014], 0.65 * smooth(1.8, 1.1, e)); },
    chest: (p, n, bone) => (/^(chest|spine|neck)/.test(bone) ? 0.75 * smooth(0.3, 0.8, n[2] * 0.8 - n[1] * 0.45) * smooth(0.16, 0.08, Math.abs(p[0]) / S) : 0),
    headLen: (x, v, z) => lerp(y ? 0.1 : 0.22, y ? 0.85 : 0.72, smooth(0.44, 0.05, z)) + 0.55 * smooth(0.18, 0.27, x) * smooth(0.02, -0.15, v),
    len: (p, _n, bone) => (/^(rad|scap)/.test(bone) ? 1.15 : /^hum/.test(bone) ? 0.8 + 0.6 * smooth(0.62, 0.85, p[1] / S) : /^(tib|tar)/.test(bone) ? 1.0 : /^(fem|car)/.test(bone) ? 1.0 : /^neck/.test(bone) ? 1.3 : lerp(1.45, 1.05, smooth(0.3, -0.3, p[2] / S))) * cuff(bone, p[1] / S, 0.18, 0.085) });
  // grey stubble on lips and chin
  if (!y) { const r = rng(23); for (let i = 0; i < 300; i++) { const v = -0.25 - 0.25 * r(), x = (r() - 0.5) * 0.44; b.strand(v < F.lip[0] ? 'jaw' : 'head', s.on(x, v), s.D(x * 2.5, -0.8, 0.25), (0.016 + 0.03 * r()) * L * (v < -0.42 ? 2 : 1), 0.00016, mix([0.12, 0.11, 0.1], gray, r()), 0.3, (r() - 0.5) * 0.5); } }
  // the forehead shows its skin through thin hair
  b.thick = (p, _n, bone) => { if (!HEAD.test(bone)) return 1; const [, v, z] = s.rel(p); return 5 * lerp(1, 0.16, y ? 0 : smooth(0.12, 0.28, z) * smooth(0.1, 0.16, v)); };
  b.furLen = 0.042 * (y ? 0.72 : 1); b.aoK = 0.55; b.hair = { n: y ? 126000 : 128000, clump: [0.026 * f, 0.9], w: 0.0011 * (0.5 + 0.5 * f), lift: y ? 0.42 : 0.3, curl: 0.24 }; b.slim = (_p, _n, bone) => (HEAD.test(bone) ? (y ? 0.36 : 0.5) : 1); return tidy(b);
}
PRIMATES.chimp = { pattern: 0, dark: [0, 0, 0], rough: 0.4, gait: { spine: 0.45, bounce: 0.8, stride: 0.95, kneeOut: 0.3, knuckle: true, drum: true }, build: chimp };

/** Orangutan: small legs, very long arms that walk on the fists, long red hair that parts on the back and hangs from the arms, high forehead, small close eyes, long upper lip; the adult is a male with cheek pads and throat sac. The young one is pale round eyes and mouth, with thin hair that stands up. */
function orang(y: boolean): Body {
  const b = new Body(), f = y ? 0.5 : 1, S = 0.63 * f, skin: RGB = y ? [0.17, 0.115, 0.092] : [0.085, 0.068, 0.062], pale: RGB = [0.5, 0.335, 0.255], L = 0.262 * f * (y ? 1.3 : 1), sl = y ? 0.86 : 1, ds = 0.2 * (0.5 + 0.5 * f), hd: RGB = y ? [0.1, 0.066, 0.054] : [0.055, 0.04, 0.035];
  frame(b, { stub: y ? 0.82 : 0, S, L, voxel: 0.0152 * f * (y ? 1.2 : 1), k: 0.075, tilt: 0.28, skin: hd, nail: [0.07, 0.055, 0.05], ds,
    trunk: [['hips', -0.47, 0.7, 0.5, 0.115], ['hips', -0.385, 0.82, 0.39, 0.19], ['spine', -0.22, 0.95, 0.35, 0.235], ['spine', 0.0, 1.11, 0.42, 0.255], ['chest', 0.18, 1.265, 0.6, 0.25 * sl], ['chest', 0.33, 1.335, 0.8, 0.22 * sl], ['neck1', 0.44, 1.33, 0.95, 0.165 * sl]],
    hips: [0.56, -0.3], chest: [1.05, 0.28], neck: [[1.2, 0.35, 0.155 * sl], [1.24, 0.43, 0.14 * sl], [1.265, 0.5, 0.125]],
    arm: [[0.225 * sl, 1.17, 0.28], [0.4 * sl, 0.73, 0.3], [0.37 * sl, 0.24, 0.6], [0.37 * sl, 0.07, 0.64]], leg: [[0.12, 0.52, -0.3], [0.27, 0.31, -0.08], [0.2, 0.1, -0.28], [0.22, 0.04, -0.14]],
    ra: [0.094 * sl, 0.07 * sl, 0.054 * sl, 0.062 * sl, 0.046], rl: [0.125 * sl, 0.095 * sl, 0.072 * sl, 0.068 * sl, 0.048], hand: { L: 0.34, w: 0.066, r: 0.0235, fing: 0.6, thumb: 0.2, knuckle: true }, foot: { L: 0.36, w: 0.052, r: 0.0178, fing: 0.42, thumb: 0.26 } });
  const d = y ? 0 : -0.06, short = ([v, z, k, w, n]: Cut): Cut => [v, y ? lerp(0.42, z, 0.62) : z, k, y ? w * 0.86 : w, n], o: V3 = [0, (y ? 1.31 : 1.28) * S, 0.52 * S * (y ? 0.89 : 1)], top: Cut = y ? [0.18, 0.43, -0.42, 0.315] : [0.2, 0.435, -0.43, 0.285], F: Face = { o, L, pitch: 0.08, caps: [0.08, 0.008],
    skull: [...(y ? [[-0.42, 0.26, -0.14, 0.2] as Cut] : []), [-0.3, 0.35, -0.27, 0.25], [-0.14, 0.4, -0.37, 0.305], [0, 0.415, -0.42, y ? 0.32 : 0.305], [0.09, 0.432, -0.435, y ? 0.315 : 0.29], top, ...dome(top, y ? 0.48 : 0.56, -0.05, 1.9)],
    muz: !y ? [[0.02, 0.42, 0.1, 0.04], [-0.06, 0.445, 0.1, 0.07], [-0.125, 0.51, 0.1, 0.12], [-0.2, 0.605, 0.1, 0.18], [-0.29, 0.665, 0.1, 0.222], [-0.4, 0.665, 0.1, 0.228]] : ([[0.02, 0.425, 0.1, 0.04], [-0.06, 0.455, 0.1, 0.072], [-0.125, 0.53, 0.1, 0.12], [-0.195, 0.615, 0.1, 0.17], [-0.27, 0.665, 0.1, 0.2], [-0.34, 0.66, 0.1, 0.203]] as Cut[]).map(short), jaw: !y ? [[-0.4, 0.655, -0.05, 0.218, 2.2], [-0.455, 0.635, -0.05, 0.205], [-0.515, 0.565, -0.05, 0.168], [-0.565, 0.47, 0, 0.115]] : ([[-0.34, 0.65, -0.05, 0.198, 2.2], [-0.395, 0.63, -0.05, 0.188], [-0.455, 0.565, -0.05, 0.155], [-0.505, 0.475, 0, 0.11]] as Cut[]).map(short),
    lip: [-0.342 + d, -0.012, y ? 0.165 : 0.195], pad: y ? undefined : { at: [0.335, 0.0, 0.265], r: [0.235, 0.325, 0.075], yaw: 0.42 }, eye: { at: [y ? 0.098 : 0.074, 0], r: y ? 0.058 : 0.038, open: y ? [0.37, 0.42] : [0.3, 0.38], wide: 1.1, iris: y ? [0.065, 0.033, 0.016] : [0.12, 0.058, 0.022], irisR: 0.8, lid: y ? mix(pale, skin, 0.4) : [0.27, 0.195, 0.16], tilt: 0.05, rim: [0.016, 0.011, 0.01], deep: 0.98 },
    bare: y ? [[0.2, 0.06], [0.14, 0.2], [0.09, 0.24], [0, 0.255], [-0.1, 0.27], [-0.2, 0.26], [-0.3, 0.225], [-0.36, 0.19], [-0.45, 0.08], [-0.5, 0]] : [[0.4, 0.12], [0.3, 0.25], [0.15, 0.32], [0, 0.33], [-0.1, 0.25], [-0.2, 0.16], [-0.32, 0.165], [-0.41, 0.17], [-0.46, 0.08], [-0.5, 0]], z0: 0.15 }, nz = lerp(0.42, 0.535, y ? 0.62 : 1);
  const s = face(b, F, (h) => {
    // no brow bar: only a rim round each socket; the profile is a dish
    h.ell(0.085, 0.066, 0.4, [0.075, 0.02, 0.04], [0, 0.2, 0], 0.035); h.ell(0.086, -0.003, 0.49, [0.06, 0.048, 0.06], [0, 0.2, 0], 0.035, true); if (F.pad) { h.ell(...F.pad.at, F.pad.r, [0, F.pad.yaw, 0], 0.13); b.ell('neck2', h.H(0, -0.66, 0.2), h.R(0.27, 0.24, 0.27), h.T(0), { k: 0.14 * L }); } h.ell(0.185, -0.22, 0.16, [0.12, 0.2, 0.2], [0, 0, 0], 0.12);
    // tiny nose
    h.mid(-0.09, nz - 0.035, [0.022, 0.045, 0.03], 0.5, 0.03); h.ell(0.026, -0.118, nz - 0.018, [0.026, 0.024, 0.026], [0.2, 0.35, -0.3], 0.018); h.ell(0.02, -0.126, nz + 0.012, [0.0125, 0.0175, 0.04], [-0.4, 0.25, -0.5], 0.008, true);
    h.fold([[0.13, -0.15], [0.18, -0.22], [0.21, -0.3]], 0.018, 0.008); h.ell(0.19, -0.33 + d, 0.24, [0.085, 0.14, 0.23], [0.2, -0.25, 0], 0.08); h.ridge([[0, -0.326 + d], [0.08, -0.327 + d], [0.155, -0.335 + d]], 0.015, 0.007, 'head', 0.016); h.ridge([[0, -0.36 + d], [0.08, -0.361 + d], [0.15, -0.366 + d]], 0.019, 0.012, 'jaw', 0.016); h.fold([[0, -0.4 + d], [0.07, -0.4 + d], [0.13, -0.385 + d]], 0.02, 0.007, 'jaw', 0.02);
    if (!y) h.mid(-0.56, 0.2, [0.13, 0.12, 0.16], 0, 0.12, false, 'jaw');
  }, (h) => { const arc = arcOf(F, 0.85); for (const [r, d] of [[0.064, 0.006], [0.082, 0.006], [0.1, 0.004]]) h.fold(arc(r, -2.7, -0.2), 0.007, y ? d * 0.6 : d, 'head', 0.012); h.fold(arc(0.056, 0.4, 2.7, 0.95), 0.006, 0.004, 'head', 0.01); if (!y) h.fold([[0.018, 0.05], [0.02, 0], [0.03, -0.05]], 0.008, 0.004); });
  b.both((q, N) => { const e = b.hit(s.H(0.8 * q, 0.01, -0.04), [-q, 0, 0], L); b.j('ear' + N, 'head', e); pinna(b, 'ear' + N, e, [(y ? 0.25 : 0.15) * q, 1, -0.12], [(y ? 0.95 : 0.55) * q, 0, y ? -0.35 : -0.85], (y ? 0.22 : 0.1) * L, (y ? 0.135 : 0.045) * L, y ? mix(pale, skin, 0.35) : skin, mix(skin, [0.1, 0.06, 0.05], 0.4), { ds: 0.17 }); });
  b.fine = [{ axis: 2, from: o[2] + 0.25 * L, to: o[2] + 0.7 * L, k: y ? 0.26 : 0.21 }, { axis: 1, from: o[1] - 0.52 * L, to: o[1] + 0.12 * L, k: y ? 0.27 : 0.23 }, { axis: 0, from: -0.24 * L, to: 0.24 * L, k: y ? 0.27 : 0.23 }, ...(y ? [] : [{ axis: 0 as const, from: -0.64 * L, to: -0.24 * L, k: 0.5 }, { axis: 0 as const, from: 0.24 * L, to: 0.64 * L, k: 0.5 }]), { axis: 1, from: 0, to: 0.09 * S, k: 0.38 }];
  const red: RGB = y ? [0.36, 0.135, 0.045] : [0.215, 0.064, 0.026], deep: RGB = [0.08, 0.027, 0.017], gold: RGB = [0.36, 0.145, 0.055], tone = (p: V3, g: number, k: number): RGB => mix(mix(red, deep, sat(0.75 * smooth(0.45, 0.05, g) + 0.35 * smooth(0.6, 0.2, blot(p, 0.12 * f)))), gold, k * smooth(0.6, 1, g));
  cover(b, { S, F, s, ds, hand: hd, crease: y ? 0.4 : 1, rugged: y ? undefined : (x, v) => 0.4 + 0.5 * smooth(0.15, 0.3, x) * smooth(-0.4, -0.2, v), chest: (p, n, bone) => (!y && /^(neck|chest)/.test(bone) ? 0.75 * smooth(0.3, 0.8, n[2] - 0.2 * n[1]) * smooth(0.2, 0.12, Math.abs(p[0]) / S) * smooth(0.8, 0.95, p[1] / S) : 0), wisps: y ? [2200, 0.2] : undefined, stray: [0.13 * f, 0.0006 * (0.5 + 0.5 * f)], lipCol: [0.03, 0.018, 0.016], under: y ? [0.2, 0.115, 0.075] : [0.085, 0.05, 0.036], gloss: (x, v, z) => 0.6 * smooth(0.06, 0.02, Math.hypot(x, v + 0.1)) * smooth(0.4, 0.46, z) + 0.5 * smooth(0.1, 0.2, v),
    crown: (_x, v, z, p, g) => tone(p, g, y ? 0.5 : 0.25 + 1.4 * smooth(-0.1, -0.24, v) * smooth(0.05, 0.25, z)), coat: (p, n, _bone, g) => mix(tone(p, g, 0.45), deep, 0.35 * smooth(0, -0.7, n[1])),
    face: (x, v, z, p) => { const bl = blot(p, 0.045 * f), e = eyeD(b, p), ring = smooth(2.5, 1.5, e), muz = smooth(-0.13, -0.2, v) * smooth(0.4, 0.48, z); let c = y ? mix(skin, pale, Math.max(ring, muz, 0.25 * bl) * 0.9) : mix(mix(skin, [0.13, 0.085, 0.066], 0.5 * bl), [0.1, 0.086, 0.08], 0.5 * muz + 0.4 * smooth(0.1, 0.2, v)); if (!y) c = mix(c, [0.27, 0.195, 0.16], 0.85 * smooth(2.5, 1.7, e) + 0.35 * smooth(-0.24, -0.3, v)); c = mix(c, y ? [0.36, 0.2, 0.16] : [0.2, 0.115, 0.1], 0.6 * smooth(0.03, 0.012, Math.abs(v + 0.35 - d)) * smooth(0.18, 0.13, x)); return mix(c, y ? [0.1, 0.065, 0.052] : [0.022, 0.016, 0.014], 0.6 * smooth(1.6, 1.08, e)); },
    headLen: (x, v, z) => (y ? lerp(0.18, 1.05, smooth(0.45, 0.0, z)) * lerp(1, 0.8, smooth(-0.1, -0.3, v)) : lerp(0.12, 1.05, smooth(0.42, 0.02, z)) * lerp(1, 0.45, smooth(0.2, -0.1, v) * smooth(-0.3, -0.18, v) * smooth(0.0, 0.2, z)) + 0.45 * smooth(0.18, 0.27, x) * smooth(0.25, 0, v) * smooth(0.2, -0.1, z)) + (y ? 0 : 0.5 * smooth(-0.14, -0.26, v) * smooth(0.1, 0.25, z)),
    len: (p, n, bone) => (/^hum/.test(bone) ? 0.75 + 1.05 * smooth(0.72, 0.98, p[1] / S) : /^rad/.test(bone) ? 0.8 + 0.8 * smooth(0.2, 0.42, p[1] / S) : /^scap/.test(bone) ? 1.8 : /^fem/.test(bone) ? 1.5 : /^(tib|car)/.test(bone) ? 1.0 : /^tar/.test(bone) ? 0.6 : /^neck/.test(bone) ? 1.4 : 1.35 + 0.5 * smooth(0.6, -0.1, n[1])) * cuff(bone, p[1] / S, 0.14, 0.085) });
  // hair parts on crown and back, falls down the sides and hangs behind the arms
  const lay0 = b.comb; b.comb = (p, n, bone) => { const q = p[0] < 0 ? -1 : 1, X = Math.min(1, Math.abs(p[0]) / (0.05 * S)); if (HEAD.test(bone)) { const [x, v, z] = s.rel(p); if (y || v < -0.3) return lay0(p, n, bone); const side = smooth(0.1, 0.24, x); return s.D((lerp(0.9, 0.18, side)) * q * X, lerp(0.2, -0.9, side), lerp(-0.75, -0.6, side)); }
    if (/^rad/.test(bone)) return norm([q * 0.3, -0.75, -0.8]); if (/^(hum|scap)/.test(bone)) return norm([q * 0.25, -1, -0.35]); if (/^(hips|spine|chest|neck)/.test(bone)) return norm([q * 0.75 * X * Math.abs(n[1]), -0.8 * Math.abs(n[0]) - 0.15, -0.55]); return null; };
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? (y ? 0.5 : 3.5) : 1);
  b.furLen = 0.062 * (y ? 0.62 : 1); b.aoK = 0.55; b.hair = { n: y ? 124000 : 126000, clump: [0.04 * f, 1.5], w: 0.00135 * (0.5 + 0.5 * f), lift: y ? 0.6 : 0.2, curl: y ? 0.7 : 0.65 }; b.slim = (_p, _n, bone) => (HEAD.test(bone) ? 0.6 : 1); return tidy(b);
}
PRIMATES.orang = { pattern: 0, dark: [0, 0, 0], rough: 0.7, gait: { spine: 0.4, bounce: 0.7, stride: 0.85, kneeOut: 0.6, knuckle: true, climb: true }, build: orang };

/** Black spider monkey: thin body on very long limbs, hook hands without thumbs, long shaggy coat, dark bare face with a short muzzle, bonnet of hair, grasping tail. */
function spider(y: boolean): Body {
  const b = new Body(), f = y ? 0.5 : 1, S = 0.45 * f, dark: RGB = y ? [0.075, 0.057, 0.053] : [0.058, 0.046, 0.044], pink: RGB = y ? [0.17, 0.115, 0.102] : [0.12, 0.078, 0.07], L = 0.11 * f * (y ? 1.5 : 1), fat = y ? 0.76 : 0.82, ds = 0.12 * (0.5 + 0.5 * f);
  frame(b, { stub: y ? 0.84 : 0, S, L, voxel: 0.0112 * f * (y ? 1.18 : 1), k: 0.06, tilt: 0.08, skin: [0.055, 0.044, 0.042], nail: [0.05, 0.04, 0.038], ds,
    trunk: [['hips', -0.55, 1.0, 0.8, 0.07], ['hips', -0.45, 1.06, 0.71, 0.125], ['spine', -0.24, 1.085, 0.75, 0.145], ['spine', 0.0, 1.09, 0.74, 0.155], ['chest', 0.2, 1.11, 0.755, 0.152], ['chest', 0.37, 1.13, 0.83, 0.128], ['neck1', 0.47, 1.14, 0.9, 0.1]],
    hips: [0.93, -0.42], chest: [0.96, 0.36], neck: [[1.05, 0.42, 0.105], [1.11, 0.49, 0.095], [1.16, 0.55, 0.09]],
    arm: [[0.15, 1.0, 0.36], [0.2, 0.555, 0.215], [0.17, 0.125, 0.36], [0.17, 0.05, 0.445]], leg: [[0.085, 0.92, -0.42], [0.185, 0.51, -0.165], [0.13, 0.105, -0.47], [0.14, 0.036, -0.335]],
    ra: [0.078 * fat, 0.06 * fat, 0.045 * fat, 0.051 * fat, 0.033 * fat], rl: [0.098, 0.09 * fat, 0.056 * fat, 0.058 * fat, 0.036 * fat], tail: { n: 10, y: 1.0, z: -0.52, len: y ? 1.45 : 1.7, r0: 0.066, r1: 0.017, dir: [0, -0.1, -1] },
    hand: { L: 0.33, w: 0.036, r: 0.0135, fing: 0.66, thumb: 0, hook: 0.4 }, foot: { L: 0.31, w: 0.043, r: 0.0138, fing: 0.38, thumb: 0.36 } });
  const o: V3 = [0, 1.19 * S, 0.6 * S * (y ? 0.86 : 1)], F: Face = { o, L, pitch: 0.06, caps: [0.08, 0.008],
    skull: [[-0.3, 0.33, -0.28, y ? 0.23 : 0.2], [-0.15, 0.4, -0.38, y ? 0.305 : 0.28], [0, 0.43, -0.45, y ? 0.325 : 0.315], [0.1, 0.455, -0.475, 0.325], [0.19, 0.435, -0.47, 0.322], ...dome([0.19, 0.435, -0.47, 0.322], 0.48, -0.02, 1.95)],
    muz: [[0.03, 0.45, 0.1, 0.045], [-0.06, 0.495, 0.1, 0.068], [-0.13, 0.55, 0.1, 0.095], [-0.2, 0.585, 0.1, 0.115], [-0.255, 0.595, 0.1, 0.122], [-0.3, 0.58, 0.1, 0.118]].map(([v, z, k, w]): Cut => [v, y ? lerp(0.44, z, 0.7) : z, k, w]),
    jaw: [[-0.3, 0.565, 0, 0.112], [-0.345, 0.55, 0, 0.108], [-0.4, 0.48, 0, 0.085]].map(([v, z, k, w]): Cut => [v, y ? lerp(0.44, z, 0.7) : z, k, w]),
    lip: [-0.302, -0.012, 0.112], eye: { at: [0.125, 0.0], r: y ? 0.079 : 0.069, open: [0.35, 0.43], wide: 1.16, iris: y ? [0.04, 0.023, 0.014] : [0.055, 0.031, 0.017], irisR: 0.86, lid: mix(dark, pink, 0.12), tilt: 0.1, rim: [0.02, 0.012, 0.011], deep: 0.98 },
    bare: [[0.1, 0.17], [0.05, 0.22], [0, 0.23], [-0.07, 0.2], [-0.14, 0.15], [-0.22, 0.155], [-0.32, 0.15], [-0.38, 0.1], [-0.44, 0]], z0: 0.28, arch: 0.07 }, nz = y ? 0.52 : 0.565;
  const s = face(b, F, (h) => {
    h.ell(0.125, 0.082, 0.412, [0.08, 0.02, 0.045], [0, 0.35, 0.05], 0.05); h.ell(0.125, -0.005, 0.5, [0.075, 0.058, 0.06], [0, 0.2, 0], 0.04, true); if (!y) h.ell(0.175, -0.09, 0.34, [0.075, 0.05, 0.09], [0, -0.4, 0], 0.08); h.ell(0.18, -0.2, 0.15, [0.1, 0.16, 0.18], [0, 0, 0], 0.1);
    // broad flat nose, nostrils far apart that open to the side
    h.mid(-0.14, nz - 0.02, [0.05, 0.05, 0.035], 0.4, 0.035); h.ell(0.056, -0.165, nz - 0.022, [0.04, 0.034, 0.035], [0, 0.5, -0.3], 0.025); h.ell(0.062, -0.172, nz + 0.006, [0.02, 0.026, 0.045], [-0.3, 0.7, -0.4], 0.01, true);
    h.fold([[0.1, -0.13], [0.125, -0.19], [0.145, -0.25]], 0.015, 0.006); h.ell(0.15, -0.3, 0.28, [0.05, 0.1, 0.16], [0.2, -0.25, 0], 0.05); h.ridge([[0.0, -0.286], [0.06, -0.287], [0.11, -0.296]], 0.016, 0.006, 'head', 0.016); h.ridge([[0.0, -0.318], [0.06, -0.32], [0.1, -0.325]], 0.016, 0.007, 'jaw', 0.016);
  }, (h) => {
    const [ex, ev] = F.eye.at, arc = (r: number, a0: number, a1: number, q = 0.8): [number, number][] => Array.from({ length: 6 }, (_, i) => { const a = lerp(a0, a1, i / 5); return [ex + Math.cos(a) * r, ev + Math.sin(a) * r * q]; });
    for (const [r, d] of [[0.088, 0.005], [0.108, 0.005]]) h.fold(arc(r, -2.5, -0.3), 0.008, d, 'head', 0.012); h.fold(arc(0.083, 0.5, 2.5, 0.85), 0.007, 0.005, 'head', 0.012);
  });
  b.both((q, N) => { const e = b.hit(s.H(0.8 * q, 0.0, -0.05), [-q, 0, 0], L); b.j('ear' + N, 'head', e); pinna(b, 'ear' + N, e, [0.2 * q, 1, -0.15], [0.6 * q, 0, -0.85], 0.25 * L, 0.12 * L, [0.07, 0.054, 0.05], [0.11, 0.07, 0.063], { ds: 0.1 }); });
  b.fine = [{ axis: 2, from: o[2] + 0.2 * L, to: o[2] + 0.66 * L, k: 0.195 }, { axis: 1, from: o[1] - 0.44 * L, to: o[1] + 0.14 * L, k: 0.195 }, { axis: 0, from: -0.23 * L, to: 0.23 * L, k: 0.195 }, { axis: 1, from: 0, to: 0.08 * S, k: 0.35 }];
  const blk: RGB = [0.018, 0.0175, 0.02], warm: RGB = [0.06, 0.034, 0.023];
  cover(b, { S, F, s, ds, hand: [0.055, 0.044, 0.042], crease: y ? 0.3 : 0.6, wisps: y ? [900, 0.16] : undefined, stray: [0.062 * f, 0.0004], lipCol: [0.06, 0.02, 0.018], under: [0.03, 0.023, 0.022], fringe: 0.4, gloss: (x, v, z) => 0.5 * smooth(0.1, 0.04, Math.hypot(x, v + 0.15)) * smooth(0.45, 0.5, z),
    crown: (_x, _v, _z, _p, g) => mix(blk, warm, 0.25 * g), coat: (_p, n, bone, g) => mix(blk, warm, sat((/^(hum|rad|scap)/.test(bone) ? 0.12 : 0.05) + 0.3 * g * smooth(-0.5, 0.5, n[1]))),
    face: (x, v, _z, p) => { const bl = blot(p, 0.035 * f), m = smooth(-0.03, -0.13, v) * smooth(0.105, 0.05, x + 0.035 * smooth(-0.17, -0.05, v) - 0.04 * smooth(-0.24, -0.29, v) + 0.05 * (bl - 0.5)), e = eyeD(b, p); let c = mix(dark, pink, sat(m * (0.65 + 0.4 * bl))); c = mix(c, y ? [0.24, 0.17, 0.15] : [0.17, 0.128, 0.114], 0.8 * smooth(2.0, 1.55, e) * (0.8 + 0.4 * bl)); if (Math.hypot(x - 0.062, (v + 0.172) * 0.9) < 0.022) c = [0.02, 0.01, 0.01]; c = mix(mix(c, dark, smooth(-0.32, -0.38, v)), [0.045, 0.035, 0.033], 0.8 * smooth(0.045, 0.085, v)); c = mix(c, [0.2, 0.115, 0.1], (y ? 0.2 : 0.4) * smooth(0.04, 0.015, Math.abs(v + 0.302)) * smooth(0.13, 0.1, x)); return mix(c, [0.025, 0.017, 0.015], 0.9 * smooth(1.22, 1.05, e)); },
    headLen: (x, v, z) => lerp(0.15, 0.95, smooth(0.5, 0.0, z)) - 0.25 * smooth(0.25, 0.4, v) + 0.3 * smooth(0.2, 0.3, x) * smooth(0.1, -0.1, v), len: (p, n, bone) => (/^(rad|tib)/.test(bone) ? 1.15 : /^(car|tar)/.test(bone) ? 0.6 : /^(hum|scap|neck)/.test(bone) ? 1.6 : /^fem/.test(bone) ? 1.35 : /^tail/.test(bone) ? (0.95 - 0.05 * +bone.slice(4)) * (+bone.slice(4) > 6 ? smooth(-0.6, 0, n[1]) : 1) : 1.35 + 0.3 * smooth(0.2, -0.6, n[1])) * cuff(bone, p[1] / S, 0.13, 0.1) });
  b.furLen = 0.033 * (y ? 0.72 : 1); b.aoK = 0.45; b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 6 : 1); b.hair = { n: y ? 127000 : 129000, clump: [0.019 * f, 0.9], w: 0.0008 * (0.5 + 0.5 * f), lift: y ? 0.7 : 0.28, curl: y ? 0.6 : 0.24 }; b.slim = (_p, _n, bone) => (HEAD.test(bone) ? 0.45 : 1); return tidy(b);
}
PRIMATES.spider = { pattern: 0, dark: [0, 0, 0], rough: 0.35, gait: { spine: 0.6, stride: 1.05, kneeOut: 0.35, tail: { up: 1.55, sway: 0.34, droop: -0.42 }, hop: 1 }, build: spider };

/** Long-tailed macaque: grizzled grey-brown coat, pale belly, pink face with a heavy brow, long muzzle, crest on the crown, tail longer than the body. */
function macaque(y: boolean): Body {
  const b = new Body(), f = y ? 0.5 : 1, S = 0.36 * f, pink: RGB = y ? [0.19, 0.125, 0.122] : [0.4, 0.262, 0.22], L = 0.128 * f * (y ? 1.42 : 1), fat = y ? 0.8 : 1, ds = 0.12 * (0.5 + 0.5 * f), gry: RGB = [0.15, 0.115, 0.105];
  frame(b, { stub: y ? 0.84 : 0, S, L, voxel: 0.0112 * f * (y ? 1.18 : 1), k: 0.07, tilt: 0.03, skin: gry, nail: [0.09, 0.07, 0.065], ds,
    trunk: [['hips', -0.6, 1.02, 0.82, 0.09], ['hips', -0.49, 1.12, 0.68, 0.165], ['spine', -0.28, 1.17, 0.6, 0.2 * fat], ['spine', -0.02, 1.185, 0.565, 0.212 * fat], ['chest', 0.2, 1.185, 0.6, 0.2 * fat], ['chest', 0.39, 1.19, 0.69, 0.17 * fat], ['neck1', 0.51, 1.19, 0.82, 0.135]],
    hips: [0.95, -0.42], chest: [0.98, 0.42], neck: [[1.04, 0.5, 0.145], [1.075, 0.59, 0.135], [1.1, 0.67, 0.12]],
    arm: [[0.165, 0.98, 0.42], [0.2, 0.575, 0.315], [0.18, 0.155, 0.415], [0.18, 0.055, 0.49]], leg: [[0.1, 0.93, -0.42], [0.21, 0.5, -0.2], [0.155, 0.13, -0.5], [0.165, 0.042, -0.345]],
    ra: [0.125 * fat, 0.1 * fat, 0.075 * fat, 0.086 * fat, 0.052], rl: [0.17 * fat, 0.138 * fat, 0.085 * fat, 0.085 * fat, 0.055], tail: { n: 10, y: 1.0, z: -0.56, len: y ? 1.75 : 1.95, r0: y ? 0.062 : 0.074, r1: 0.022, dir: [0, -0.6, -1] },
    hand: { L: 0.26, w: 0.046, r: 0.0152, fing: 0.5, thumb: 0.3 }, foot: { L: 0.37, w: 0.05, r: 0.0162, fing: 0.34, thumb: 0.34 } });
  const o: V3 = [0, 1.1 * S, 0.74 * S * (y ? 0.86 : 1)], snout = y ? 0.38 : 0.6, sh = ([v, z, k, w]: number[]): Cut => [y ? v * 0.9 : v * 0.93, lerp(0.47, z, snout), k, y ? w * 0.8 : w], F: Face = { o, L, pitch: 0.08, caps: [0.08, 0.008],
    skull: y ? [[-0.28, 0.35, -0.2, 0.2], [-0.14, 0.42, -0.34, 0.285], [0, 0.45, -0.43, 0.33], [0.1, 0.47, -0.45, 0.338], [0.19, 0.445, -0.44, 0.332], ...dome([0.19, 0.445, -0.44, 0.332], 0.48, -0.02, 1.95)] : [[-0.3, 0.35, -0.25, 0.21], [-0.15, 0.42, -0.36, 0.295], [0, 0.455, -0.4, 0.325], [0.09, 0.495, -0.42, 0.32], [0.15, 0.468, -0.42, 0.31], ...dome([0.15, 0.475, -0.42, 0.31], 0.43, -0.04, 1.75)],
    muz: [[0.05, 0.48, 0.1, 0.045], [-0.08, 0.525, 0.1, 0.07], [-0.18, 0.575, 0.1, 0.105], [-0.27, 0.625, 0.1, 0.142], [-0.34, 0.645, 0.1, 0.162], [-0.395, 0.63, 0.1, 0.162]].map(sh), jaw: [[-0.395, 0.61, 0, 0.152], [-0.445, 0.595, 0, 0.148], [-0.505, 0.51, 0, 0.115]].map(sh),
    lip: [y ? -0.357 : -0.37, -0.02, 0.14], eye: { at: [y ? 0.112 : 0.099, 0], r: y ? 0.076 : 0.067, open: y ? [0.33, 0.4] : [0.31, 0.38], wide: 1.16, iris: y ? [0.065, 0.036, 0.017] : [0.1, 0.066, 0.032], irisR: 0.84, lid: y ? mix(pink, gry, 0.4) : [0.42, 0.3, 0.27], tilt: 0.1, rim: [0.05, 0.03, 0.027], deep: 0.98 },
    bare: [[0.08, 0.19], [0.04, 0.21], [-0.05, 0.21], [-0.16, 0.18], [-0.26, 0.175], [-0.36, 0.175], [-0.44, 0.12], [-0.51, 0]], z0: 0.3 }, nv = y ? -0.255 : -0.262, nz = lerp(0.47, 0.635, snout);
  const s = face(b, F, (h) => {
    if (!y) { h.ell(0.09, 0.088, 0.428, [0.1, 0.022, 0.045], [0, 0.2, 0.05], 0.075); } else h.ell(0.115, 0.09, 0.415, [0.09, 0.022, 0.045], [0, 0.25, 0], 0.045);
    h.ell(0.112, -0.005, 0.525, [0.07, 0.052, 0.06], [0, 0.2, 0], 0.04, true); if (!y) h.ell(0.185, -0.11, 0.36, [0.075, 0.075, 0.1], [0, -0.35, 0], 0.08); h.ell(y ? 0.145 : 0.19, y ? -0.17 : -0.2, y ? 0.33 : 0.34, y ? [0.06, 0.12, 0.1] : [0.07, 0.1, 0.12], [0, -0.3, 0], 0.08); h.ell(y ? 0.14 : 0.19, -0.2, 0.15, [0.12, 0.18, 0.2], [0, 0, 0], 0.1);
    // small nose at the end of a long bridge: two narrow slanted nostrils under a low tip
    h.mid(nv + 0.05, nz - 0.022, [0.034, 0.06, 0.03], 0.3, 0.03); h.ell(0.034, nv + 0.012, nz - 0.012, [0.024, 0.026, 0.025], [0, 0.4, -0.4], 0.02); h.ell(y ? 0.031 : 0.027, nv - 0.004, nz + 0.012, [y ? 0.012 : 0.014, y ? 0.026 : 0.032, 0.045], [-0.6, 0.25, -0.75], 0.006, true);
    h.fold([[0.09, nv + 0.04], [0.13, nv - 0.02], [0.155, nv - 0.08]], 0.018, 0.005); h.ell(y ? 0.12 : 0.16, F.lip[0], 0.32, [0.06, 0.1, 0.18], [0.2, -0.25, 0], 0.06); if (!y) { h.ridge([[0.0, F.lip[0] + 0.015], [0.06, F.lip[0] + 0.014], [0.12, F.lip[0] + 0.004]], 0.014, 0.005, 'head', 0.016); h.ridge([[0.0, F.lip[0] - 0.016], [0.06, F.lip[0] - 0.018], [0.11, F.lip[0] - 0.024]], 0.014, 0.006, 'jaw', 0.016); }
  }, (h) => {
    const [ex, ev] = F.eye.at, arc = (r: number, a0: number, a1: number, q = 0.78): [number, number][] => Array.from({ length: 6 }, (_, i) => { const a = lerp(a0, a1, i / 5); return [ex + Math.cos(a) * r, ev + Math.sin(a) * r * q]; });
    for (const [r, d] of [[0.08, 0.004], [0.104, 0.004]]) h.fold(arc(r, -2.5, -0.3), 0.008, y ? d * 0.6 : d, 'head', 0.012); h.fold(arc(0.075, 0.5, 2.5, 0.85), 0.006, 0.004, 'head', 0.01); if (!y) h.fold([[0.03, 0.03], [0.036, -0.03], [0.055, -0.1]], 0.012, 0.004);
  });
  b.both((q, N) => { const e = b.hit(s.H(0.8 * q, 0.0, -0.06), [-q, 0, 0], L); b.j('ear' + N, 'head', e); pinna(b, 'ear' + N, e, [0.26 * q, 1, -0.15], [0.58 * q, 0, -0.85], 0.27 * L, 0.135 * L * (y ? 1.12 : 1), y ? [0.22, 0.15, 0.135] : [0.12, 0.095, 0.09], y ? [0.26, 0.15, 0.13] : [0.16, 0.11, 0.1], { peak: 0.3, ds: 0.1, fur: 0.004 * f, flare: y ? 0.8 : 0.5 }); });
  b.fine = [{ axis: 2, from: o[2] + 0.2 * L, to: o[2] + 0.75 * L, k: 0.195 }, { axis: 1, from: o[1] - 0.54 * L, to: o[1] + 0.14 * L, k: 0.195 }, { axis: 0, from: -0.23 * L, to: 0.23 * L, k: 0.195 }, { axis: 1, from: 0, to: 0.09 * S, k: 0.35 }];
  const back: RGB = [0.195, 0.17, 0.138], gold: RGB = [0.31, 0.215, 0.115], ink: RGB = [0.09, 0.075, 0.062], pale: RGB = [0.5, 0.465, 0.42], pep = (g: number, a: RGB): RGB => (g < 0.3 ? mix(a, ink, 0.65) : g > 0.72 ? mix(a, gold, 0.6) : a);
  cover(b, { S, F, s, ds, hand: gry, crease: y ? 0.25 : 0.55, wisps: y ? [900, 0.09] : undefined, stray: [0.038 * f, 0.00035], lipCol: y ? [0.1, 0.062, 0.056] : [0.13, 0.065, 0.058], under: y ? [0.2, 0.145, 0.125] : [0.24, 0.16, 0.13],
    crown: (x, v, z, _p, g) => { const cheek = smooth(0.1, -0.08, v), brow = smooth(0.17, 0.125, v) * smooth(0.36, 0.44, z), top = smooth(0.12, 0.26, v); let c = pep(g, mix(mix(back, gold, 0.8 * top), pale, (y ? 0.35 : 0.4) * cheek)); c = mix(c, y ? [0.035, 0.028, 0.026] : ink, y ? smooth(0.2, 0.0, x + 0.12 * (g - 0.5)) * smooth(0.08, 0.17, v) * smooth(0.0, 0.32, z) * 0.85 : 0); return y ? c : mix(c, pale, 0.2 * brow); },
    coat: (p, n, bone, g) => { const u = p[1] / S, belly = smooth(0.4, -0.35, n[1]) * smooth(1.02, 0.74, u), inner = /^(hum|rad|fem|tib)/.test(bone) ? 0.8 * smooth(0.1, -0.6, Math.sign(p[0]) * n[0]) : 0, front = /^(chest|neck)/.test(bone) ? smooth(0.3, 0.8, n[2] - 0.4 * n[1]) : 0, w = sat(Math.max(belly, inner, front)); return mix(pep(g, mix(back, [0.25, 0.215, 0.17], smooth(1.0, 0.6, u))), pale, w * 0.9); },
    face: (x, v, z, p) => { const e = eyeD(b, p), cheek = smooth(0.1, 0.17, x) * smooth(0, -0.12, v) * smooth(-0.36, -0.2, v); const bl = blot(p, 0.03 * f); let c = mix(mix(pink, y ? [0.17, 0.12, 0.112] : [0.36, 0.27, 0.245], 0.75 * bl), y ? [0.2, 0.13, 0.12] : [0.32, 0.23, 0.2], cheek * 0.7); c = mix(c, y ? c : [0.56, 0.34, 0.29], smooth(0.12, 0.04, Math.abs(v + 0.32)) * 0.5); if (!y) c = mix(mix(c, [0.52, 0.42, 0.4], 0.7 * smooth(2.0, 1.4, e) * smooth(-0.02, 0.03, v)), [0.27, 0.225, 0.21], smooth(0.035, 0.06, v)); if (Math.hypot((x - (y ? 0.031 : 0.027)) * 1.7, v - nv + 0.004) < 0.022) c = [0.05, 0.022, 0.02]; return mix(c, [0.045, 0.028, 0.025], 0.9 * smooth(1.2, 1.04, e)); },
    headLen: (x, v, z) => lerp(0.18, 0.85, smooth(0.5, -0.02, z)) + 0.4 * smooth(0.18, 0.28, x) * smooth(0.05, -0.12, v), len: (p, n, bone) => (/^(rad|tib)/.test(bone) ? 0.9 : /^(car|tar)/.test(bone) ? 0.6 : /^(hum|fem)/.test(bone) ? 1.0 : /^neck/.test(bone) ? 1.5 : /^tail/.test(bone) ? 1.05 - 0.06 * +bone.slice(4) : 1.1 - 0.2 * smooth(0.2, -0.6, n[1])) * cuff(bone, p[1] / S, 0.11, 0.1) });
  // a small peak on the crown; thin pale hairs round the mouth
  const r = rng(9), at = (x: number, v: number) => s.on(x, v); for (let i = 0; i < (y ? 160 : 420); i++) { const a = (r() + r() - 1) * (y ? 0.11 : 0.07), c = (r() - 0.5) * 0.16; b.strand('head', s.H(a, 0.42, -0.04 + c), s.D(-a * 4 + (r() - 0.5) * 0.5, 0.8, -0.55 - c * 3), (y ? 0.05 : 0.11) * L * (0.4 + 0.9 * r()), 0.0004, r() < 0.4 ? ink : gold, 0.6, (r() - 0.5) * 0.5); }
  b.both((q) => { for (let i = 0; i < (y ? 0 : 60); i++) { const u = r(), l = F.lip[0]; b.strand('head', at((0.03 + 0.13 * u) * q, l + 0.02 + 0.07 * r()), s.D((0.3 + u) * q, -0.7, 0.1), 0.05 * L * (0.4 + r()), 0.00022 * (0.6 + 0.4 * f), pale, 0.25, 0.3 * (r() - 0.5)); b.strand('jaw', at((0.14 * u) * q, l - 0.03 - 0.07 * r()), s.D(0.5 * u * q, -0.9, 0.0), 0.06 * L * (0.4 + r()), 0.00022 * (0.6 + 0.4 * f), pale, 0.25, 0.3 * (r() - 0.5)); } });
  b.furLen = 0.0215 * (y ? 0.75 : 1); b.aoK = 0.45; b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 6 : 1); b.hair = { n: y ? 126000 : 128000, clump: [0.013 * f, 0.7], w: 0.0007 * (0.5 + 0.5 * f), lift: y ? 0.55 : 0.25, curl: y ? 0.5 : 0.15 }; b.slim = (_p, _n, bone) => (HEAD.test(bone) ? 0.45 : 1); return tidy(b);
}
PRIMATES.macaque = { pattern: 0, dark: [0, 0, 0], rough: 0.5, gait: { spine: 0.7, stride: 1.05, kneeOut: 0.12, tail: { up: -0.12, sway: 0.2, droop: -0.12 }, hop: 0.8 }, build: macaque };
