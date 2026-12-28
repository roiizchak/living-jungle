import { Body, M, add, mixV, norm, type RGB, type V3 } from './sdf';
import { beast, headSpace, sight } from './beast';
import { mouth } from './cats';
import { lerp, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
interface Otter { sh: number; L: number; coat: RGB; under: RGB; lip: RGB; cream: RGB; skin: RGB; iris: RGB; /** Widths of trunk, neck and skull. */ heavy: number; neck: number; skull: number; tail: number; tailW: number; /** Bare nose leather; the giant otter has fur down to the nostrils. */ nose: number; giant: boolean; hair: number }
const LEGS = /^(rad|car|toe|tib|tar|pto)/, HEAD = /^(head|jaw|eye|lid|ear|mouth)/, FOOT = /^(toe|pto|car)/;

/** Webbed foot: five long toes that spread from the wrist, skin between them, short claws. */
function web(b: Body, bone: string, r: number, len: number, skin: RGB, s: number) {
  const t = b.at(bone), y = t[1], w = { mat: M.skin, col: skin, fur: 0 }; b.ell(bone, [t[0], y * 0.95, t[2] + r * 0.1], [r * 0.72, y * 0.85, r * 0.85], [0.2, 0, 0], { k: r * 0.4, ...w }); b.ell(bone, [t[0], y * 0.3, t[2] + r * 0.95 * len], [r * 1.12, y * 0.34, r * 0.98 * len], [0.06, 0, 0], { k: r * 0.25, ...w });
  for (let i = 0; i < 5; i++) { const u = (i - 2) / 2, a = u * 0.62 + s * 0.06, l = r * len * (1.75 - 0.3 * Math.abs(u) ** 1.5 - (u * s < -0.9 ? 0.3 : 0)), d: V3 = [Math.sin(a), 0, Math.cos(a)], p0: V3 = [t[0] + u * r * 0.42, y * 0.75, t[2] + r * 0.45], tip: V3 = [p0[0] + d[0] * l, y * 0.32, p0[2] + d[2] * l], mid = add(mixV(p0, tip, 0.55), [0, y * 0.3, 0]);
    b.cone(bone, p0, mid, r * 0.25, r * 0.22, { k: r * 0.16, ...w }); b.cone(bone, mid, tip, r * 0.22, r * 0.19, { k: r * 0.1, ...w }); b.tube(bone, [add(tip, d, r * 0.08), add(add(tip, d, r * 0.26), [0, y * 0.02, 0]), add(add(tip, d, r * 0.36), [0, -y * 0.2, 0])], [r * 0.055, r * 0.04, r * 0.008], [0.1, 0.08, 0.065], M.horn, 6); }
}
function otter(c: Otter, y: boolean): Body {
  const b = new Body(), f = y ? 0.5 : 1, S = c.sh * f, L = c.L * f * (y ? 1.32 : 1), hv = c.heavy * (y ? 1.16 : 1), nw = c.neck * (y ? 1.24 : 1), leg = y ? 1.15 : 1; b.voxel = 0.0079 * (y ? 0.6 : 1) * (c.sh / 0.32); b.furLen = c.hair * (y ? 1.2 : 1); b.meta.otter = 1;
  const Y = (v: number) => v * S, c0 = -0.4 /* the origin lies under the middle of the body */, hd: [number, number] = y ? [1.06, 1.2 + c0] : [1.1, 1.36 + c0];
  beast(b, {
    sh: S, zf: 0.72 + c0, zr: (y ? -0.635 : -0.82) + c0, hh: 1.02, caps: [0.06, 0.08], k: 0.15, stance: 0.23, hstance: 0.23,
    trunk: ([['hips', -1.24, 0.88, 0.46, 0.14 * hv], ['hips', -1.05, 1.12, 0.4, 0.24 * hv], ['hips', -0.76, 1.285, 0.37, 0.3 * hv], ['spine', -0.38, 1.27, 0.34, 0.31 * hv], ['spine', 0.06, 1.12, 0.29, 0.3 * hv], ['chest', 0.46, 1.0, 0.27, 0.3 * hv], ['chest', 0.78, y ? 1.1 : 1.06, 0.33, 0.28 * hv], ['neck1', 1.0, y ? 1.27 : 1.19, 0.46, 0.255 * nw], ['neck2', hd[1] - c0 - 0.14, hd[0] + (y ? 0.255 : 0.19), 0.64, 0.245 * nw], ['head', hd[1] - c0 + 0.03, hd[0] + (y ? 0.27 : 0.19), hd[0] - 0.2, 0.225 * nw]] as [string, number, number, number, number][]).map(([n, z, ...r]) => [n, (y && z < 0.5 ? 0.5 + (z - 0.5) * 0.86 : z) + c0, ...r] as [string, number, number, number, number]),
    neck: [0.84 + c0, 0.92], head: hd,
    fore: [0.17 * hv, 0.155 * hv, 0.125 * leg, 0.115 * leg, 0.09 * leg, 0.085 * leg], hind: [0.22 * hv, 0.145 * leg, 0.12 * leg, 0.085 * leg, 0.08 * leg],
    fy: [0.4, 0.15, 0.06], hy: [0.42, 0.2, 0.06], fz: [0.06, -0.08, 0.0, 0.05], hz: [0.16, -0.12, 0.0],
    tail: { n: 8, y: 0.7, z: (y ? -0.89 : -1.12) + c0, len: c.tail * (y ? 0.85 : 1), r0: 0.13, r1: 0.03, dir: [0, -0.34, -1] },
  });
  // The tail is thick at the root and flat behind; it lies like an oar.
  for (let i = 1; i <= 8; i++) { const a = b.at('tail' + i), n = i < 8 ? b.at('tail' + (i + 1)) : add(a, [0, -0.3 * Y(c.tail) / 8 / 1.044, -Y(c.tail) / 8 / 1.044]), w = (t: number) => Y(c.tailW * (1.12 - 0.5 * t) * Math.sqrt(Math.max(0.02, 1 - t ** 6))), t0 = (i - 1) / 8, t1 = i / 8, fl = lerp(1.05, c.giant ? 1.9 : 1.6, smooth(0.1, 0.7, t0)); b.cone('tail' + i, a, n, w(t0) / fl * 1.15, w(t1) / fl * 1.15, { k: Y(i < 3 ? 0.09 : 0.03), flat: fl }); }
  b.both((s, N) => { web(b, 'toe' + N, Y(0.15 * leg), 0.92, c.skin, s); web(b, 'pto' + N, Y(0.16 * leg), 1.25, c.skin, s); });
  // ---- head: flat above, broad, very short muzzle; lengths in head lengths ----
  const o = add(b.at('head'), [0, 0, 0]), P = 0.1, hs = headSpace(o, L, P), { H, R, T, D, sec } = hs, sk = c.skull, k = 0.06 * L, short = y ? 0.6 : 0.78, Z = (z: number) => (z < 0.5 ? z : 0.5 + (z - 0.5) * short);
  b.loft(-P, [sec(-0.18, 0.29, -0.3, 0.33 * sk), sec(0.05, 0.315, -0.33, 0.365 * sk), sec(0.26, 0.31, -0.32, 0.37 * sk), sec(0.44, 0.285, -0.29, 0.335 * sk), sec(Z(0.62), 0.235, -0.265, 0.285 * sk, 2.3), sec(Z(0.78), 0.165, -0.245, 0.245 * sk, 2.4), sec(Z(0.9), 0.115, -0.215, 0.21 * sk, 2.5), sec(Z(0.97), 0.075, -0.17, 0.155 * sk, 2.4)], 0.1 * L, 0.05 * L, { k: k * 1.5 });
  b.j('jaw', 'head', H(0, -0.12, 0.2)); b.j('mouth', 'head', H(0, -0.19, Z(0.98)));
  b.loft(-P, [sec(0.1, -0.08, -0.36, 0.28 * sk, 2.2, 'jaw'), sec(0.42, -0.1, -0.36, 0.25 * sk, 2.2, 'jaw'), sec(Z(0.7), -0.1, -0.335, 0.19 * sk, 2.3, 'jaw'), sec(Z(0.86), -0.1, -0.295, 0.13 * sk, 2.2, 'jaw')], 0.1 * L, 0.05 * L, { k: 0.02 * L });
  b.both((q, N) => {
    // broad whisker pads, cheeks, a low ridge over the eye
    b.ell('head', H(0.115 * sk * q, -0.11, Z(0.875)), R(0.125 * sk, 0.105, 0.125), T(0.05, q * 0.3, 0), { k: k * 0.5 }); b.ell('head', H(0.25 * sk * q, -0.08, 0.36), R(0.13, 0.17, 0.2), T(0, 0, 0), { k: k * 1.3 }); 
    const eb = H(0.345 * sk * q, 0.13, 0.1); b.j('ear' + N, 'head', eb); b.ell('ear' + N, H(0.325 * sk * q, 0.13, 0.09), R(0.06, 0.09, 0.08), T(0, 0, 0), { k: k }); b.ear('ear' + N, H(0.335 * sk * q, 0.07, 0.1), D(0.82 * q, 0.42, -0.45), D(0.42 * q, 0.05, 0.9), 0.165 * L * (y ? 1.12 : 1), 0.088 * L * (y ? 1.12 : 1), mix(c.coat, [0.05, 0.04, 0.035], 0.35), mix(c.skin, c.coat, 0.3), 1, 0.75, undefined, { fur: c.hair * 0.3, bend: 0.15, inside: 0.02 * L, edge: c.coat });
    // stiff whiskers in five rows, tufts over the eye and on the cheek
    for (let i = 0; i < 30; i++) { const row = i % 5, u = Math.floor(i / 5) / 5, j = ((i * 7) % 5) / 5; b.strand('head', H((0.13 + 0.09 * u) * sk * q, -0.04 - row * 0.032, Z(0.95 - u * 0.2)), D(0.9 * q, -0.28 - row * 0.1, 0.12 - u * 0.75), (0.3 + 0.38 * u) * L * (0.7 + 0.45 * j), 0.00042 * (0.6 + 0.4 * f), [0.62, 0.55, 0.44], 0.12, 0.2); }
    for (let i = 0; i < 5; i++) b.strand('head', H((0.17 + 0.012 * i) * q, 0.27, 0.56 - 0.02 * i), D(0.5 * q + 0.12 * i * q, 0.8, 0.1 - 0.12 * i), (0.2 + 0.03 * i) * L, 0.0004, [0.4, 0.34, 0.27], 0.4, 0.2); for (let i = 0; i < 4; i++) b.strand('head', H(0.36 * sk * q, -0.1 - 0.03 * i, 0.4), D(0.8 * q, -0.3, -0.5), 0.22 * L, 0.0004, [0.5, 0.44, 0.35], 0.3, 0.2);
    // canines
    b.tube('head', [H(0.082 * sk * q, -0.1, Z(0.86)), H(0.084 * sk * q, -0.18, Z(0.87)), H(0.08 * sk * q, -0.235, Z(0.85))], [0.024 * L, 0.018 * L, 0.003 * L], [0.8, 0.74, 0.6], M.horn, 8); b.tube('jaw', [H(0.066 * sk * q, -0.255, Z(0.87)), H(0.068 * sk * q, -0.17, Z(0.885)), H(0.064 * sk * q, -0.11, Z(0.87))], [0.022 * L, 0.016 * L, 0.003 * L], [0.8, 0.74, 0.6], M.horn, 8);
  });
  if (c.nose) { b.ell('head', H(0, 0.052, Z(0.985)), R(0.1 * sk, 0.05, 0.035), T(0.7, 0, 0), { k: 0.02 * L, mat: M.skin, col: [0.03, 0.023, 0.022], fur: 0 }); b.ell('head', H(0, 0.0, Z(1.0)), R(0.035, 0.05, 0.022), T(0.1, 0, 0), { k: 0.016 * L, mat: M.skin, col: [0.03, 0.023, 0.022], fur: 0 }); }
  else b.ell('head', H(0, 0.03, Z(0.985)), R(0.105 * sk, 0.06, 0.045), T(0.35, 0, 0), { k: 0.02 * L, fur: 0.12 });
  // nostrils: big slits that open to the front and side
  b.both((q) => b.ell('head', H(0.06 * sk * q, 0.02, Z(1.02)), R(0.034, 0.023, 0.075), T(-0.1, q * 0.45, q * 0.5), { cut: true, k: 0.012 * L, mat: M.wet, col: [0.012, 0.009, 0.008] }));
  const rel = (p: V3): V3 => { const q = hs.rel(p); return q[2] < 0.5 ? q : [q[0], q[1], 0.5 + (q[2] - 0.5) / short]; }, line = (z: number) => -0.2 - 0.03 * Math.sin(Math.PI * smooth(0.98, 0.62, z)) - 0.05 * smooth(0.9, 0.6, z), streak = (p: V3) => Math.sin(Math.abs(p[0]) * 62 / f + 1.6 * Math.sin(p[1] * 24 / f + 0.7)) * 0.6 + Math.sin(p[1] * 58 / f + 2.2 * Math.sin(Math.abs(p[0]) * 40 / f)) * 0.45, wob = (p: V3) => Math.sin(p[0] * 90 / f + 1.3 * Math.sin(p[1] * 70 / f)) * 0.5 + Math.sin(p[1] * 130 / f + p[2] * 60 / f + 2 * Math.sin(p[0] * 47 / f)) * 0.5;
  const face = (p: V3): RGB => { const [x, u, z] = rel(p); let col = mix(c.coat, c.under, (c.giant ? 0.25 * smooth(0.02, -0.2, u) : smooth(0.05, -0.14, u + 0.012 * wob(p) - 0.1 * smooth(0.5, 0.2, z) * (x > 0.2 ? 1 : 0)))); const lips = smooth(0.62, 0.78, z) * smooth(-0.07, -0.15, u + 0.02 * wob(p)); col = mix(col, c.lip, lips * (c.giant ? 0.85 : 0.7)); if (c.giant) col = mix(col, c.cream, smooth(0.4, 0.6, wob(p) * 0.35 + 0.75 * smooth(-0.14, -0.24, u)) * smooth(0.2, 0.4, z)); col = mix(col, [0.03, 0.022, 0.02], 0.85 * smooth(0.012, 0.005, Math.abs(u - line(z))) * smooth(0.62, 0.74, z)); if (z > 0.66 && x > 0.05) { const a = (u + 0.05) / 0.032, r = Math.round(a), q = (z - 0.012 * r) / 0.045; if (r <= 1 && r >= -4) col = mix(col, [0.02, 0.015, 0.013], 0.75 * smooth(0.3, 0.12, Math.hypot(a - r, q - Math.round(q)))); } return mix(col, [0.03, 0.024, 0.02], c.nose ? 0 : smooth(0.13, 0.06, Math.hypot(x - 0.03, (u - 0.03) * 1.3)) * smooth(0.9, 0.96, z) * 0.8); };
  b.bare = [1.02, 0.95, 1.6]; sight(b, H(0.185 * sk, 0.165, Z(0.655)), D(0.52, 0.36, 0.78), 0.047 * L * (y ? 1.2 : 1), { iris: c.iris, lid: [0.03, 0.022, 0.018], open: [0.44, 0.42], irisR: 0.95, tilt: 0.1, rim: [0.015, 0.011, 0.01], wide: 1.25, deep: 0.8, furred: { col: (p) => mix(face(p), [0.03, 0.022, 0.018], 0.15), len: c.hair * 0.2, rim: 0.12, gaze: D(0.42, 0.2, 0.88), gloss: true } });
  b.hinge = (p) => { const [, u, z] = rel(p); if (z < 0.1 || u > 0.12) return null; if (z > 0.62) return u < line(z) ? 1 : 0; const w = lerp(0.16, 0.002, smooth(0.42, 0.62, z)); return smooth(w, -w, u - line(z)) * smooth(0.12, 0.5, z); }; mouth(b, (x, u, z) => H(x * 0.78, u, z), Z, line);
  b.fine = [{ axis: 2, from: o[2] + 0.45 * L, to: o[2] + 1.08 * L, k: 0.42 }, { axis: 1, from: 0, to: 0.13 * S, k: 0.42 }, { axis: 1, from: o[1] - 0.42 * L, to: o[1] + 0.3 * L, k: 0.62 }];
  b.paint = (p, n, bone) => {
    if (HEAD.test(bone)) return face(p); const u = p[1] / S, z = p[2] / S - c0, x = Math.abs(p[0]) / S; let col = mix(c.coat, c.under, smooth(0.1, -0.7, n[1]) * smooth(0.85, 0.45, u) * (c.giant ? 0.3 : 0.75)); const front = smooth(0.15, 0.6, n[2] * 0.8 - n[1] * 0.75) * smooth(0.55, 0.8, z) * (LEGS.test(bone) ? 0 : 1) * smooth(0.42, 0.55, u) * smooth(0.29, 0.21, x);
    // the giant otter's own mark: cream blotches down both sides of the throat, breaking up on the breast
    if (c.giant) col = mix(col, c.cream, front * smooth(0.16, 0.26, streak(p) * 0.6 + smooth(0.24, 0.1, Math.abs(x - 0.13)) * 0.75 - smooth(0.72, 0.4, u) * 0.7 - 0.36)); else col = mix(col, c.cream, Math.max(front, smooth(0.55, 0.9, z) * smooth(0.35, -0.1, n[1])) * 0.95 * smooth(0.4, 0.6, u));
    return mix(col, mix(c.coat, c.skin, 0.7), FOOT.test(bone) ? smooth(0.26, 0.09, u) : LEGS.test(bone) ? 0.35 * smooth(0.4, 0.15, u) : 0);
  };
  b.mark = (_p, _n, bone) => [0, 0, /^(spine|chest|hips)/.test(bone) ? 1 : 0, 0.5];
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) { const [, u, z] = rel(p); return lerp(1, 0.24, smooth(-0.1, 0.75, z)) * (/^ear/.test(bone) ? 0.4 : 1) * (u > 0 ? 0.85 : 1); } void n; return FOOT.test(bone) ? lerp(0.08, 0.6, smooth(0.1, 0.24, p[1] / S)) : LEGS.test(bone) ? 0.65 : /^tail/.test(bone) ? 0.7 : 1; };
  b.comb = (p, _n, bone) => { if (!/^(head|jaw|eye|lid|mouth|neck|chest)/.test(bone)) return null; const [x, u, z] = rel(p), k = smooth(-1.1, 0.1, z); if (k < 1) return norm(D(Math.sign(p[0]) * 0.2 * k * Math.min(1, x * 12), 0.1 * k - 0.35 * lerp(smooth(0.5, -0.7, u), smooth(0.05, -0.2, u), k), -1)); return norm(D(Math.sign(p[0]) * (0.2 + 1.1 * smooth(0.7, 0.95, z)) * Math.min(1, x * 12), z > 0.7 && u < 0.02 ? -0.5 : 0.1 - 0.35 * smooth(0.05, -0.2, u), -1)); };
  const front = /^(head|jaw|eye|lid|ear|mouth|neck)/; b.thick = (p, _n, bone) => { const z = front.test(bone) ? rel(p)[2] : -9; return LEGS.test(bone) ? 1.3 : 1 + smooth(-0.4, 0.3, z) + 2.5 * smooth(0.4, 0.7, z); }; b.slim = (p, _n, bone) => (front.test(bone) ? lerp(1, 0.6, smooth(-0.3, 0.7, rel(p)[2])) : 1); b.hair = { n: y ? 110000 : 126000, w: 0.00078 * (0.55 + 0.45 * f) * (c.sh / 0.32), lift: y ? 0.2 : 0.12, curl: 0.06, fine: 0.3 }; b.locks = 0.0075 * (0.6 + 0.4 * f); void sat; return b;
}
export const OTTERS: Record<string, Def> = {
  otter: { pattern: 19, dark: [0, 0, 0], rough: 0.62, gait: { spine: 1.8, bounce: 1.4, up: 1.05, stand: [-0.12, 0.1, 0.1, -0.08], rest: [0.42, 0.42], dip: [0.6, 0.3, 0.2], tail: { up: 0.12, sway: 0.1, droop: 0.02 } }, build: (y) => otter({ sh: 0.32, L: 0.195, coat: [0.054, 0.039, 0.031], under: [0.09, 0.062, 0.047], lip: [0.42, 0.29, 0.19], cream: [0.8, 0.6, 0.4], skin: [0.03, 0.024, 0.023], iris: [0.06, 0.03, 0.017], heavy: 1, neck: 1.06, skull: 1, tail: 2.0, tailW: 0.195, nose: 0, giant: true, hair: 0.0085 }, y) },
  otter2: { pattern: 19, dark: [0, 0, 0], rough: 0.62, gait: { spine: 1.8, bounce: 1.4, up: 1.05, stand: [-0.12, 0.1, 0.1, -0.08], rest: [0.42, 0.42], dip: [0.6, 0.3, 0.2], tail: { up: 0.12, sway: 0.1, droop: 0.02 } }, build: (y) => otter({ sh: 0.27, L: 0.148, coat: [0.088, 0.067, 0.055], under: [0.29, 0.245, 0.2], lip: [0.46, 0.38, 0.3], cream: [0.34, 0.275, 0.22], skin: [0.07, 0.052, 0.047], iris: [0.045, 0.024, 0.014], heavy: 0.98, neck: 0.94, skull: 0.93, tail: 1.9, tailW: 0.165, nose: 1, giant: false, hair: 0.009 }, y) },
};
