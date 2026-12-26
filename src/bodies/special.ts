import { Body, M, add, cross, mixV, norm, type RGB, type V3 } from './sdf';
import { eyes, quad } from './quads';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const SPECIAL: Record<string, Def> = {};

// ------------------------------------------------------------------ elephant
SPECIAL.elephant = {
  pattern: 0, dark: [0, 0, 0], rough: 80, gait: { walkOnly: true, bounce: 0.35, spine: 0, stride: 0.95, tail: { up: 0, sway: 0.16, droop: 0 } },
  build(y) {
    const b = new Body(), f = y ? 0.46 : 1; b.defMat = M.skin; b.voxel = 0.052 * f; b.furLen = 0;
    const h = quad(b, { sh: 2.35 * f, hh: 2.28 * f, len: 1.5 * f, chest: [0.5 * f, 0.62 * f], belly: [0.58 * f, 0.66 * f], rump: [0.5 * f, 0.62 * f], neck: { len: 0.42 * f, up: 0.32, r0: 0.5 * f, r1: 0.45 * f }, head: 1, bone: 0.145 * f, thigh: 0.95, arm: 0.98, foot: 'pillar', stance: 0.33 * f, tail: { n: 5, len: 0.95 * f, r: 0.042 * f, dir: [0, -1, -0.18] }, elbow: 0.5, k: 0.05 });
    const s = 0.44 * f * (y ? 1.1 : 1), o: V3 = [h[0], h[1] + 0.02 * f, h[2] + 0.08 * f], H = (x: number, q: number, z: number): V3 => [o[0] + x * s, o[1] + q * s, o[2] + z * s], k = 0.2 * s;
    b.j('jaw', 'head', H(0, -0.45, 0.25)); b.j('mouth', 'head', H(0, -0.72, 0.8));
    b.ell('head', H(0, 0.3, 0.02), [0.8 * s, 0.82 * s, 0.72 * s], [0, 0, 0], { k }); b.cone('head', H(0, 0.28, 0.35), H(0, -0.32, 0.95), 0.56 * s, 0.34 * s, { k, flat: 1.05 }); b.cone('jaw', H(0, -0.5, 0.2), H(0, -0.86, 0.78), 0.33 * s, 0.13 * s, { k: k * 0.8 });
    b.both((q) => { b.ell('head', H(0.45 * q, -0.2, 0.3), [0.32 * s, 0.46 * s, 0.42 * s], [0, 0, 0], { k }); b.cone('head', H(0.3 * q, -0.2, 0.75), H(0.36 * q, -0.62, 0.98), 0.17 * s, 0.13 * s, { k }); });
    let p = H(0, -0.38, 1.02), prev = 'head'; const N = 9, L = 0.235 * f * (y ? 0.9 : 1);
    for (let i = 1; i <= N; i++) { b.j('trunk' + i, prev, p); prev = 'trunk' + i; const a = lerp(0.42, 0.02, sat(i / 3)), nx: V3 = [0, p[1] - Math.cos(a) * L, p[2] + Math.sin(a) * L], r = (t: number) => lerp(0.33, 0.115, Math.pow(t, 0.7)) * s; b.cone(prev, p, nx, r((i - 1) / N), r(i / N), { k: i === 1 ? k : 0.02 * f }); p = nx; }
    b.ell(prev, add(p, [0, -0.01 * f, 0.035 * f]), [0.03 * f, 0.035 * f, 0.022 * f], [0, 0, 0], { k: 0.02 * f }); b.ell(prev, add(p, [0, -0.03 * f, 0]), [0.024 * f, 0.05 * f, 0.02 * f], [0, 0, 0], { cut: true, k: 0.01 * f, col: [0.05, 0.03, 0.03] }); b.meta.trunkSeg = L;
    const gr: RGB = [0.155, 0.132, 0.112];
    b.both((q, S) => {
      b.j('ear' + S, 'head', H(0.72 * q, 0.42, -0.08)); b.ear('ear' + S, H(0.66 * q, 0.08, -0.02), [0.5 * q, -0.24, -0.86], [0.86 * q, 0.1, 0.5], 1.02 * f * (y ? 1.05 : 1), 0.56 * f, mix(gr, [0.12, 0.1, 0.085], 0.5), mix(gr, [0.24, 0.17, 0.15], 0.4), 0.92, 0.13);
      if (!y) b.tube('head', [H(0.35 * q, -0.5, 0.9), H(0.38 * q, -1.05, 1.06), H(0.4 * q, -1.7, 1.2), H(0.38 * q, -2.35, 1.38)], [0.062 * f, 0.058 * f, 0.046 * f, 0.012 * f], (t) => mix([0.62, 0.52, 0.38], [0.78, 0.7, 0.55], t), M.horn, 10);
      for (const n of ['toe' + S, 'pto' + S]) { const c = b.at(n), B = 0.145 * f; b.cone(n, add(c, [0, 0.1 * f, 0]), [c[0], 0.085 * f, c[2] + 0.02 * f], B * 1.12, B * 1.2, { k: 0.05 * f }); for (let i = -2; i <= 2; i++) { const a = i * 0.5; b.ell(n, [c[0] + Math.sin(a) * B * 1.24, 0.05 * f, c[2] + 0.02 * f + Math.cos(a) * B * 1.24], [0.034 * f, 0.036 * f, 0.022 * f], [0, a, 0], { k: 0.004, mat: M.horn, col: [0.3, 0.25, 0.2] }); } b.ell(n, [c[0], -0.09 * f, c[2]], [0.4 * f, 0.09 * f, 0.4 * f], [0, 0, 0], { cut: true, k: 0.02 * f }); }
    });
    for (let i = 0; i < 9; i++) { const a = i * 0.7, t = b.at('tail5'); b.tube('tail5', [add(t, [0, -0.12 * f, 0]), add(t, [Math.sin(a) * 0.035 * f, -0.26 * f, Math.cos(a) * 0.02 * f]), add(t, [Math.sin(a) * 0.05 * f, -0.42 * f, 0])], [0.006 * f, 0.005 * f, 0.001], [0.03, 0.025, 0.022], M.horn, 3); }
    b.fine = [{ axis: 2, from: h[2] + 0.2 * f, to: 9, k: 0.55 }, { axis: 1, from: 0, to: 0.14 * f, k: 0.6 }]; b.paint = (q, n) => mix(gr, [0.21, 0.165, 0.125], 0.5 * smooth(0.9 * f, 0.1 * f, q[1]) + 0.25 * smooth(0.2, 0.9, n[1]));
    eyes(b, H(0.63, 0.02, 0.5), [0.9, 0.05, 0.42], 0.052 * s, [0.22, 0.12, 0.05], 0, mix(gr, [0.08, 0.065, 0.055], 0.5), 0.42, 1.2); return b;
  },
};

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

