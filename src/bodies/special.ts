import { Body, M, add, type RGB, type V3 } from './sdf';
import { lerp, smooth } from '../sim/rng';
import type { Def } from './species';
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const SPECIAL: Record<string, Def> = {};

// ------------------------------------------------------------------ the player's hands
SPECIAL.hands = { pattern: 0, dark: [0, 0, 0], gait: {}, build() {
  const b = new Body(); b.defMat = M.skin; b.furLen = 0; b.voxel = 0.0055; b.meta.size = 0.4; const skin: RGB = [0.52, 0.31, 0.21]; b.mark = () => [0, 1, 0, 0.45]; b.paint = (_p, n) => mix(skin, [0.68, 0.44, 0.34], smooth(0, 0.8, n[1])); b.j('hips', null, [0, 0, 0]);
  b.both((s, S) => {
    const H = (x: number, y: number, z: number): V3 => [(0.045 + x) * s, y, z], n = 'hand' + S; b.j(n, 'hips', H(0, 0, 0)); b.ell(n, H(0.005, -0.004, 0), [0.041, 0.0155, 0.049], [0.1, 0, s * 0.42], { k: 0.012 }); b.cone(n, H(0.012, -0.012, -0.045), H(0.075, -0.09, -0.27), 0.027, 0.04, { k: 0.02, flat: 1.15 });
    for (let i = 0; i < 4; i++) { const x = -0.028 + i * 0.0195, y = -0.012 + i * 0.0085, L = [0.9, 1.02, 0.96, 0.78][3 - i], a = H(x, y, 0.04), m = H(x - 0.006, y + 0.012, 0.04 + 0.036 * L), t = H(x - 0.012, y + 0.036 * L, 0.04 + 0.055 * L); b.cone(n, a, m, 0.0098, 0.009, { k: 0.004 }); b.cone(n, m, t, 0.009, 0.0072, { k: 0.004 }); b.ell(n, add(t, [0, 0.003, 0.004]), [0.0058, 0.0066, 0.0024], [-0.6, 0, 0], { k: 0.001, col: [0.6, 0.42, 0.35] }); }
    b.cone(n, H(0.036, 0.008, -0.022), H(0.03, 0.036, 0.02), 0.0135, 0.0105, { k: 0.01 }); b.cone(n, H(0.03, 0.036, 0.02), H(0.016, 0.045, 0.045), 0.0105, 0.0085, { k: 0.005 });
  }); return b;
} };
