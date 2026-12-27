import { Body, M, add, type RGB, type V3 } from './sdf';
import { beast, headSpace, paw, sight } from './beast';
import { lerp, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
interface Cat { sh: number; /** Head length nose to neck. */ L: number; coat: RGB; flank: RGB; white: RGB; ink: RGB; pattern: number; nose: RGB; iris: RGB; irisR?: number; earR: number; muz: number; heavy: number; tail: number; tailR: number; hair: number; ruff: number; strands: number; tiger?: boolean; tailTip: number }
const LEGS = /^(rad|car|toe|tib|tar|pto)/;

function cat(c: Cat, y: boolean): Body {
  const b = new Body(), f = y ? 0.5 : 1, S = c.sh * f, hv = c.heavy * (y ? 0.94 : 1), leg = y ? 1.18 : 1, L = c.L * f * (y ? 1.28 : 1); b.voxel = 0.0135 * f * (c.sh / 0.7); b.furLen = c.hair;
  beast(b, {
    sh: S, zf: 0.37, zr: -0.4, hh: 0.98, tilt: 0, caps: [0.05, 0.05],
    trunk: [['hips', -0.62, 0.86, 0.62, 0.075], ['hips', -0.52, 0.95, 0.5, 0.155], ['spine', -0.3, 0.985, 0.455, 0.18 * hv], ['spine', -0.02, 0.955, 0.425, 0.195 * hv], ['chest', 0.24, 0.965, 0.385, 0.2 * hv], ['chest', 0.44, 1.0, 0.39, 0.185 * hv], ['neck1', 0.6, 0.98, 0.47, 0.175 * hv], ['neck2', 0.74, 0.965, 0.55, 0.165 * hv], ['head', 0.86, 0.95, 0.62, 0.15 * hv]],
    neck: [0.8, 0.54], head: [0.82, 0.84],
    fore: [0.17 * hv, 0.125 * hv, 0.088 * leg, 0.07 * leg, 0.058 * leg, 0.06 * leg], hind: [0.195 * hv, 0.1 * leg, 0.082 * leg, 0.047 * leg, 0.052 * leg], stance: 0.155, hstance: 0.15,
    fy: [0.45, 0.165, 0.055], hy: [0.475, 0.27, 0.055], fz: [0.09, -0.06, 0.0, 0.05], hz: [0.13, -0.12, -0.045],
    tail: { n: 7, y: 0.8, z: -0.6, len: c.tail, r0: c.tailR * 1.15, r1: c.tailR * 0.85, dir: [0, -0.72, -0.72] },
  });
  for (const N of ['R', 'L']) { paw(b, 'toe' + N, 0.083 * S * hv * leg); paw(b, 'pto' + N, 0.074 * S * hv * leg); }
  // ---- head: outline from side and top photos, in head lengths; origin at the skull base, nose at z = 1 ----
  const o = add(b.at('head'), [0, 0, -0.03 * S]), hs = headSpace(o, L, 0.24), { H, R, T, D, sec } = hs, k = 0.07 * L, mz = c.muz;
  b.loft(-0.24, [sec(-0.12, 0.27, -0.24, 0.25), sec(0.08, 0.38, -0.3, 0.345), sec(0.24, 0.415, -0.3, 0.375), sec(0.38, 0.4, -0.27, 0.365), sec(0.5, 0.345, -0.25, 0.305), sec(0.61, 0.265, -0.225, 0.23 * mz, 2.4), sec(0.74, 0.205, -0.205, 0.195 * mz, 2.6), sec(0.86, 0.16, -0.18, 0.165 * mz, 2.6)], 0.1 * L, 0.05 * L, { k: k * 1.5 });
  b.j('jaw', 'head', H(0, -0.12, 0.2)); b.j('mouth', 'head', H(0, -0.2, 0.92));
  b.loft(-0.24, [sec(0.1, -0.06, -0.41, 0.25, 2.2, 'jaw'), sec(0.33, -0.08, -0.42, 0.25, 2.2, 'jaw'), sec(0.56, -0.1, -0.385, 0.185 * mz, 2.2, 'jaw'), sec(0.74, -0.1, -0.365, 0.145 * mz, 2.4, 'jaw'), sec(0.83, -0.1, -0.33, 0.11 * mz, 2.3, 'jaw')], 0.1 * L, 0.05 * L, { k: 0.018 * L });
  b.both((q, N) => {
    // whisker pads, cheek bone, jaw muscle, brow
    b.ell('head', H(0.09 * mz * q, -0.105, 0.8), R(0.105 * mz, 0.105, 0.125), T(0.1, q * 0.12, 0), { k: k * 0.7 }); b.ell('head', H(0.26 * q, 0.02, 0.4), R(0.085, 0.07, 0.2), T(0.1, q * -0.42, 0), { k }); b.ell('head', H(0.22 * q, -0.14, 0.2), R(0.16, 0.22, 0.22), T(0, 0, 0), { k }); b.ell('head', H(0.14 * q, 0.3, 0.47), R(0.085, 0.035, 0.13), T(0.55, q * 0.25, q * -0.25), { k: k * 0.9 });
    const er = c.earR; b.j('ear' + N, 'head', H(0.225 * q, 0.315, 0.13)); b.ell('ear' + N, H(0.215 * q, 0.31, 0.13), R(0.1, 0.07, 0.07), [0, 0, q * -0.5], { k: k * 1.2 }); b.ear('ear' + N, H(0.215 * q, 0.3, 0.13), [0.42 * q, 0.9, -0.1], [0.42 * q, 0.0, 0.9], 0.27 * er * L, 0.145 * er * L, c.ink, mix(c.coat, [0.12, 0.07, 0.055], 0.7), 0.85, 0.62, undefined, { fur: c.hair * 0.5, bend: 0.1, spot: c.white });
    for (let i = 0; i < 90; i++) { const u = ((i * 0.618) % 1) * 2 - 1, v = ((i * 0.38) % 1); b.strand('ear' + N, H((0.215 + 0.09 * u * er) * q, 0.31 + 0.1 * v * er, 0.16), [(0.42 - 0.5 * u) * q, 0.9, 0.4], (0.1 + 0.06 * v) * er * L, 0.0006 * f, mix(c.white, c.coat, 0.45), 0.3, 0.2 * u); }
    // whiskers in four rows
    for (let i = 0; i < 22; i++) { const row = i % 4, u = Math.floor(i / 4) / 5, p = H((0.15 + 0.05 * (1 - u)) * mz * q, -0.06 - row * 0.032, 0.86 - u * 0.17); b.strand('head', p, [0.95 * q, -0.18 - row * 0.12, -0.05 - u * 0.5], (0.42 + 0.35 * u) * L * (0.75 + 0.35 * ((i * 7) % 5) / 5), 0.0005 * (0.6 + 0.4 * f), [0.8, 0.78, 0.74], 0.15, 0.12); }
    for (let i = 0; i < 2; i++) b.strand('head', H(0.15 * q, 0.31, 0.52), [0.7 * q + 0.25 * i * q, 0.7, 0.4], 0.18 * L, 0.0005, [0.7, 0.78, 0.72], 0.3, 0.2);
    // canines, hidden while the mouth is shut
    b.tube('head', [H(0.055 * mz * q, -0.1, 0.8), H(0.056 * mz * q, -0.17, 0.805), H(0.053 * mz * q, -0.225, 0.79)], [0.022 * L, 0.017 * L, 0.003 * L], [0.78, 0.72, 0.58], M.horn, 8); b.tube('jaw', [H(0.042 * mz * q, -0.2, 0.78), H(0.043 * mz * q, -0.15, 0.785), H(0.044 * mz * q, -0.11, 0.78)], [0.018 * L, 0.014 * L, 0.003 * L], [0.78, 0.72, 0.58], M.horn, 8);
    // nostrils: commas that open to the side
    b.ell('head', H(0.054 * q, 0.04, 0.93), R(0.026, 0.019, 0.035), T(0, q * 0.6, q * 0.5), { cut: true, k: 0.01 * L, col: [0.015, 0.01, 0.01] });
  });
  // nose leather: a wide rounded T, and the groove down to the lip
  b.ell('head', H(0, 0.085, 0.89), R(0.092, 0.03, 0.036), T(0.6, 0, 0), { k: 0.012 * L, mat: M.wet, col: c.nose, fur: 0 }); b.ell('head', H(0, 0.022, 0.905), R(0.054, 0.05, 0.03), T(0.1, 0, 0), { k: 0.012 * L, mat: M.wet, col: c.nose, fur: 0 }); b.cone('head', H(0, -0.03, 0.94), H(0, -0.2, 0.92), 0.006 * L, 0.008 * L, { cut: true, k: 0.014 * L, col: [0.05, 0.03, 0.028] });
  // lip line: rises a little towards the corner of the mouth
  b.ell('head', H(0, -0.215, 0.73), R(0.24, 0.006, 0.26), T(-0.06, 0, 0), { cut: true, k: 0.012 * L, col: [0.03, 0.018, 0.018] });
  sight(b, H(0.165, 0.2, 0.54), D(0.36, 0.06, 0.93), 0.06 * L * (y ? 1.12 : 1), { iris: c.iris, lid: c.ink, open: [0.46, 0.54], irisR: c.irisR ?? 0.74, tilt: 0.3, rim: [0.012, 0.009, 0.009], wide: 1.12 });
  b.fine = [{ axis: 2, from: o[2] + 0.3 * L, to: o[2] + 1.1 * L, k: 0.25 }, { axis: 1, from: 0, to: 0.1 * S, k: 0.5 }, { axis: 1, from: o[1] - 0.35 * L, to: o[1] + 0.42 * L, k: 0.5 }];

  const rel = hs.rel, q = (p: V3): V3 => [Math.abs(p[0]) / S, p[1] / S, p[2] / S], isHead = (bone: string) => /^(head|jaw|eye|lid|ear)/.test(bone);
  b.paint = (p, n, bone) => {
    if (isHead(bone)) {
      const [x, u, z] = rel(p); let w = bone === 'jaw' ? smooth(-0.2, -0.26, u) : 0; const pad = smooth(0.02, -0.07, u) * smooth(0.6, 0.75, z), cheek = smooth(-0.02, -0.16, u) * smooth(0.05, 0.3, z);
      w = Math.max(w, pad * 0.9, cheek * 0.9, 0.5 * smooth(0.08, 0.02, Math.hypot(x - 0.15, (u - 0.29) * 1.2, (z - 0.55) * 0.6)), 0.75 * smooth(0.06, 0.03, Math.hypot(x - 0.13, (u - 0.115) * 1.4, (z - 0.66) * 0.7))); let col = mix(c.coat, c.white, w); const eD = Math.min(9, ...b.eyes.map((e) => Math.hypot(p[0] - e.pos[0], (p[1] - e.pos[1]) * 1.15, p[2] - e.pos[2]) / e.r)); col = mix(col, c.white, 0.55 * smooth(2.3, 1.8, eD) * smooth(1.35, 1.5, eD)); col = mix(col, c.ink, smooth(1.34, 1.16, eD));
      if (z > 0.62 && u > 0.0) col = mix(col, mix(c.coat, [0.36, 0.2, 0.1], 0.35), 0.5 * smooth(0.09, 0.05, x));
      // dark lip edge, tear line and spots in rows on the whisker pad
      const lip = smooth(0.016, 0.006, Math.abs(u + 0.215 - (z - 0.73) * 0.06)) * smooth(0.45, 0.6, z) * (bone === 'jaw' || u < -0.19 ? 1 : 0.6), tear = smooth(0.02, 0.008, Math.abs(x - 0.105 + (0.17 - u) * 0.1)) * smooth(0.02, 0.1, u) * smooth(0.19, 0.15, u) * (z > 0.58 ? 1 : 0), dot = smooth(0.35, 0.2, Math.abs(((u + 0.05) / 0.032) % 1 + 0.5)) * 0.35 * pad * smooth(0.06, 0.1, x);
      return mix(mix(col, c.ink, Math.max(lip * 0.85, tear * 0.8)), c.ink, c.tiger ? 0 : dot * 0);
    }
    const [x, u, z] = q(p), belly = smooth(0.1, -0.55, n[1]) * smooth(0.75, 0.52, u), inner = LEGS.test(bone) || /^(hum|fem)/.test(bone) ? smooth(0.15, -0.75, Math.sign(p[0]) * n[0]) * 0.85 : 0, chest = /^(chest|neck)/.test(bone) ? smooth(0.5, 0.95, n[2] - n[1] * 0.5) * smooth(0.9, 0.7, u) : 0, low = smooth(0.95, 0.55, u) * 0.5; void x; void z;
    let col = mix(mix(c.coat, c.flank, low), c.white, sat(Math.max(belly, inner, chest))); if (/^tail/.test(bone)) { col = mix(col, c.white, 0.35 * smooth(0, -0.7, n[1])); const i = +bone.slice(4), v = Math.hypot(p[1] / S - 0.8, z + 0.6) / c.tail; if (!c.tiger && i > 3) col = mix(col, c.ink, Math.max(smooth(0.93, 0.96, v), smooth(0.35, 0.6, Math.sin(v * 58)) * 0.9)); else if (c.tiger) col = mix(col, c.ink, smooth(0.95, 0.98, v)); } return col;
  };
  b.mark = (p, n, bone) => {
    const br = /^(spine|chest|hips)/.test(bone) ? 1 : /^(neck)/.test(bone) ? 0.5 : 0; if (isHead(bone)) { const [x, u, z] = rel(p); if (c.tiger) return [-1, tigerFace(x, u, z), 0, 0.5]; const bare = smooth(0.62, 0.72, z) * smooth(0.13, 0.09, x) + smooth(0.8, 0.9, z); return [-1, sat(1 - bare) * (/^(eye|lid)/.test(bone) ? 0 : 1), 0, 0.5]; }
    const [, u, z] = q(p); let kind = /^(spine|hips|chest)/.test(bone) ? 1 : /^(scap|fem)/.test(bone) ? smooth(0.4, 0.5, u) : /^neck/.test(bone) ? (c.tiger ? 1 : 0.45) : 0; if (!c.tiger) kind = Math.min(kind, smooth(0.42, 0.52, u)); void z; void n; return [kind, /^(toe|pto)/.test(bone) ? (c.tiger ? 0.1 : 0.7) : 1, br, 1];
  };
  b.coat = (p, n, bone) => { if (isHead(bone)) { const [x, u, z] = rel(p); return lerp(1, 0.22, smooth(0.35, 0.72, z)) * (/^ear/.test(bone) ? 0.6 : 1) + c.ruff * smooth(0.24, 0.32, x) * smooth(0.45, 0.2, z) * smooth(0.12, -0.08, u) + (bone === 'jaw' ? 0.35 * smooth(0.75, 0.88, z) : 0); } const [, u] = q(p); return (LEGS.test(bone) ? 0.55 : /^neck/.test(bone) ? 1.15 : /^tail/.test(bone) ? 1.1 : 0.85) + 0.7 * smooth(-0.2, -0.8, n[1]) * smooth(0.6, 0.45, u); };
  b.comb = (p, _n, bone) => { if (!isHead(bone) || /^ear/.test(bone)) return null; const [x, u, z] = rel(p); return norm3([Math.sign(p[0]) * (0.25 + 1.2 * smooth(0.6, 0.85, z)) * Math.min(1, x * 14), z > 0.62 && u < 0.06 ? -0.55 : 0.32 - 0.8 * smooth(0.1, -0.2, u), z > 0.72 && u < 0.05 ? -0.35 : -1]); };
  b.thick = (_p, _n, bone) => (isHead(bone) ? 2.6 : LEGS.test(bone) ? 1.2 : 1); b.hair = { n: c.strands, w: 0.00115 * (0.55 + 0.45 * f) * (c.sh / 0.7), lift: 0.2, curl: 0.06 }; return b;
}
const norm3 = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The stripes on a tiger's face are placed by hand: arches over the brow, bars on the cheek, clean nose bridge. */
function tigerFace(x: number, u: number, z: number): number {
  const bar = (d: number, w: number) => smooth(w, w * 0.45, Math.abs(d)); let k = 0;
  if (u > 0.2) { const r = Math.hypot(x * 1.15, (z - 0.72) * 1.0); for (const [a, w] of [[0.27, 0.014], [0.36, 0.018], [0.46, 0.017], [0.56, 0.018]]) k = Math.max(k, bar(r - a + 0.02 * Math.sin(x * 40), w) * smooth(0.02, 0.05, x)); k = Math.max(k, bar(x, 0.013) * smooth(0.56, 0.5, z) * smooth(0.25, 0.32, z)); }
  if (x > 0.17 && u < 0.24) for (const [z0, w] of [[0.44, 0.016], [0.33, 0.024], [0.2, 0.026], [0.07, 0.024]]) k = Math.max(k, bar(z - z0 - (u * u) * 0.9 - 0.02 * Math.sin(u * 25), w) * smooth(-0.3, -0.2, u));
  return k;
}
export const CATS: Record<string, Def> = {
  jaguar: { pattern: 1, dark: [0.012, 0.009, 0.007], gait: { spine: 1, tail: { up: 0.55, sway: 0.14, droop: 0.1 } }, build: (y) => cat({ sh: 0.7, L: 0.31, coat: [0.29, 0.17, 0.078], flank: [0.36, 0.235, 0.125], white: [0.55, 0.49, 0.4], ink: [0.014, 0.011, 0.009], pattern: 1, nose: [0.07, 0.036, 0.03], iris: [0.3, 0.21, 0.07], earR: 0.86, muz: 1.12, heavy: 1.08, tail: 0.78, tailR: 0.043, hair: 0.013, ruff: 0.4, strands: 120000, tailTip: 0 }, y) },
  leopard: { pattern: 2, dark: [0.013, 0.01, 0.008], gait: { spine: 1.05, tail: { up: 0.85, sway: 0.16, droop: 0.15 } }, build: (y) => cat({ sh: 0.66, L: 0.25, coat: [0.36, 0.215, 0.085], flank: [0.44, 0.3, 0.155], white: [0.56, 0.52, 0.44], ink: [0.014, 0.011, 0.009], pattern: 2, nose: [0.14, 0.062, 0.05], iris: [0.28, 0.24, 0.1], earR: 0.9, muz: 1, heavy: 0.88, tail: 1.18, tailR: 0.04, hair: 0.012, ruff: 0.3, strands: 120000, tailTip: 0 }, y) },
  tiger: { pattern: 3, dark: [0.014, 0.01, 0.008], gait: { spine: 1, tail: { up: 0.6, sway: 0.13, droop: 0.1 } }, build: (y) => cat({ sh: 0.95, L: 0.385, coat: [0.33, 0.138, 0.042], flank: [0.38, 0.195, 0.075], white: [0.58, 0.54, 0.47], ink: [0.014, 0.011, 0.009], pattern: 3, nose: [0.15, 0.075, 0.062], iris: [0.3, 0.215, 0.065], irisR: 0.7, earR: 0.8, muz: 1.06, heavy: 0.93, tail: 0.98, tailR: 0.044, hair: 0.017, ruff: 2.1, strands: 125000, tiger: true, tailTip: 0 }, y) },
};
