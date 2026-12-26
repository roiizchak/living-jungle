import { Body, M, type RGB, type V3 } from './sdf';
import { SPECIAL } from './special';
import { catHead, longHead, quad } from './quads';
import { lerp, sat, smooth } from '../sim/rng';
import type { GaitCfg } from '../anim/rig';

export interface Def { build(young: boolean): Body; gait: GaitCfg; /** Coat pattern drawn by the shader. */ pattern: number; /** Pattern colour. */ dark: RGB; rough?: number }
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const DEFS: Record<string, Def> = {};
Object.assign(DEFS, SPECIAL);

DEFS.jaguar = {
  pattern: 1, dark: [0.022, 0.017, 0.012], gait: { spine: 1, tail: { up: 0.55, sway: 0.14, droop: 0.1 } },
  build(y) {
    const b = new Body(), f = y ? 0.5 : 1; b.voxel = 0.0165 * f; b.furLen = 0.013;
    const h = quad(b, { sh: 0.7 * f, hh: 0.69 * f, len: 0.74 * f, chest: [0.158 * f, 0.2 * f], belly: [0.15 * f, 0.165 * f], rump: [0.135 * f, 0.165 * f], neck: { len: 0.25 * f, up: 0.2, r0: 0.128 * f, r1: 0.105 * f }, head: 1, bone: 0.037 * f * (y ? 1.12 : 1), thigh: 1.05, arm: 1.12, foot: 'paw', stance: 0.105 * f, tail: { n: 7, len: 0.58 * f, r: 0.031 * f, dir: [0, -0.75, -0.75] } });
    const s = 0.164 * f * (y ? 1.22 : 1); catHead(b, [h[0], h[1] + 0.012, h[2] + 0.01], s, { iris: [0.62, 0.42, 0.08], nose: [0.36, 0.17, 0.15], lid: [0.05, 0.035, 0.03], ear: y ? 1.25 : 1, jowl: 1.1 });
    b.fine = [{ axis: 2, from: h[2] - s * 0.4, to: h[2] + s * 1.6, k: 0.42 }, { axis: 1, from: 0, to: 0.07 * f, k: 0.55 }];
    const tan: RGB = [0.52, 0.29, 0.095], pale: RGB = [0.72, 0.62, 0.47];
    b.paint = (p, n, bone) => { let k = smooth(0.05, -0.65, n[1]) * smooth(0.62 * f, 0.36 * f, p[1]); const lx = Math.abs(p[0]); if (/^(rad|car|toe|tib|tar|pto|hum|fem)/.test(bone)) k = Math.max(k * 0.8, smooth(0.085 * f, 0.045 * f, lx) * 0.8); if (bone === 'jaw') k = 0.95; if (bone === 'head') k = Math.max(k, smooth(h[1] - 0.0 * s, h[1] - 0.16 * s, p[1]) * 0.95, 0.75 * smooth(0.1 * s, 0.0, Math.hypot(lx - 0.31 * s, (p[1] - h[1] - 0.44 * s) * 1.4, 0) - 0.05 * s) * (p[2] > h[2] + 0.5 * s ? 1 : 0)); return mix(mix(tan, [0.43, 0.215, 0.065], smooth(0.4, 0.95, n[1])), pale, k); };
    b.coat = (p, n, bone) => (/^(head|ear)/.test(bone) ? lerp(0.75, 0.22, smooth(h[2] + 0.2 * s, h[2] + 0.9 * s, p[2])) : /^(car|toe|tar|pto)/.test(bone) ? 0.55 : 0.8 + 0.7 * smooth(0, -0.8, n[1]));
    return b;
  },
};

/** Belly and inner legs lighter than the back. */
const under = (p: V3, n: V3, hi: number, lo: number) => smooth(0.05, -0.65, n[1]) * smooth(hi, lo, p[1]);
const LEG = /^(rad|car|toe|tib|tar|pto)/;

