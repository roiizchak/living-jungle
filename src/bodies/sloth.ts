import { Body, M, add, dot, norm, type RGB, type V3 } from './sdf';
import { headSpace, sight } from './beast';
import { lips } from './furry';
import { ik2 } from '../anim/rig';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** One fixed random value per place: gives every hair its own shade. */
const grain = (p: V3) => { const s = Math.sin(p[0] * 9127.1 + p[1] * 3111.7 + p[2] * 7474.7) * 43758.5453; return s - Math.floor(s); };
/** Slow cloud -1..1. */
const cloud = (p: V3, f: number) => Math.sin(p[0] * f + 1.3) * Math.sin(p[1] * f * 1.17 + 0.4) + 0.5 * Math.sin((p[0] + p[2]) * f * 1.9 + 2.1) * Math.sin((p[1] - p[2]) * f * 2.3);
const HEAD = /^(head|jaw|eye|lid)/, HAND = /^(hook|hok)/, LIMB = /^(hum|rad|hook|fem|tib|hok)/;
export const SLOTH: Record<string, Def> = {};

/**
 * Brown-throated three-toed sloth. It is modelled as it lives: hanging, back down, along a branch that runs in z; y = 0 is the top of the branch and all hair falls straight down.
 * Limbs: hum, rad, hook (hand) and fem, tib, hok (foot). The joint hookR picks SlothAnim.
 */