// ------------------------------------------------------------------ crocodile
SPECIAL.croc = {
  pattern: 5, dark: [0.03, 0.03, 0.02], rough: 46, gait: { walkOnly: true, sprawl: 1, bounce: 0.3, spine: 0, stride: 1.5, tail: { up: 0, sway: 0.13, droop: 0 } },
  build(y) {
    const b = new Body(), f = y ? 0.3 : 1; b.defMat = M.scale; b.voxel = 0.03 * f; b.furLen = 0; b.meta.size = 1.1 * f; b.meta.sh = 0.55 * f; const k = 0.07 * f, Y = 0.36 * f, zc = 0.48 * f, zh = -0.48 * f, olive: RGB = [0.115, 0.108, 0.062], pale: RGB = [0.44, 0.4, 0.27];
    b.j('hips', null, [0, Y, zh]); b.j('spine', 'hips', [0, Y, -0.08 * f]); b.j('chest', 'spine', [0, Y, zc - 0.14 * f]);
    b.ell('spine', [0, Y - 0.02 * f, 0], [0.265 * f, 0.185 * f, 0.62 * f], [0, 0, 0], { k }); b.ell('chest', [0, Y, zc], [0.21 * f, 0.165 * f, 0.34 * f], [0, 0, 0], { k }); b.ell('hips', [0, Y, zh], [0.2 * f, 0.165 * f, 0.34 * f], [0, 0, 0], { k });
    b.j('neck1', 'chest', [0, Y + 0.01 * f, zc + 0.2 * f]); b.j('neck2', 'neck1', [0, Y + 0.02 * f, zc + 0.33 * f]); b.j('head', 'neck2', [0, Y + 0.03 * f, zc + 0.46 * f]); b.cone('neck1', [0, Y, zc + 0.12 * f], [0, Y + 0.02 * f, zc + 0.36 * f], 0.165 * f, 0.14 * f, { k, flat: 1.15 }); b.cone('neck2', [0, Y + 0.02 * f, zc + 0.33 * f], [0, Y + 0.02 * f, zc + 0.5 * f], 0.14 * f, 0.12 * f, { k, flat: 1.25 });
    const h = b.at('head'), H = (x: number, q: number, z: number): V3 => [x * f, h[1] + q * f, h[2] + z * f]; b.j('jaw', 'head', H(0, -0.035, 0.06)); b.j('mouth', 'head', H(0, -0.04, 0.62));
    b.ell('head', H(0, 0.03, 0.1), [0.155 * f, 0.07 * f, 0.18 * f], [0, 0, 0], { k: 0.04 * f }); b.cone('head', H(0, 0.028, 0.16), H(0, 0.018, 0.6), 0.075 * f, 0.05 * f, { k: 0.05 * f, flat: 1.45 }); b.ell('head', H(0, 0.036, 0.63), [0.074 * f, 0.044 * f, 0.062 * f], [0, 0, 0], { k: 0.03 * f });
    b.ell('jaw', H(0, -0.055, 0.12), [0.145 * f, 0.045 * f, 0.18 * f], [0, 0, 0], { k: 0.02 * f, col: pale }); b.cone('jaw', H(0, -0.052, 0.16), H(0, -0.042, 0.6), 0.047 * f, 0.03 * f, { k: 0.03 * f, flat: 1.85, col: pale }); b.ell('head', H(0, -0.024, 0.42), [0.2 * f, 0.006 * f, 0.29 * f], [0, 0, 0], { cut: true, k: 0.008 * f, col: [0.12, 0.07, 0.05] });
    b.both((q, S) => {
      b.ell('head', H(0.075 * q, 0.092, 0.13), [0.042 * f, 0.036 * f, 0.062 * f], [0, 0, 0], { k: 0.025 * f }); b.ell('head', H(0.024 * q, 0.075, 0.645), [0.016 * f, 0.013 * f, 0.02 * f], [0, 0, 0], { k: 0.012 * f });
      for (let i = 0; i < 15; i++) { const z = 0.14 + i * 0.036, wd = lerp(0.128, 0.072, smooth(0.1, 0.55, z)) + 0.008 * Math.sin(i * 1.9), up = i % 2 === 0, l = (0.022 + 0.014 * Math.abs(Math.sin(i * 1.3))) * f; b.tube(up ? 'head' : 'jaw', up ? [H(wd * q, -0.018, z), add(H(wd * q * 1.03, -0.02, z), [0, -l, 0])] : [H(wd * q, -0.032, z), add(H(wd * q * 1.04, -0.03, z), [0, l, 0])], [0.0075 * f, 0.001 * f], [0.78, 0.72, 0.56], M.horn, 5); }
      b.j('eye' + S, 'head', H(0.09 * q, 0.105, 0.135)); b.j('lid' + S, 'head', H(0.09 * q, 0.105, 0.135)); (b.joints[b.joints.length - 1] as any).axis = norm([0.35, 0, -0.9 * q]); b.ell('head', H(0.103 * q, 0.108, 0.14), [0.02 * f, 0.02 * f, 0.021 * f], [0, 0, 0], { cut: true, k: 0.008 * f }); b.eye(S, [0.88 * q, 0.25, 0.35], 0.019 * f, [0.5, 0.42, 0.12], 1, olive, 0.45);
      const X = 0.2 * f * q, F = 0.4 * f * q, hu: V3 = [X, Y - 0.04 * f, zc + 0.02 * f], el: V3 = [0.36 * f * q, Y - 0.02 * f, zc - 0.07 * f], wr: V3 = [F, 0.07 * f, zc + 0.04 * f], to: V3 = [F, 0.028 * f, zc + 0.08 * f]; b.j('scap' + S, 'chest', [0.12 * f * q, Y + 0.02 * f, zc]); b.j('hum' + S, 'scap' + S, hu); b.j('rad' + S, 'hum' + S, el); b.j('car' + S, 'rad' + S, wr); b.j('toe' + S, 'car' + S, to);
      b.cone('hum' + S, hu, el, 0.078 * f, 0.056 * f, { k }); b.cone('rad' + S, el, wr, 0.056 * f, 0.036 * f, { k: 0.03 * f }); b.cone('car' + S, wr, to, 0.036 * f, 0.03 * f, { k: 0.02 * f });
      const fe: V3 = [X, Y - 0.04 * f, zh], kn: V3 = [0.4 * f * q, Y - 0.01 * f, zh + 0.1 * f], ho: V3 = [F * 1.05, 0.08 * f, zh - 0.07 * f], pt: V3 = [F * 1.05, 0.028 * f, zh - 0.0 * f]; b.j('fem' + S, 'hips', fe); b.j('tib' + S, 'fem' + S, kn); b.j('tar' + S, 'tib' + S, ho); b.j('pto' + S, 'tar' + S, pt);
      b.cone('fem' + S, fe, kn, 0.095 * f, 0.068 * f, { k }); b.cone('tib' + S, kn, ho, 0.068 * f, 0.04 * f, { k: 0.03 * f }); b.cone('tar' + S, ho, pt, 0.04 * f, 0.032 * f, { k: 0.02 * f });
      for (const [n, c, m] of [['toe' + S, to, 5], ['pto' + S, pt, 4]] as [string, V3, number][]) for (let i = 0; i < m; i++) { const a = (i - (m - 1) / 2) * 0.42 + q * 0.2, e: V3 = [c[0] + Math.sin(a) * 0.12 * f, 0.016 * f, c[2] + Math.cos(a) * 0.12 * f]; b.cone(n, c, e, 0.022 * f, 0.013 * f, { k: 0.012 * f }); b.tube(n, [e, add(e, [Math.sin(a) * 0.03 * f, -0.008 * f, Math.cos(a) * 0.03 * f])], [0.009 * f, 0.001 * f], [0.07, 0.06, 0.05], M.horn, 5); }
    });
    let t: V3 = [0, Y, zh - 0.22 * f], pr = 'hips'; const N = 10, L = 1.95 * f; for (let i = 1; i <= N; i++) { b.j('tail' + i, pr, t); pr = 'tail' + i; const u = (q: number) => Math.pow(1 - q / N, 0.85), nx: V3 = [0, lerp(Y, 0.1 * f, i / N), t[2] - L / N]; b.cone(pr, t, nx, 0.165 * f * u(i - 1) + 0.012 * f, 0.165 * f * u(i) + 0.01 * f, { k: i === 1 ? k : 0.02 * f, flat: lerp(1.05, 0.5, i / N) }); t = nx; }
    // Keeled scutes stand in rows on the back and merge into the tail crest.
    const scute = (bone: string, x: number, z: number, w: number, hgt: number) => { const p = b.hit([x, 1.2 * f, z], [0, -1, 0], 1.3 * f), c = mix(olive, [0.05, 0.048, 0.03], 0.5), s0 = b.ex.length, bi = b.id(bone); for (const q of [[-w, -0.012 * f, -w * 1.2], [w, -0.012 * f, -w * 1.2], [w, -0.012 * f, w * 1.2], [-w, -0.012 * f, w * 1.2], [0, hgt, -w * 0.9], [0, hgt * 0.45, w * 0.8]] as V3[]) b.vert(add(p, q), norm([q[0] * 2.2, 0.03 * f + q[1], q[2] * 0.4]), c, M.horn, bi, 0, q[1] > 0 ? 1 : 0.5); for (const i of [0, 4, 3, 3, 4, 5, 1, 2, 4, 4, 2, 5, 0, 1, 4, 3, 5, 2]) b.exI.push(s0 + i); };
    const bAt = (z: number) => (z > zc - 0.1 * f ? 'chest' : z > -0.12 * f ? 'spine' : z > zh - 0.2 * f ? 'hips' : 'tail' + Math.min(N, Math.max(1, Math.ceil((zh - 0.22 * f - z) / (L / N)))));
    for (let i = 0; i < 17; i++) { const z = zc + 0.18 * f - i * 0.075 * f; for (const x of [0.035, 0.1, 0.16]) for (const q of [-1, 1]) scute(bAt(z), x * q * f, z, 0.027 * f, 0.022 * f); } for (let i = 0; i < 24; i++) { const z = zh - 0.24 * f - i * 0.072 * f, u = i / 24; if (u < 0.55) for (const q of [-1, 1]) scute(bAt(z), 0.06 * (1 - u) * q * f, z, 0.022 * f, 0.05 * f); else scute(bAt(z), 0, z, 0.012 * f, 0.075 * f); }
    b.fine = [{ axis: 2, from: h[2] - 0.05 * f, to: 9, k: 0.42 }, { axis: 1, from: 0, to: 0.06 * f, k: 0.5 }]; b.paint = (_p, n) => mix(olive, pale, smooth(-0.15, -0.6, n[1])); return b;
  },
};

