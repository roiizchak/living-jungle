import { Body, M, type RGB, type V3 } from './sdf';
import { beast, headSpace, hoof, sight } from './beast';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const LEGS = /^(rad|car|toe|tib|tar|pto)/, HEAD = /^(head|jaw|eye|lid|ear)/;
export const HOOFED: Record<string, Def> = {};

/** Red river hog: deep barrel on short dark legs, arched back with a white crest, long wedge head, leaf ears with tassels. */
function hog(y: boolean): Body {
  const b = new Body(), f = y ? 0.45 : 1, S = 0.68 * f, leg = y ? 1.12 : 1; b.voxel = 0.0125 * f; b.furLen = 0.026;
  beast(b, { sh: S, zf: 0.37, zr: -0.4, hh: 0.96, caps: [0.06, 0.05],
    trunk: [['hips', -0.66, 0.8, 0.5, 0.1], ['hips', -0.55, 0.92, 0.37, 0.185], ['spine', -0.34, 1.0, 0.36, 0.205], ['spine', -0.05, 1.02, 0.31, 0.225], ['chest', 0.2, 1.0, 0.3, 0.21], ['chest', 0.42, 0.95, 0.33, 0.185], ['neck1', 0.58, 0.91, 0.38, 0.18], ['neck2', 0.7, 0.87, 0.43, 0.165], ['head', 0.8, 0.82, 0.47, 0.15]], neck: [0.72, 0.48], head: [0.68, 0.74],
    fore: [0.215, 0.145, 0.092 * leg, 0.064 * leg, 0.05 * leg, 0.052 * leg], hind: [0.225, 0.12, 0.085 * leg, 0.052 * leg, 0.05 * leg], stance: 0.135, hstance: 0.13, fy: [0.4, 0.185, 0.055], hy: [0.42, 0.25, 0.055], fz: [0.07, -0.05, 0.0, 0.015], hz: [0.12, -0.09, -0.05],
    tail: { n: 6, y: 0.84, z: -0.67, len: 0.52, r0: 0.02, r1: 0.011, dir: [0, -1, -0.16] } });
  const dk: RGB = [0.022, 0.017, 0.015], wh: RGB = [0.44, 0.41, 0.36], red: RGB = [0.27, 0.088, 0.02], hot: RGB = [0.34, 0.135, 0.035], gry: RGB = [0.1, 0.078, 0.065];
  for (const N of ['R', 'L']) { hoof(b, 'toe' + N, 0.062 * S * leg, [0.03, 0.025, 0.022], 1); hoof(b, 'pto' + N, 0.058 * S * leg, [0.03, 0.025, 0.022], 1); }
  const L = 0.385 * f * (y ? 1.12 : 1), h = headSpace([0, b.at('head')[1] + 0.01 * S, b.at('head')[2]], L, 0.42), { H, R, T, D, sec } = h, k = 0.05 * L;
  b.loft(-0.42, [sec(-0.05, 0.24, -0.26, 0.19), sec(0.12, 0.275, -0.27, 0.205), sec(0.28, 0.255, -0.26, 0.2), sec(0.42, 0.215, -0.24, 0.175), sec(0.56, 0.165, -0.205, 0.142), sec(0.7, 0.125, -0.175, 0.122, 2.6), sec(0.84, 0.095, -0.145, 0.11, 2.7), sec(0.95, 0.085, -0.115, 0.104, 2.4)], 0.08 * L, 0.02 * L, { k: k * 1.6 });
  b.j('jaw', 'head', H(0, -0.13, 0.15)); b.j('mouth', 'head', H(0, -0.13, 0.95));
  b.loft(-0.42, [sec(0.1, -0.08, -0.29, 0.13, 2.2, 'jaw'), sec(0.35, -0.09, -0.27, 0.12, 2.2, 'jaw'), sec(0.6, -0.08, -0.25, 0.095, 2.2, 'jaw'), sec(0.8, -0.075, -0.2, 0.075, 2.2, 'jaw')], 0.08 * L, 0.03 * L, { k: 0.012 * L });
  // snout disc with its rim and two nostrils
  b.ell('head', H(0, -0.012, 0.975), R(0.112, 0.1, 0.022), T(0.12), { k: 0.012 * L, mat: M.wet, col: [0.075, 0.05, 0.045], fur: 0 });
  const r = rng(5), hair = (bone: string, p: V3, d: V3, l: number, c: RGB, w = 0.0011, lift = 0.3) => b.strand(bone, p, d, l * (0.7 + 0.6 * r()), w * (0.6 + 0.4 * f), c, lift, (r() - 0.5) * 0.9);
  b.both((q, N) => {
    b.ell('head', H(0.044 * q, -0.008, 0.995), R(0.022, 0.03, 0.03), T(0, 0, q * 0.3), { cut: true, k: 0.006 * L, col: [0.01, 0.007, 0.007] });
    b.ell('head', H(0.145 * q, 0.175, 0.35), R(0.045, 0.028, 0.08), T(0.2, q * -0.2, 0), { k }); b.ell('head', H(0.14 * q, -0.06, 0.2), R(0.085, 0.14, 0.15), T(), { k: k * 1.4 }); b.ell('head', H(0.1 * q, 0.095, 0.6), R(0.03, 0.028, 0.06), T(0.2, q * -0.25, 0), { k: k * 0.7 });
    b.ell('head', H(0.12 * q, -0.115, 0.72), R(0.06, 0.007, 0.2), T(0.02, q * -0.12, 0), { cut: true, k: 0.008 * L, col: [0.02, 0.012, 0.012] });
    // tusks peep out at the lip
    if (!y) b.tube('jaw', [H(0.06 * q, -0.12, 0.72), H(0.098 * q, -0.1, 0.735), H(0.112 * q, -0.045, 0.72)], [0.014 * L, 0.011 * L, 0.002 * L], [0.6, 0.53, 0.38], M.horn, 8);
    // leaf ears: up and out, tips hang over with long white tassels
    const e0 = H(0.155 * q, 0.2, 0.1), ax = norm3([0.8 * q, 0.35, -0.5]), len = 0.56 * L; b.j('ear' + N, 'head', e0); b.ell('ear' + N, H(0.165 * q, 0.205, 0.1), R(0.05, 0.045, 0.05), T(), { k: k * 1.2 });
    b.ear('ear' + N, e0, ax, [0.25 * q, 0.1, 0.95], len, 0.1 * L, dk, mix(dk, [0.1, 0.06, 0.05], 0.6), 0.0, 1.0, undefined, { fur: 0.007 * f, bend: 0.5 });
    const tip: V3 = [e0[0] + ax[0] * len * 0.97, e0[1] + ax[1] * len * 0.97 - len * 0.12, e0[2] + ax[2] * len * 0.97 - len * 0.2]; for (let i = 0; i < 190; i++) hair('ear' + N, [tip[0] + (r() - 0.5) * 0.02 * f, tip[1] + (r() - 0.5) * 0.012 * f, tip[2] + (r() - 0.5) * 0.012 * f], [0.5 * q + (r() - 0.5) * 0.4, -0.75 + r() * 0.3, -0.35], 0.36 * L, wh, 0.0007);
    for (let i = 0; i < 90; i++) { const t = 0.15 + 0.8 * r(); hair('ear' + N, [e0[0] + ax[0] * len * t, e0[1] + ax[1] * len * t + 0.095 * L * Math.sin(Math.PI * Math.pow(t, 0.7)), e0[2] + ax[2] * len * t - t * t * len * 0.25], [ax[0], ax[1] + 0.7, ax[2]], 0.07 * L, wh, 0.0009); }
    // white beard on the cheeks, brow line over the eye
    for (let i = 0; i < 900; i++) { const u = r(), v = r(), p = H((0.185 - 0.03 * v) * q, -0.02 - 0.18 * v - 0.05 * u, 0.12 + 0.2 * u); hair('head', p, D((0.85 + 0.3 * r()) * q, -0.55 + 0.5 * r(), -0.65), (0.2 + 0.24 * u) * L, mix(wh, red, r() < 0.3 ? 0.55 : 0), 0.0007, 0.3); }
    for (let i = 0; i < 260; i++) { const u = r(); hair('head', H((0.105 + 0.075 * Math.sin(u * 3)) * q, 0.225 - 0.12 * u * u, 0.24 + 0.27 * u), D(0.6 * q, 0.55, -0.6), 0.08 * L, wh, 0.0007, 0.35); }
    for (let i = 0; i < 160; i++) { const u = r(); hair('head', H((0.165 - 0.03 * u) * q, 0.06 - 0.02 * r(), 0.32 + 0.16 * u), D(0.6 * q, -0.5, -0.5), 0.07 * L, wh, 0.0007, 0.3); }
  });
  sight(b, H(0.16, 0.125, 0.4), D(0.86, 0.16, 0.48), 0.036 * L * (y ? 1.2 : 1), { deep: 0.45, iris: [0.05, 0.025, 0.012], lid: dk, open: [0.5, 0.45], irisR: 0.86, tilt: 0.25 });
  if (!y) { // the white crest from the neck to the tail
    for (let i = 0; i < 5200; i++) { const u = r(), z = lerp(0.6, -0.62, u) * S, x = (r() - 0.5) * 0.034 * S, p = b.hit([x, 1.3 * S, z], [0, -1, 0]); const bone = z > 0.5 * S ? 'neck1' : z > 0.15 * S ? 'chest' : z > -0.36 * S ? 'spine' : 'hips'; hair(bone, p, [(r() - 0.5) * 0.7, 0.15 + 0.35 * r(), -1], (0.05 + 0.03 * Math.sin(u * 3.1)), wh, 0.0008, 0.24); }
  }
  { const t = b.at('tail6'); for (let i = 0; i < 160; i++) hair('tail6', [t[0], t[1] - 0.03 * S * r(), t[2]], [(r() - 0.5) * 0.6, -1, (r() - 0.5) * 0.6], 0.16 * S, dk, 0.0012, 0.1); }
  b.fine = [{ axis: 2, from: b.at('head')[2] + 0.1 * L, to: 9, k: 0.28 }, { axis: 1, from: 0, to: 0.09 * S, k: 0.42 }];
  b.paint = (p, n, bone) => {
    if (HEAD.test(bone)) { const [x, u, z] = h.rel(p); const mask = Math.max(smooth(0.3, 0.44, z), smooth(0.13, 0.05, x - 0.06) * smooth(0.02, 0.16, u) * smooth(0.04, 0.16, z)); let c = mix(red, mix(dk, gry, smooth(0.55, 0.8, z) * 0.75), mask); const eD = Math.min(9, ...b.eyes.map((e) => Math.hypot(p[0] - e.pos[0], p[1] - e.pos[1], p[2] - e.pos[2]) / e.r)); c = mix(c, dk, smooth(2.2, 1.3, eD)); return mix(c, wh, 0.6 * smooth(0.02, 0.008, Math.abs(x - 0.03)) * smooth(0.5, 0.6, z) * smooth(0.0, 0.05, u) * 0.4); }
    const u = p[1] / S, x = Math.abs(p[0]) / S; if (/^tail/.test(bone)) return mix(gry, dk, 0.5); if (LEGS.test(bone)) return mix(red, dk, smooth(0.44, 0.27, u)); if (/^(hum|fem)/.test(bone)) return mix(red, dk, 0.4 * smooth(0.46, 0.32, u));
    return mix(mix(red, hot, smooth(0.85, 0.45, u) * 0.8), wh, y ? 0 : smooth(0.032, 0.016, x) * smooth(0.6, 0.9, n[1]));
  };
  b.mark = (p, _n, bone) => { const br = /^(spine|chest|hips)/.test(bone) ? 1 : 0; if (!y) return [0, 0, br, 0.6]; const u = p[1] / S; return [1, HEAD.test(bone) || LEGS.test(bone) ? 0 : smooth(0.42, 0.55, u) * 0.85, br, 0.6]; };
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) { const [, , z] = h.rel(p); return lerp(0.75, 0.16, smooth(0.15, 0.5, z)) * (/^ear/.test(bone) ? 1 : 1); } const u = p[1] / S; if (/^tail/.test(bone)) return 0.12; if (LEGS.test(bone)) return lerp(0.25, 1, smooth(0.25, 0.42, u)); return 0.95 + 1.5 * smooth(0.55, 0.36, u) * smooth(0.5, -0.3, n[1]) + 0.5 * smooth(0.55, 0.75, p[2] / S); };
  b.comb = (p, n, bone) => { if (HEAD.test(bone) || LEGS.test(bone) || /^tail/.test(bone)) return null; void p; const g: V3 = [0, -0.45 - 0.5 * smooth(0.2, -0.5, n[1]), -1]; const d = g[0] * n[0] + g[1] * n[1] + g[2] * n[2]; return norm3([g[0] - n[0] * d, g[1] - n[1] * d, g[2] - n[2] * d]); };
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 1.6 : 1); b.hair = { n: 110000, w: 0.0011 * (0.55 + 0.45 * f), lift: 0.17, curl: 0.35 }; void sat; return b;
}
const norm3 = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
HOOFED.hog = { pattern: 0, dark: [0.75, 0.6, 0.4], gait: { spine: 0.6, tail: { up: -0.2, sway: 0.3, droop: 0.3 } }, build: hog };
HOOFED.hogYoung = { ...HOOFED.hog, pattern: 4, dark: [0.5, 0.36, 0.2] };
