import { Body, M, add, cross, dot, mixV, norm, sub, type RGB, type Sec, type V3 } from './sdf';
import { beast, headSpace, sight } from './beast';
import { relief } from './hoofed';
import { clamp, lerp, rng, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Smooth curve through points, t 0..1. */
const curve = (p: number[][], t: number): number[] => { const n = p.length - 1, x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), u = x - i, g = (k: number) => p[clamp(k, 0, n)], u2 = u * u, u3 = u2 * u; return p[0].map((_, c) => 0.5 * (2 * g(i)[c] + (g(i + 1)[c] - g(i - 1)[c]) * u + (2 * g(i - 1)[c] - 5 * g(i)[c] + 4 * g(i + 1)[c] - g(i + 2)[c]) * u2 + (3 * g(i)[c] - g(i - 1)[c] - 3 * g(i + 1)[c] + g(i + 2)[c]) * u3)); };
export const GIANT: Record<string, Def> = {};

/** Pillar foot: a cushion that spreads under the weight, flat sole, nails at the front edge. */
function pillar(b: Body, bone: string, r: number, nails: number) {
  const t = b.at(bone), y = t[1]; b.cone(bone, [t[0], y * 1.7, t[2] - r * 0.08], [t[0], y * 0.62, t[2] + r * 0.05], r * 0.98, r * 1.1, { k: r * 0.3 }); b.ell(bone, [t[0], y * 0.5, t[2] + r * 0.12], [r * 1.12, y * 0.62, r * 1.24], [0, 0, 0], { k: r * 0.15 });
  for (let i = 0; i < nails; i++) { const a = (i - (nails - 1) / 2) * (2.1 / nails), e: V3 = [t[0] + Math.sin(a) * r * 1.08, y * 0.42, t[2] + r * 0.1 + Math.cos(a) * r * 1.2]; b.ell(bone, add(e, [0, y * 0.12, 0]), [r * 0.27, y * 0.46, r * 0.14], [-0.25, a, 0], { k: r * 0.05 }); b.ell(bone, add(e, [Math.sin(a) * r * 0.05, 0, Math.cos(a) * r * 0.05]), [r * 0.215, y * 0.36, r * 0.13], [-0.25, a, 0], { k: r * 0.012, mat: M.horn, col: [0.34, 0.28, 0.21] }); }
  b.ell(bone, [t[0], -y * 1.0, t[2]], [r * 5, y * 1.0, r * 5], [0, 0, 0], { cut: true, k: r * 0.1 });
}