// ------------------------------------------------------------------ birds
interface BirdP { L: number; body: V3; head: number; tail: { n: number; len: number; w: number; col: (t: number, i: number) => RGB }; wing: number; wingCol: (t: number, k: number, layer: number) => RGB; beak: 'parrot' | 'hornbill'; beakS: number; beakCol: [RGB, RGB]; iris: RGB; face?: RGB; paint: (p: V3, n: V3, bone: string) => RGB; leg: number; legCol: RGB; neck: number }
/** Modelled lying level along +z with folded wings; wing feather groups f1..f7 are turned out in flight. */
function bird(q: BirdP): Body {
  const b = new Body(), S = q.L, k = 0.18 * q.body[0]; b.defMat = M.feather; b.voxel = q.body[0] * 0.13; b.furLen = 0; b.meta.size = S; b.meta.sh = S; b.meta.wing = q.wing; b.meta.leg = q.leg;
  const [w, h, l] = q.body; b.j('hips', null, [0, 0, 0]); b.j('chest', 'hips', [0, 0, l * 0.45]); b.ell('hips', [0, 0, -l * 0.1], [w * 0.92, h * 0.92, l * 0.92], [0, 0, 0], { k: k * 3 }); b.ell('chest', [0, -h * 0.08, l * 0.38], [w, h * 1.02, l * 0.62], [0, 0, 0], { k: k * 3 }); b.cone('hips', [0, h * 0.05, -l * 0.6], [0, h * 0.12, -l * 1.35], w * 0.6, w * 0.28, { k: k * 3 });
  const n0: V3 = [0, h * 0.35, l * 0.78], n1 = add(n0, [0, q.neck * 0.7, q.neck * 0.7]); b.j('neck1', 'chest', n0); b.j('neck2', 'neck1', mixV(n0, n1, 0.5)); b.j('head', 'neck2', n1); b.cone('neck1', add(n0, [0, -h * 0.2, -l * 0.15]), mixV(n0, n1, 0.5), w * 0.82, q.head * 0.92, { k: k * 3 }); b.cone('neck2', mixV(n0, n1, 0.5), n1, q.head * 0.92, q.head * 0.9, { k: k * 2 });
  const s = q.head, H = (x: number, y: number, z: number): V3 => [x * s, n1[1] + y * s, n1[2] + z * s], B = q.beakS * s, [c0, c1] = q.beakCol; b.ell('head', H(0, 0.12, 0.12), [s * 0.86, s * 0.92, s * 1.08], [0, 0, 0], { k: k * 2 }); b.j('jaw', 'head', H(0, -0.3, 0.75)); b.j('mouth', 'head', H(0, -0.3, 1.6));
  if (q.beak === 'parrot') { b.tube('head', [H(0, 0.12, 0.7), add(H(0, 0.16, 0.95), [0, 0, B * 0.28]), add(H(0, 0.0, 0.95), [0, 0, B * 0.62]), add(H(0, -0.35, 0.95), [0, -B * 0.18, B * 0.72]), add(H(0, -0.55, 0.95), [0, -B * 0.5, B * 0.52])], [B * 0.42, B * 0.43, B * 0.34, B * 0.17, B * 0.02], (t) => mix(c0, c1, smooth(0.35, 0.75, t)), M.horn, 10, 1.15); b.tube('jaw', [H(0, -0.42, 0.55), add(H(0, -0.6, 0.85), [0, -B * 0.05, B * 0.1]), add(H(0, -0.62, 0.95), [0, -B * 0.12, B * 0.36])], [B * 0.32, B * 0.28, B * 0.08], c1, M.horn, 9); }
  else { b.tube('head', [H(0, 0.05, 0.55), H(0, 0.06, 1.2), add(H(0, -0.02, 1.2), [0, 0, B * 0.6]), add(H(0, -0.28, 1.2), [0, 0, B * 1.2]), add(H(0, -0.62, 1.2), [0, 0, B * 1.62])], [B * 0.24, B * 0.235, B * 0.17, B * 0.1, B * 0.01], (t) => mix(c0, c1, smooth(0.2, 0.95, t)), M.horn, 10, 1.45); b.tube('jaw', [H(0, -0.4, 0.55), add(H(0, -0.42, 1.15), [0, 0, B * 0.1]), add(H(0, -0.5, 1.2), [0, 0, B * 0.8]), add(H(0, -0.74, 1.2), [0, 0, B * 1.45])], [B * 0.15, B * 0.15, B * 0.095, B * 0.008], (t) => mix(c0, c1, smooth(0.1, 0.8, t)), M.horn, 9, 1.2); b.tube('head', [H(0, 0.62, -0.35), H(0, 0.85, 0.35), add(H(0, 0.82, 1.0), [0, 0, B * 0.3]), add(H(0, 0.72, 1.15), [0, B * 0.04, B * 0.72])], [B * 0.08, B * 0.17, B * 0.17, B * 0.05], (t) => mix([0.86, 0.6, 0.1], [0.72, 0.16, 0.05], smooth(0.55, 1, t)), M.horn, 10, 1.1); }
  b.both((d, Q) => {
    if (q.face) b.ell('head', H(0.5 * d, 0.02, 0.42), [s * 0.4, s * 0.42, s * 0.5], [0, 0, 0], { k: k * 0.8, mat: M.skin, col: q.face });
    { const e = b.hit(H(2.2 * d, 0.24, 0.42), [-d, 0, 0], 4 * s); e[0] -= d * s * 0.07; b.j('eye' + Q, 'head', e); b.j('lid' + Q, 'head', e); } (b.joints[b.joints.length - 1] as any).axis = norm([0.4, 0, -0.9 * d]); b.eye(Q, [0.9 * d, 0.08, 0.4], s * 0.19, q.iris, 0, q.face ?? [0.1, 0.08, 0.07], 0.75);
    // wing: seven feather groups, folded along the body
    const sh: V3 = [w * 0.86 * d, h * 0.42, l * 0.52]; b.j('wA' + Q, 'chest', sh); b.ell('wA' + Q, [w * 0.92 * d, h * 0.12, l * 0.15], [w * 0.22, h * 0.62, l * 0.62], [0, 0, 0], { k: k * 1.5 }); const N = 7;
    for (let g = 1; g <= N; g++) { const u = (g - 1) / (N - 1), r: V3 = [w * (1.06 + 0.02 * g) * d, h * (0.38 - 0.1 * u), l * (0.42 - 0.12 * u)]; b.j('f' + g + Q, 'chest', r); const pr = g > 3, len = q.wing * (pr ? lerp(0.5, 0.62, Math.sin((u - 0.3) * 2.6)) : 0.42), wd = q.wing * 0.115;
      for (let i = 0; i < 3; i++) for (const layer of [0, 1, 2]) { if (layer && i === 2) continue; const lf = [1, 0.56, 0.3][layer]; b.blade('f' + g + Q, add(r, [d * (0.002 + 0.0035 * layer) * (S / 0.4) + d * 0.0016 * i, -wd * 0.3 * i + layer * wd * 0.12, 0]), [0, -0.05 - 0.035 * i, -1], [0, 1, 0], len * lf * (1 - 0.05 * i), wd * (1.25 + 0.2 * layer), (t) => q.wingCol(t, u, layer), -0.05 * d, layer ? 2 : 4, M.feather, 0.72); } }
    const lg: V3 = [w * 0.42 * d, -h * 0.72, -l * 0.02], an: V3 = [w * 0.42 * d, -h * 0.9 - q.leg * 0.5, l * 0.05], to: V3 = [w * 0.42 * d, -h * 0.9 - q.leg, l * 0.14]; b.j('fem' + Q, 'hips', lg); b.j('tib' + Q, 'fem' + Q, an); b.j('toe' + Q, 'tib' + Q, to); b.cone('fem' + Q, add(lg, [0, h * 0.2, 0]), an, w * 0.3, q.leg * 0.13, { k: k * 1.5 });
    b.tube('tib' + Q, [an, to], [q.leg * 0.1, q.leg * 0.085], q.legCol, M.skin, 6); for (const [a, r] of [[-0.35, 1], [0.35, 1], [2.75, 0.8], [-2.75, 0.8]]) { const e: V3 = [to[0] + Math.sin(a) * q.leg * 0.62 * r, to[1] - q.leg * 0.05, to[2] + Math.cos(a) * q.leg * 0.62 * r]; b.tube('toe' + Q, [to, mixV(to, e, 0.55), e, add(e, [Math.sin(a) * q.leg * 0.14, -q.leg * 0.12, Math.cos(a) * q.leg * 0.14])], [q.leg * 0.085, q.leg * 0.08, q.leg * 0.055, 0.0004], q.legCol, M.skin, 5); }
  });
  b.j('tail1', 'hips', [0, h * 0.12, -l * 1.15]); for (let i = 0; i < q.tail.n; i++) { const u = (i / (q.tail.n - 1)) * 2 - 1, a = u * 0.13; b.blade('tail1', [u * w * 0.2, h * 0.1 + 0.002 * (1 - Math.abs(u)), -l * 1.1], [Math.sin(a), -0.02, -Math.cos(a)], [1, 0, 0], q.tail.len * (1 - Math.abs(u) * (q.beak === 'parrot' && q.tail.len > 0.3 ? 0.55 : 0.12)), q.tail.w, (t) => q.tail.col(t, i), 0.02, 4); }
  b.fine = [{ axis: 2, from: n1[2] - s * 0.6, to: 9, k: 0.6 }]; b.paint = q.paint; return b;
}
const birdGait = {};
SPECIAL.macaw = { pattern: 0, dark: [0, 0, 0], gait: birdGait, build: (y) => { const red: RGB = [0.62, 0.028, 0.018], yel: RGB = [0.78, 0.5, 0.03], blu: RGB = [0.025, 0.12, 0.5], f = y ? 0.72 : 1; return bird({ L: 0.4 * f, body: [0.066 * f, 0.07 * f, 0.13 * f], head: 0.042 * f, neck: 0.075 * f, tail: { n: 9, len: 0.5 * f, w: 0.028 * f, col: (t, i) => (i % 8 < 2 || i > 6 ? blu : mix(red, blu, smooth(0.75, 1, t) * 0.6)) }, wing: 0.52 * f, wingCol: (t, _k, l) => (l === 2 ? red : l === 1 ? mix(red, yel, smooth(0.15, 0.4, t)) : blu), beak: 'parrot', beakS: 1.05, beakCol: [[0.78, 0.72, 0.6], [0.045, 0.04, 0.04]], iris: [0.75, 0.68, 0.35], face: [0.78, 0.7, 0.66], paint: (p, _n, bone) => (bone === 'hips' && p[2] < -0.12 * f ? mix(red, blu, 0.75) : red), leg: 0.05 * f, legCol: [0.09, 0.08, 0.075] }); } };
SPECIAL.parrot = { pattern: 0, dark: [0, 0, 0], gait: birdGait, build: (y) => { const gr: RGB = [0.15, 0.16, 0.18], f = y ? 0.75 : 1; return bird({ L: 0.28 * f, body: [0.053 * f, 0.056 * f, 0.1 * f], head: 0.036 * f, neck: 0.055 * f, tail: { n: 7, len: 0.12 * f, w: 0.028 * f, col: () => [0.55, 0.02, 0.02] }, wing: 0.34 * f, wingCol: (t, _k, l) => mix(gr, [0.075, 0.08, 0.09], l === 0 ? 0.85 : smooth(0.5, 1, t) * 0.4), beak: 'parrot', beakS: 0.92, beakCol: [[0.035, 0.034, 0.036], [0.025, 0.025, 0.027]], iris: [0.72, 0.65, 0.35], face: [0.68, 0.67, 0.65], paint: (p, n, bone) => mix(bone === 'head' ? [0.25, 0.26, 0.28] : gr, [0.3, 0.31, 0.33], smooth(0, -0.8, n[1]) * 0.5 + (0.12 * Math.sin(p[2] * 700) * Math.sin(p[0] * 600 + p[1] * 500))), leg: 0.036 * f, legCol: [0.12, 0.12, 0.125] }); } };
SPECIAL.hornbill = { pattern: 0, dark: [0, 0, 0], gait: birdGait, build: (y) => { const bk: RGB = [0.018, 0.018, 0.021], wh: RGB = [0.8, 0.77, 0.68], f = y ? 0.72 : 1; return bird({ L: 0.6 * f, body: [0.095 * f, 0.1 * f, 0.19 * f], head: 0.058 * f, neck: 0.18 * f, tail: { n: 9, len: 0.42 * f, w: 0.05 * f, col: (t) => (t > 0.55 && t < 0.86 ? bk : wh) }, wing: 0.8 * f, wingCol: (t, _k, l) => (l === 0 ? (t > 0.86 ? wh : bk) : l === 1 ? mix(bk, [0.8, 0.66, 0.35], smooth(0.62, 0.8, t)) : bk), beak: 'hornbill', beakS: 2.6, beakCol: [[0.82, 0.55, 0.12], [0.86, 0.78, 0.5]], iris: [0.6, 0.08, 0.05], paint: (_p, _n, bone) => (/^neck/.test(bone) ? [0.82, 0.68, 0.4] : bone === 'hips' && _p[2] < -0.12 * f ? wh : bk), leg: 0.07 * f, legCol: [0.16, 0.15, 0.12] }); } };

