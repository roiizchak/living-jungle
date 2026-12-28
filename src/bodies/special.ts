import { Body, M, add, cross, mixV, norm, type RGB, type V3 } from './sdf';
import { eyes, quad } from './quads';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const SPECIAL: Record<string, Def> = {};

// ------------------------------------------------------------------ primates
interface Prim { hip: number; sho: number; len: number; arm: [number, number]; leg: [number, number]; chest: V3; belly: V3; rump: V3; ra: number; rl: number; sw: number; hw: number; head: number; neck: number; tail: number; tailR: number; hand: number; foot: number }
function hand(b: Body, bone: string, t: V3, s: number, L: number, w: number, thumb: boolean, col: RGB, knuckle: boolean, S: string) {
  const y = t[1], fb = 'fin' + S; b.j(fb, bone, [t[0], y * 0.8, t[2] + L * 0.42]);
  b.ell(bone, [t[0], y * 0.85, t[2] + L * 0.12], [w, y * 0.72, L * 0.36], [0, 0, 0], { k: 0.012, mat: M.skin, col, fur: 0 });
  for (let i = 0; i < 4; i++) { const u = (i - 1.5) / 1.5, r = w * 0.27, l = L * (0.62 - Math.abs(u) * 0.09), a: V3 = [t[0] + u * w * 0.78, y * 0.8, t[2] + L * 0.4], m: V3 = knuckle ? [a[0], y * 0.42, a[2] + l * 0.38] : [a[0] + u * w * 0.12, y * 0.95, a[2] + l * 0.5], e: V3 = knuckle ? [a[0], y * 0.55, a[2] - l * 0.12] : [a[0] + u * w * 0.2, r, a[2] + l]; b.cone(fb, a, m, r * 1.12, r, { k: 0.004, mat: M.skin, col, fur: 0 }); b.cone(fb, m, e, r, r * 0.78, { k: 0.004, mat: M.skin, col, fur: 0 }); }
  if (thumb) b.cone(bone, [t[0] - s * w * 0.8, y * 0.7, t[2] + L * 0.02], [t[0] - s * w * 1.55, y * 0.5, t[2] + L * 0.34], w * 0.33, w * 0.24, { k: 0.008, mat: M.skin, col, fur: 0 });
}
function primate(b: Body, q: Prim, skin: RGB, knuckle: boolean, k: number) {
  const zc = q.len / 2, zh = -q.len / 2, c: V3 = [0, q.sho, zc], h: V3 = [0, q.hip, zh]; b.meta.size = q.sho / 0.62; b.meta.sh = q.sho * 1.1;
  b.j('hips', null, h); b.j('spine', 'hips', mixV(h, c, 0.36)); b.j('chest', 'spine', mixV(h, c, 0.72));
  const pt = Math.atan2(q.sho - q.hip, q.len); b.ell('chest', mixV(h, c, 0.8), q.chest, [-pt, 0, 0], { k }); b.ell('spine', add(mixV(h, c, 0.42), [0, -q.belly[1] * 0.18, 0]), q.belly, [-pt, 0, 0], { k }); b.ell('hips', h, q.rump, [-pt, 0, 0], { k });
  const n0 = add(c, [0, q.chest[1] * 0.35, q.chest[2] * 0.42]), n1 = add(n0, [0, q.neck * 0.62, q.neck * 0.78]); b.j('neck1', 'chest', n0); b.j('neck2', 'neck1', mixV(n0, n1, 0.5)); b.j('head', 'neck2', n1); b.cone('neck1', add(n0, [0, -0.02, -0.03]), mixV(n0, n1, 0.5), q.head * 0.92, q.head * 0.78, { k: k * 1.2 }); b.cone('neck2', mixV(n0, n1, 0.5), n1, q.head * 0.78, q.head * 0.72, { k });
  if (q.tail) { let t = add(h, [0, q.rump[1] * 0.35, -q.rump[2] * 0.8]), pr = 'hips'; const N = 10; for (let i = 1; i <= N; i++) { b.j('tail' + i, pr, t); pr = 'tail' + i; const nx = add(t, norm([0, -0.25, -1]), q.tail / N); b.cone(pr, t, nx, q.tailR * (1 - 0.05 * i), q.tailR * (1 - 0.05 * (i + 1)), { k: 0.01 }); t = nx; } }
  b.both((s, S) => {
    const hu: V3 = [q.sw * s, q.sho - q.chest[1] * 0.02, zc], han = q.hand * 0.2, el: V3 = [q.sw * 1.08 * s, han + q.arm[1] + (hu[1] - han - q.arm[0] - q.arm[1]) * 0.5, zc - 0.05 * q.sho], wr: V3 = [q.sw * 1.02 * s, han * 1.25 + q.hand * 0.24, zc + 0.02 * q.sho], to: V3 = [q.sw * 1.02 * s, han, zc + 0.02 * q.sho + q.hand * 0.1];
    b.j('scap' + S, 'chest', [q.sw * 0.45 * s, q.sho + q.chest[1] * 0.3, zc - 0.08 * q.sho]); b.j('hum' + S, 'scap' + S, hu); b.j('rad' + S, 'hum' + S, el); b.j('car' + S, 'rad' + S, wr); b.j('toe' + S, 'car' + S, to);
    b.ell('scap' + S, mixV(b.at('scap' + S), hu, 0.6), [q.ra * 1.35, q.ra * 1.5, q.ra * 1.5], [0, 0, 0], { k }); b.ell('hum' + S, hu, [q.ra * 1.32, q.ra * 1.5, q.ra * 1.42], [0, 0, 0], { k }); b.cone('hum' + S, hu, mixV(hu, el, 0.55), q.ra * 1.15, q.ra * 1.12, { k: k * 0.8 }); b.cone('hum' + S, mixV(hu, el, 0.5), el, q.ra * 1.12, q.ra * 0.86, { k: k * 0.6 }); b.cone('rad' + S, el, mixV(el, wr, 0.4), q.ra * 0.9, q.ra * 0.95, { k: k * 0.5 }); b.cone('rad' + S, mixV(el, wr, 0.4), wr, q.ra * 0.95, q.ra * 0.56, { k: k * 0.5 }); b.cone('car' + S, wr, to, q.ra * 0.58, q.ra * 0.6, { k: 0.015 });
    hand(b, 'toe' + S, to, s, q.hand, q.hand * 0.27, true, skin, knuckle, S);
    const fe: V3 = [q.hw * s, q.hip - q.rump[1] * 0.12, zh], fo = q.foot * 0.17, kn: V3 = [q.hw * 1.35 * s, fo + q.leg[1] * 0.93, zh + q.leg[0] * 0.42], ho: V3 = [q.hw * 1.2 * s, fo * 1.35, zh - q.leg[1] * 0.12], tp: V3 = [q.hw * 1.2 * s, fo, zh - q.leg[1] * 0.12 + q.foot * 0.34];
    b.j('fem' + S, 'hips', fe); b.j('tib' + S, 'fem' + S, kn); b.j('tar' + S, 'tib' + S, ho); b.j('pto' + S, 'tar' + S, tp);
    b.ell('fem' + S, mixV(fe, kn, 0.32), [q.rl * 1.4, Math.hypot(...[0, 1, 2].map((i) => fe[i] - kn[i])) * 0.55, q.rl * 1.55], [-0.45, 0, 0], { k }); b.cone('fem' + S, mixV(fe, kn, 0.4), kn, q.rl * 1.2, q.rl * 0.85, { k: k * 0.7 }); b.cone('tib' + S, kn, mixV(kn, ho, 0.4), q.rl * 0.88, q.rl * 0.86, { k: k * 0.5 }); b.cone('tib' + S, mixV(kn, ho, 0.4), ho, q.rl * 0.86, q.rl * 0.5, { k: k * 0.4 });
    b.cone('tar' + S, add(ho, [0, -fo * 0.3, -q.foot * 0.12]), tp, fo * 0.95, fo * 0.82, { k: 0.015, mat: M.skin, col: skin, fur: 0, flat: 1.25 }); hand(b, 'pto' + S, tp, s, q.foot * 0.85, q.foot * 0.2, true, skin, false, 'F' + S);
  });
  return n1;
}
interface Face { skull: V3; brow: number; muz: V3; muzAt: V3; skin: RGB; iris: RGB; eye: V3; eyeR: number; ear: V3; crest: number; nose: number; ring?: RGB }
function apeHead(b: Body, h: V3, s: number, o: Face) {
  const H = (x: number, y: number, z: number): V3 => [h[0] + x * s, h[1] + y * s, h[2] + z * s], R = (a: V3): V3 => [a[0] * s, a[1] * s, a[2] * s], k = 0.13 * s, sk = { mat: M.skin, col: o.skin, fur: 0 };
  b.j('jaw', 'head', H(0, -0.25, 0.25)); b.j('mouth', 'head', add(H(...o.muzAt), R([0, -0.15, o.muz[2]])));
  b.ell('head', H(0, 0.32, 0.0), R(o.skull), [0, 0, 0], { k: k * 1.3 }); if (o.crest) b.ell('head', H(0, 0.32 + o.skull[1] * 0.75, -0.22), R([0.22, 0.5 * o.crest, 0.6]), [0.35, 0, 0], { k: k * 2.2 });
  b.ell('head', H(0, 0.1, 0.42), R([o.skull[0] * 0.74, 0.5, 0.34]), [0, 0, 0], { k, ...sk }); b.ell('head', H(...o.muzAt), R(o.muz), [0, 0, 0], { k, ...sk }); b.ell('jaw', H(o.muzAt[0], o.muzAt[1] - o.muz[1] * 0.82, o.muzAt[2] - 0.05), R([o.muz[0] * 0.92, o.muz[1] * 0.55, o.muz[2] * 0.9]), [0, 0, 0], { k: k * 0.5, ...sk });
  b.both((q, S) => {
    b.ell('head', H(0.27 * q, o.eye[1] + 0.17, 0.62), R([0.29, 0.1 * o.brow, 0.16]), [0, q * 0.3, q * -0.12], { k: k * 0.8, ...sk }); b.ell('head', H(0.4 * q, o.eye[1] - 0.22, 0.5), R([0.2, 0.17, 0.18]), [0, 0, 0], { k, ...sk });
    b.j('ear' + S, 'head', H(o.ear[0] * q, o.ear[1], o.ear[2])); b.ear('ear' + S, H(o.ear[0] * q, o.ear[1] - 0.12, o.ear[2] + 0.02), [0.3 * q, 0.9, -0.25], [0.75 * q, 0, 0.6], 0.32 * s, 0.13 * s, o.skin, mix(o.skin, [0.2, 0.12, 0.1], 0.3), 0.95, 0.4);
    b.ell('head', H(0.085 * o.nose * q, o.muzAt[1] + o.muz[1] * 0.62, o.muzAt[2] + o.muz[2] * 0.86), R([0.075 * o.nose, 0.05 * o.nose, 0.06]), [0, 0, q * 0.4], { k: 0.04 * s, ...sk }); b.ell('head', H(0.085 * o.nose * q, o.muzAt[1] + o.muz[1] * 0.56, o.muzAt[2] + o.muz[2] * 1.02), R([0.042 * o.nose, 0.03 * o.nose, 0.07]), [0, 0, q * 0.5], { cut: true, k: 0.02 * s, col: [0.01, 0.008, 0.008] });
  });
  b.ell('head', H(0, o.muzAt[1] - o.muz[1] * 0.42, o.muzAt[2] + o.muz[2] * 0.35), R([o.muz[0] * 0.95, 0.016, o.muz[2] * 0.85]), [0.05, 0, 0], { cut: true, k: 0.025 * s, col: [0.03, 0.015, 0.015] });
  eyes(b, H(...o.eye), [0.22, 0.02, 0.97], o.eyeR * s, o.iris, 0, o.ring ?? mix(o.skin, [0.02, 0.015, 0.012], 0.3), 0.5, 1.12);
}
SPECIAL.gorilla = {
  pattern: 0, dark: [0, 0, 0], gait: { spine: 0.4, bounce: 0.7, stride: 0.9, kneeOut: 0.3, knuckle: true },
  build(y) {
    const b = new Body(), f = y ? 0.44 : 1; b.voxel = 0.022 * f; b.furLen = 0.032; const k = 0.075 * f, skin: RGB = [0.034, 0.03, 0.029];
    const h = primate(b, { hip: 0.72 * f, sho: 1.0 * f, len: 0.68 * f, arm: [0.42 * f, 0.38 * f], leg: [0.36 * f, 0.3 * f], chest: [0.285 * f, 0.27 * f, 0.31 * f], belly: [0.27 * f, 0.285 * f, 0.31 * f], rump: [0.21 * f, 0.2 * f, 0.22 * f], ra: 0.083 * f, rl: 0.092 * f, sw: 0.31 * f, hw: 0.15 * f, head: 0.155 * f, neck: 0.17 * f, tail: 0, tailR: 0, hand: 0.24 * f, foot: 0.27 * f }, skin, true, k);
    const s = 0.172 * f * (y ? 1.22 : 1); apeHead(b, [h[0], h[1] + 0.02 * f, h[2] + 0.02 * f], s, { skull: [0.6, 0.6, 0.68], brow: 1.45, muz: [0.42, 0.33, 0.4], muzAt: [0, -0.22, 0.62], skin, iris: [0.17, 0.07, 0.025], eye: [0.22, 0.24, 0.62], eyeR: 0.085, ear: [0.62, 0.22, 0.05], crest: y ? 0 : 0.75, nose: 2 });
    b.fine = [{ axis: 2, from: h[2] + 0.02 * f, to: h[2] + s * 1.4, k: 0.42 }, { axis: 1, from: 0, to: 0.09 * f, k: 0.55 }]; const blk: RGB = [0.026, 0.023, 0.022], sil: RGB = [0.3, 0.29, 0.28];
    b.paint = (p, n, bone) => mix(blk, bone === 'head' ? [0.075, 0.038, 0.024] : sil, bone === 'head' ? 0.5 * smooth(0.3, 0.9, n[1]) : y ? 0 : 0.78 * smooth(-0.2, 0.55, n[1]) * smooth(0.2 * f, 0.02 * f, p[2]) * smooth(0.45 * f, 0.62 * f, p[1]) * (/^(hips|spine|chest|fem)/.test(bone) ? 1 : 0)); b.coat = (_p, n, bone) => (bone === 'head' ? 0.5 : /^(hum|rad)/.test(bone) ? 1.25 : /^(spine|chest)/.test(bone) && n[1] < -0.3 ? 0.35 : 0.8); return b;
  },
};
SPECIAL.spider = {
  pattern: 0, dark: [0, 0, 0], gait: { spine: 0.6, stride: 1.05, kneeOut: 0.35, tail: { up: 1.9, sway: 0.3, droop: -0.6 }, hop: 1 },
  build(y) {
    const b = new Body(), f = y ? 0.5 : 1; b.voxel = 0.0095 * f; b.furLen = 0.019; const skin: RGB = [0.045, 0.036, 0.034];
    const h = primate(b, { hip: 0.42 * f, sho: 0.45 * f, len: 0.34 * f, arm: [0.24 * f, 0.24 * f], leg: [0.23 * f, 0.22 * f], chest: [0.08 * f, 0.085 * f, 0.115 * f], belly: [0.09 * f, 0.095 * f, 0.13 * f], rump: [0.062 * f, 0.062 * f, 0.075 * f], ra: 0.019 * f, rl: 0.024 * f, sw: 0.088 * f, hw: 0.05 * f, head: 0.045 * f, neck: 0.06 * f, tail: 0.78 * f, tailR: 0.019 * f, hand: 0.135 * f, foot: 0.135 * f }, skin, false, 0.026 * f);
    const s = 0.064 * f * (y ? 1.25 : 1); apeHead(b, [h[0], h[1] + 0.012 * f, h[2] + 0.008 * f], s, { skull: [0.68, 0.64, 0.74], brow: 0.7, muz: [0.34, 0.28, 0.36], muzAt: [0, -0.18, 0.66], skin: [0.36, 0.22, 0.18], iris: [0.18, 0.09, 0.035], eye: [0.24, 0.16, 0.64], eyeR: 0.13, ear: [0.68, 0.12, 0.02], crest: 0, nose: 1.1, ring: [0.4, 0.27, 0.22] });
    b.fine = [{ axis: 2, from: h[2], to: h[2] + s * 1.4, k: 0.42 }, { axis: 1, from: 0, to: 0.035 * f, k: 0.5 }]; b.paint = (p, n) => mix([0.022, 0.018, 0.017], [0.11, 0.065, 0.035], 0.55 * smooth(0.1, -0.7, n[1]) * smooth(0.42 * f, 0.34 * f, p[1])); b.coat = (_p, _n, bone) => (bone === 'head' ? 0.6 : 1); return b;
  },
};
SPECIAL.macaque = {
  pattern: 0, dark: [0, 0, 0], gait: { spine: 0.7, stride: 1.05, kneeOut: 0.12, tail: { up: 1.0, sway: 0.2, droop: 0.1 }, hop: 0.8 },
  build(y) {
    const b = new Body(), f = y ? 0.5 : 1; b.voxel = 0.0098 * f; b.furLen = 0.016; const skin: RGB = [0.12, 0.085, 0.075];
    const h = primate(b, { hip: 0.37 * f, sho: 0.36 * f, len: 0.36 * f, arm: [0.165 * f, 0.165 * f], leg: [0.185 * f, 0.175 * f], chest: [0.078 * f, 0.09 * f, 0.125 * f], belly: [0.082 * f, 0.092 * f, 0.14 * f], rump: [0.072 * f, 0.078 * f, 0.09 * f], ra: 0.024 * f, rl: 0.031 * f, sw: 0.075 * f, hw: 0.056 * f, head: 0.052 * f, neck: 0.085 * f, tail: 0.56 * f, tailR: 0.013 * f, hand: 0.092 * f, foot: 0.115 * f }, skin, false, 0.028 * f);
    const s = 0.068 * f * (y ? 1.25 : 1), pink: RGB = [0.46, 0.27, 0.215]; apeHead(b, [h[0], h[1] + 0.008 * f, h[2] + 0.004 * f], s, { skull: [0.64, 0.6, 0.76], brow: 1.05, muz: [0.3, 0.27, 0.52], muzAt: [0, -0.22, 0.76], skin: pink, iris: [0.16, 0.075, 0.025], eye: [0.21, 0.17, 0.66], eyeR: 0.1, ear: [0.7, 0.12, -0.04], crest: 0.55, nose: 0.85, ring: [0.66, 0.52, 0.46] });
    b.fine = [{ axis: 2, from: h[2], to: h[2] + s * 1.5, k: 0.42 }, { axis: 1, from: 0, to: 0.03 * f, k: 0.5 }]; b.paint = (p, n, bone) => { const body = mix(mix([0.17, 0.14, 0.105], [0.2, 0.135, 0.075], smooth(0.4, 1, n[1])), [0.5, 0.47, 0.42], Math.max(smooth(0.1, -0.6, n[1]) * smooth(0.36 * f, 0.26 * f, p[1]), /^(hum|rad|fem|tib)/.test(bone) ? 0.35 * smooth(0.2, -0.4, Math.sign(p[0]) * n[0]) : 0)); if (bone !== 'head') return body; const cheek = smooth(0.45, 0.6, Math.abs(p[0]) / s) * smooth(0.2, -0.2, (p[1] - h[1]) / s) * smooth(-0.1, 0.25, (p[2] - h[2]) / s); return mix(body, [0.62, 0.58, 0.5], 0.85 * cheek); }; b.coat = (_p, _n, bone) => (bone === 'head' ? 0.7 : 0.9); return b;
  },
};

