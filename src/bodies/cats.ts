import { Body, M, add, cross, mixV, norm, sub, type RGB, type Spot, type V3 } from './sdf';
import { beast, headSpace, sight } from './beast';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
interface Cat {
  sh: number; /** Head length nose to neck. */ L: number; coat: RGB; flank: RGB; white: RGB; bridge: RGB; nose: RGB; iris: RGB; irisR: number; ear: [number, number]; /** Widths: muzzle, cheeks, trunk, legs, paws. */ muz: number; /** Length of the muzzle, 1 = tiger. */ short: number; /** Height of the skull. */ dome: number; /** Extra length of the neck, in shoulder heights. */ neck?: number; cheek: number; heavy: number; /** Length of the trunk, 1 = tiger. */ long: number; /** How much lower the belly hangs. */ low: number; leg: number; paw: number;
  /** Height of the head joint, pitch of the face. */ hy: number; pitch: number; tail: number; tailR: number; hair: number; ruff: number; strands: number; /** Coat marks: distance of rosettes and size of the spots, in shoulder heights; 0 = stripes. */ gap: number; blobs: [number, number]; spot: number;
}
const LEGS = /^(rad|car|toe|tib|tar|pto)/, HEAD = /^(head|jaw|eye|lid|ear|mouth)/;