// ------------------------------------------------------------------ snakes: modelled straight, head at z = 0, body along -z
function snake(L: number, r: (t: number) => number, n: number, flat: number): Body { const b = new Body(); b.defMat = M.scale; b.furLen = 0; b.meta.size = L * 0.3; b.meta.sh = 0.16 * Math.max(1, L / 2); b.meta.len = L; b.meta.n = n; let pr: string | null = null; for (let i = 0; i < n; i++) { const nm = i === 0 ? 'hips' : 's' + i; b.j(nm, pr, [0, 0, (-i / n) * L]); pr = nm; } for (let i = 0; i < n; i++) b.cone(i === 0 ? 'hips' : 's' + i, [0, 0, (-i / n) * L], [0, 0, (-(i + 1) / n) * L], r(i / n), r((i + 1) / n), { k: 0.004, flat }); return b; }
SPECIAL.viper = {
  pattern: 6, dark: [0.05, 0.032, 0.022], rough: 270, gait: {},
  build(y) {
    const f = y ? 0.45 : 1, L = 1.35 * f, b = snake(L, (t) => (t < 0.05 ? lerp(0.022, 0.03, t / 0.05) : t > 0.86 ? lerp(0.035, 0.004, (t - 0.86) / 0.14) : lerp(0.03, 0.062, Math.sin(Math.min(1, (t - 0.05) / 0.45) * 1.57)) * (t > 0.5 ? 1 - (t - 0.5) * 0.9 : 1)) * f, 24, 1.28); b.voxel = 0.0125 * f; const s = 0.074 * f; b.j('head', 'hips', [0, 0.004 * f, 0.005 * f]); b.j('jaw', 'head', [0, -0.012 * f, 0.02 * f]); b.j('mouth', 'head', [0, 0, 0.1 * f]);
    const H = (x: number, q: number, z: number): V3 => [x * s, q * s + 0.004 * f, z * s]; b.both((q, S) => { b.ell('head', H(0.56 * q, 0, 0.34), [0.5 * s, 0.25 * s, 0.6 * s], [0, 0, 0], { k: 0.012 * f }); b.tube('head', [H(0.17 * q, 0.2, 1.62), H(0.2 * q, 0.42, 1.72)], [0.06 * s, 0.01 * s], [0.42, 0.33, 0.24], M.scale, 5); b.j('eye' + S, 'head', H(0.43 * q, 0.2, 1.1)); b.j('lid' + S, 'head', H(0.43 * q, 0.2, 1.1)); b.eye(S, [0.82 * q, 0.42, 0.4], 0.078 * s, [0.24, 0.18, 0.11], 1, [0.3, 0.21, 0.14], 0.8); }); b.cone('head', H(0, 0.03, 0.5), H(0, 0.02, 1.5), 0.42 * s, 0.24 * s, { k: 0.014 * f, flat: 1.35 }); b.cone('jaw', H(0, -0.18, 0.4), H(0, -0.14, 1.45), 0.24 * s, 0.14 * s, { k: 0.008 * f, flat: 1.9 });
    b.fine = [{ axis: 2, from: -0.02 * f, to: 9, k: 0.4 }]; b.paint = (p, n) => { const base = mix([0.33, 0.22, 0.125], [0.46, 0.38, 0.27], smooth(-0.2, -0.8, n[1])), hz = p[2] / s, hx = Math.abs(p[0]) / s; if (hz < 0.05) return base; const cheek = smooth(0.12, 0, Math.abs(hx - 0.42 - (1.1 - hz) * 0.42) - 0.1 * (1.3 - hz)) * smooth(1.2, 1.0, hz) * smooth(0.0, 0.2, hz); return mix(mix([0.56, 0.44, 0.29], [0.1, 0.055, 0.035], cheek), [0.12, 0.07, 0.045], smooth(0.05, 0.02, hx) * smooth(-0.2, 0.3, n[1])); }; return b;
  },
};
SPECIAL.cobra = {
  pattern: 7, dark: [0.5, 0.42, 0.24], rough: 260, gait: {},
  build(y) {
    const f = y ? 0.4 : 1, L = 3.1 * f, b = snake(L, (t) => (t < 0.03 ? 0.021 : t > 0.6 ? lerp(0.033, 0.003, Math.pow((t - 0.6) / 0.4, 1.2)) : lerp(0.023, 0.034, sat((t - 0.03) / 0.25))) * f, 30, 1.05); b.voxel = 0.0115 * f; const s = 0.052 * f; b.j('head', 'hips', [0, 0.002 * f, 0.004 * f]); b.j('jaw', 'head', [0, -0.01 * f, 0.01 * f]); b.j('mouth', 'head', [0, 0, 0.09 * f]);
    const H = (x: number, q: number, z: number): V3 => [x * s, q * s + 0.002 * f, z * s]; b.ell('head', H(0, 0.05, 0.6), [0.66 * s, 0.44 * s, 0.95 * s], [0, 0, 0], { k: 0.012 * f }); b.cone('head', H(0, 0.05, 0.9), H(0, -0.02, 1.75), 0.44 * s, 0.27 * s, { k: 0.012 * f, flat: 1.25 }); b.cone('jaw', H(0, -0.28, 0.5), H(0, -0.24, 1.65), 0.25 * s, 0.15 * s, { k: 0.006 * f, flat: 1.7 }); b.both((q, S) => { b.j('eye' + S, 'head', H(0.52 * q, 0.2, 1.12)); b.j('lid' + S, 'head', H(0.52 * q, 0.2, 1.12)); b.eye(S, [0.93 * q, 0.2, 0.3], 0.135 * s, [0.35, 0.2, 0.07], 0, [0.12, 0.1, 0.06], 1.5); });
    b.fine = [{ axis: 2, from: -0.02 * f, to: 9, k: 0.4 }]; b.paint = (p, n) => { const u = -p[2] / L, band = u > 0.035 && u < 0.3 ? smooth(0.25, 0.55, Math.sin(u * 150)) * 0.8 : 0; return mix([0.085, 0.07, 0.036], mix([0.62, 0.5, 0.24], [0.07, 0.05, 0.03], band), smooth(-0.05, -0.45, n[1]) * smooth(0.45, 0.2, u)); }; return b;
  },
};