DEFS.leopard = {
  pattern: 2, dark: [0.02, 0.016, 0.012], gait: { spine: 1, tail: { up: 0.7, sway: 0.16, droop: 0.1 } },
  build(y) {
    const b = new Body(), f = y ? 0.5 : 1; b.voxel = 0.0155 * f; b.furLen = 0.013;
    const h = quad(b, { sh: 0.66 * f, hh: 0.67 * f, len: 0.74 * f, chest: [0.12 * f, 0.165 * f], belly: [0.112 * f, 0.13 * f], rump: [0.108 * f, 0.14 * f], neck: { len: 0.27 * f, up: 0.3, r0: 0.1 * f, r1: 0.082 * f }, head: 1, bone: 0.029 * f * (y ? 1.12 : 1), thigh: 0.92, arm: 0.92, foot: 'paw', stance: 0.085 * f, tail: { n: 8, len: 0.86 * f, r: 0.027 * f, dir: [0, -0.7, -0.75] } }), s = 0.127 * f * (y ? 1.24 : 1);
    catHead(b, [h[0], h[1] + 0.012, h[2] + 0.01], s, { iris: [0.5, 0.45, 0.12], nose: [0.3, 0.14, 0.13], lid: [0.05, 0.035, 0.03], ear: 1.05, jowl: 0.92 }); b.fine = [{ axis: 2, from: h[2] - s * 0.4, to: h[2] + s * 1.6, k: 0.4 }, { axis: 1, from: 0, to: 0.06 * f, k: 0.55 }];
    const tan: RGB = [0.56, 0.36, 0.155], pale: RGB = [0.74, 0.66, 0.53]; b.paint = (p, n, bone) => { let k = under(p, n, 0.58 * f, 0.34 * f); const lx = Math.abs(p[0]); if (LEG.test(bone)) k = Math.max(k * 0.8, smooth(0.07 * f, 0.035 * f, lx) * 0.8); if (bone === 'jaw') k = 0.95; if (bone === 'head') k = Math.max(k, smooth(h[1], h[1] - 0.16 * s, p[1]) * 0.95); return mix(tan, pale, k); };
    b.coat = (p, _n, bone) => (/^(head|ear)/.test(bone) ? lerp(0.75, 0.22, smooth(h[2] + 0.2 * s, h[2] + 0.9 * s, p[2])) : 0.85); return b;
  },
};
DEFS.tiger = {
  pattern: 3, dark: [0.018, 0.014, 0.011], gait: { spine: 1, tail: { up: 0.75, sway: 0.13, droop: 0.05 } },
  build(y) {
    const b = new Body(), f = y ? 0.45 : 1; b.voxel = 0.021 * f; b.furLen = 0.02;
    const h = quad(b, { sh: 0.95 * f, hh: 0.93 * f, len: 1.08 * f, chest: [0.185 * f, 0.255 * f], belly: [0.18 * f, 0.21 * f], rump: [0.165 * f, 0.215 * f], neck: { len: 0.33 * f, up: 0.26, r0: 0.17 * f, r1: 0.142 * f }, head: 1, bone: 0.046 * f * (y ? 1.12 : 1), thigh: 1, arm: 1.05, foot: 'paw', stance: 0.13 * f, tail: { n: 8, len: 0.98 * f, r: 0.038 * f, dir: [0, -0.72, -0.75] } }), s = 0.21 * f * (y ? 1.22 : 1);
    catHead(b, [h[0], h[1] + 0.015, h[2] + 0.01], s, { iris: [0.66, 0.45, 0.1], nose: [0.55, 0.27, 0.23], lid: [0.03, 0.022, 0.02], ear: 1.08, jowl: 1.25 }); b.fine = [{ axis: 2, from: h[2] - s * 0.4, to: h[2] + s * 1.6, k: 0.42 }, { axis: 1, from: 0, to: 0.09 * f, k: 0.55 }];
    const or: RGB = [0.62, 0.255, 0.052], wh: RGB = [0.83, 0.78, 0.69]; b.paint = (p, n, bone) => { let k = smooth(0.2, -0.45, n[1]) * smooth(0.66 * f, 0.42 * f, p[1]); const lx = Math.abs(p[0]); if (LEG.test(bone)) k = Math.max(k, smooth(0.12 * f, 0.075 * f, lx)); if (bone === 'jaw') k = 1; if (bone === 'head') { const u = (p[1] - h[1]) / s, w = (p[2] - h[2]) / s, x = lx / s; k = Math.max(k, smooth(0.0, -0.14, u) * smooth(0.0, 0.3, w), smooth(0.4, 0.62, x) * smooth(0.2, -0.05, u), smooth(0.19, 0.12, Math.hypot(x - 0.3, (u - 0.42) * 1.5)) * (w > 0.3 ? 1 : 0)); } return mix(or, wh, k); };
    b.coat = (p, _n, bone) => { const w = (p[2] - h[2]) / s; return bone === 'head' ? lerp(1.25, 0.18, smooth(0.05, 0.75, w)) : /^ear/.test(bone) ? 0.35 : LEG.test(bone) ? 0.5 : 0.8; }; return b;
  },
};
DEFS.capybara = {
  pattern: 0, dark: [0, 0, 0], gait: { spine: 0.7, bounce: 0.8, tail: { up: 0, sway: 0, droop: 0 } },
  build(y) {
    const b = new Body(), f = y ? 0.42 : 1; b.voxel = 0.0165 * f; b.furLen = y ? 0.014 : 0.024;
    const h = quad(b, { sh: 0.56 * f, hh: 0.6 * f, len: 0.6 * f, chest: [0.165 * f, 0.18 * f], belly: [0.192 * f, 0.195 * f], rump: [0.172 * f, 0.205 * f], neck: { len: 0.19 * f, up: 0.42, r0: 0.145 * f, r1: 0.118 * f }, head: 1, bone: 0.026 * f, thigh: 0.92, arm: 0.95, foot: 'toes', stance: 0.105 * f, tail: { n: 1, len: 0.02, r: 0.012, dir: [0, -0.5, -1] }, elbow: 0.42 }), s = 0.15 * f * (y ? 1.22 : 1);
    longHead(b, [0, h[1] + 0.02 * f, h[2] + 0.02 * f], s, { skull: [0.5, 0.48, 0.6], muz: { y0: 0.02, y1: -0.1, z1: 1.0, r0: 0.46, r1: 0.37, flat: 0.88 }, jaw: 0.26, cheek: 0.24, ear: { at: [0.4, 0.6, -0.22], r: [0.12, 0.16, 0.05], rot: [-0.35, 0.9, -0.35], col: [0.16, 0.1, 0.06], round: 0.9 }, eye: { at: [0.405, 0.33, 0.28], dir: [0.88, 0.25, 0.36], r: 0.082, iris: [0.05, 0.025, 0.012], slit: 0, lid: [0.1, 0.07, 0.05], open: 0.55 }, nose: 'rodent', noseCol: [0.075, 0.055, 0.045] });
    b.fine = [{ axis: 2, from: h[2], to: h[2] + s * 1.6, k: 0.5 }, { axis: 1, from: 0, to: 0.06 * f, k: 0.5 }]; const br: RGB = [0.3, 0.175, 0.085];
    b.paint = (p, n, bone) => { const w = bone === 'head' ? smooth(h[2] + 0.7 * s, h[2] + 1.35 * s, p[2]) : 0; return mix(mix(br, [0.38, 0.25, 0.13], under(p, n, 0.4 * f, 0.2 * f)), [0.1, 0.065, 0.045], Math.max(w * 0.8, LEG.test(bone) ? 0.55 * smooth(0.16 * f, 0.04 * f, p[1]) : 0)); };
    b.coat = (_p, _n, bone) => (/^(head|jaw)/.test(bone) ? 0.35 : LEG.test(bone) ? 0.3 : 1); return b;
  },
};
DEFS.tapir = {
  pattern: 0, dark: [0.72, 0.66, 0.55], gait: { spine: 0.6, bounce: 0.8, tail: { up: 0, sway: 0.1, droop: 0 } },
  build(y) {
    const b = new Body(), f = y ? 0.48 : 1; b.voxel = 0.022 * f; b.furLen = 0.009;
    const h = quad(b, { sh: 0.95 * f, hh: 1.0 * f, len: 0.98 * f, chest: [0.215 * f, 0.255 * f], belly: [0.245 * f, 0.265 * f], rump: [0.222 * f, 0.285 * f], neck: { len: 0.36 * f, up: 0.36, r0: 0.205 * f, r1: 0.15 * f }, head: 1, bone: 0.041 * f, thigh: 0.92, arm: 0.92, foot: 'toes', stance: 0.14 * f, tail: { n: 1, len: 0.07 * f, r: 0.025 * f, dir: [0, -0.8, -0.6] }, elbow: 0.44 }), s = 0.248 * f * (y ? 1.2 : 1);
    longHead(b, [0, h[1] + 0.01, h[2] + 0.02], s, { skull: [0.4, 0.46, 0.6], muz: { y0: 0.05, y1: -0.13, z1: 0.92, r0: 0.38, r1: 0.2, flat: 0.86 }, jaw: 0.2, cheek: 0.2, ear: { at: [0.3, 0.66, -0.25], r: [0.15, 0.25, 0.06], rot: [-0.15, 0.6, -0.3], col: [0.08, 0.06, 0.05], round: 0.75, tip: [0.75, 0.72, 0.66] }, eye: { at: [0.345, 0.2, 0.33], dir: [0.88, 0.12, 0.42], r: 0.062, iris: [0.05, 0.028, 0.015], slit: 0, lid: [0.05, 0.04, 0.035] }, nose: 'trunk', noseCol: [0.1, 0.075, 0.07] });
    b.cone('neck1', [0, 0.93 * f, 0.4 * f], [0, h[1] + 0.12 * f, h[2] - 0.03 * f], 0.05 * f, 0.055 * f, { k: 0.05 * f, fur: 2.4, col: [0.035, 0.028, 0.024] });
    b.fine = [{ axis: 2, from: h[2], to: h[2] + s * 1.7, k: 0.48 }, { axis: 1, from: 0, to: 0.07 * f, k: 0.55 }]; const g: RGB = y ? [0.17, 0.095, 0.05] : [0.098, 0.073, 0.057]; b.paint = (p, n, bone) => mix(mix(g, [0.2, 0.16, 0.125], under(p, n, 0.7 * f, 0.4 * f)), [0.24, 0.2, 0.165], bone === 'jaw' || (bone === 'head' && p[1] < h[1] - 0.12 * s) ? 0.75 : 0); return b;
  },
};
DEFS.tapirYoung = { ...DEFS.tapir, pattern: 4 };
DEFS.hog = {
  pattern: 0, dark: [0.75, 0.6, 0.4], gait: { spine: 0.6, tail: { up: -0.2, sway: 0.3, droop: 0.3 } },
  build(y) {
    const b = new Body(), f = y ? 0.45 : 1; b.voxel = 0.0165 * f; b.furLen = 0.02;
    const h = quad(b, { sh: 0.68 * f, hh: 0.64 * f, len: 0.66 * f, chest: [0.142 * f, 0.195 * f], belly: [0.155 * f, 0.18 * f], rump: [0.135 * f, 0.175 * f], neck: { len: 0.2 * f, up: 0.1, r0: 0.165 * f, r1: 0.14 * f }, head: 1, bone: 0.021 * f, thigh: 0.82, arm: 0.85, foot: 'hoof', stance: 0.088 * f, tail: { n: 4, len: 0.3 * f, r: 0.009 * f, dir: [0, -1, -0.25] }, elbow: 0.43 }), s = 0.2 * f * (y ? 1.15 : 1);
    longHead(b, [0, h[1] - 0.005, h[2]], s, { skull: [0.42, 0.46, 0.6], muz: { y0: -0.03, y1: -0.3, z1: 1.1, r0: 0.35, r1: 0.15, flat: 0.95 }, jaw: 0.18, cheek: 0.25, ear: { at: [0.5, 0.55, -0.25], r: [0.16, 0.33, 0.045], rot: [-0.35, 0.8, -0.95], round: 0, col: [0.05, 0.035, 0.03], tip: [0.8, 0.76, 0.68] }, eye: { at: [0.33, 0.2, 0.3], dir: [0.86, 0.2, 0.42], r: 0.056, iris: [0.09, 0.045, 0.02], slit: 0, lid: [0.75, 0.7, 0.62] }, nose: 'disc', noseCol: [0.2, 0.12, 0.105] });
    b.both((q, S) => { const H = (x: number, yy: number, z: number): V3 => [x * s * q, h[1] + yy * s, h[2] + z * s]; b.tube('ear' + S, [H(0.66, 0.8, -0.32), H(0.8, 0.86, -0.42), H(0.93, 0.76, -0.5)], [0.035 * s, 0.03 * s, 0.004 * s], [0.82, 0.78, 0.7], M.horn, 5); if (!y) b.tube('jaw', [H(0.16, -0.42, 0.95), H(0.25, -0.33, 1.02), H(0.28, -0.2, 0.98)], [0.032 * s, 0.028 * s, 0.004 * s], [0.86, 0.82, 0.7], M.horn, 6); for (let i = 0; i < 7; i++) b.tube('head', [H(0.4, -0.18 - 0.03 * i, 0.25 + 0.05 * i), H(0.62, -0.3 - 0.04 * i, 0.12 + 0.05 * i), H(0.72, -0.5 - 0.03 * i, 0.0 + 0.05 * i)], [0.013 * s, 0.01 * s, 0.002 * s], [0.85, 0.82, 0.76], M.horn, 3); });
    b.tube('tail4', [b.at('tail4'), add3(b.at('tail4'), [0, -0.1 * f, 0]), add3(b.at('tail4'), [0, -0.19 * f, 0.0])], [0.01 * f, 0.018 * f, 0.002 * f], [0.05, 0.04, 0.035], M.horn, 5);
    b.fine = [{ axis: 2, from: h[2], to: h[2] + s * 1.6, k: 0.45 }, { axis: 1, from: 0, to: 0.06 * f, k: 0.5 }]; const red: RGB = [0.56, 0.185, 0.045]; b.paint = (p, n, bone) => { const lx = Math.abs(p[0]); if (bone === 'head' || bone === 'jaw') { const u = (p[1] - h[1]) / s, w = (p[2] - h[2]) / s, x = lx / s; const ring = smooth(0.2, 0.13, Math.abs(Math.hypot(x - 0.33, u - 0.2, w - 0.3) - 0.2) * 1.6), dark = smooth(0.32, 0.6, w); return mix(mix(red, [0.05, 0.036, 0.03], dark), [0.8, 0.76, 0.68], Math.max(ring * 0.85, bone === 'jaw' && w < 0.5 ? 0.7 : 0)); } if (/^ear/.test(bone)) return [0.05, 0.035, 0.03]; if (LEG.test(bone)) return mix(red, [0.055, 0.035, 0.028], smooth(0.32 * f, 0.18 * f, p[1])); return mix(mix(red, [0.62, 0.3, 0.1], under(p, n, 0.4 * f, 0.25 * f)), [0.85, 0.8, 0.7], smooth(0.022 * f, 0.01 * f, lx) * smooth(0.55, 0.85, n[1]) * (y ? 0 : 1)); };
    b.coat = (p, n, bone) => (/^(head|jaw|ear)/.test(bone) ? 0.35 : LEG.test(bone) ? 0.3 : Math.abs(p[0]) < 0.03 * f && n[1] > 0.6 ? 1.8 : 0.8); return b;
  },
};
DEFS.hogYoung = { ...DEFS.hog, pattern: 4 };
DEFS.deer = {
  pattern: 0, dark: [0, 0, 0], gait: { spine: 0.7, tail: { up: 0, sway: 0.15, droop: 0 } },
  build(y) {
    const b = new Body(), f = y ? 0.55 : 1; b.voxel = 0.024 * f; b.furLen = 0.022;
    const h = quad(b, { sh: 1.32 * f, hh: 1.3 * f, len: 1.12 * f, chest: [0.185 * f, 0.29 * f], belly: [0.205 * f, 0.255 * f], rump: [0.18 * f, 0.255 * f], neck: { len: 0.62 * f, up: 0.92, r0: 0.17 * f, r1: 0.105 * f }, head: 1, bone: 0.03 * f, thigh: 0.72, arm: 0.72, foot: 'hoof', stance: 0.115 * f, tail: { n: 3, len: 0.26 * f, r: 0.032 * f, dir: [0, -1, -0.35] }, elbow: 0.52, k: 0.05 }), s = 0.225 * f * (y ? 1.12 : 1);
    longHead(b, [0, h[1] + 0.02 * f, h[2] + 0.03 * f], s, { skull: [0.33, 0.36, 0.5], muz: { y0: -0.02, y1: -0.34, z1: 1.18, r0: 0.3, r1: 0.155, flat: 0.88 }, jaw: 0.17, cheek: 0.17, ear: { at: [0.52, 0.42, -0.28], r: [0.19, 0.36, 0.06], rot: [-0.25, 0.7, -0.95], col: [0.17, 0.11, 0.065], inn: [0.42, 0.34, 0.26], round: 0.35 }, eye: { at: [0.305, 0.12, 0.28], dir: [0.88, 0.1, 0.4], r: 0.082, iris: [0.045, 0.024, 0.012], slit: 0, lid: [0.05, 0.035, 0.03] }, nose: 'deer', noseCol: [0.03, 0.024, 0.024] });
    if (!y) b.both((q) => { const A = (x: number, u: number, z: number): V3 => [x * q * f, h[1] + u * f, h[2] + z * f], c = (t: number): RGB => mix([0.2, 0.13, 0.08], [0.5, 0.42, 0.3], t); b.tube('head', [A(0.05, 0.07, -0.02), A(0.09, 0.17, -0.07), A(0.2, 0.32, -0.19), A(0.29, 0.5, -0.2), A(0.29, 0.68, -0.1), A(0.24, 0.82, 0.02)], [0.027, 0.025, 0.022, 0.02, 0.016, 0.004], c, M.horn, 8); b.tube('head', [A(0.085, 0.15, -0.06), A(0.12, 0.2, 0.06), A(0.13, 0.33, 0.15), A(0.12, 0.44, 0.16)], [0.021, 0.018, 0.013, 0.003], c, M.horn, 7); b.tube('head', [A(0.29, 0.52, -0.19), A(0.33, 0.62, -0.28), A(0.32, 0.75, -0.33)], [0.017, 0.014, 0.003], c, M.horn, 7); });
    b.fine = [{ axis: 2, from: h[2], to: h[2] + s * 1.5, k: 0.42 }, { axis: 1, from: 0, to: 0.08 * f, k: 0.55 }, { axis: 1, from: h[1] - 0.12 * f, to: h[1] + 0.14 * f, k: 0.6 }]; const br: RGB = [0.2, 0.125, 0.07]; b.paint = (p, n, bone) => mix(mix(br, [0.13, 0.08, 0.05], smooth(0.4, 0.95, n[1])), [0.42, 0.33, 0.22], Math.max(under(p, n, 0.85 * f, 0.5 * f) * 0.8, bone === 'jaw' ? 0.7 : 0, LEG.test(bone) ? 0.3 : 0)); b.coat = (p, _n, bone) => (/^neck/.test(bone) ? 1.7 : /^tail/.test(bone) ? 2.6 : /^(head|jaw|ear)/.test(bone) || LEG.test(bone) ? 0.3 : 0.8 + 0 * p[0]); return b;
  },
};
DEFS.bear = {
  pattern: 0, dark: [0, 0, 0], gait: { spine: 0.7, stride: 0.95, kneeOut: 0.18, tail: { up: 0, sway: 0, droop: 0 } },
  build(y) {
    const b = new Body(), f = y ? 0.45 : 1; b.voxel = 0.0175 * f; b.furLen = 0.013;
    const h = quad(b, { sh: 0.7 * f, hh: 0.7 * f, len: 0.64 * f, chest: [0.178 * f, 0.2 * f], belly: [0.182 * f, 0.19 * f], rump: [0.168 * f, 0.195 * f], neck: { len: 0.21 * f, up: 0.22, r0: 0.158 * f, r1: 0.138 * f }, head: 1, bone: 0.043 * f, thigh: 1.12, arm: 1.2, foot: 'bear', stance: 0.13 * f, tail: { n: 1, len: 0.03, r: 0.022, dir: [0, -0.6, -1] }, elbow: 0.42 }), s = 0.14 * f * (y ? 1.25 : 1);
    longHead(b, [0, h[1] + 0.02 * f, h[2] + 0.02 * f], s, { skull: [0.6, 0.52, 0.6], muz: { y0: -0.06, y1: -0.17, z1: 1.18, r0: 0.34, r1: 0.2, flat: 1.05 }, jaw: 0.2, cheek: 0.22, ear: { at: [0.66, 0.55, -0.15], r: [0.19, 0.18, 0.065], rot: [-0.1, 0.5, -0.6], col: [0.02, 0.016, 0.015], inn: [0.05, 0.04, 0.035], round: 1 }, eye: { at: [0.34, 0.16, 0.6], dir: [0.5, 0.12, 0.86], r: 0.066, iris: [0.1, 0.05, 0.02], slit: 0, lid: [0.06, 0.04, 0.03] }, nose: 'bear', noseCol: [0.03, 0.024, 0.024] });
    b.fine = [{ axis: 2, from: h[2], to: h[2] + s * 1.5, k: 0.48 }, { axis: 1, from: 0, to: 0.06 * f, k: 0.55 }]; const blk: RGB = [0.017, 0.014, 0.013], cr: RGB = [0.62, 0.33, 0.1]; b.paint = (p, n, bone) => { const lx = Math.abs(p[0]) / f; if (bone === 'head' || bone === 'jaw') { const w = (p[2] - h[2]) / s, u = (p[1] - h[1]) / s; return mix(blk, [0.5, 0.33, 0.18], smooth(0.62, 0.85, w + (u < -0.05 ? 0.08 : -0.02)) * 0.85); } const zf = b.at('chest')[2], yb = p[1] / f - 0.36, u = Math.abs(yb - 0.09 - lx * lx * 9) < 0.028 && lx < 0.15 && n[2] > 0.45 && p[2] > zf + 0.1 * f && /^(chest|neck1|scap|hum)/.test(bone); return u ? cr : blk; }; b.coat = (_p, _n, bone) => (/^(head|jaw)/.test(bone) ? 0.6 : 0.9); return b;
  },
};
const add3 = (a: V3, c: V3): V3 => [a[0] + c[0], a[1] + c[1], a[2] + c[2]];
void sat; export type { V3 };