/** Forest elephant ear: a thin sheet that grows from a slanting root on the head. Soft ribs run out from the root, the free edge is wavy, the top rim folds over. pts = [backwards, up] in shoulder heights. */
function earSheet(b: Body, S: 'R' | 'L', q: number, root: [V3, V3], pts: number[][], k: number, out: V3, col: (r: number, t: number, front: boolean, rib: number, p: V3, n: V3) => RGB, seed: number, f: number) {
  const bone = b.id('ear' + S), A = 36, B = 144, bk = norm(out), n = norm(cross([0, 1, 0], bk)), nn: V3 = n[0] * q < 0 ? [-n[0], -n[1], -n[2]] : n, rr = rng(seed), ph = [rr() * 6, rr() * 6, rr() * 6], O = root[0];
  const ribs = (r: number, t: number) => 0.55 * Math.sin(t * 58 + ph[0] + Math.sin(t * 11 + ph[1]) * 2 + Math.sin(r * 4 + ph[2])) + 0.45 * Math.sin(t * 121 + ph[1] + Math.sin(t * 17 + ph[0]) * 2.2 + r * 2.5);
  const J = 0.2, hd = b.id('head'), skin = Array.from({ length: B + 1 }, (_, j) => { const t = j / B, p = mixV(root[0], root[1], smooth(0, 1, t) * 0.5 + t * 0.5); return b.onSkin(add(add(p, bk, -0.055 * k), nn, 0.05 * k)); });
  // the first part bends off the cheek, tangent to it, so no edge shows where the ear begins
  const at = (i: number, j: number): V3 => { const r = i / A; if (r >= J) return sheet(r, j); const u = r / J, e = sheet(J, j), s = skin[j], c = add(mixV(s, e, 0.55), nn, 0.012 * k); return add(mixV(mixV(s, c, u), mixV(c, e, u), u), nn, -0.004 * k * (1 - u) * (1 - u)); };
  const sheet = (r: number, j: number): V3 => {
    const t = j / B, e = curve(pts, t).map((v) => v * (1 + 0.018 * Math.sin(t * 37 + ph[0]) * Math.sin(t * 13 + ph[1]) + 0.01 * Math.sin(t * 83 + ph[2]))), rt = mixV(root[0], root[1], smooth(0, 1, t) * 0.5 + t * 0.5), E = add(add(O, bk, e[0] * k), [0, 1, 0], e[1] * k), p = mixV(rt, E, r), rib = ribs(r, t);
    // hollow behind the root, then the sheet swings back; ripples grow towards the edge; the top rim rolls inwards
    const d = 0.05 * Math.sin(Math.PI * Math.pow(r, 0.7)) * lerp(0.35, 1, smooth(0.1, 0.5, t)) + 0.0013 * rib * smooth(0.15, 0.55, r) * smooth(1.05, 0.8, r) + 0.02 * r * r * r * Math.sin(t * 21 + ph[2]) + 0.012 * r * r * r * Math.sin(t * 47 + ph[1]) - 0.05 * smooth(0.78, 1, r) * smooth(0.42, 0.1, t) + 0.03 * r * r * smooth(0.6, 1, t);
    return add(p, nn, d * k);
  };
  for (const side of [1, -1]) {
    const s0 = b.ex.length, P: V3[] = []; for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const r = i / A; P.push(add(at(i, j), nn, side < 0 ? -(0.009 * (1 - r) + 0.0028) * k * Math.sqrt(Math.max(0, 1 - Math.pow(r, 12))) : 0)); }
    const g = (i: number, j: number) => P[clamp(i, 0, A) * (B + 1) + clamp(j, 0, B)];
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const r = i / A, t = j / B; let m = norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)))); if (!Number.isFinite(m[0]) || Math.hypot(...m) < 0.5) m = nn; if (dot(m, nn) * side < 0) m = [-m[0], -m[1], -m[2]];
      const rib = ribs(r, t); const v = b.vert(g(i, j), m, col(r, t, side > 0, rib, g(i, j), m), M.skin, bone, 0, side > 0 ? 1 : lerp(0.5, 1, smooth(0, 0.25, r)), bk, [-0.45 * smooth(0.1, 0.5, r), 0.25 * smooth(0.4, 0.1, r), 0, f * lerp(1, 0.8, smooth(0.1, 0.5, r))]); if (r < J) b.ex[v].more = [[hd, 1 - r / J]]; }
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = s0 + i * (B + 1) + j; b.exI.push(a, a + 1, a + B + 1, a + 1, a + B + 2, a + B + 1); }
  }
}