/** Soft cat foot without visible claws: four round toes, the middle ones in front. */
function paw(b: Body, bone: string, r: number, len: number) {
  const t = b.at(bone), y = t[1]; b.ell(bone, [t[0], y * 1.02, t[2] + r * 0.12], [r * 0.9, y * 1.02, r * 1.1 * len], [0.14, 0, 0], { k: r * 0.45 });
  for (let i = 0; i < 4; i++) { const u = (i - 1.5) / 1.5, a = Math.abs(u); b.ell(bone, [t[0] + u * r * 0.7, y * 0.6, t[2] + r * (1.12 * len - a * 0.3)], [r * 0.27, y * 0.64, r * 0.54], [0.3, u * 0.22, 0], { k: r * 0.045 }); b.ell(bone, [t[0] + u * r * 0.76, y * 0.38, t[2] + r * (1.33 * len - a * 0.34)], [r * 0.25, y * 0.42, r * 0.25], [0, 0, 0], { k: r * 0.06 }); }
  for (const u of [-1, 0, 1]) b.cone(bone, [t[0] + u * r * 0.46, y * 1.32, t[2] + r * (0.95 * len - Math.abs(u) * 0.1)], [t[0] + u * r * 0.5, y * 0.2, t[2] + r * (1.62 * len - Math.abs(u) * 0.22)], r * 0.02, r * 0.045, { cut: true, k: r * 0.08 });
}
function cat(c: Cat, y: boolean): Body {
  if (y) { const buff: RGB = c.gap ? [0.3, 0.245, 0.175] : [0.38, 0.21, 0.09], t = c.gap ? 0.45 : 0.2; c = { ...c, coat: mix(c.coat, buff, t), flank: mix(c.flank, mix(buff, c.white, 0.35), t), spot: c.spot * 0.9, gap: c.gap * 0.86 }; } const b = new Body(), f = y ? 0.5 : 1, S = c.sh * f, hv = c.heavy * (y ? 1.06 : 1), leg = c.leg * (y ? 1.28 : 1), L = c.L * f * (y ? 1.36 : 1), tz = (z: number) => (z < 0.38 ? 0.38 + (z - 0.38) * c.long * (y ? 0.88 : 1) : z); b.voxel = 0.0138 * (y ? 0.63 : 1) * (c.sh / 0.7); b.furLen = c.hair * (y ? 0.95 : 1);
  const bl = c.low + (y ? 0.045 : 0), zf = 0.38, zr = tz(-0.4), hd: [number, number] = [c.hy + (y ? 0.01 : 0), (y ? 0.72 : 0.79) + (c.neck ?? 0)], nk = y ? 0.055 : 0;
  beast(b, {
    sh: S, zf, zr, hh: 1.04, tilt: 0, caps: [0.045, 0.05],
    trunk: [['hips', tz(-0.575), 0.92, 0.64, 0.08 * hv], ['hips', tz(-0.5), 0.995, 0.57, 0.145 * hv], ['hips', tz(-0.36), 1.025, 0.51 - bl, 0.168 * hv], ['spine', tz(-0.16), 1.0, 0.46 - bl, 0.178 * hv], ['spine', tz(0.06), 0.985, 0.42 - bl, 0.192 * hv], ['chest', 0.25, 0.985, 0.385 - bl * 0.5, 0.198 * hv], ['chest', 0.4, 0.99, 0.4, 0.186 * hv], ['neck1', 0.53 - nk * 0.3, 0.99, 0.485, 0.165 * hv], ['neck1', 0.63 - nk, 0.995 + nk, 0.56 - nk, (0.15 + nk * 0.4) * hv], ['neck2', 0.72 - nk + (c.neck ?? 0) * 0.7, 1.0 + c.hy - 0.92 + nk * 1.6, 0.625 - nk, (0.14 + nk * 0.6) * hv], ['head', 0.8 - nk + (c.neck ?? 0), 0.99 + c.hy - 0.92 + nk * 2, 0.67 - nk * 0.6, (0.132 + nk * 0.7) * hv]],
    neck: [0.8, 0.54], head: hd,
    fore: [0.165 * hv, 0.125 * hv, 0.096 * leg, 0.072 * leg, 0.045 * leg, 0.047 * leg], hind: [0.195 * hv, 0.112 * leg, 0.086 * leg, 0.046 * leg, 0.045 * leg], stance: 0.135, hstance: 0.13,
    fy: [0.46, 0.17, 0.055], hy: [0.52, 0.265, 0.055], fz: [0.09, -0.055, -0.01, 0.045], hz: [0.065, -0.17, -0.12],
    tail: { n: 7, y: 0.86, z: tz(-0.55), len: c.tail * (y ? 0.82 : 1), r0: c.tailR * 1.25, r1: c.tailR * 0.9, dir: [0, -0.7, -0.71] },
  });
  const Y = (v: number) => v * S, kk = 0.05 * S;
  b.both((q, N) => {
    const hu = b.at('hum' + N), el = b.at('rad' + N), fm = b.at('fem' + N), kn = b.at('tib' + N), ho = b.at('tar' + N);
    // top of the shoulder blade, breast, point of the elbow, thigh down to the knee, back of the thigh, calf
    b.ell('scap' + N, [q * Y(0.055), Y(0.9), Y(zf - 0.11)], [Y(0.055), Y(0.095), Y(0.15)], [0.25, 0, q * 0.2], { k: kk * 1.4 }); b.ell('chest', [q * Y(0.055), Y(0.56), Y(zf + 0.1)], [Y(0.1 * hv), Y(0.13), Y(0.1)], [0.2, 0, 0], { k: kk * 1.4 });
    b.ell('rad' + N, add(el, [0, Y(0.01), -Y(0.045 * leg)]), [Y(0.045 * leg), Y(0.05), Y(0.045 * leg)], [0, 0, 0], { k: kk * 0.6 }); b.ell('hum' + N, add(mixV(hu, el, 0.6), [q * Y(0.012), 0, -Y(0.01)]), [Y(0.09 * leg), Y(0.17), Y(0.125 * leg)], [0.25, 0, 0], { k: kk });
    b.ell('fem' + N, add(mixV(fm, kn, 0.62), [q * Y(0.02), Y(0.01), -Y(0.02)]), [Y(0.11 * hv), Y(0.215), Y(0.165)], [-0.2, 0, 0], { k: kk }); b.ell('tib' + N, add(mixV(kn, ho, 0.2), [0, Y(0.02), -Y(0.035)]), [Y(0.075 * leg), Y(0.13), Y(0.1 * leg)], [0.62, 0, 0], { k: kk * 0.8 }); b.cone('tar' + N, add(ho, [0, Y(0.012), -Y(0.018)]), add(ho, [0, -Y(0.12), Y(0.025)]), Y(0.045 * leg), Y(0.045 * leg), { k: kk * 0.4 });
    b.cone('tib' + N, add(fm, [q * Y(0.015), -Y(0.13), -Y(0.095)]), add(ho, [0, Y(0.09), -Y(0.005)]), Y(0.08 * leg), Y(0.045 * leg), { k: kk * 1.1 });
    // hollows behind the shoulder and in front of the thigh
    b.ell('chest', [q * Y((y ? 0.27 : 0.25) * hv), Y(0.66), Y(0.12)], [Y(0.055), Y(0.2), Y(0.07)], [0.15, 0, 0], { cut: true, k: kk * 1.6 }); b.ell('hips', [q * Y((y ? 0.26 : 0.233) * hv), Y(0.68), Y(tz(-0.2))], [Y(0.05), Y(0.14), Y(0.07)], [-0.3, 0, 0], { cut: true, k: kk * 1.6 });
    paw(b, 'toe' + N, 0.093 * S * c.paw * (y ? 1.17 : 1), 1); paw(b, 'pto' + N, 0.084 * S * c.paw * (y ? 1.17 : 1), 0.95);
  });
  // ---- head: outline from side and front photos, in head lengths; origin at the skull base, nose at z = 1 ----
  const short = c.short * (y ? 0.56 : 0.76), o = add(b.at('head'), [0, -0.01 * S, 0]), P = c.pitch * (y ? 0.9 : 1), hs = headSpace(o, L, P), { H, R, T, D, sec } = hs, k = 0.06 * L, mz = c.muz * (y ? 0.88 : 1), nw = Math.sqrt(mz), dm = c.dome * (y ? 1.14 : 1), ck = c.cheek, Z = (z: number) => (z < 0.5 ? z : 0.5 + (z - 0.5) * short);
  b.loft(-P, [sec(-0.14, 0.27 * dm, -0.2, 0.25 * ck), sec(0.04, 0.39 * dm, -0.28, 0.33 * ck), sec(0.22, 0.44 * dm, -0.3, 0.37 * ck), sec(0.38, 0.42 * dm, -0.285, 0.365 * ck), sec(0.5, 0.345 * (y ? 1.12 : 1), -0.255, 0.325 * ck), sec(Z(0.6), 0.245, -0.235, 0.245, 2.2), sec(Z(0.7), 0.175, -0.22, 0.185 * mz, 2.4), sec(Z(0.8), 0.13, -0.21, 0.17 * mz, 2.6), sec(Z(0.9), 0.09, -0.19, 0.155 * mz, 2.8)], 0.1 * L, 0.05 * L, { k: k * 1.5 });
  b.loft(-P, [sec(0.5, 0.3, -0.05, 0.1, 3), sec(Z(0.6), 0.262, -0.05, 0.118, 3.6), sec(Z(0.75), 0.19, -0.05, 0.12 * nw, 4), sec(Z(0.905), 0.108, -0.05, 0.118 * nw, 4)], 0.05 * L, 0.02 * L, { k: 0.045 * L });
  b.j('jaw', 'head', H(0, -0.12, 0.2)); b.j('mouth', 'head', H(0, -0.2, Z(0.92)));
  b.loft(-P, [sec(0.06, -0.06, -0.37, 0.23 * ck, 2.2, 'jaw'), sec(0.3, -0.08, -0.395, 0.235 * ck, 2.2, 'jaw'), sec(0.54, -0.1, -0.38, 0.195 * mz, 2.3, 'jaw'), sec(Z(0.74), -0.1, -0.355, 0.158 * mz, 2.5, 'jaw'), sec(Z(0.88), -0.1, -0.325, 0.125 * mz, 2.5, 'jaw')], 0.1 * L, 0.05 * L, { k: 0.018 * L });
  const eye0: V3 = [0.168, 0.195, Z(0.61)];
  b.both((q, N) => {
    // whisker pads, cheek bone, jaw muscle, brow, side of the nose bridge
    b.ell('head', H(0.1 * mz * q, -0.118, Z(0.845)), R(0.108 * mz, 0.088, 0.105), T(0.15, q * 0.35, q * -0.12), { k: k * 0.5 }); b.ell('head', H(0.15 * q, -0.02, y ? 0.52 : 0.57), R(0.12, 0.15, 0.15), T(0.35, q * 0.25, 0), { k: k * 1.4 }); if (c.ruff > 1) b.ell('head', H((y ? 0.27 : 0.345) * ck * q, y ? -0.13 : -0.19, 0.08), R(y ? 0.1 : 0.165, 0.27, 0.14), T(0.2, q * -0.4, 0), { k: k * 1.6 }); b.ell('head', H(0.265 * ck * q, 0.02, 0.46), R(0.085, 0.08, 0.15), T(0.1, q * -0.6, 0), { k: k * 1.2 }); b.ell('head', H(0.25 * ck * q, -0.13, 0.24), R(0.14, 0.2, 0.2), T(0, 0, 0), { k: k * 1.2 });
    b.ell('head', H(0.175 * q, 0.262, 0.545), R(0.1, y ? 0.018 : 0.026, 0.065), T(0.6, q * 0.3, q * (y ? 0.05 : -0.22)), { k: k * 1.4 });
    const [el, ew] = y ? [c.ear[0] * 1.2, c.ear[1] * 1.2] : c.ear, eu = y ? 0.2 : 0.265 * dm, ex = (y ? 0.32 : 0.292) * ck, eb = H((ex + 0.003) * q, eu + 0.02, 0.15), ax = D((y ? 0.85 : 0.74) * q, y ? 0.6 : 0.7, -0.05), fc = D(0.42 * q, 0.12, 0.9); b.j('ear' + N, 'head', eb); b.ell('ear' + N, H((ex - 0.02) * q, eu + 0.01, 0.14), R(0.13, 0.08, 0.085), T(0, 0, q * -0.6), { k: k * 1.4 });
    b.ear('ear' + N, H(ex * q, eu, 0.15), ax, fc, el * L, ew * L, INK, [0.66, 0.48, 0.32], 0.95, 0.62, undefined, { hollow: [0.34, 0.21, 0.135], fur: c.hair * 0.35, bend: 0.06, spot: c.white, inside: 0.11 * L, edge: mix(c.coat, INK, 0.45) });
    for (let i = 0; i < 170; i++) { const t = ((i * 0.618) % 1), s = ((i * 0.381) % 1) - 0.5; b.strand('ear' + N, add(add(H(ex * q, eu, 0.15), ax, (0.12 + 0.62 * t) * el * L), norm(cross(fc, ax)), (0.72 - 0.35 * Math.abs(s)) * ew * L * (i % 4 ? q : -q)), norm(add(add(ax, fc, 0.5), norm(cross(fc, ax)), (i % 4 ? -q : q) * (0.7 + s))), (0.1 + 0.07 * s) * el * 4 * L, 0.0004 * (0.5 + 0.5 * f), [0.27, 0.2, 0.135], 0.4, 0.3 * s); }
    // whiskers in four rows, long hairs over the eye
    for (let i = 0; i < 24; i++) { const row = i % 4, u = Math.floor(i / 4) / 5, p = H((0.13 + 0.05 * (1 - u)) * mz * q, -0.055 - row * 0.032, Z(0.87 - u * 0.16)); b.strand('head', p, D(0.95 * q, -0.1 - row * 0.12, -0.12 - u * 0.5), (0.4 + 0.4 * u) * L * (0.7 + 0.4 * ((i * 7) % 5) / 5), 0.0006 * (0.6 + 0.4 * f), [0.8, 0.78, 0.74], 0.12, 0.16); }
    for (let i = 0; i < 3; i++) b.strand('head', H(0.16 * q, 0.31, 0.5), D(0.5 * q + 0.25 * i * q, 0.75, 0.35), (0.16 + 0.05 * i) * L, 0.0005, [0.7, 0.68, 0.64], 0.3, 0.2);
    // canines, hidden while the mouth is shut
    b.tube('head', [H(0.05 * mz * q, -0.1, Z(0.76)), H(0.05 * mz * q, -0.17, Z(0.765)), H(0.048 * mz * q, -0.225, Z(0.75))], [0.022 * L, 0.017 * L, 0.003 * L], [0.78, 0.72, 0.58], M.horn, 8); b.tube('jaw', [H(0.062 * mz * q, -0.24, Z(0.8)), H(0.064 * mz * q, -0.17, Z(0.81)), H(0.06 * mz * q, -0.11, Z(0.795))], [0.018 * L, 0.014 * L, 0.003 * L], [0.78, 0.72, 0.58], M.horn, 8);
  });
  const nz = Z(0.945); b.ell('jaw', H(0, -0.272, Z(0.885)), R(0.108 * mz, 0.065, 0.06), T(0, 0, 0), { k: 0.03 * L });
  b.cone('head', H(0, -0.04, nz + 0.012), H(0, -0.2, nz - 0.005), 0.006 * L, 0.008 * L, { cut: true, k: 0.014 * L, col: [0.05, 0.03, 0.028] });
  const rel = (p: V3): V3 => { const q = hs.rel(p); return q[2] < 0.5 ? q : [q[0], q[1], 0.5 + (q[2] - 0.5) / short]; }, er = 0.052 * (y ? 1.16 : 1); let E = eye0;
  /** Colour of the face without its dark marks. */
  const face = (p: V3, jaw: boolean): RGB => {
    const [x, u, z] = rel(p), dx = x - E[0], du = u - E[1], blob = (cx: number, cu: number, rx: number, ru: number) => smooth(1, 0.45, Math.hypot((dx - cx) / rx, (du - cu) / ru)), stripe = c.gap === 0; let col = mix(mix(c.coat, c.white, 0.18 * smooth(0.12, 0.17, x) * smooth(0.56, 0.68, z)), y ? mix(c.bridge, c.coat, 0.75) : c.bridge, smooth(0.14, 0.09, x) * smooth(0.45, 0.62, z) * smooth(-0.02, 0.06, u));
    const pad = smooth(-0.01, -0.08, u) * smooth(0.66, 0.78, z), near = smooth(0.15, 0.06, Math.abs(z - E[2] + 0.02)), under = near * blob(0.03, -0.074, 0.135, stripe ? 0.056 : 0.046), ox = (dx - 0.035) * 0.88 + (du - 0.092) * 0.47, ou = (du - 0.092) * 0.88 - (dx - 0.035) * 0.47, over = smooth(1.15, 0.25, Math.hypot(ox / (stripe ? 0.15 : 0.1), ou / (stripe ? 0.095 : 0.052))) * smooth(-0.09, -0.04, dx), cheek = smooth(-0.0, -0.14, u - 0.2 * (z - 0.4) - (stripe ? 0.09 : 0)) * smooth(0.02, 0.2, z) * smooth(0.66, 0.52, z), side = stripe ? smooth(0.21, 0.27, x) * smooth(0.6, 0.42, z) * smooth(0.3, 0.1, u) * smooth(-0.02, 0.14, z) * 0.75 : 0;
    const w = Math.max(jaw ? smooth(-0.16, -0.24, u) : 0, pad * 0.92, under * 0.9, over * (z > 0.3 ? (y ? 0.4 : stripe ? 0.85 : 0.34) : 0), cheek * 0.85, side); col = mix(mix(col, c.white, sat(w)), INK, 0.92 * smooth(0.012, 0.006, Math.abs(u + 0.2 + 0.1 * (0.95 - z))) * smooth(0.55, 0.62, z)); return col;
  };
  const lidLen = 0.35; b.bare = [1.02, 0.95, 1.7];
  leather(b, c, H, D, L, nz); b.both((q) => b.ell('head', H(0.07 * q, 0.03, nz + 0.01), R(0.046, 0.027, 0.075), T(0, 0, q * 0.3), { cut: true, k: 0.006 * L, mat: M.wet, col: [0.006, 0.004, 0.004] })); sight(b, H(...eye0), D(0.33, 0.13, 0.93), er * L, { iris: y ? [0.1, 0.125, 0.14] : c.iris, lid: INK, open: y ? [0.62, 0.52] : [0.27, 0.56], irisR: c.irisR, tilt: y ? 0.1 : 0.3, rim: [0.012, 0.009, 0.009], wide: 1.25, deep: 0.68, socket: y ? 1 : 0.8, furred: { col: (p) => { const q = rel(p); return mix(face(p, false), INK, Math.max(0.3, /* the inner corner runs into the tear line */ 0.95 * smooth(-0.45, -0.8, (q[0] - E[0]) / er) * smooth(0.25, 0, (q[1] - E[1]) / er))); }, len: c.hair * lidLen, rim: 0.2, gaze: D(0.27, 0.13, 0.95), gloss: true, arch: y ? 0.75 : 0.25 } }); E = rel(b.eyes[0].pos);
  b.fine = [{ axis: 2, from: o[2] + 0.34 * L, to: o[2] + 1.1 * L, k: 0.3 }, { axis: 0, from: -0.2 * L, to: 0.2 * L, k: 0.7 }, { axis: 1, from: 0, to: 0.1 * S, k: 0.5 }, { axis: 1, from: o[1] - 0.7 * L, to: o[1] + 0.35 * L, k: 0.55 }];

  const q3 = (p: V3): V3 => [Math.abs(p[0]) / S, p[1] / S, p[2] / S];
  b.paint = (p, n, bone) => {
    if (HEAD.test(bone)) return face(p, bone === 'jaw');
    const [, u, z] = q3(p), belly = smooth(0.12, -0.5, n[1]) * smooth(0.72, 0.5, u), inner = LEGS.test(bone) || /^(hum|fem)/.test(bone) ? smooth(0.1, -0.7, Math.sign(p[0]) * n[0]) * 0.55 : 0, chest = /^(chest|neck)/.test(bone) ? smooth(0.45, 0.95, n[2] - n[1] * 0.6) * smooth(0.8, 0.62, u) : 0, low = smooth(0.92, 0.5, u) * 0.6, pale = /^(spine|hips|chest)/.test(bone) ? 0.7 * smooth(0.6, 0.44, u) : 0;
    let col = mix(mix(c.coat, c.flank, low), c.white, sat(Math.max(belly, inner, chest, pale, /^(toe|pto)/.test(bone) ? (c.gap ? 0.3 : 0.5) * smooth(0.09, 0.02, u) : 0))); if (/^(toe|pto)/.test(bone)) col = mix(col, [0.09, 0.06, 0.04], 0.45 * smooth(0.022, 0.006, u)); if (/^tail/.test(bone)) col = mix(col, c.white, 0.55 * smooth(0.2, -0.7, n[1]) + 0.3 * smooth(0.5, 0.9, Math.hypot(u - 0.86, z + 0.55) / c.tail)); return col;
  };
  b.mark = (_p, _n, bone) => [0, 1, /^(spine|chest|hips)/.test(bone) ? 1 : /^neck/.test(bone) ? 0.5 : 0, HEAD.test(bone) ? 0.5 : 1];
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) { const [x, u, z] = rel(p); return (y ? 1 : 0.85) * lerp(1, 0.28, smooth(0.25, 0.66, z)) * lerp(1, 0.65, smooth(0.2, 0.32, u)) * (/^ear/.test(bone) ? 0.6 : 1) + c.ruff * (y ? 0.45 : 1) * smooth(0.22, 0.32, x) * smooth(0.27, 0.12, z) * smooth(0.2, -0.05, u) + (bone === 'jaw' ? 0.5 * smooth(0.72, 0.85, z) * smooth(-0.24, -0.32, u) : 0); } const [, u] = q3(p); return (/^(toe|pto)/.test(bone) ? (y ? 0.5 : 0.42) : LEGS.test(bone) ? (y ? 0.8 : 0.5) : /^neck/.test(bone) ? 1.1 + 0.5 * c.ruff * smooth(0.6, 0.8, p[2] / S) : /^tail/.test(bone) ? (y ? 1.35 : 1) : 0.8) + 0.9 * smooth(-0.2, -0.8, n[1]) * smooth(0.62, 0.45, u); };
  b.comb = (p, _n, bone) => { if (!HEAD.test(bone) || /^ear/.test(bone)) return null; const [x, u, z] = rel(p), rf = smooth(0.3, 0.12, z) * smooth(0.18, -0.02, u) * smooth(0.18, 0.28, x); if (rf > 0.5) return norm(D(Math.sign(p[0]) * 0.55, -0.75, -0.7)); return norm(D(Math.sign(p[0]) * (0.25 + 1.2 * smooth(0.6, 0.85, z)) * Math.min(1, x * 14), z > 0.62 && u < 0.06 ? -0.5 : 0.3 - 0.8 * smooth(0.1, -0.2, u), z > 0.72 && u < 0.05 ? -0.35 : -1)); };
  b.slim = (p, _n, bone) => (HEAD.test(bone) && !/^ear/.test(bone) ? lerp(1, 0.55, smooth(0.15, 0.55, rel(p)[2])) : 1); b.thick = (p, _n, bone) => (HEAD.test(bone) ? (onNose(rel(p), 0.945) ? 0 : 3) + 2 * smooth(0.45, 0.65, rel(p)[2]) : LEGS.test(bone) ? 1.2 : 1); b.hair = { n: c.strands, w: 0.00105 * (y ? 0.56 : 1) * (c.sh / 0.7), lift: y ? 0.33 : 0.2, curl: y ? 0.18 : 0.06 };
  b.inkFuzz = y ? (c.gap ? 0.0018 : 0.0013) : 0.001; b.hinge = (p) => { const [, u, z] = rel(p); if (z < 0.1 || u > 0.12) return null; if (z > 0.6) return u < -0.2 - 0.1 * (0.95 - z) ? 1 : 0; const w = lerp(0.16, 0.002, smooth(0.42, 0.6, z)); return smooth(w, -w, u + 0.2 + 0.1 * (0.95 - z)) * smooth(0.12, 0.5, z); };
  mouth(b, H, Z);
  b.stencil = (some) => { faceInk(b, c, H, L, mz, Z, E, er, y); toeInk(b, S); tailInk(b, c, S); if (!c.gap) stripes(b, H, D, S, L, y); else spots(b, c, some, S, L, y, rel, E, er); }; return b;
}
/** Half width of the nose leather at height u: a wide top with round corners, narrowing to the groove of the lip. */
const noseW = (u: number) => (u > 0.05 ? 0.108 * Math.sqrt(Math.max(0, 1 - ((u - 0.05) / 0.042) ** 2 * 0.5)) : lerp(0.108, 0.012, Math.pow(sat((0.05 - u) / 0.1), 0.8)));
const onNose = ([x, u, z]: V3, nz: number) => z > nz - 0.09 && u < 0.09 && u > -0.05 && x < noseW(u) + 0.004;
/** Nose leather as a fine patch of its own on the front of the muzzle, with comma nostrils that open to the side. */
function leather(b: Body, c: Cat, H: (x: number, u: number, z: number) => V3, D: (x: number, u: number, z: number) => V3, L: number, nz: number) {
  const N = 28, K = 18, back = D(0, 0, -1), id = b.id('head'), P: V3[] = [], C: RGB[] = [];
  for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) {
    const u = lerp(0.091, -0.052, k / K), s = (i / N) * 2 - 1, x = s * noseW(u), a = Math.abs(x), edge = Math.max(Math.abs(s) ** 8, smooth(0.86, 1, k / K), smooth(0.1, 0, k / K)), nx = a - 0.068, nu = u - 0.03 - 0.35 * Math.max(0, nx), hole = Math.exp(-((nx / 0.032) ** 2 + (nu / (0.014 + 0.007 * smooth(-0.02, 0.02, nx))) ** 2)), wing = Math.exp(-(((a - 0.07) / 0.04) ** 2 + ((u - 0.056) / 0.018) ** 2));
    P.push(add(b.hit(H(x, u, nz + 0.2), back), back, L * (0.012 * edge - 0.006 + 0.034 * hole - 0.007 * wing + 0.007 * Math.exp(-((x / 0.007) ** 2)) * smooth(0.05, 0.02, u)))); const peb = 0.78 + 0.44 * Math.abs((Math.sin(i * 127.1 + k * 311.7) * 43758.5) % 1); C.push(mix(mix(c.nose.map((v) => v * peb) as RGB, INK, 0.94 * Math.max(smooth(0.5, 0.85, Math.abs(s)), smooth(0.02, -0.045, u) * 0.75, smooth(0.066, 0.084, u) * 0.85)), [0.006, 0.004, 0.004], smooth(0.25, 0.6, hole)));
  }
  const at = (k: number, i: number) => P[Math.min(K, Math.max(0, k)) * (N + 1) + Math.min(N, Math.max(0, i))], s0 = b.ex.length; P.forEach((p, q) => { const k = Math.floor(q / (N + 1)), i = q % (N + 1), n = norm(cross(sub(at(k + 1, i), at(k - 1, i)), sub(at(k, i + 1), at(k, i - 1)))); b.vert(p, n, C[q], M.skin, id, 0, 0.95, D(0, 1, 0), [0, 0, 0, 0.32]); });
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const q = s0 + k * (N + 1) + i; b.exI.push(q, q + N + 1, q + 1, q + 1, q + N + 1, q + N + 2); }
}
/** Lining of the mouth, hidden while it is shut: palate on the head, floor and tongue on the jaw, dark towards the throat. */
export function mouth(b: Body, H: (x: number, u: number, z: number) => V3, Z: (z: number) => number, lip = (z: number) => -0.2 - 0.1 * (0.95 - z)) {
  const o = H(0, 0, 0), L = Math.hypot(...sub(H(0, 0, 1), o)); for (const [bone, lift, top] of [['head', 0.03, 0], ['jaw', -0.03, 0], ['jaw', 0.012, 1]] as [string, number, number][]) {
    const id = b.id(bone), s0 = b.ex.length, N = 8, K = 10; for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const z = lerp(top ? 0.84 : 0.9, 0.36, k / K), s = (i / N) * 2 - 1, line = lip(z), side = b.hit(H(0.6, line, Z(z)), [-1, 0, 0])[0] / L, w = top ? Math.min(0.075, side * 0.6) * Math.sqrt(sat(k / 2.5 + 0.12)) : side * 0.93, dome = top ? 0.03 * (1 - s * s) : lift > 0 ? 0.035 * (1 - s * s) : -0.03 * (1 - s * s), dk = smooth(0.75, 0.42, z); b.vert(H(s * w, line + lift + dome, Z(z)), [0, lift > 0 && !top ? -1 : 1, 0], mix(top ? [0.42, 0.17, 0.16] : [0.3, 0.12, 0.115], [0.02, 0.008, 0.008], dk), M.mouth, id, 0, lerp(0.7, 0.2, dk)); }
    for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const q = s0 + k * (N + 1) + i; b.exI.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1); }
  }
}
const INK: RGB = [0.014, 0.011, 0.009];
/** Lines every big cat has: rim and corner of the eye, lips, rows of dots where the whiskers grow. */
function faceInk(b: Body, c: Cat, H: (x: number, u: number, z: number) => V3, L: number, mz: number, Z: (z: number) => number, E: V3, er: number, young: boolean) {
  const line = (pts: V3[], r0: number, r1: number) => { const s = pts.map((p) => b.onSkin(p)); s.slice(1).forEach((p, i) => b.ink(s[i], p, lerp(r0, r1, i / (s.length - 1)) * L, lerp(r0, r1, (i + 1) / (s.length - 1)) * L)); };
  b.both((q) => {
    const e = b.eyes[q > 0 ? 0 : 1], ex = norm(cross([0, 1, 0], e.dir)), ey = cross(e.dir, ex), eye = (x: number, u: number) => b.hit(add(add(add(e.pos, ex, x * q * e.r), ey, u * e.r), e.dir, e.r * 3), [-e.dir[0], -e.dir[1], -e.dir[2]]), seg = (l: number[][], w: number[]) => l.slice(1).forEach((p, i) => b.ink(eye(l[i][0], l[i][1]), eye(p[0], p[1]), w[i] * er * L, w[i + 1] * er * L));
    const rimP = (x: number, u: number, d: number) => add(add(add(e.pos, ex, x * q * e.r), ey, u * e.r), e.dir, d * e.r); b.ink(rimP(-0.96, -0.3, 0.55), rimP(-1.2, -0.55, 0.62), 0.3 * e.r, 0.34 * e.r); b.ink(rimP(-1.2, -0.55, 0.62), eye(-1.3, -0.7), 0.34 * e.r, 0.2 * e.r); seg([[-1.15, -0.5], [-1.32, -0.75], [-1.5, -1.3], [-1.62, -2.1], [-1.7, -3]], young ? [0.28, 0.16, 0.1, 0.05, 0.03] : [0.36, 0.3, 0.2, 0.12, 0.04]); if (!young) seg([[1.0, 0.3], [1.4, 0.6], [1.85, 0.8]], [0.26, 0.18, 0.05]);
    line([H(0.004 * q, -0.185, Z(0.97)), H(0.07 * mz * q, -0.192, Z(0.95)), H(0.12 * mz * q, -0.195, Z(0.89))], 0.006, 0.007); const lip = [0.88, 0.81, 0.74, 0.68, 0.62].map((z) => b.hit(H(0.5 * q, -0.2 - 0.12 * (0.95 - z), Z(z)), [-q, 0, 0])); lip.slice(1).forEach((p, i) => b.ink(lip[i], p, (0.004 + 0.002 * i) * L, (0.006 + 0.002 * i) * L));
    if (q > 0) line([H(0, -0.055, Z(0.97)), H(0, -0.12, Z(0.97)), H(0, -0.185, Z(0.96))], 0.006, 0.005);
    for (let row = 0; row < 4; row++) for (let i = 0; i < 8; i++) { const at = (t: number) => b.hit(H((0.06 + 0.02 * row + 0.17 * t) * mz * q, -0.05 - row * 0.032 + 0.012 * t, 1.2), H(0, 0, -1).map((v, a) => v - H(0, 0, 0)[a]).map((v) => v / L) as V3), t = i / 7.6; b.ink(at(t), at(t + 0.05 + 0.03 * t), (0.005 + 0.004 * t) * L); }
  });
}
/** Dark lines between the toes. */
function toeInk(b: Body, S: number) { b.both((_, N) => { for (const f of ['toe', 'pto']) { const t = b.at(f + N), h = t[1], W = 0.045 * S; for (const u of [-1, 0, 1]) { const at = (z: number, y: number) => b.onSkin([t[0] + u * W, y, t[2] + z]), P = [at(0.075 * S - Math.abs(u) * 0.01 * S, h * 1.5), at(0.11 * S - Math.abs(u) * 0.015 * S, h * 0.9), at(0.13 * S - Math.abs(u) * 0.02 * S, h * 0.25)]; b.ink(P[0], P[1], 0.002 * S, 0.0058 * S); b.ink(P[1], P[2], 0.0058 * S, 0.0062 * S); } } }); }
/** Black rings on the last part of the tail, open below, and a black tip. A tiger has them all the way. */
function tailInk(b: Body, c: Cat, S: number) {
  const r = rng(5), a = b.at('tail1'), t = norm(sub(b.at('tail7'), a)), len = c.tail * S, e: V3 = [1, 0, 0], f = cross(t, e), n = c.gap ? 7 : 11;
  for (let j = 0; j < n; j++) { const v = c.gap ? 0.5 + (0.4 * j) / n : 0.05 + (0.84 * j) / n, w = (c.gap ? 0.011 : 0.013) * S * (0.75 + 0.5 * r()), m = add(a, t, len * v), R = c.tailR * S * 1.05, gap = c.gap ? 0.9 : 0.35 * r(), P = Array.from({ length: 13 }, (_, i) => { const g = lerp(gap, 6.283 - gap, i / 12) + 1.571 * 2, s = Math.sin(g) * R, q = Math.cos(g) * R; return add(add(add(m, e, s), f, -q), t, 0.012 * S * Math.sin(g * 2 + j)); }); for (let i = 0; i < 12; i++) b.ink(P[i], P[i + 1], w * (i === 0 ? 0.5 : 1), w * (i === 11 ? 0.5 : 1)); }
  b.ink(add(a, t, len * 0.955), add(a, t, len * 1.05), c.tailR * S * 1.5);
}
/** A smooth line through the points, laid on the skin by put, swelling in the middle. */
function brush(b: Body, pts: number[][], put: (q: number[]) => V3, w: number, o: { a?: number; z?: number; jit?: () => number; wild?: number } = {}) {
  const n = pts.length, out: V3[] = [], N = (n - 1) * 5, ph = (o.wild ?? 0) * 40, wl = o.wild === undefined ? 0 : 0.27; for (let i = 0; i <= N; i++) { const s = (i / N) * (n - 1), k = Math.min(n - 2, Math.floor(s)), t = s - k, P = (j: number) => pts[Math.min(n - 1, Math.max(0, j))]; out.push(put(P(k).map((_, d) => { const [p0, p1, p2, p3] = [P(k - 1)[d], P(k)[d], P(k + 1)[d], P(k + 2)[d]]; return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); }))); }
  const rad = (i: number) => w * (0.12 + 0.88 * Math.pow(Math.sin(Math.PI * lerp(o.a ?? 0.06, o.z ?? 0.97, i / N)), 0.7)) * (1 + 0.1 * (o.jit?.() ?? 0) + wl * Math.sin(i * 0.55 + ph)); let r0 = rad(0); for (let i = 0; i < N; i++) { const r1 = rad(i + 1); if (Math.hypot(...sub(out[i], out[i + 1])) < 0.12 && !(o.wild !== undefined && o.wild > 0.72 && Math.abs(i / N - o.wild * 0.75) < 0.06)) b.ink(out[i], out[i + 1], Math.max(r0, 5e-4), Math.max(r1, 5e-4)); r0 = r1; }
}
/** Tiger: marks of the face by hand from photos; stripes of the body in pairs that split and join, bars round the legs. */
function stripes(b: Body, H: (x: number, u: number, z: number) => V3, D: (x: number, u: number, z: number) => V3, S: number, L: number, young: boolean) {
  const r = rng(404), jit = () => r() * 2 - 1, fat = young ? 0.95 : 1; b.both((q) => {
    const top = ([x, z]: number[]) => b.hit(H(x * q, 0.7, z), D(0, -1, 0)), side = ([z, u]: number[]) => b.hit(H(0.65 * q, u, z), D(-q, 0, 0)), head = (l: number[][], put: (p: number[]) => V3, w: number, o = {}) => brush(b, l, put, w * 1.75 * L * fat, { jit, ...o });
    head([[0.004, 0.52], [0.003, 0.4], [0.004, 0.24]], top, 0.009); for (const [l, w] of [[[[0.02, 0.42], [0.08, 0.405], [0.155, 0.36]], 0.014], [[[0.018, 0.34], [0.09, 0.335], [0.18, 0.28]], 0.016], [[[0.012, 0.25], [0.1, 0.25], [0.2, 0.19]], 0.016], [[[0.01, 0.16], [0.1, 0.16], [0.2, 0.11]], 0.016], [[[0.01, 0.07], [0.12, 0.06], [0.2, 0.02]], 0.017], [[[0.014, 0.475], [0.03, 0.5], [0.05, 0.545]], 0.008], [[[0.04, 0.455], [0.062, 0.475], [0.085, 0.51]], 0.009], [[[0.1, 0.455], [0.13, 0.48], [0.15, 0.51]], 0.013], [[[0.19, 0.44], [0.215, 0.47], [0.215, 0.505]], 0.014], [[[0.13, 0.535], [0.16, 0.55], [0.19, 0.55]], 0.0075], [[[0.075, 0.55], [0.09, 0.585], [0.095, 0.62]], 0.006]] as [number[][], number][]) head(l, top, w);
    for (const [l, w] of [[[[0.5, 0.15], [0.465, 0.07], [0.465, -0.02], [0.5, -0.09]], 0.014], [[[0.42, 0.27], [0.36, 0.14], [0.35, 0], [0.39, -0.15], [0.45, -0.21]], 0.02], [[[0.29, 0.28], [0.25, 0.13], [0.24, -0.03], [0.3, -0.2]], 0.018], [[[0.6, 0.06], [0.565, 0.02], [0.555, -0.03]], 0.008], [[[0.44, 0.1], [0.415, 0.03], [0.42, -0.05]], 0.008], [[[0.31, 0.06], [0.295, -0.05], [0.32, -0.16]], 0.01], [[[0.55, -0.03], [0.535, -0.06], [0.54, -0.085]], 0.008], [[[0.6, -0.05], [0.59, -0.065], [0.59, -0.08]], 0.006], [[[0.46, -0.24], [0.4, -0.27], [0.33, -0.28]], 0.022]] as [number[][], number][]) head(l, side, w);
    // Trunk: angle from the back line (0) down the flank (1.6 = side, 2.6 = belly), place along the body.
    const put = ([a, z]: number[]) => { const c: V3 = [0, 0.7 * S, z * S], d: V3 = [Math.sin(a) * q, Math.cos(a), 0]; return b.hit(add(c, d, 0.6 * S), [-d[0], -d[1], 0]); }, n = 11;
    for (let i = 0; i < n; i++) {
      const z = lerp(0.43, -0.53, (i + 0.1 * jit()) / (n - 1)), lean = -0.045 - 0.004 * r(), front = z > 0.2, hip = z < -0.24, w = (0.0105 + 0.0095 * r()) * S * fat, a1 = front ? 1.45 + 0.5 * r() : hip ? 1.4 + 0.3 * r() : 1.9 + 0.45 * r(), line = (o: number, a0: number, a: number) => Array.from({ length: 6 }, (_, k) => { const t = k / 5; return [lerp(a0, a, t), z + lean * t * t * 1.6 + 0.011 * Math.sin(t * 6 + i * 0.8) + o * Math.sin(Math.PI * Math.min(1, t * 1.1))]; });
      const kind = r(); if (kind < 0.3) { const o = 0.017 + 0.004 * r(); brush(b, line(o, 0.02, a1), put, w * 0.78, { a: 0.14, jit, wild: r() }); brush(b, line(-o, 0.05, a1 * 0.94), put, w * 0.78, { a: 0.15, jit, wild: r() }); } else if (kind < 0.6) { brush(b, line(0, 0, a1 * 0.55), put, w, { a: 0.15, jit, wild: r() }); brush(b, line(0.018, a1 * 0.4, a1 * 1.08), put, w, { jit, wild: r() }); } else brush(b, line(0, 0, a1), put, w * 1.05, { a: 0.15, jit, wild: r() });
      if (!front && z > -0.24) { brush(b, [[2.6, z + lean - 0.005], [2.3, z + lean + 0.022], [1.75 + 0.3 * r(), z + lean + 0.032]], put, w * 0.8, { a: 0.02, z: 0.95 }); if (r() < 0.6) brush(b, [[0, z + 0.034], [0.35 + 0.2 * r(), z + 0.03]], put, w * 0.55, { a: 0.4 }); } }
    /* short ones only half-way between two long ones, or they run together */ for (let i = 0; i < 2; i++) { const z = 0.14 + i * 0.096; brush(b, [[1.35 + 0.3 * r(), z], [1.6, z - 0.03], [2.0 + 0.3 * r(), z - 0.045]], put, (0.0085 + 0.004 * r()) * S * fat, { jit }); }
    for (let i = 0; i < 2; i++) { const z = 0.286 + i * 0.096; brush(b, [[0.95 + 0.2 * r(), z + 0.01], [1.3, z], [1.7, z + 0.012], [2.05 + 0.2 * r(), z + 0.035]], put, (0.008 + 0.003 * r()) * S * fat, { jit, wild: r() * 0.7 }); }
    // Neck: slanting lines that run down to the chest.
    for (let i = 0; i < 6; i++) { const z = 0.44 + i * 0.066, a0 = 0.1 + 0.5 * r() + (i % 2) * 0.35; brush(b, [[a0, z], [a0 + 0.55, z - 0.02], [a0 + 1.0 + 0.4 * r(), z + 0.01]], put, 0.0085 * S * fat, { jit }); } for (let i = 0; i < 3; i++) brush(b, [[1.75, 0.47 + i * 0.07], [2.2, 0.5 + i * 0.07], [2.75, 0.53 + i * 0.06]], put, 0.0095 * S * fat, { jit });
    // Bars round the legs: height, angle round the leg (0 = outside, 1.57 = behind).
    const N = q > 0 ? 'R' : 'L', leg = (names: string[]) => ([h, a]: number[]) => { const J = names.map((m) => b.at(m + N)); let k = 0; while (k < J.length - 2 && J[k + 1][1] > h * S) k++; const t = (h * S - J[k][1]) / (J[k + 1][1] - J[k][1]), c = mixV(J[k], J[k + 1], t), d: V3 = [Math.cos(a) * q, 0, -Math.sin(a)]; return b.hit(add(c, d, 0.24 * S), [-d[0], 0, -d[2]], 0.24 * S); }, hind = leg(['fem', 'tib', 'tar', 'pto']), fore = leg(['hum', 'rad', 'car', 'toe']);
    for (let i = 0; i < 8; i++) { const h = 0.585 - i * 0.047 + 0.004 * jit(), a0 = i % 3 === 1 ? 0.2 + 0.3 * r() : -0.9 - 0.4 * r(), a1 = i % 3 === 2 ? 0.9 + 0.4 * r() : 2.0 + 0.6 * r(); brush(b, [0, 0.33, 0.67, 1].map((t) => { const a = lerp(a0, a1, t); return [h + 0.03 * (a - 0.5) ** 2 - 0.012 * a, a]; }), hind, (0.0115 + 0.005 * r()) * S * fat * (i > 5 ? 0.7 : 1), { jit }); }
    for (let i = 0; i < 6; i++) { const h = 0.52 - i * 0.062 + 0.01 * jit(); brush(b, [[h + 0.02, 1.5 + 0.4 * r()], [h, 2.6], [h + 0.012, 3.8], [h + 0.03, 4.5]], fore, (0.0085 + 0.003 * r()) * S * fat, { jit }); if (i !== 3) brush(b, [[h + 0.03, 1.5], [h + 0.012, 0.9], [h + 0.02, 0.2 + 0.3 * r()]], fore, 0.0085 * S * fat, { jit }); if (i % 2) brush(b, [[h - 0.005, 0.7], [h - 0.012, 0.1], [h + 0.01, -0.6]], fore, 0.007 * S * fat, { jit }); }
  });
}
/** Rosettes and spots thrown on the skin so that none overlap; distance, size and shape depend on the place. */
function spots(b: Body, c: Cat, some: () => Spot, S: number, L: number, y: boolean, rel: (p: V3) => V3, E: V3, er: number) {
  const r = rng(c.gap * 1e4), k = y ? 1.25 : 1, cell = 0.1 * S, grid = new Map<number, [V3, number][]>(), key = (p: V3, a = 0, e = 0, g = 0) => ((Math.floor(p[0] / cell) + a + 50) * 100 + Math.floor(p[1] / cell) + e + 50) * 100 + Math.floor(p[2] / cell) + g + 50;
  /** distance, radius of the ink, stretch, 1 = rosette, turn (0 = along the hair, 1 = across) */
  const kind = (s: Spot): [number, number, number, number, number] | null => {
    if (HEAD.test(s.bone)) {
      const [x, u, z] = rel(s.p); if (/^(ear|eye|lid)/.test(s.bone) || z > 0.76 || (x < 0.13 && z > 0.55 && u > 0) || Math.hypot((x - E[0]) / 1.35, (u - E[1]) / (u > E[1] ? 1.35 : 1)) < er * 1.25 + 0.012 || (z > 0.66 && u < 0)) return null;
      const small = smooth(0.12, 0.0, Math.hypot(x - 0.1, (u - 0.28) * 0.8, (z - 0.52) * 0.8)), low = smooth(0.0, -0.15, u), g = lerp(lerp(0.058, 0.075, low), 0.036, Math.max(small, smooth(0.62, 0.7, z))) * L, big = z < 0.3 ? 1.15 : 1; return [g * big, g * lerp(0.29, 0.27, small) * big, 0.9, 0, 0.15];
    }
    const [x, u, z] = [Math.abs(s.p[0]) / S, s.p[1] / S, s.p[2] / S], sp = c.spot * S * k; void z;
    if (/^tail/.test(s.bone)) return +s.bone.slice(4) < 5 ? [sp * 2.6, sp * 0.85, 0.9, 0, 0.8] : null; if (/^(toe|pto)/.test(s.bone)) return u < 0.03 ? null : [sp * 1.9, sp * 0.42, 0.6, 0, 0]; if (/^car/.test(s.bone)) return [sp * 2.3, sp * 0.6, 0.6, 0, 0.5]; if (/^rad/.test(s.bone)) return [sp * 2.7, sp * 0.78, 0.7, 0, 0.7]; if (/^(tib|tar)/.test(s.bone)) return [sp * 2.7, sp * (s.bone[1] === 'a' ? 0.75 : 0.95), 1.0, 0, 0.9];
    if (s.n[1] < -0.35 && u < 0.62) return [sp * 4, sp * 1.15, 1.2, 0, 0.8]; if (/^(neck|head)/.test(s.bone)) return [sp * 2.5, sp * 0.68, 1.1, 0, 0.1]; if (x < 0.022 && s.n[1] > 0.6) return [sp * 2.7, sp * 0.75, 2.2, 0, 0];
    const ros = smooth(0.5, 0.62, u + (r() - 0.5) * 0.08) * (/^(scap|hum)/.test(s.bone) || z > 0.42 ? smooth(0.62, 0.82, u) : 1); if (ros < 0.5) return [sp * 3, sp * 0.95, 0.9, 0, 0.3]; const g = c.gap * S * k * (0.86 + 0.3 * r()); return [g, g, 1, 1, 0];
  };
  const blob = (p: V3, a: V3, len: number, rad: number, warm = false) => b.ink(add(p, a, -len / 2), add(p, a, len / 2), rad * (0.8 + 0.4 * r()), rad * (0.8 + 0.4 * r()), warm);
  for (let i = 0; i < 70000; i++) {
    const s = some(), q = kind(s); if (!q) continue; if (!q[3]) q[0] *= 0.8 + 0.42 * r(); if (i > 45000) { q[0] *= 0.58; q[1] = q[3] ? c.gap * S * k * 0.1 : q[1] * 0.62; q[3] = 0; } /* small ones fill the holes */ const [gap, rad, st, ros, turn] = q; let ok = true;
    for (let a = -1; a <= 1 && ok; a++) for (let e = -1; e <= 1 && ok; e++) for (let g = -1; g <= 1 && ok; g++) for (const [p, h] of grid.get(key(s.p, a, e, g)) ?? []) if (Math.hypot(p[0] - s.p[0], p[1] - s.p[1], p[2] - s.p[2]) < (gap + h) / 2) { ok = false; break; }
    if (!ok) continue; const kk = key(s.p); const l = grid.get(kk); if (l) l.push([s.p, gap]); else grid.set(kk, [[s.p, gap]]); const side = cross(s.n, s.d), dir = (a: number): V3 => norm(add([s.d[0] * Math.cos(a), s.d[1] * Math.cos(a), s.d[2] * Math.cos(a)], side, Math.sin(a)));
    if (!ros) { // now and then two or three flow together
      const a = turn * 1.57 + (r() - 0.5) * 1.1, m = 0.72 + 0.5 * r(), l = rad * 1.5 * st * (0.3 + 1.1 * r()); blob(s.p, dir(a), l, rad * m); if (r() < 0.45) { const a2 = a + (r() < 0.5 ? 1 : -1) * (0.7 + 0.9 * r()); blob(add(add(s.p, dir(a), l * 0.5), dir(a2), rad * 0.9), dir(a2), rad * (0.5 + 0.9 * r()), rad * m * 0.8); } continue; }
    // A rosette: strokes along an uneven ring, with gaps; the middle is a warmer brown and may hold dots.
    const n = c.blobs[0] + Math.floor(r() * (c.blobs[1] - c.blobs[0] + 1)), R = gap * 0.345, a0 = r() * 6.28, w = gap * 0.115, el = 1 + 0.25 * r(); b.ink(add(s.p, s.d, -R * 0.2), add(s.p, s.d, R * 0.2), R * 1.0, R * 1.0, true);
    for (let j = 0; j < n; j++) { const a = a0 + ((j + (r() - 0.5) * 0.35) / n) * 6.283, rr = R * (0.88 + 0.24 * r()), c0 = add(add(s.p, s.d, Math.cos(a) * rr * el), side, (Math.sin(a) * rr) / Math.sqrt(el)); blob(c0, dir(a + 1.571 + (r() - 0.5) * 0.5), ((6.283 * R) / n) * (0.38 + 0.42 * r()), w * (0.85 + 0.35 * r())); }
    if (c.gap > 0.075) for (let j = Math.floor(r() * 3.3); j > 0; j--) blob(add(add(s.p, s.d, (r() - 0.5) * R * 0.8), side, (r() - 0.5) * R * 0.8), dir(r() * 6), w * 0.4, w * 0.62);
  }
}
const STAND: [number, number, number, number] = [-0.13, 0.08, 0.12, -0.1];
export const CATS: Record<string, Def> = {
  jaguar: { pattern: 12, dark: INK, gait: { spine: 1, stand: STAND, prowl: 0.32, tail: { up: -0.95, sway: 0.14, droop: 0.32 } }, build: (y) => cat({ sh: 0.7, L: 0.335, coat: [0.33, 0.19, 0.082], flank: [0.4, 0.26, 0.135], white: [0.6, 0.55, 0.46], bridge: [0.17, 0.1, 0.05], nose: [0.15, 0.085, 0.07], iris: [0.33, 0.185, 0.065], irisR: 0.92, ear: [0.215, 0.152], dome: 0.95, muz: 1.24, short: 0.88, cheek: 1.12, heavy: 1.07, long: 0.98, low: 0.03, leg: 1.2, paw: 1.1, hy: 0.9, pitch: 0.38, tail: 0.76, tailR: 0.046, hair: 0.0125, ruff: 0.3, strands: 126000, gap: 0.084, blobs: [5, 6], spot: 0.0155 }, y) },
  leopard: { pattern: 12, dark: INK, gait: { spine: 1.05, stand: STAND, prowl: 0.32, tail: { up: -1.15, sway: 0.16, droop: 0.42 } }, build: (y) => cat({ sh: 0.66, L: 0.25, coat: [0.43, 0.27, 0.115], flank: [0.5, 0.36, 0.195], white: [0.62, 0.58, 0.5], bridge: [0.25, 0.155, 0.07], nose: [0.17, 0.09, 0.075], iris: [0.25, 0.25, 0.13], irisR: 0.92, ear: [0.22, 0.15], dome: 1.02, neck: 0.05, muz: 0.98, short: 0.95, cheek: 0.93, heavy: 0.79, long: 1.07, low: -0.02, leg: 0.9, paw: 0.94, hy: 0.93, pitch: 0.36, tail: 1.1, tailR: 0.043, hair: 0.0115, ruff: 0.2, strands: 126000, gap: 0.058, blobs: [3, 5], spot: 0.014 }, y) },
  tiger: { pattern: 12, dark: INK, gait: { spine: 1, stand: STAND, prowl: 0.32, tail: { up: -0.95, sway: 0.13, droop: 0.35 } }, build: (y) => cat({ sh: 0.95, L: 0.4, coat: [0.39, 0.175, 0.056], flank: [0.47, 0.265, 0.115], white: [0.64, 0.6, 0.53], bridge: [0.2, 0.1, 0.038], nose: [0.26, 0.115, 0.085], iris: [0.3, 0.165, 0.055], irisR: 0.88, ear: [0.215, 0.162], dome: 1.07, muz: 1.16, short: 0.96, cheek: 1.1, heavy: 0.93, long: 1.02, low: 0.03, leg: 1.02, paw: 1.04, hy: 0.92, pitch: 0.36, tail: 0.98, tailR: 0.048, hair: 0.016, ruff: 3.2, strands: 128000, gap: 0, blobs: [0, 0], spot: 0 }, y) },
};