function sloth(y: boolean): Body {
  const b = new Body(), f = y ? 0.46 : 1, BR = 0.045; b.voxel = 0.0082 * f; b.furLen = 0.046 * (y ? 0.62 : 1); b.meta.size = 0.62 * f; b.meta.sh = 0.35 * (y ? 0.62 : 1); b.meta.branch = BR * f;
  const V = (x: number, u: number, z: number): V3 => [x * f, u * f, z * f];
  b.j('hips', null, V(0, -0.29, -0.17)); b.j('spine', 'hips', V(0, -0.32, -0.05)); b.j('chest', 'spine', V(0, -0.335, 0.07)); b.j('neck1', 'chest', V(0, -0.325, 0.145)); b.j('neck2', 'neck1', V(0, -0.31, 0.185)); b.j('head', 'neck2', V(0, -0.295, 0.222));
  // trunk: a sack that sags between the four hooks; u = belly line and back line
  const T0: [string, number, number, number, number][] = [['hips', -0.272, -0.235, -0.33, 0.045], ['hips', -0.23, -0.21, -0.37, 0.078], ['hips', -0.16, -0.205, -0.405, 0.096], ['spine', -0.06, -0.225, -0.425, 0.103], ['spine', 0.03, -0.245, -0.43, 0.1], ['chest', 0.1, -0.25, -0.42, 0.09], ['neck1', 0.155, -0.245, -0.395, 0.07], ['neck2', 0.2, -0.235, -0.372, 0.058], ['head', 0.235, -0.235, -0.36, 0.055]];
  b.loft(0, T0.map(([bone, z, t, bt, w]) => ({ bone, p: [((t + bt) / 2) * f, z * f] as [number, number], w: w * f, t: ((t - bt) / 2) * f, b: ((t - bt) / 2) * f, n: 2.1 })), 0.03 * f, 0.02 * f, { k: 0.04 * f });
  b.ell('hips', V(0, -0.325, -0.285), V(0.026, 0.03, 0.03), [0.4, 0, 0], { k: 0.03 * f }); // stub of a tail
  const cream: RGB = [0.46, 0.38, 0.25], base: RGB = [0.2, 0.13, 0.075], grips: Record<string, V3> = {};
  b.both((q, N) => {
    // the two hands hold one behind the other, and so do the feet
    const hz = q > 0 ? 0.185 : 0.075, fz = q > 0 ? -0.245 : -0.155, limb = (names: [string, string, string], parent: string, top: V3, z: number, l1: number, l2: number, pole: V3, r: [number, number, number, number]) => {
      const wr = V(q * (BR + 0.019), -BR - 0.052, z), k = ik2(top, wr, l1 * f, l2 * f, pole), [r0, r1, r2, r3] = r.map((v) => v * f); b.j(names[0] + N, parent, top); b.j(names[1] + N, names[0] + N, k.mid); b.j(names[2] + N, names[1] + N, k.end); grips[names[2] + N] = V(0, 0, z);
      b.ell(names[0] + N, top, [r0 * 1.15, r0 * 1.2, r0 * 1.35], [0, 0, 0], { k: 0.035 * f }); b.cone(names[0] + N, top, k.mid, r0, r1, { k: 0.03 * f }); b.cone(names[1] + N, k.mid, k.end, r1 * 1.05, r2, { k: 0.016 * f });
      // narrow palm along the side of the branch, then three long claws over its top
      const an = (a: number, rad: number, dz: number): V3 => V(q * Math.cos(a) * rad, -BR + Math.sin(a) * rad, z + dz), R = BR + 0.0065; b.cone(names[2] + N, k.end, an(-0.25, BR + 0.015, 0), r2 * 1.02, r3, { k: 0.012 * f, flat: 0.8 });
      // the hand ends in three thick, flat-sided claws side by side: they come out of the fur, go over the top and hook down the far side
      b.ell(names[2] + N, an(0.02, BR + 0.0135, 0), V(0.0155, 0.026, 0.0235), [0, 0, q * 0.1], { k: 0.014 * f });
      for (let i = -1; i <= 1; i++) { const dz = i * 0.0145, a0 = 0.1 - Math.abs(i) * 0.1, len = (names[0] === 'hum' ? 2.15 : 1.85) - 0.12 * Math.abs(i) + 0.08 * i, pts = Array.from({ length: 13 }, (_, j) => { const t = j / 12, a = a0 + t * len; return an(a, BR + 0.0075 + 0.0045 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - 0.0035 * smooth(0.75, 1, t), dz * (1 + 0.18 * Math.sin(t * 2.6)) + 0.002 * i * t); }); b.ell(names[2] + N, an(a0 + 0.08, BR + 0.0105, dz), V(0.0115, 0.017, 0.0085), [0, 0, 0], { k: 0.006 * f }); b.tube(names[2] + N, pts, pts.map((_, j) => f * lerp(0.0078, 0.001, Math.pow(j / 12, 1.9))), (t) => mix(mix([0.13, 0.095, 0.065], cream, smooth(0.06, 0.4, t)), [0.2, 0.14, 0.085], 0.6 * smooth(0.6, 1, t)), M.horn, 10, 0.72); }
    };
    limb(['hum', 'rad', 'hook'], 'chest', V(q * 0.07, -0.335, 0.105), hz, 0.165, 0.18, [q * 0.8, -0.1, -0.7], [0.04, 0.036, 0.031, 0.02]); limb(['fem', 'tib', 'hok'], 'hips', V(q * 0.06, -0.3, -0.185), fz, 0.125, 0.125, [q * 0.8, 0, 0.55], [0.043, 0.036, 0.029, 0.019]);
  });
  // ---- head: a small ball with a flat face, level although the body hangs upside down ----
  const L = 0.114 * f * (y ? 1.28 : 1), hs = headSpace(V(0, -0.297, 0.225), L, 0.06), { H, R, T, D, sec } = hs, k = 0.07 * L;
  b.loft(-0.06, [sec(-0.12, 0.34, -0.3, 0.3), sec(0.1, 0.45, -0.38, 0.4), sec(0.34, 0.46, -0.4, 0.43), sec(0.52, 0.4, -0.38, 0.4), sec(0.63, 0.3, -0.34, 0.33), sec(0.71, 0.185, -0.29, 0.235, 2.3), sec(0.79, 0.085, -0.235, 0.165, 2.4), sec(0.85, 0.035, -0.18, 0.115, 2.3)], 0.12 * L, 0.05 * L, { k: k * 1.4 });
  b.j('jaw', 'head', H(0, -0.14, 0.3)); b.j('mouth', 'head', H(0, -0.16, 0.86)); b.ell('jaw', H(0, -0.255, 0.62), R(0.15, 0.06, 0.17), T(-0.25), { k: k * 1.4 });
  /** The line of the lips: a long smile that rises to the cheeks. */
  const lip = (x: number) => -0.175 + 1.15 * x * x;
  b.both((q) => { b.ell('head', H(0.28 * q, -0.07, 0.5), R(0.14, 0.19, 0.14), T(0, q * -0.4, 0), { k: k * 1.6 }); b.ell('head', H(0.17 * q, 0.19, 0.6), R(0.13, 0.05, 0.08), T(0.5, q * 0.35, q * -0.1), { k: k * 1.6 }); b.ell('head', H(0.075 * q, -0.085, 0.75), R(0.08, 0.07, 0.08), T(), { k: k }); });
  // blunt nose with two round nostrils
  b.ell('head', H(0, 0.005, 0.845), R(0.1, 0.05, 0.042), T(-0.25), { k: 0.03 * L }); b.kind = (p) => { const [x, u, z] = hs.rel(p); return z > 0.8 && Math.hypot(x / 0.108, (u - 0.004) / 0.066) < 1 ? M.skin : null; }; b.both((q) => b.ell('head', H(0.042 * q, -0.004, 0.89), R(0.019, 0.022, 0.032), T(0, q * 0.3, q * 0.5), { cut: true, k: 0.012 * L, col: [0.008, 0.006, 0.006] }));
  const r = rng(9), dark: RGB = [0.036, 0.027, 0.021], face: RGB = [0.36, 0.265, 0.165], tan: RGB = [0.22, 0.15, 0.085], skin: RGB = [0.055, 0.045, 0.045], brown: RGB = [0.105, 0.08, 0.057], grey: RGB = [0.18, 0.155, 0.12], pale: RGB = [0.38, 0.345, 0.28], green: RGB = [0.12, 0.175, 0.05], orange: RGB = [0.52, 0.24, 0.055];
  sight(b, H(0.2, 0.045, 0.7), D(0.5, 0.0, 0.86), 0.049 * L * (y ? 1.25 : 1), { iris: [0.018, 0.01, 0.006], lid: dark, open: [0.27, 0.36], irisR: 0.9, tilt: -0.16, wide: 1.3, deep: 0.8, socket: 0.85, furred: { col: () => dark, len: 0.0025 * f, rim: 0.12, gloss: true } }); b.bare = [1.02, 0.95, 1.8];
  lips(b, hs, L, lip, 0.25, 0.56, 0.9, [0.012, 0.008, 0.008]);
  for (let i = 0; i < 26; i++) { const q = i % 2 ? 1 : -1, u = r(); b.strand('head', H((0.11 + 0.05 * u) * q, -0.03 - 0.1 * r(), 0.79 - 0.1 * u), D(q * 0.8, -0.35 + 0.5 * r(), 0.45), (0.14 + 0.14 * r()) * L, 0.0003, brown, 0.5, 0.3 * (r() - 0.5)); }
  b.fine = [{ axis: 2, from: H(0, 0, 0.45)[2], to: 9, k: 0.33 }, { axis: 1, from: H(0, -0.32, 0.9)[1], to: H(0, 0.25, 0.9)[1], k: 0.55 }, { axis: 1, from: -0.11 * f, to: 9, k: 0.6 }];

  const w3 = (p: V3): V3 => [p[0] / f, p[1] / f, p[2] / f];
  /** Distance outside the face mask: below 0 = the short-haired face, above = the long hood. */
  const hood = (x: number, u: number, z: number) => Math.max(Math.hypot(x / 0.44, (u - 0.0) / (u > 0 ? 0.33 : 0.42)) - 1, (0.38 - z) * 2.2);
  b.paint = (p, _n, bone) => {
    const g = grain(p);
    if (HEAD.test(bone)) {
      const [x, u, z] = hs.rel(p), h = hood(x, u, z) + (g - 0.5) * 0.18; let c = mix(face, tan, sat(0.6 * smooth(-0.05, -0.32, u) + 0.35 * g)); c = mix(c, pale, 0.75 * smooth(0.07, 0.15, u));
      // dark stripe from the eye back and down over the cheek
      const [ex, eu] = [0.195, 0.055], t = sat((x - ex + 0.02) / 0.24), d = Math.abs(u - (eu - 0.17 * t * t - 0.03 * t)) - lerp(0.078, 0.1, t); if (x > ex - 0.12) c = mix(c, dark, smooth(0.024, -0.014, d + (g - 0.5) * 0.035) * smooth(ex - 0.12, ex - 0.065, x));
      c = mix(c, mix(skin, brown, 0.3 * g), smooth(0.2, 0.13, Math.hypot(x * 0.95, (u + 0.04) * 1.1, (z - 0.87) * 0.7))); c = mix(c, brown, 0.55 * smooth(0.05, 0.02, Math.abs(u - lip(x))) * smooth(0.6, 0.75, z));
      return mix(c, mix(dark, brown, smooth(0.2, 0.9, h) * (0.4 + 0.6 * g)), smooth(-0.1, 0.06, h));
    }
    const [x, u, z] = w3(p), m = cloud(p, 21 / f), back = smooth(-0.31, -0.4, u); let c = mix(grey, pale, smooth(0.5, 1.05, g + 0.22 * m) * 0.85); c = mix(c, brown, smooth(0.42, 0, g + 0.15 * m) * 0.8);
    c = mix(c, mix(dark, brown, g), 0.62 * smooth(0.07, 0.21, z + 0.05 * m) * (LIMB.test(bone) ? 0 : 1)); // the dark mantle behind the head
    c = mix(c, mix(green, [0.3, 0.32, 0.13], g), (y ? 0.1 : 0.8) * sat(0.35 + 0.7 * cloud(p, 13 / f)) * (LIMB.test(bone) ? 0.55 : 0.35 + 0.65 * back)); if (HAND.test(bone)) c = mix(c, brown, 0.4);
    // the male's bright patch between the shoulders, short-haired, with a dark stripe
    if (!y && !LIMB.test(bone)) { const e = Math.hypot(x / 0.05, (z - 0.055) / 0.07) + (g - 0.5) * 0.25 + 0.12 * Math.sin(z * 160); if (u < -0.36) c = mix(c, mix(mix(orange, [0.6, 0.45, 0.22], smooth(0.4, 0.9, e)), dark, Math.max(smooth(0.2, 0.12, Math.abs(x) / 0.05 + 0.06 * Math.sin(z * 90)), smooth(0.9, 0.98, g))), smooth(1, 0.82, e)); }
    return c;
  };
  const patch = (p: V3) => { const [x, u, z] = w3(p); return y || u > -0.36 ? 0 : smooth(1.1, 0.75, Math.hypot(x / 0.05, (z - 0.055) / 0.07)); };
  b.mark = (_p, _n, bone) => [0, 0, /^(spine|chest|hips)/.test(bone) ? 1 : 0, 0.5];
  b.coat = (p, n, bone) => { const g = grain([p[2], p[0], p[1]]), long = g > 0.93 ? 1.6 : 0.45 + 0.85 * g; if (HEAD.test(bone)) { const [x, u, z] = hs.rel(p), h = hood(x, u, z), muz = smooth(0.24, 0.13, Math.hypot(x, u + 0.06, (z - 0.86) * 0.8)); return lerp(lerp(0.17, 0.035, muz), 0.42 + 0.4 * smooth(0.3, 1.2, h), smooth(0.02, 0.35, h)) * long; } if (HAND.test(bone)) return lerp(0.12, 0.4, smooth(-0.075, -0.105, p[1] / f)) * long; const o = LIMB.test(bone) ? 0.9 : 1.1; return lerp(o, 0.12, patch(p)) * long * (1 - 0.35 * smooth(0.1, -0.8, n[1])); };
  // everything falls: straight down the flanks, parted on the belly, hanging free below the back
  b.comb = (p, n, bone) => { if (HEAD.test(bone)) { const [x, u, z] = hs.rel(p), h = hood(x, u, z); if (h < 0.02) { const a = Math.atan2(u + 0.02, x); return norm(D(Math.sign(p[0]) * Math.cos(a) * 0.9, Math.sin(a) * 0.8, -0.45)); } return norm([Math.sign(p[0]) * 0.45 * smooth(0, 0.15, x), u > 0.25 ? -0.25 : -1, -0.65 * smooth(0.1, 0.5, u) - 0.15]); }
    const s = Math.sign(p[0]) || 1, g1 = grain(p) - 0.5, g: V3 = [s * 0.35 * smooth(0.2, 0.9, n[1]) + 0.9 * (grain([p[1], p[2], p[0]]) - 0.5) + 0.35 * cloud(p, 17 / f), -1, -0.12 + 0.45 * cloud([p[2], p[0], p[1]], 19 / f) + 1.1 * g1], d = dot(g, n); return norm(add(g, n, -d)); };
  b.raise = (_p, n, bone) => (HEAD.test(bone) ? 1.3 : 1.4 + 1.6 * smooth(-0.25, -0.95, n[1]));
  b.slim = (p, _n, bone) => { if (!HEAD.test(bone)) return 1; const [x, u, z] = hs.rel(p); return lerp(0.4, 1, smooth(0, 0.5, hood(x, u, z))); };
  b.thick = (p, _n, bone) => { if (!HEAD.test(bone)) return HAND.test(bone) ? 1.2 : 1; const [x, u, z] = hs.rel(p); return lerp(9, 1.6, smooth(-0.05, 0.3, hood(x, u, z))); };
  b.hair = { n: y ? 90000 : 125000, w: 0.00085 * (0.55 + 0.45 * f), lift: 0.12, curl: 1.6, clump: [0.026 * (0.5 + 0.5 * f), 1] }; return b;
}
SLOTH.sloth = { pattern: 0, dark: [0, 0, 0], rough: 1, gait: {}, build: sloth };