/** African forest elephant. All numbers are read off side and front photos, in shoulder heights. */
function elephant(y: boolean): Body {
  const b = new Body(), f = y ? 0.46 : 1, S = 2.35 * f; b.defMat = M.skin; b.voxel = 0.032 * f; b.furLen = 0;
  if (!y) beast(b, { sh: S, zf: 0.42, zr: -0.32, hh: 1.0, caps: [0.075, 0.05], k: 0.1,
    trunk: [['hips', -0.47, 0.86, 0.485, 0.132], ['hips', -0.42, 0.935, 0.455, 0.158], ['hips', -0.3, 1.025, 0.42, 0.196], ['spine', -0.16, 1.03, 0.355, 0.228], ['spine', 0.02, 0.975, 0.325, 0.246], ['chest', 0.19, 0.955, 0.375, 0.226], ['chest', 0.35, 0.995, 0.455, 0.188], ['neck1', 0.46, 0.98, 0.51, 0.16], ['neck2', 0.55, 0.985, 0.56, 0.15]], neck: [0.8, 0.46], head: [0.71, 0.76],
    fore: [0.125, 0.088, 0.08, 0.062, 0.056, 0.063], hind: [0.13, 0.082, 0.073, 0.054, 0.062], stance: 0.13, hstance: 0.125, fy: [0.45, 0.13, 0.035], hy: [0.42, 0.13, 0.035], fz: [0.05, -0.035, -0.015, 0.0], hz: [0.045, -0.045, -0.025],
    tail: { n: 5, y: 0.82, z: -0.53, len: 0.52, r0: 0.021, r1: 0.0085, dir: [0, -1, -0.12] } });
  else beast(b, { sh: S, zf: 0.29, zr: -0.24, hh: 1.0, caps: [0.07, 0.05], k: 0.1,
    trunk: [['hips', -0.35, 0.905, 0.52, 0.142], ['hips', -0.3, 0.96, 0.48, 0.17], ['hips', -0.2, 1.02, 0.45, 0.205], ['spine', -0.08, 1.025, 0.43, 0.22], ['spine', 0.06, 1.0, 0.44, 0.22], ['chest', 0.18, 0.975, 0.47, 0.205], ['chest', 0.3, 0.97, 0.5, 0.18], ['neck1', 0.38, 0.965, 0.53, 0.155], ['neck2', 0.46, 0.965, 0.58, 0.14]], neck: [0.8, 0.38], head: [0.7, 0.6],
    fore: [0.13, 0.092, 0.082, 0.07, 0.061, 0.065], hind: [0.135, 0.09, 0.08, 0.061, 0.064], stance: 0.125, hstance: 0.12, fy: [0.43, 0.13, 0.038], hy: [0.4, 0.13, 0.038], fz: [0.04, -0.035, -0.015, 0.0], hz: [0.05, -0.045, -0.025],
    tail: { n: 5, y: 0.84, z: -0.405, len: 0.4, r0: 0.018, r1: 0.008, dir: [0, -1, -0.12] } });
  b.both((_q, N) => { pillar(b, 'toe' + N, (y ? 0.071 : 0.067) * S, 5); pillar(b, 'pto' + N, (y ? 0.069 : 0.063) * S, 4); });
  // what shows under the skin: blade with its upper edge, upper arm, elbow, last ribs, flank, hip bone, thigh, fold from the flank to the knee
  { const s = y ? 0.74 : 1, m = y ? 0.6 : 1, F = y ? 0.29 : 0.42, H = y ? -0.24 : -0.32, at = (l: [string, number, number, number, number, number, number, number?][]) => relief(b, S, l.map(([n, u, z, ry, rz, d, kk, t]) => [n, u, z, ry, rz * s, d * m, kk, t]));
    at([['chest', 0.66, F - 0.215 * s, 0.24, 0.06, 0.032, 0.045, 0.2], ['spine', 0.72, H + 0.16 * s, 0.2, 0.085, 0.034, 0.065, -0.3], ['hips', 0.53, H + 0.125 * s, 0.13, 0.035, 0.028, 0.03, 0.3], ['chest', 0.52, F - 0.14 * s, 0.09, 0.035, 0.024, 0.03]]);
    at([['chest', 0.82, F - 0.045 * s, 0.14, 0.045, -0.022, 0.035, 0.32], ['spine', 0.6, F - 0.36 * s, 0.19, 0.12, -0.012, 0.07, 0.25], ['hips', 0.89, H + 0.045 * s, 0.05, 0.065, -0.019, 0.05, 0.5]]);
    b.both((q, N) => { const V = (x: number, u: number, z: number): V3 => [x * q * S, u * S, z * S], K = 0.028 * S; b.ell('hum' + N, V(0.15, 0.545, F - 0.045 * s), [0.06 * S, 0.105 * S, 0.075 * s * S], [-0.35, 0, 0], { k: K * 1.4 }); b.ell('rad' + N, V(0.148, 0.455, F - 0.085 * s), [0.036 * S, 0.04 * S, 0.036 * S], [0, 0, 0], { k: K }); b.ell('rad' + N, V(0.14, 0.34, F - 0.03 * s), [0.052 * S, 0.095 * S, 0.062 * S], [0.08, 0, 0], { k: K });
      b.ell('fem' + N, V(0.13, 0.63, H - 0.005 * s), [0.088 * S, 0.19 * S, 0.115 * s * S], [0.16, 0, 0], { k: K * 1.5 }); b.ell('tib' + N, V(0.13, 0.4, H + 0.062 * s), [0.05 * S, 0.055 * S, 0.042 * S], [0, 0, 0], { k: K }); b.ell('tar' + N, V(0.122, 0.165, H - 0.085 * s), [0.034 * S, 0.045 * S, 0.034 * S], [0, 0, 0], { k: K * 0.9 }); b.cone('hips', V(0.185, 0.5, H + 0.2 * s), V(0.16, 0.4, H + 0.085 * s), 0.032 * S, 0.022 * S, { k: K * 1.2 }); });
    b.cone('spine', [0, (y ? 1.0 : 1.008) * S, H * S], [0, (y ? 0.975 : 0.955) * S, (F - 0.3 * s) * S], 0.034 * S, 0.026 * S, { k: 0.03 * S }); }
  // ---- head: v and z from the head joint ----
  const hj: V3 = [0, 0.8 * S, (y ? 0.46 : 0.56) * S], hs = headSpace(hj, S, 0), { H, R, T, D } = hs, k = 0.03 * S, grey: RGB = [0.128, 0.108, 0.093], tan: RGB = [0.22, 0.17, 0.122], dark: RGB = [0.07, 0.058, 0.05], pink: RGB = [0.23, 0.135, 0.11];
  const trunkY = hj[1] - 0.12 * S;
  b.paint = (p, n, bone) => { const u = p[1] / S, m = Math.sin(p[0] * 5.1 / f + 1) * Math.sin(p[1] * 4.3 / f) * Math.sin(p[2] * 3.7 / f + 2); let c = mix(grey, tan, clamp(0.3 + 0.5 * smooth(0.0, 0.95, n[1]) + 0.25 * m, 0, 1)); c = mix(c, dark, 0.75 * smooth(0.34 + 0.05 * m, 0.08, u)); if (/^trunk/.test(bone)) c = mix(c, dark, 0.75 * smooth(trunkY, trunkY - 0.3 * S, p[1])); if (bone === 'jaw') c = mix(c, pink, 0.25); if (/^(spine|hips)/.test(bone)) c = mix(c, dark, 0.2 * smooth(-0.3, -0.9, n[1])); return y ? mix(c, [0.085, 0.066, 0.055], 0.55) : c; };
  const sk: number[][] = y ? [[-0.05, 0.165, -0.2, 0.142], [0.02, 0.19, -0.225, 0.158], [0.09, 0.185, -0.24, 0.162], [0.15, 0.155, -0.24, 0.152], [0.2, 0.09, -0.225, 0.13], [0.24, 0.0, -0.2, 0.1]] : [[-0.07, 0.17, -0.22, 0.14], [0.03, 0.182, -0.235, 0.15], [0.13, 0.165, -0.245, 0.15], [0.21, 0.13, -0.24, 0.14], [0.28, 0.075, -0.22, 0.125], [0.33, 0.01, -0.2, 0.105]];
  b.loft(0, sk.map(([z, t, bt, w]) => hs.sec(z, t, bt, w, 2.6)), 0.04 * S, 0.04 * S, { k: k * 1.6 });
  // ---- trunk: hangs from the brow; bones sit at equal steps along the middle line ----
  const N = 10, mid = y ? [[0.185, 0.0], [0.25, -0.09], [0.292, -0.18], [0.312, -0.28], [0.34, -0.37], [0.375, -0.45], [0.42, -0.52]] : [[0.275, 0.0], [0.352, -0.09], [0.415, -0.18], [0.45, -0.28], [0.472, -0.39], [0.485, -0.5], [0.492, -0.6], [0.495, -0.7]];
  const fine = Array.from({ length: 401 }, (_, i) => curve(mid, i / 400)), len = fine.map((_, i) => (i ? Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]) : 0)); for (let i = 1; i < 401; i++) len[i] += len[i - 1]; const s0 = y ? 0.09 : 0.11, on = (s: number) => { let i = 0; while (i < 399 && len[i + 1] < s) i++; const t = clamp((s - len[i]) / (len[i + 1] - len[i]), 0, 1); return [lerp(fine[i][0], fine[i + 1][0], t), lerp(fine[i][1], fine[i + 1][1], t)]; }, step = (len[400] - s0) / N;
  b.j('jaw', 'head', H(0, -0.14, y ? 0.08 : 0.12)); b.j('mouth', 'head', H(0, -0.2, y ? 0.2 : 0.32)); let prev = 'head'; for (let i = 0; i < N; i++) { const p = on(s0 + step * i); b.j('trunk' + (i + 1), prev, H(0, p[1], p[0])); prev = 'trunk' + (i + 1); } b.meta.trunkSeg = step * S;
  const rad = (t: number) => (y ? curve([[0.1, 0.075], [0.082, 0.07], [0.06, 0.055], [0.048, 0.044], [0.038, 0.036], [0.031, 0.03], [0.026, 0.026]], t) : curve([[0.1, 0.088], [0.088, 0.08], [0.066, 0.062], [0.054, 0.05], [0.044, 0.042], [0.036, 0.035], [0.029, 0.03], [0.022, 0.025]], t));
  const secs: Sec[] = []; for (let i = 0; i <= 16; i++) { const s = (len[400] * i) / 16, p = on(s), c = H(0, p[1], p[0]), [dep, wid] = rad(s / len[400]), j = Math.floor((s - s0) / step + 0.001) + 1; secs.push({ bone: s < s0 ? 'head' : 'trunk' + clamp(j, 1, N), p: [c[1], c[2]], w: wid * S, t: dep * S, b: dep * S * 0.92, n: 2.25 }); }
  b.loft(y ? -1.25 : -1.4, secs, 0.075 * S, 0.006 * S, { k: k * 1.3 });
  { const e = on(len[400]), tip = 'trunk' + N, dn = y ? 0.6 : 0.1; b.ell(tip, H(0, e[1] - 0.004, e[0] + 0.018), [0.011 * S, 0.012 * S, 0.008 * S], [-dn, 0, 0], { k: 0.01 * S }); b.ell(tip, H(0, e[1] - 0.002, e[0] - 0.017), [0.014 * S, 0.008 * S, 0.007 * S], [-dn, 0, 0], { k: 0.01 * S }); b.both((q) => b.ell(tip, H(0.0085 * q, e[1] - 0.006, e[0]), [0.006 * S, 0.016 * S, 0.0085 * S], [-dn, 0, 0], { cut: true, k: 0.004 * S, col: [0.05, 0.03, 0.03] })); }
  // ---- lower jaw with its pointed lip ----
  b.loft(-0.25, (y ? [[0.04, -0.13, -0.25, 0.085], [0.11, -0.15, -0.27, 0.068], [0.17, -0.18, -0.28, 0.046], [0.205, -0.205, -0.28, 0.026]] : [[0.1, -0.13, -0.25, 0.085], [0.18, -0.16, -0.265, 0.066], [0.25, -0.185, -0.262, 0.045], [0.3, -0.21, -0.258, 0.026]]).map(([z, t, bt, w]) => hs.sec(z, t, bt, w, 2.2, 'jaw')), 0.04 * S, 0.02 * S, { k: (y ? 0.032 : 0.02) * S });
  const E: V3 = y ? [0.13, -0.135, 0.185] : [0.128, -0.12, 0.265], tu = y ? 0 : 1;
  b.both((q, Q) => {
    // brow ridge, cheek bone, hollow of the temple, the sheath of the tusk
    b.ell('head', H((E[0] - 0.024) * q, E[1] + 0.034, E[2] + 0.01), R(0.026, 0.014, 0.05), T(0.4, q * 0.35, 0), { k: k * 1.3 }); b.ell('head', H((E[0] - 0.03) * q, E[1] - 0.045, E[2] - 0.05), R(0.035, 0.024, 0.075), T(0.25, q * 0.2, 0), { k: k * 1.6 }); b.ell('head', H(0.185 * q, 0.03, E[2] - 0.075), R(0.04, 0.06, 0.045), T(-0.3, 0, 0), { cut: true, k: 0.07 * S });
    b.cone('head', H(0.06 * q, E[1] + 0.02, E[2] + 0.07), H((y ? 0.062 : 0.08) * q, y ? -0.215 : -0.205, y ? 0.235 : 0.355), 0.045 * S, (y ? 0.026 : 0.029) * S, { k: k * 1.3 }); b.ell('head', H(0.085 * q, -0.13, y ? 0.06 : 0.1), R(0.06, 0.1, 0.095), T(), { k: k * 1.3 });
    if (tu) b.tube('head', [H(0.08 * q, -0.2, 0.352), H(0.089 * q, -0.24, 0.369), H(0.099 * q, -0.288, 0.39), H(0.103 * q, -0.333, 0.416), H(0.096 * q, -0.372, 0.447)], [0.0145 * S, 0.0142 * S, 0.012 * S, 0.0082 * S, 0.0018 * S], (t) => mix([0.2, 0.13, 0.07], [0.5, 0.39, 0.23], smooth(0, 0.35, t)), M.horn, 14);
    // ear and the thick ridge it grows from
    const r0 = H((y ? 0.125 : 0.125) * q, y ? 0.13 : 0.17, y ? 0.045 : 0.0), r1 = H((y ? 0.135 : 0.138) * q, y ? -0.15 : -0.17, y ? 0.09 : 0.12); b.cone('head', add(r0, [0, -0.02 * S, 0]), add(r1, [0, 0.03 * S, 0]), 0.016 * S, 0.012 * S, { k: 0.075 * S });
    b.j('ear' + Q, 'head', mixV(r0, r1, 0.5)); const w = y ? 0.86 : 1.12, pts = [[0.0, 0.0], [0.05, 0.065], [0.13, 0.095], [0.23, 0.08], [0.32, 0.02], [0.375, -0.07], [0.39, -0.17], [0.365, -0.275], [0.3, -0.36], [0.21, -0.42], [0.11, -0.45], [0.01, -0.445], [-0.07, -0.41], [-0.1, -0.345]].map(([a, u]) => [a * w, u * (y ? 0.88 : 1.08)]);
    earSheet(b, Q, q, [r0, r1], pts, S, [0.45 * q, 0, -0.89], (r, t, front, rib, p, n) => { const e = smooth(0.8, 1, r); let c = mix(front ? mix(grey, dark, 0.12) : grey, pink, front ? 0.16 * r : 0.05); c = mix(c, dark, 0.12 * smooth(0.0, 0.8, -rib) * smooth(0.1, 0.5, r)); void t; c = mix(c, pink, 0.25 * e); return mix(b.paint(p, n, 'head'), c, smooth(0.1, 0.45, r)); }, 5 + (q > 0 ? 1 : 2), f);
  });
  sight(b, H(E[0], E[1], E[2]), D(0.88, 0.02, 0.47), (y ? 0.0165 : 0.0122) * S, { iris: [0.055, 0.032, 0.017], lid: mix(grey, dark, 0.5), open: [0.42, 0.42], irisR: 0.8, tilt: -0.12, deep: 0.35, wide: 1.2, lids: { skin: mix(grey, dark, 0.5), margin: 0.3, crease: 0.24, hood: 0.14, bag: 0.12, folds: [4, 4], deep: 0.09, reach: [2.6, 2.4, 2.5, 2.4], lash: [24, 1.7, [0.03, 0.025, 0.022]] } });
  b.fine = [{ axis: 2, from: hj[2] + (y ? 0.1 : 0.16) * S, to: 9, k: 0.42 }, { axis: 1, from: 0, to: 0.07 * S, k: 0.55 }];
  const r = rng(31);
  // lashes, chin and trunk bristles, tail tuft; a calf is fuzzy all over
  b.both((q, Q) => { const e = b.at('eye' + Q), er = (y ? 0.0125 : 0.0088) * S; for (let i = 0; i < 28; i++) { const u = (i / 27) * 2 - 1; b.strand('lid' + Q, add(e, [q * er * (0.95 - 0.3 * Math.abs(u)), er * (0.5 - 0.25 * u * u), er * 1.0 * u + er * 0.2]), [q, -0.45 - 0.2 * r(), u * 0.5 + 0.2], er * (1.1 + 0.6 * r()), 0.0005 * (0.6 + 0.4 * f), [0.03, 0.022, 0.02], 0.2, 0.1); }
    for (let i = 0; i < 260; i++) { const t = b.at('tail5'), u = r(); b.strand('tail5', add(t, [q * 0.01 * f, -u * 0.2 * f, (r() - 0.5) * 0.02 * f]), [q * (0.12 + 0.1 * r()), -1, (r() - 0.5) * 0.3], (0.2 + 0.22 * r()) * f, 0.0022 * (0.5 + 0.5 * f), [0.025, 0.02, 0.018], 0.1, 0.1); } });
  for (let i = 0; i < 36; i++) { const u = r(), a = (r() - 0.5) * 2.6; const p = H(Math.sin(a) * 0.04, (y ? -0.27 : -0.24) - 0.01 * u, (y ? 0.1 : 0.16) + 0.1 * u); b.strand('jaw', p, [Math.sin(a) * 0.6, -1, 0.2 * r()], (0.02 + 0.06 * r()) * f, 0.0009 * (0.6 + 0.4 * f), dark, 0.6, 0.3); }
  const fuzz = y ? 4200 : 160; for (let i = 0; i < fuzz; i++) { const z = lerp(y ? -0.34 : -0.4, y ? 0.68 : 0.8, r()) * S, x = (r() - 0.5) * (y ? 0.36 : 0.24) * S, p = b.hit([x, 1.25 * S, z], [0, -1, 0], S); if (p[1] < 0.7 * S) continue; const hz = z / S - hj[2] / S; b.strand(hz > -0.03 ? 'head' : z > 0.36 * S ? 'neck1' : z > 0.12 * S ? 'chest' : z > -0.2 * S ? 'spine' : 'hips', p, [(r() - 0.5) * 0.8, 0.5, -0.8], (y ? 0.035 : 0.045) * (0.6 + 0.8 * r()), 0.0009, y ? [0.13, 0.07, 0.04] : dark, 0.75, 0.4 * (r() - 0.5)); }
  /** Rings (trunk), long folds (flank, neck), breathing, size of the skin grain. */
  b.mark = (p, _n, bone) => { const v = p[1] / S; if (/^trunk/.test(bone)) return [1, 0, 0, f]; if (/^(head|jaw|lid|eye)/.test(bone)) { const [, h, z] = hs.rel(p); return [bone === 'head' ? 1.1 * smooth(y ? 0.17 : 0.26, y ? 0.28 : 0.4, z) * smooth(0.02, -0.12, h) - 0.35 : -0.25, 0.25, 0, f]; } if (/^(rad|car|toe|tib|tar|pto|hum|fem)/.test(bone)) { const kn = smooth(0.09, 0.02, Math.abs(v - (/^(tib|tar|pto|fem)/.test(bone) ? 0.38 : 0.16))); return [Math.max(0.95 * kn, lerp(-0.55, -0.2, smooth(0.5, 0.2, v))), 0.7 * smooth(0.4, 0.55, v), 0, f]; } return [-0.3, /^neck/.test(bone) ? 1 : /^(chest|spine|hips)/.test(bone) ? lerp(0.15, 1, smooth(0.78, 0.5, v)) : 0, /^(spine|chest|hips)/.test(bone) ? 1 : 0, f]; };
  return b;
}
GIANT.elephant = { pattern: 0, dark: [0, 0, 0], rough: 80, gait: { walkOnly: true, bounce: 0.35, spine: 0, stride: 0.95, tail: { up: 0, sway: 0.16, droop: 0 } }, build: elephant };