// ------------------------------------------------------------------ frogs
function frog(S: number, col: RGB, belly: RGB, spots: number, iris: RGB, slim: number, pads: number, dark: RGB, foot?: RGB): Def {
  return { pattern: spots, dark, rough: 1, gait: {}, build() {
    const b = new Body(); b.defMat = M.wet; b.furLen = 0; b.voxel = S * 0.045; b.meta.size = S * 1.5; b.meta.sh = S * 0.9; const k = S * 0.12, w = 0.34 * slim * S;
    b.j('hips', null, [0, S * 0.36, -S * 0.12]); b.j('chest', 'hips', [0, S * 0.42, S * 0.12]); b.j('head', 'chest', [0, S * 0.5, S * 0.3]); b.j('jaw', 'head', [0, S * 0.42, S * 0.34]); b.j('mouth', 'head', [0, S * 0.45, S * 0.7]);
    b.ell('hips', [0, S * 0.34, -S * 0.18], [w * 0.92, S * 0.23, S * 0.36], [-0.42, 0, 0], { k }); b.ell('chest', [0, S * 0.42, S * 0.12], [w * 1.02, S * 0.25, S * 0.33], [-0.35, 0, 0], { k }); b.ell('head', [0, S * 0.51, S * 0.42], [w * 0.95, S * 0.18, S * 0.3], [-0.1, 0, 0], { k }); b.ell('jaw', [0, S * 0.42, S * 0.4], [w * 0.88, S * 0.13, S * 0.27], [-0.1, 0, 0], { k: k * 0.5, col: belly });
    b.both((q, Q) => {
      const e: V3 = [w * 0.72 * q, S * 0.62, S * 0.42]; b.ell('head', e, [S * 0.12, S * 0.12, S * 0.13], [0, 0, 0], { k: k * 0.7 }); b.j('eye' + Q, 'head', add(e, [q * S * 0.045, S * 0.025, S * 0.01])); b.j('lid' + Q, 'head', b.at('eye' + Q)); (b.joints[b.joints.length - 1] as any).axis = norm([0.3, 0, -0.9 * q]); b.eye(Q, [0.86 * q, 0.22, 0.42], S * 0.098, iris, pads ? 0.8 : 0, col, 0.95);
      const f0: V3 = [w * 0.55 * q, S * 0.27, -S * 0.36], kn: V3 = [w * 1.62 * q, S * 0.3, S * 0.05], an: V3 = [w * 1.15 * q, S * 0.06, -S * 0.36], pt: V3 = [w * 1.5 * q, S * 0.035, -S * 0.02], fc = foot ?? col; b.j('fem' + Q, 'hips', f0); b.j('tib' + Q, 'fem' + Q, kn); b.j('tar' + Q, 'tib' + Q, an); b.j('pto' + Q, 'tar' + Q, pt); b.cone('fem' + Q, f0, kn, S * 0.11, S * 0.07, { k: k * 0.6 }); b.cone('tib' + Q, kn, an, S * 0.072, S * 0.04, { k: k * 0.3 }); b.cone('tar' + Q, an, pt, S * 0.04, S * 0.038, { k: k * 0.2, col: fc });
      const hu: V3 = [w * 0.82 * q, S * 0.33, S * 0.24], el: V3 = [w * 1.35 * q, S * 0.2, S * 0.16], wr: V3 = [w * 1.15 * q, S * 0.035, S * 0.42]; b.j('hum' + Q, 'chest', hu); b.j('rad' + Q, 'hum' + Q, el); b.j('toe' + Q, 'rad' + Q, wr); b.cone('hum' + Q, hu, el, S * 0.06, S * 0.042, { k: k * 0.5 }); b.cone('rad' + Q, el, wr, S * 0.044, S * 0.032, { k: k * 0.2 });
      for (const [n, c, m, l] of [['toe' + Q, wr, 4, 0.17], ['pto' + Q, pt, 5, 0.27]] as [string, V3, number, number][]) for (let i = 0; i < m; i++) { const a = (i - (m - 1) / 2) * 0.42 + q * 0.35, t: V3 = [c[0] + Math.sin(a) * S * l, S * 0.022, c[2] + Math.cos(a) * S * l]; b.tube(n, [c, mixV(c, t, 0.6), t], [S * 0.026, S * 0.018, S * 0.014], fc, M.wet, 5); b.tube(n, [add(t, [0, -S * 0.008, -S * 0.02]), t, add(t, [0, 0, S * 0.022])], [S * 0.012, S * (0.018 + 0.02 * pads), S * 0.006], fc, M.wet, 6); }
    });
    b.paint = (_p, n) => mix(col, belly, smooth(-0.25, -0.65, n[1])); return b;
  } };
}
SPECIAL.dartfrog = frog(0.042, [0.02, 0.16, 0.62], [0.02, 0.13, 0.5], 8, [0.02, 0.015, 0.012], 0.92, 0, [0.008, 0.01, 0.018], [0.015, 0.05, 0.25]);
SPECIAL.dartfrog2 = frog(0.04, [0.82, 0.55, 0.02], [0.7, 0.48, 0.03], 9, [0.02, 0.015, 0.012], 0.92, 0, [0.012, 0.01, 0.01], [0.05, 0.04, 0.02]);
SPECIAL.greenfrog = frog(0.062, [0.13, 0.42, 0.045], [0.75, 0.72, 0.55], 0, [0.62, 0.05, 0.02], 0.9, 1, [0, 0, 0], [0.72, 0.28, 0.04]);
SPECIAL.brownfrog = frog(0.066, [0.27, 0.165, 0.08], [0.6, 0.52, 0.38], 10, [0.5, 0.33, 0.12], 1, 1, [0.09, 0.055, 0.03]);
// ------------------------------------------------------------------ the player's hands
SPECIAL.hands = { pattern: 0, dark: [0, 0, 0], gait: {}, build() {
  const b = new Body(); b.defMat = M.skin; b.furLen = 0; b.voxel = 0.0055; b.meta.size = 0.4; const skin: RGB = [0.34, 0.2, 0.135]; b.paint = (_p, n) => mix(skin, [0.46, 0.29, 0.22], smooth(0, 0.8, n[1])); b.j('hips', null, [0, 0, 0]);
  b.both((s, S) => {
    const H = (x: number, y: number, z: number): V3 => [(0.045 + x) * s, y, z], n = 'hand' + S; b.j(n, 'hips', H(0, 0, 0)); b.ell(n, H(0.005, -0.004, 0), [0.041, 0.0155, 0.049], [0.1, 0, s * 0.42], { k: 0.012 }); b.cone(n, H(0.012, -0.012, -0.045), H(0.075, -0.09, -0.27), 0.027, 0.04, { k: 0.02, flat: 1.15 });
    for (let i = 0; i < 4; i++) { const x = -0.028 + i * 0.0195, y = -0.012 + i * 0.0085, L = [0.9, 1.02, 0.96, 0.78][3 - i], a = H(x, y, 0.04), m = H(x - 0.006, y + 0.012, 0.04 + 0.036 * L), t = H(x - 0.012, y + 0.036 * L, 0.04 + 0.055 * L); b.cone(n, a, m, 0.0098, 0.009, { k: 0.004 }); b.cone(n, m, t, 0.009, 0.0072, { k: 0.004 }); b.ell(n, add(t, [0, 0.003, 0.004]), [0.0058, 0.0066, 0.0024], [-0.6, 0, 0], { k: 0.001, col: [0.6, 0.42, 0.35] }); }
    b.cone(n, H(0.036, 0.008, -0.022), H(0.03, 0.036, 0.02), 0.0135, 0.0105, { k: 0.01 }); b.cone(n, H(0.03, 0.036, 0.02), H(0.016, 0.045, 0.045), 0.0105, 0.0085, { k: 0.005 });
  }); return b;
} };
void [cross, rng];
