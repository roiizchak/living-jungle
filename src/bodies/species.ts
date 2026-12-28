import { Body, M, type RGB, type V3 } from './sdf';
import { SPECIAL } from './special';
import { CATS } from './cats';
import { COLD } from './cold';
import { HOOFED } from './hoofed';
import { longHead, quad } from './quads';
import { lerp, sat, smooth } from '../sim/rng';
import type { GaitCfg } from '../anim/rig';

export interface Def { build(young: boolean): Body; gait: GaitCfg; /** Coat pattern drawn by the shader. */ pattern: number; /** Pattern colour. */ dark: RGB; rough?: number }
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const DEFS: Record<string, Def> = {};
Object.assign(DEFS, SPECIAL, CATS, HOOFED, COLD);


/** Belly and inner legs lighter than the back. */
const under = (p: V3, n: V3, hi: number, lo: number) => smooth(0.05, -0.65, n[1]) * smooth(hi, lo, p[1]);
const LEG = /^(rad|car|toe|tib|tar|pto)/;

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