// ------------------------------------------------------------------ the player's hands
SPECIAL.hands = { pattern: 0, dark: [0, 0, 0], gait: {}, build() {
  const b = new Body(); b.defMat = M.skin; b.furLen = 0; b.voxel = 0.0055; b.meta.size = 0.4; const skin: RGB = [0.52, 0.31, 0.21]; b.mark = () => [0, 1, 0, 0.45]; b.paint = (_p, n) => mix(skin, [0.68, 0.44, 0.34], smooth(0, 0.8, n[1])); b.j('hips', null, [0, 0, 0]);
  b.both((s, S) => {
    const H = (x: number, y: number, z: number): V3 => [(0.045 + x) * s, y, z], n = 'hand' + S; b.j(n, 'hips', H(0, 0, 0)); b.ell(n, H(0.005, -0.004, 0), [0.041, 0.0155, 0.049], [0.1, 0, s * 0.42], { k: 0.012 }); b.cone(n, H(0.012, -0.012, -0.045), H(0.075, -0.09, -0.27), 0.027, 0.04, { k: 0.02, flat: 1.15 });
    for (let i = 0; i < 4; i++) { const x = -0.028 + i * 0.0195, y = -0.012 + i * 0.0085, L = [0.9, 1.02, 0.96, 0.78][3 - i], a = H(x, y, 0.04), m = H(x - 0.006, y + 0.012, 0.04 + 0.036 * L), t = H(x - 0.012, y + 0.036 * L, 0.04 + 0.055 * L); b.cone(n, a, m, 0.0098, 0.009, { k: 0.004 }); b.cone(n, m, t, 0.009, 0.0072, { k: 0.004 }); b.ell(n, add(t, [0, 0.003, 0.004]), [0.0058, 0.0066, 0.0024], [-0.6, 0, 0], { k: 0.001, col: [0.6, 0.42, 0.35] }); }
    b.cone(n, H(0.036, 0.008, -0.022), H(0.03, 0.036, 0.02), 0.0135, 0.0105, { k: 0.01 }); b.cone(n, H(0.03, 0.036, 0.02), H(0.016, 0.045, 0.045), 0.0105, 0.0085, { k: 0.005 });
  }); return b;
} };
void [cross, rng];