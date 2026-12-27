import { Body, M, add, mixV, norm, type RGB, type Sec, type V3 } from './sdf';
import { headSpace, sight } from './beast';
import { lerp, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Snakes and frogs. */
export const COLD: Record<string, Def> = {};

/** Straight snake: head joint at z = 0, body along -z. r(t) = radius from head (0) to tail tip (1). */
function snake(L: number, r: (t: number) => number, n: number, wide: number, flat: number, square: number): Body {
  const b = new Body(); b.defMat = M.scale; b.furLen = 0; b.meta.size = L * 0.3; b.meta.sh = 0.16 * Math.max(1, L / 2); b.meta.len = L; b.meta.n = n; let pr: string | null = null; for (let i = 0; i < n; i++) { const nm = i === 0 ? 'hips' : 's' + i; b.j(nm, pr, [0, 0, (-i / n) * L]); pr = nm; }
  const secs: Sec[] = []; for (let i = n; i >= 0; i--) { const q = r(i / n); secs.push({ bone: i === 0 ? 'hips' : 's' + Math.min(n - 1, i), p: [0, (-i / n) * L], w: q * wide, t: q * flat, b: q * flat * 0.9, n: square }); } b.loft(0, secs, r(1) * 2, r(0), { k: 0.004 }); return b;
}
COLD.cobra = {
  pattern: 7, dark: [0.2, 0.17, 0.11], rough: 1, gait: {},
  build(y) {
    const f = y ? 0.4 : 1, len = 3.1 * f, b = snake(len, (t) => (t < 0.03 ? lerp(0.0205, 0.0195, t / 0.03) : t > 0.6 ? lerp(0.034, 0.003, Math.pow((t - 0.6) / 0.4, 1.15)) : lerp(0.0195, 0.034, smooth(0.03, 0.34, t))) * f, 30, 1.02, 1, 2.15); b.voxel = 0.0095 * f;
    const L = 0.088 * f; b.j('head', 'hips', [0, 0.001 * f, -0.006 * f]); const h = headSpace(b.at('head'), L, 0), { H, R, T, sec } = h; b.j('jaw', 'head', H(0, -0.05, 0.2)); b.j('mouth', 'head', H(0, -0.05, 1));
    b.loft(0, [sec(-0.12, 0.2, -0.17, 0.215), sec(0.1, 0.205, -0.16, 0.262), sec(0.3, 0.215, -0.13, 0.298), sec(0.48, 0.21, -0.1, 0.285, 2.5), sec(0.64, 0.19, -0.08, 0.238, 2.7), sec(0.8, 0.15, -0.075, 0.18, 2.7), sec(0.93, 0.095, -0.07, 0.128, 2.6)], 0.1 * L, 0.06 * L, { k: 0.05 * L });
    b.loft(0, [sec(-0.02, 0.05, -0.2, 0.2, 2.2, 'jaw'), sec(0.25, 0.02, -0.215, 0.27, 2.4, 'jaw'), sec(0.5, 0.0, -0.195, 0.262, 2.6, 'jaw'), sec(0.72, 0.0, -0.155, 0.186, 2.6, 'jaw'), sec(0.86, -0.02, -0.12, 0.12, 2.5, 'jaw')], 0.1 * L, 0.05 * L, { k: 0.01 * L });
    b.both((q) => { b.ell('head', H(0.185 * q, 0.165, 0.63), R(0.07, 0.03, 0.12), T(0.12, q * -0.25, 0), { k: 0.04 * L }); b.ell('head', H(0.13 * q, 0.035, 0.915), R(0.03, 0.022, 0.026), T(0, q * 0.4, 0), { cut: true, k: 0.012 * L, col: [0.02, 0.012, 0.01] });   });
    sight(b, H(0.215, 0.1, 0.665), [0.93, 0.18, 0.32], 0.074 * L, { iris: [0.11, 0.08, 0.04], lid: [0.12, 0.1, 0.07], open: [1.02, 1.02], irisR: 0.94, wide: 1.35, deep: 0.38, rim: [0.05, 0.04, 0.03] });
    b.fine = [{ axis: 2, from: -0.02 * f, to: 9, k: 0.14 }, { axis: 0, from: -0.03 * f, to: 0.03 * f, k: 0.5 }];
    b.paint = (p, n, bone) => { const u = -p[2] / len, bel = smooth(-0.35, -0.72, n[1]); if (/^(head|jaw|eye|lid)/.test(bone) || u < 0) { const [, v, z] = h.rel(p); const my = -0.088 + 0.03 * smooth(0.55, 0.2, z) - 0.02 * smooth(0.8, 1, z), lip = smooth(0.02, -0.05, v), c = mix(mix([0.17, 0.135, 0.085], [0.12, 0.095, 0.06], smooth(0.7, 0.2, z) * 0.5), [0.42, 0.36, 0.25], Math.max(lip, bel)); return mix(c, [0.03, 0.02, 0.015], 0.9 * smooth(0.014, 0.004, Math.abs(v - my)) * smooth(0.14, 0.22, z)); } const front = smooth(0.32, 0.18, u), back: RGB = mix([0.06, 0.05, 0.034], [0.13, 0.105, 0.062], front), belly: RGB = mix([0.2, 0.18, 0.13], mix([0.5, 0.42, 0.22], [0.42, 0.24, 0.1], smooth(0.05, 0.09, u) * 0.5), front); return mix(back, belly, bel); };
    b.mark = (p) => (p[2] > -0.012 * f ? [0, 0, 0, L] : [21, 1, 0, 0.0078 * f]); return b;
  },
};

interface Frog { S: number; back: RGB; belly: RGB; limb: RGB; foot: RGB; iris: RGB; slit: number; pat: number; dark: RGB; slim: number; pads: number; eye: number; snout: number; flank?: (z: number, v: number) => RGB | null; legs: number; irisR?: number }
/** Frogs sit with the head up; thigh and shank fold along the body. All lengths in body lengths S. */
function frog(o: Frog): Def {
  return { pattern: o.pat, dark: o.dark, rough: 1, gait: {}, build() {
    const S = o.S, b = new Body(), w = o.slim; b.defMat = M.wet; b.furLen = 0; b.voxel = S * 0.0165; b.fine = [{ axis: 1, from: 0, to: S * 0.05, k: 0.55 }, { axis: 2, from: S * 0.18, to: S * 0.62, k: 0.7 }]; b.meta.size = S * 1.5; b.meta.sh = S * 0.9; const a = 0.32, h = headSpace([0, S * 0.36, 0], S, -a), { H, R, T, sec, D } = h, k = S * 0.05;
    b.j('hips', null, H(0, 0, -0.18)); b.j('chest', 'hips', H(0, 0, 0.08)); b.j('head', 'chest', H(0, 0.0, 0.22)); b.j('jaw', 'head', H(0, -0.035, 0.2)); b.j('mouth', 'head', H(0, -0.03, 0.52));
    const sn = o.snout; b.loft(a, [sec(-0.5, 0.045, -0.045, 0.07 * w, 2.2, 'hips'), sec(-0.4, 0.09, -0.085, 0.145 * w, 2.2, 'hips'), sec(-0.22, 0.128, -0.13, 0.19 * w, 2.3, 'hips'), sec(-0.02, 0.14, -0.15, 0.198 * w, 2.3, 'chest'), sec(0.14, 0.142, -0.13, 0.19 * w, 2.4, 'chest'), sec(0.25, 0.138, -0.045, 0.192 * w, 2.6, 'head'), sec(0.35, 0.118, -0.035, 0.158 * w, 2.7, 'head'), sec(0.43 * sn, 0.085, -0.03, 0.112 * w, 2.7), sec(0.485 * sn, 0.05, -0.025, 0.07 * w, 2.5)], 0.05 * S, 0.018 * S, { k });
    // lower jaw and throat: softer and paler, a thin mouth line between
    b.loft(a, [sec(0.02, -0.02, -0.15, 0.165 * w, 2.2, 'jaw'), sec(0.18, 0.0, -0.13, 0.182 * w, 2.4, 'jaw'), sec(0.32, 0.0, -0.1, 0.152 * w, 2.5, 'jaw'), sec(0.42 * sn, 0.0, -0.072, 0.108 * w, 2.5, 'jaw'), sec(0.477 * sn, -0.005, -0.055, 0.068 * w, 2.4, 'jaw')], 0.05 * S, 0.012 * S, { k: 0.005 * S });
    b.both((q, Q) => {
      b.ell('head', H(0.125 * w * q, 0.092, 0.285), R(o.eye * 1.05, o.eye * 0.92, o.eye * 1.3), T(), { k: S * 0.035 }); b.ell('head', H(0.186 * w * q, 0.038, 0.165), R(0.012, 0.033, 0.033), T(0, 0, 0), { cut: true, k: 0.012 * S }); b.ell('head', H(0.187 * w * q, 0.038, 0.165), R(0.007, 0.024, 0.024), T(), { k: 0.008 * S }); b.ell('head', H(0.042 * q, 0.066, 0.468 * sn), R(0.009, 0.007, 0.01), T(), { cut: true, k: 0.005 * S, col: [0.02, 0.015, 0.01] });
      b.ell('head', H(0.12 * w * q, 0.055, 0.4 * sn), R(0.035, 0.03, 0.06), T(0, q * -0.5, 0), { cut: true, k: 0.05 * S });
      // hind leg: thick thigh, muscular shank, long foot
      const G = o.legs, f0: V3 = H(0.085 * w * q, -0.02, -0.36), kn: V3 = [0.33 * q * S * (0.6 + 0.4 * w), S * 0.2, S * 0.04 * G], an: V3 = [0.215 * q * S * (0.6 + 0.4 * w), S * 0.055, -S * 0.36 * G], pt: V3 = [0.3 * q * S * (0.6 + 0.4 * w), S * 0.026, -S * 0.05], fc = o.foot, lm = o.limb;
      b.j('fem' + Q, 'hips', f0); b.j('tib' + Q, 'fem' + Q, kn); b.j('tar' + Q, 'tib' + Q, an); b.j('pto' + Q, 'tar' + Q, pt);
      b.cone('fem' + Q, f0, mixV(f0, kn, 0.55), S * 0.056, S * 0.05, { k: k * 0.7, col: lm }); b.cone('fem' + Q, mixV(f0, kn, 0.45), kn, S * 0.05, S * 0.026, { k: k * 0.5, col: lm }); b.cone('tib' + Q, kn, mixV(kn, an, 0.35), S * 0.026, S * 0.036, { k: k * 0.3, col: lm }); b.cone('tib' + Q, mixV(kn, an, 0.35), an, S * 0.036, S * 0.019, { k: k * 0.4, col: lm }); b.cone('tar' + Q, an, pt, S * 0.02, S * 0.02, { k: k * 0.25, col: fc });
      // front leg: slim upper arm, strong forearm
      const hu: V3 = H(0.15 * w * q, -0.075, 0.14), el: V3 = [0.262 * q * S * (0.6 + 0.4 * w), S * 0.2, S * 0.1], wr: V3 = [0.205 * q * S * (0.6 + 0.4 * w), S * 0.035, S * 0.27]; b.j('hum' + Q, 'chest', hu); b.j('rad' + Q, 'hum' + Q, el); b.j('toe' + Q, 'rad' + Q, wr);
      b.cone('hum' + Q, hu, el, S * 0.037, S * 0.026, { k: k * 0.7, col: lm }); b.cone('rad' + Q, el, mixV(el, wr, 0.4), S * 0.027, S * 0.036, { k: k * 0.3, col: lm }); b.cone('rad' + Q, mixV(el, wr, 0.4), wr, S * 0.036, S * 0.018, { k: k * 0.3, col: lm });
      for (const [n, c, m, l] of [['toe' + Q, wr, 4, 0.13], ['pto' + Q, pt, 5, 0.2]] as [string, V3, number, number][]) for (let i = 0; i < m; i++) { const u = (i - (m - 1) / 2), g = u * (m === 4 ? 0.5 : 0.34) + q * 0.32, ln = l * (1 - 0.1 * Math.abs(u - (m === 5 ? q * 0.6 : 0))) * S, t: V3 = [c[0] + Math.sin(g) * ln, S * 0.013, c[2] + Math.cos(g) * ln], md: V3 = add(mixV(c, t, 0.55), [0, S * 0.01, 0]); b.cone(n, c, md, S * 0.02, S * 0.0135, { k: S * 0.018, col: fc }); b.cone(n, md, t, S * 0.0135, S * 0.011, { k: S * 0.006, col: fc }); const pr = lerp(0.013, 0.025, o.pads); b.ell(n, add(t, [Math.sin(g) * S * 0.008, 0, Math.cos(g) * S * 0.008]), [S * pr, S * 0.011, S * pr], [0, 0, 0], { k: S * 0.008, col: fc }); }
    });
    sight(b, H(0.155 * w, 0.105, 0.292), D(0.9, 0.2, 0.4), o.eye * S, { iris: o.iris, slit: o.slit, lid: mix(o.back, [0, 0, 0], 0.15), open: [1.0, 0.92], irisR: o.irisR ?? 0.93, wide: 1.14, round: 2.4, deep: 0.36, socket: 0.98, rim: mix(o.back, [0.01, 0.01, 0.01], 0.35) });
    b.paint = (p, n, bone) => { const [x, v, z] = h.rel(p); void x; const nb = n[1] * Math.cos(a) - n[2] * Math.sin(a) * -1 * 0.2; let c = o.back; if (/^(hips|chest|head|jaw)/.test(bone)) { const fl = o.flank?.(z, v); if (fl) c = mix(c, fl, smooth(0.028, 0.0, v) * smooth(0.24, 0.16, z)); const my = -0.03 + 0.012 * smooth(0.3, 0.12, z), low = z > 0.14 ? smooth(my + 0.012, my - 0.006, v) : smooth(-0.045, -0.085, v); if (z > 0.13) c = mix(c, [0.02, 0.018, 0.012], 0.75 * smooth(0.0075, 0.002, Math.abs(v - my)) * smooth(0.13, 0.17, z)); return mix(c, o.belly, Math.max(low, smooth(-0.35, -0.75, nb))); } return c; };
    b.mark = (_p, _n, bone) => [/^(hips|chest|head)/.test(bone) ? 1 : 0.35, 1, 0, 0.1 * S / 0.06]; void norm; void sat; return b;
  } };
}
COLD.greenfrog = frog({ S: 0.062, back: [0.085, 0.215, 0.02], belly: [0.42, 0.4, 0.33], limb: [0.095, 0.225, 0.026], foot: [0.46, 0.12, 0.012], iris: [0.42, 0.028, 0.007], slit: 0.86, pat: 11, dark: [0, 0, 0], slim: 0.92, pads: 1, eye: 0.074, snout: 1, legs: 1, flank: (z) => (Math.sin(z * 62) > 0.55 ? [0.4, 0.31, 0.06] : [0.018, 0.045, 0.2]) });
COLD.brownfrog = frog({ S: 0.066, back: [0.24, 0.155, 0.08], belly: [0.5, 0.44, 0.34], limb: [0.23, 0.15, 0.08], foot: [0.27, 0.18, 0.11], iris: [0.4, 0.27, 0.1], slit: 0.25, pat: 10, dark: [0.075, 0.045, 0.024], slim: 1.02, pads: 0.75, eye: 0.062, snout: 1.06, legs: 1.05 });
COLD.dartfrog = frog({ S: 0.042, back: [0.05, 0.19, 0.48], belly: [0.012, 0.05, 0.36], limb: [0.014, 0.05, 0.34], foot: [0.016, 0.05, 0.3], iris: [0.012, 0.01, 0.01], slit: 0, pat: 8, dark: [0.006, 0.007, 0.012], slim: 0.98, pads: 0.45, eye: 0.05, snout: 0.97, legs: 0.92 });
COLD.dartfrog2 = frog({ S: 0.04, back: [0.75, 0.46, 0.012], belly: [0.012, 0.01, 0.009], limb: [0.7, 0.44, 0.014], foot: [0.02, 0.016, 0.012], iris: [0.012, 0.01, 0.01], slit: 0, pat: 9, dark: [0.008, 0.007, 0.007], slim: 0.98, pads: 0.45, eye: 0.05, snout: 0.97, legs: 0.92 });
