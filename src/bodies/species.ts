import { Body, M, type RGB, type V3 } from './sdf';
import { catHead, quad } from './quads';
import { lerp, sat, smooth } from '../sim/rng';
import type { GaitCfg } from '../anim/rig';

export interface Def { build(young: boolean): Body; gait: GaitCfg; /** Coat pattern drawn by the shader. */ pattern: number; /** Pattern colour. */ dark: RGB; rough?: number }
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const DEFS: Record<string, Def> = {};

DEFS.jaguar = {
  pattern: 1, dark: [0.022, 0.017, 0.012], gait: { spine: 1, tail: { up: 0.55, sway: 0.14, droop: 0.1 } },
  build(y) {
    const b = new Body(), f = y ? 0.5 : 1; b.voxel = 0.0165 * f; b.furLen = 0.013;
    const h = quad(b, { sh: 0.7 * f, hh: 0.69 * f, len: 0.74 * f, chest: [0.158 * f, 0.2 * f], belly: [0.15 * f, 0.165 * f], rump: [0.135 * f, 0.165 * f], neck: { len: 0.25 * f, up: 0.2, r0: 0.128 * f, r1: 0.105 * f }, head: 1, bone: 0.037 * f * (y ? 1.12 : 1), thigh: 1.05, arm: 1.12, foot: 'paw', stance: 0.105 * f, tail: { n: 7, len: 0.58 * f, r: 0.031 * f, dir: [0, -0.75, -0.75] } });
    const s = 0.142 * f * (y ? 1.28 : 1); catHead(b, [h[0], h[1] + 0.012, h[2] + 0.01], s, { iris: [0.62, 0.42, 0.08], nose: [0.36, 0.17, 0.15], lid: [0.05, 0.035, 0.03], ear: y ? 1.25 : 0.95, jowl: 1.1 });
    b.fine = [{ axis: 2, from: h[2] - s * 0.4, to: h[2] + s * 1.6, k: 0.42 }, { axis: 1, from: 0, to: 0.07 * f, k: 0.55 }];
    const tan: RGB = [0.52, 0.29, 0.095], pale: RGB = [0.72, 0.62, 0.47];
    b.paint = (p, n, bone) => { let k = smooth(0.05, -0.65, n[1]) * smooth(0.62 * f, 0.36 * f, p[1]); const lx = Math.abs(p[0]); if (/^(rad|car|toe|tib|tar|pto|hum|fem)/.test(bone)) k = Math.max(k * 0.8, smooth(0.085 * f, 0.045 * f, lx) * 0.8); if (bone === 'jaw') k = 0.95; if (bone === 'head') k = Math.max(k, smooth(h[1] - 0.0 * s, h[1] - 0.16 * s, p[1]) * 0.95, 0.75 * smooth(0.1 * s, 0.0, Math.hypot(lx - 0.31 * s, (p[1] - h[1] - 0.44 * s) * 1.4, 0) - 0.05 * s) * (p[2] > h[2] + 0.5 * s ? 1 : 0)); return mix(mix(tan, [0.43, 0.215, 0.065], smooth(0.4, 0.95, n[1])), pale, k); };
    b.coat = (p, n, bone) => (/^(head|ear)/.test(bone) ? lerp(0.75, 0.22, smooth(h[2] + 0.2 * s, h[2] + 0.9 * s, p[2])) : /^(car|toe|tar|pto)/.test(bone) ? 0.55 : 0.8 + 0.7 * smooth(0, -0.8, n[1]));
    return b;
  },
};
void [M, sat]; export type { V3 };
