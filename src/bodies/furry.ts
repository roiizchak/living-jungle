import { Body, M, add, type RGB, type V3 } from './sdf';
import { beast, headSpace, sight } from './beast';
import { fleshEar, relief } from './hoofed';
import { lerp, rng, sat, smooth } from '../sim/rng';
import type { Def } from './species';

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const LEGS = /^(rad|car|toe|tib|tar|pto)/, LIMB = /^(hum|rad|car|toe|fem|tib|tar|pto)/, HEAD = /^(head|jaw|eye|lid|ear)/;
const norm3 = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** One fixed random value per place: gives every hair its own shade. */
const grain = (p: V3) => { const s = Math.sin(p[0] * 9127.1 + p[1] * 3111.7 + p[2] * 7474.7) * 43758.5453; return s - Math.floor(s); };
/** Hair on the legs lies downwards and forwards over the feet, u = height in shoulder heights. */
const down = (n: V3, u: number): V3 => { const g: V3 = [0, -1, lerp(-0.25, 1.1, smooth(0.13, 0.05, u))], d = g[1] * n[1] + g[2] * n[2]; return norm3([-n[0] * d, g[1] - n[1] * d, g[2] - n[2] * d]); };
/** Distance to the nearest eye in eye radii. */
const eyeDist = (b: Body, p: V3) => Math.min(9, ...b.eyes.map((e) => Math.hypot(p[0] - e.pos[0], p[1] - e.pos[1], p[2] - e.pos[2]) / e.r));
export const FURRY: Record<string, Def> = {};
/** Bare skin laid over the body as its own fine sheet, so its edge is a clean curve and not a row of grid cells. c = middle, d = outwards, rx / ry = half sizes, edge = outline at an angle, col = colour at (right, up) in half sizes. */
function leather(b: Body, bone: string, c: V3, d: V3, rx: number, ry: number, mat: number, edge: (a: number) => number, col: (u: number, v: number) => RGB, scale = 0.4) {
  const K = 26, N = 56, s0 = b.ex.length, id = b.id(bone), z = norm3(d), y0 = norm3([0 - z[0] * z[1], 1 - z[1] * z[1], 0 - z[2] * z[1]]), e = 0.0008, R = Math.max(rx, ry);
  for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) {
    const a = (i / N) * 6.28318, t = k / K, u = Math.cos(a) * edge(a) * t, v = Math.sin(a) * edge(a) * t, q: V3 = [c[0] + (y0[1] * z[2] - y0[2] * z[1]) * u * rx + y0[0] * v * ry + z[0] * R * 1.6, c[1] + (y0[2] * z[0] - y0[0] * z[2]) * u * rx + y0[1] * v * ry + z[1] * R * 1.6, c[2] + (y0[0] * z[1] - y0[1] * z[0]) * u * rx + y0[2] * v * ry + z[2] * R * 1.6];
    const p = b.hit(q, [-z[0], -z[1], -z[2]], R * 4), g = (x: V3) => b.dist(add(p, x, e)) - b.dist(add(p, x, -e)), n = norm3([g([1, 0, 0]), g([0, 1, 0]), g([0, 0, 1])]); b.vert(add(p, n, 0.0009 * (1 - 2.2 * smooth(0.86, 1, t))), n, col(u, v), mat, id, 0, 1, [0, -1, 0], [0, 0, 0, scale]);
  }
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = s0 + k * (N + 1) + i; b.exI.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
}

/** Mouth that is shut to a thin line and really opens: a dark line on the skin, jaw weights that split exactly there, and palate, floor and tongue inside. lip = height of the line at (x, z), w = its half width, z0 / z1 = corner and front. */
export function lips(b: Body, hs: ReturnType<typeof headSpace>, L: number, lip: (x: number, z: number) => number, w: number, z0: number, z1: number, col: RGB) {
  const n = 40, pts: V3[] = []; for (let i = 0; i <= n; i++) { const a = (i / n) * 2 - 1, x = w * Math.sin(a * 1.45), z = z1 - (z1 - z0) * Math.pow(Math.abs(a), 1.8); pts.push(b.onSkin(hs.H(x, lip(x, z), z))); }
  // the upper lip hangs a little over the lower one; the seam lies in its shadow
  if (L > 0.25) for (let i = 0; i < n; i++) { const f = Math.pow(Math.max(0, 1 - Math.abs(((i + 0.5) / n) * 2 - 1) ** 3), 0.6), a = add(pts[i], hs.D(0, 0.024, 0), L), e = add(pts[i + 1], hs.D(0, 0.024, 0), L); b.cone('head', b.onSkin(a), b.onSkin(e), 0.016 * L * f, 0.016 * L * f, { k: 0.03 * L }); }
  if (L > 0.25) for (let i = 0; i < n; i++) { const f = Math.pow(Math.max(0.02, 1 - Math.abs(((i + 0.5) / n) * 2 - 1) ** 4), 0.5); b.cone('head', add(pts[i], hs.D(0, -0.004, 0), L), add(pts[i + 1], hs.D(0, -0.004, 0), L), 0.009 * L * f, 0.009 * L * f, { cut: true, k: 0.018 * L, col }); }
  else b.tube('head', pts, pts.map((_, i) => L * 0.008 * Math.pow(Math.max(0, 1 - Math.abs((i / n) * 2 - 1) ** 4), 0.5)), col, M.skin, 6); // a groove would be finer than the grid
  b.hinge = (p) => { const [x, u, z] = hs.rel(p), d = u - lip(x, z); if (z < z0 - 0.4 || d > 0.25) return null; if (z > z0) return d < 0 ? 1 : 0; const s = lerp(0.002, 0.16, smooth(z0, z0 - 0.2, z)); return smooth(s, -s, d) * smooth(z0 - 0.4, z0 - 0.04, z); };
  const front = hs.rel(b.hit(hs.H(0, lip(0, z1), 1.6), hs.D(0, 0, -1), 3 * L))[2];
  for (const [bone, lift, top] of [['head', 0.022, 0], ['jaw', -0.022, 0], ['jaw', 0.006, 1]] as [string, number, number][]) {
    const id = b.id(bone), s0 = b.ex.length, N = 8, K = 10; for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const z = lerp(Math.min(z1, front) - (top ? 0.17 : 0.115), z0 - 0.14, k / K), s = (i / N) * 2 - 1, side = b.hit(hs.H(0.6, lip(w * 0.8, z), z), [-1, 0, 0])[0] / L, hw = top ? Math.min(0.07, side * 0.55) * Math.sqrt(sat(k / 2.5 + 0.12)) : side * lerp(0.9, 0.6, smooth(z0 + 0.06, z0 - 0.14, z)), dome = (lift < 0 ? -0.025 : 0.025) * (1 - s * s), dk = smooth(z0 + 0.22, z0 - 0.05, z); b.vert(hs.H(s * hw, lip(s * hw, z) + lift + dome, z), [0, bone === 'head' ? -1 : 1, 0], mix(top ? [0.36, 0.16, 0.15] : [0.24, 0.1, 0.095], [0.02, 0.008, 0.008], dk), M.mouth, id, 0, lerp(0.7, 0.2, dk)); }
    for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const q = s0 + k * (N + 1) + i; b.exI.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1); }
  }
}

/** Bear foot, flat on the ground: heel pad, five toes in an arc, long hooked claws. turn = how far it points inwards. */
function bearFoot(b: Body, bone: string, r: number, q: number, o: { claw: number; heel: number; turn: number }) {
  const rs = rng(5);
  const t = b.at(bone), y = t[1], c = Math.cos(o.turn), s = -Math.sin(o.turn) * q, P = (x: number, h: number, z: number): V3 => [t[0] + (x * c + z * s) * r, h * y, t[2] + (z * c - x * s) * r], ry = -o.turn * q;
  b.ell(bone, P(0, 0.95, 0.15), [r * 0.94, y * 1.02, r * 1.15], [0.1, ry, 0], { k: r * 0.45 }); b.ell(bone, P(0, 0.85, -o.heel * 0.6), [r * 0.74, y * 0.86, r * (0.5 + o.heel * 0.5)], [0, ry, 0], { k: r * 0.4 });
  for (let i = 0; i < 5; i++) {
    const u = (i - 2) / 2, x = u * 0.78, z = 1.2 - u * u * 0.32, a = ry + u * 0.16, d = (n: number, h: number): V3 => { const e = P(x, 0, z); return [e[0] + Math.sin(a) * n * r, h * y, e[2] + Math.cos(a) * n * r]; }, l = o.claw;
    b.ell(bone, d(-0.05, 0.75), [r * 0.215, y * 0.68, r * 0.44], [0.16, a, 0], { k: r * 0.07 }); b.ell(bone, d(0.32, 0.72), [r * 0.175, y * 0.52, r * 0.22], [0.2, a, 0], { k: r * 0.06 });
    b.tube(bone, [d(0.26, 0.85), d(0.44, 1.0), d(0.46 + l * 0.22, 1.0), d(0.46 + l * 0.44, 0.78), d(0.46 + l * 0.6, 0.42), d(0.46 + l * 0.66, 0.06)], [r * 0.075, r * 0.088, r * 0.08, r * 0.062, r * 0.036, r * 0.007], (k) => mix([0.05, 0.038, 0.032], [0.16, 0.125, 0.088], smooth(0.2, 0.75, k)), M.horn, 8, 1.35);
    for (let j = 0; j < 46; j++) { const v = rs() * 2 - 1, w = rs(), e = d(0.3 + 0.16 * w, 0.95 - 0.25 * v * v); b.strand(bone, [e[0] + v * r * 0.13, e[1], e[2]], [Math.sin(a) + v * 0.5, 0.15, Math.cos(a)], r * (0.16 + 0.16 * rs()), r * 0.013, [0.03, 0.024, 0.022], 0.3, 0.3 * v); }
  }
}

/** Sun bear: flat back, heavy shoulders, bowed forelegs on inturned feet, broad low head with a short pale muzzle. */
function bear(y: boolean): Body {
  const b = new Body(), f = y ? 0.45 : 1, S = 0.7 * f, leg = y ? 1.1 : 1; b.voxel = (y ? 0.0165 : 0.0145) * f; b.furLen = y ? 0.02 : 0.018;
  beast(b, { sh: S, zf: y ? 0.33 : 0.37, zr: y ? -0.3 : -0.35, hh: 0.97, caps: [0.07, 0.05], k: 0.085, legK: 0.6,
    trunk: y ? [['hips', -0.47, 0.82, 0.44, 0.16], ['hips', -0.41, 0.91, 0.43, 0.2], ['hips', -0.32, 0.965, 0.4, 0.235], ['spine', -0.16, 0.985, 0.37, 0.262], ['spine', 0.02, 0.98, 0.36, 0.27], ['chest', 0.2, 0.97, 0.38, 0.255], ['chest', 0.36, 0.985, 0.43, 0.225], ['neck1', 0.47, 0.995, 0.51, 0.205], ['neck2', 0.56, 1.01, 0.6, 0.2], ['head', 0.65, 1.02, 0.66, 0.19]] : [['hips', -0.52, 0.81, 0.47, 0.15], ['hips', -0.46, 0.91, 0.475, 0.18], ['hips', -0.36, 0.99, 0.465, 0.208], ['spine', -0.19, 1.015, 0.43, 0.225], ['spine', 0.02, 0.965, 0.4, 0.236], ['chest', 0.2, 0.975, 0.415, 0.222], ['chest', 0.38, 1.03, 0.47, 0.198], ['neck1', 0.54, 0.99, 0.57, 0.172], ['neck2', 0.66, 0.955, 0.645, 0.155], ['head', 0.78, 0.965, 0.7, 0.155]], neck: y ? [0.79, 0.47] : [0.8, 0.55], head: y ? [0.87, 0.6] : [0.85, 0.74],
    fore: [0.215, 0.15, 0.1 * leg, 0.083 * leg, 0.07 * leg, 0.072 * leg], hind: [0.175, 0.12, 0.106 * leg, 0.08 * leg, 0.078 * leg], stance: 0.15, hstance: 0.145, fy: [0.4, 0.1, 0.045], hy: [0.4, 0.105, 0.045], fz: [0.07, -0.055, -0.045, 0.03], hz: [0.06, -0.125, -0.04],
    tail: { n: 1, y: 0.72, z: y ? -0.48 : -0.56, len: 0.045, r0: 0.026, r1: 0.018, dir: [0, -0.6, -1] } });
  b.both((q, N) => { bearFoot(b, 'toe' + N, 0.088 * S * leg, q, { claw: y ? 1.0 : 1.5, heel: 0.7, turn: 0.3 }); bearFoot(b, 'pto' + N, 0.082 * S * leg, q, { claw: y ? 0.6 : 0.8, heel: 1.5, turn: 0.08 }); });
  { const s = y ? 0.8 : 1, m = y ? 0.6 : 1, F = y ? 0.33 : 0.37, G = y ? -0.3 : -0.35; relief(b, S, ([['chest', 0.7, F - 0.215 * s, 0.2, 0.06, 0.028, 0.05, 0.2], ['spine', 0.68, G + 0.2 * s, 0.18, 0.08, 0.028, 0.07, -0.3], ['hips', 0.5, G + 0.145 * s, 0.1, 0.035, 0.03, 0.025, 0.3], ['chest', 0.53, F - 0.15 * s, 0.09, 0.03, 0.028, 0.025], ['chest', 0.86, F - 0.05 * s, 0.13, 0.05, -0.028, 0.03, 0.32], ['chest', 0.6, F - 0.01, 0.12, 0.08, -0.022, 0.035, -0.3], ['hips', 0.9, G + 0.04 * s, 0.045, 0.06, -0.022, 0.035, 0.4], ['hips', 0.66, G - 0.03 * s, 0.17, 0.1, -0.022, 0.05, 0.1]] as [string, number, number, number, number, number, number, number?][]).map(([n, u, z, ry, rz, d, k, t]) => [n, u, z, ry, rz * s, d * m, k, t]));
    b.both((q, N) => { b.ell('rad' + N, [b.at('rad' + N)[0] + q * 0.01 * S, 0.4 * S, (F - 0.1 * s) * S], [0.045 * S, 0.045 * S, 0.045 * S], [0, 0, 0], { k: 0.03 * S }); b.ell('rad' + N, [b.at('rad' + N)[0], 0.3 * S, (F - 0.03 * s) * S], [0.082 * S, 0.1 * S, 0.09 * S], [0.1, 0, 0], { k: 0.03 * S }); b.ell('tib' + N, [b.at('tib' + N)[0], 0.4 * S, (G + 0.1 * s) * S], [0.07 * S, 0.065 * S, 0.055 * S], [0, 0, 0], { k: 0.035 * S }); }); }
  const L = 0.48 * S * (y ? 1.4 : 1.02), ms = y ? 0.62 : 0.84, Z = (z: number) => (z > 0.55 ? 0.55 + (z - 0.55) * ms : z), hs = headSpace([0, b.at('head')[1], b.at('head')[2]], L, 0.18), { H, R, T, D } = hs, k = 0.07 * L, sec = (z: number, t: number, bt: number, w: number, n = 2.2, bone = 'head') => hs.sec(Z(z), t, bt, w, n, bone);
  b.loft(-0.18, [sec(-0.1, 0.29, -0.3, 0.34), sec(0.08, 0.355, -0.32, 0.43), sec(0.26, 0.365, -0.32, 0.44), sec(0.42, y ? 0.35 : 0.335, -0.3, 0.395), sec(0.53, y ? 0.29 : 0.265, -0.27, 0.3), sec(0.61, 0.19, -0.235, 0.22, 2.3), sec(0.69, 0.14, -0.215, 0.18, 2.4), sec(0.82, 0.112, -0.19, 0.158, 2.6), sec(0.94, 0.085, -0.15, 0.13, 2.6)], 0.1 * L, 0.05 * L, { k: k * 1.5 });
  b.j('jaw', 'head', H(0, -0.12, 0.2)); b.j('mouth', 'head', H(0, -0.2, Z(0.92)));
  b.loft(-0.18, [sec(0.1, -0.08, -0.38, 0.28, 2.2, 'jaw'), sec(0.33, -0.1, -0.375, 0.26, 2.2, 'jaw'), sec(0.56, -0.11, -0.325, 0.18, 2.2, 'jaw'), sec(0.74, -0.11, -0.285, 0.14, 2.4, 'jaw'), sec(0.86, -0.12, -0.25, 0.11, 2.3, 'jaw')], 0.1 * L, 0.05 * L, { k: 0.05 * L });
  const r = rng(11), black: RGB = [0.02, 0.019, 0.021], brown: RGB = [0.042, 0.027, 0.02], tan: RGB = [0.21, 0.14, 0.085], pale: RGB = [0.27, 0.205, 0.145], rust: RGB = [0.16, 0.075, 0.03], gold: RGB = [0.95, 0.42, 0.07];
  b.both((q, N) => {
    // jaw muscle, cheek bone, brow, lips that hang over the lower jaw
    b.ell('head', H(0.25 * q, -0.07, 0.16), R(0.18, 0.25, 0.25), T(), { k }); b.ell('head', H(0.27 * q, 0.03, 0.4), R(0.1, 0.09, 0.17), T(0.1, q * -0.5, 0), { k }); b.ell('head', H(0.15 * q, 0.225, 0.5), R(0.1, 0.035, 0.1), T(0.6, q * 0.3, q * -0.25), { k: k * 1.4 }); b.ell('head', H(0.075 * q, -0.09, Z(0.79)), R(0.085, 0.085, 0.15), T(0.05, q * 0.1, 0), { k: k * 0.7 });
    b.j('ear' + N, 'head', H(0.33 * q, 0.2, 0.03)); b.ell('ear' + N, H(0.36 * q, 0.17, -0.01), R(0.1, 0.1, 0.075), T(0, 0, q * -0.8), { k: k * 1.5 });
    // a round ear of flesh in the coat of the head, hollow in front, broad and thick where it grows
    { const e = y ? 1.2 : 1, E = (x: number, u: number, z: number): V3 => H((0.345 + x * e) * q, 0.15 + u * e, z); fleshEar(b, 'ear' + N, [E(0, 0, 0.0), E(0.055, 0.05, -0.005), E(0.105, 0.1, -0.015), E(0.14, 0.135, -0.03)], D(0.35 * q, 0.05, 0.93), (t) => 0.088 * L * e * Math.sqrt(Math.max(0.12, 1 - Math.pow(Math.max(0, (t - 0.45) / 0.6), 2))), 0.024 * L); }
    for (let i = 0; i < 500; i++) { const u = r() * 2 - 1, v = r(); b.strand('ear' + N, H((0.37 + 0.09 * v + 0.05 * u) * q, 0.16 + 0.09 * v - 0.05 * u, 0.03), [(0.5 - 0.5 * u) * q, 0.6 + 0.4 * u, 0.45], (0.03 + 0.05 * r()) * L, 0.0007 * (0.4 + 0.6 * f), mix(brown, rust, 0.35 * r()), 0.35, 0.6 * u); }
    for (let i = 0; i < 16; i++) { const row = i % 3, u = Math.floor(i / 3) / 5; b.strand('head', H((0.13 + 0.04 * (1 - u)) * q, -0.07 - row * 0.035, Z(0.9 - u * 0.2)), [0.9 * q, -0.25 - row * 0.12, 0.1 - u * 0.5], (0.12 + 0.1 * r()) * L, 0.00045, [0.5, 0.42, 0.33], 0.2, 0.15); }
  });
  // nose leather: wide and blunt, with a groove down to the lip
  b.ell('head', H(0, 0.066, Z(0.935)), R(0.07, 0.03, 0.045), T(0.35, 0, 0), { k: 0.014 * L, fur: 0 }); b.ell('head', H(0, 0.018, Z(0.962)), R(0.066, 0.05, 0.034), T(0.05, 0, 0), { k: 0.014 * L, fur: 0 }); b.cone('head', H(0, -0.045, Z(1.0)), H(0, -0.15, Z(0.985)), 0.006 * L, 0.008 * L, { cut: true, k: 0.012 * L, col: [0.06, 0.04, 0.035] }); b.both((q) => { b.ell('head', H(0.031 * q, 0.012, Z(0.995)), R(0.018, 0.021, 0.03), T(0, q * 0.4, q * 0.5), { cut: true, k: 0.012 * L, col: [0.012, 0.008, 0.008] }); });
  leather(b, 'head', H(0, 0.036, Z(0.97)), D(0, 0.3, 1), 0.08 * L, 0.064 * L, M.skin, (a) => 1 - 0.16 * Math.max(0, -Math.sin(a)) - 0.08 * Math.cos(4 * a), (u, v) => mix(mix([0.06, 0.042, 0.038], [0.075, 0.052, 0.047], smooth(0.35, -0.25, v)), [0.012, 0.008, 0.008], Math.max(smooth(1, 0.55, Math.hypot((Math.abs(u) - 0.37) / 0.22, (v + 0.12) / 0.26)), 0.8 * smooth(0.05, 0.02, Math.abs(u)) * smooth(-0.1, -0.35, v))));
  lips(b, hs, L, (_x, z) => -0.178 - 0.07 * smooth(Z(0.92), Z(0.54), z), 0.16, Z(0.56), Z(0.95), [0.02, 0.013, 0.013]); b.both((q) => { b.tube('head', [H(0.066 * q, -0.1, Z(0.77)), H(0.067 * q, -0.17, Z(0.78)), H(0.064 * q, -0.22, Z(0.77))], [0.02 * L, 0.015 * L, 0.003 * L], [0.62, 0.55, 0.42], M.horn, 8); b.tube('jaw', [H(0.056 * q, -0.24, Z(0.81)), H(0.058 * q, -0.19, Z(0.82)), H(0.055 * q, -0.14, Z(0.81))], [0.017 * L, 0.013 * L, 0.003 * L], [0.62, 0.55, 0.42], M.horn, 8); });
  sight(b, H(0.155, 0.135, Z(0.6)), D(0.5, 0.1, 0.86), 0.043 * L * (y ? 1.15 : 1), { iris: [0.1, 0.05, 0.024], lid: [0.018, 0.013, 0.011], open: [0.3, 0.42], irisR: 0.84, tilt: 0.12, wide: 1.25, deep: 0.95, socket: 0.85, furred: { col: () => [0.03, 0.022, 0.018], len: 0.003 * f, rim: 0.12, gloss: true } }); b.bare = [1.02, 0.95, 1.8];
  b.fine = [{ axis: 2, from: b.at('head')[2] - 0.13 * L, to: b.at('head')[2] + 0.12 * L, k: 0.5 }, { axis: 2, from: b.at('head')[2] + 0.35 * L, to: 9, k: 0.28 }, { axis: 2, from: H(0, 0, Z(0.86))[2], to: 9, k: 0.2 }, { axis: 0, from: -0.2 * L, to: 0.2 * L, k: 0.4 }, { axis: 1, from: 0, to: 0.12 * S, k: 0.5 }, { axis: 1, from: b.at('head')[1] - 0.35 * L, to: b.at('head')[1] + 0.35 * L, k: 0.6 }];
  /** 1 on the pale muzzle, which runs up between the eyes. */
  const muzzle = (p: V3) => { const [x, u, z0] = hs.rel(p), z = z0 > 0.55 ? 0.55 + (z0 - 0.55) / ms : z0; return smooth(0.47, 0.75, z + 0.06 * smooth(0.14, 0.02, x) - 0.3 * smooth(0.12, 0.26, x) - 0.3 * smooth(0.12, 0.28, u) + 0.035 * Math.sin(x * 31 + u * 17) * Math.sin(u * 27 + 1) + 0.02 * Math.sin(u * 61 + x * 43)); };
  b.paint = (p, n, bone) => {
    const g = grain(p);
    if (HEAD.test(bone)) {
      const m = muzzle(p) + (g - 0.5) * 0.4, [x, u, z] = hs.rel(p); let c = mix(black, brown, 0.1 + 0.45 * smooth(0.2, 0.55, z) * smooth(-0.1, 0.1, u)); c = mix(c, rust, 0.85 * Math.max(smooth(0.05, 0.4, m) * smooth(-0.1, 0.05, u), 0.45 * smooth(3.8, 1.4, Math.hypot(x - 0.12, u - 0.19) / 0.03) * smooth(0.3, 0.45, z))); c = mix(c, mix(tan, pale, smooth(0.6, 0.9, z) * (0.65 + 0.35 * Math.sin(x * 23 + 1) * Math.sin(u * 29))), smooth(0.35, 0.85, m)); c = mix(c, [c[0] * 0.62, c[1] * 0.6, c[2] * 0.6], sat(g * 0.6 + 0.35 * smooth(0.02, -0.14, u) + 0.3 * smooth(0.09, 0.04, x) * smooth(0.05, 0.1, u))); c = mix(c, [0.05, 0.034, 0.028], 0.85 * smooth(0.115, 0.075, Math.hypot(x, (u - 0.03) * 1.1, (z - 0.97) * 0.6)));
      c = mix(c, [0.035, 0.024, 0.02], smooth(1.75, 1.2, eyeDist(b, p))); return mix(c, [0.04, 0.026, 0.024], 0.7 * smooth(0.022, 0.006, Math.abs(u + 0.178 + 0.07 * smooth(Z(0.92), Z(0.54), z))) * smooth(Z(0.53), Z(0.6), z));
    }
    const x = Math.abs(p[0]) / S, u = p[1] / S, z = p[2] / S, dust = Math.sin(p[0] * 9 / f + 1) * Math.sin(p[1] * 11 / f) * Math.sin(p[2] * 8 / f + 2), c = mix(mix(black, brown, sat(0.25 * g + 0.6 * dust + 0.35 * smooth(0.6, 0.4, u)) + (LEGS.test(bone) ? 0.3 * smooth(0.25, 0.05, u) : 0)), [0.06, 0.057, 0.06], smooth(0.75, 1, g) * 0.8);
    // the chest mark: a wide U under the throat with dark freckles
    const cy = 0.6 + 4.2 * x * x, w = 0.055 + 0.1 * x, U = /^(chest|neck|scap|hum|head)/.test(bone) && z > 0.4 ? smooth(w, w * 0.72, Math.abs(u - cy) + 0.012 * Math.sin(p[0] * 60 / f + 2) + (g - 0.5) * 0.012) * smooth(0.2, 0.17, x) * smooth(-0.1, 0.15, n[2]) : 0, sp = smooth(0.78, 0.86, Math.sin(p[0] * 87 / f + 1.3) * Math.sin(p[1] * 95 / f + 0.7) + 0.2 * g);
    return mix(c, mix(mix(gold, [0.62, 0.42, 0.2], g * 0.5), brown, sp), U);
  };
  b.mark = (_p, _n, bone) => [0, 0, /^(spine|chest|hips)/.test(bone) ? 1 : 0, 0.6];
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) return lerp(0.8, 0.2, smooth(0.0, 0.7, muzzle(p))); const u = p[1] / S; return (LEGS.test(bone) ? lerp(0.6, 0.95, smooth(0.1, 0.35, u)) : 1) + 0.5 * smooth(-0.2, -0.8, n[1]); };
  b.comb = (p, n, bone) => { if (LIMB.test(bone) && p[1] < 0.4 * S) return down(n, p[1] / S); if (!HEAD.test(bone) || /^ear/.test(bone)) return null; const [x, u, z] = hs.rel(p); return norm3([Math.sign(p[0]) * (0.3 + 0.6 * smooth(0.6, 0.85, z)) * Math.min(1, x * 12), z > 0.65 && u < 0 ? -0.6 : 0.25 - 0.7 * smooth(0.1, -0.2, u), -1]); };
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 2.2 : 1); b.hair = { n: 126000, w: 0.0013 * (0.5 + 0.5 * f), lift: y ? 0.34 : 0.16, curl: y ? 0.5 : 0.25, fine: 0.5, clump: [0.024 * (0.5 + 0.5 * f), 0.5] }; return b;
}
FURRY.bear = { pattern: 0, dark: [0, 0, 0], rough: 0.5, gait: { spine: 0.7, stride: 0.95, kneeOut: 0.14, dip: [0.65, 0.3, 0.2], bow: 0.26, tail: { up: 0, sway: 0, droop: 0 } }, build: bear };

/** Rodent foot: long toes with a web between them and blunt hoof-like nails. */
function webFoot(b: Body, bone: string, r: number, q: number, n: number, len: number, skin: RGB) {
  const t = b.at(bone), y = t[1]; b.ell(bone, [t[0], y * 0.95, t[2] + r * 0.1], [r * 0.78, y * 0.98, r * 1.0], [0.15, 0, 0], { k: r * 0.4 });
  for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) / ((n - 1) / 2), a = u * 0.42 + q * 0.06, l = len * (1 - 0.22 * u * u) * r, P = (d: number, h: number): V3 => [t[0] + u * r * 0.4 + Math.sin(a) * d * l, h * y, t[2] + r * 0.4 + Math.cos(a) * d * l];
    b.cone(bone, P(0, 0.85), P(0.45, 0.62), r * 0.25, r * 0.19, { k: r * 0.06 }); b.cone(bone, P(0.45, 0.62), P(0.86, 0.4), r * 0.2, r * 0.18, { k: r * 0.05 }); b.ell(bone, P(0.47, 0.72), [r * 0.2, y * 0.34, r * 0.2], [0.2, a, 0], { k: r * 0.05 }); b.ell(bone, P(1.0, 0.4), [r * 0.13, y * 0.32, r * 0.28], [0.36, a, 0], { k: r * 0.012, mat: M.horn, col: [0.03, 0.024, 0.02], fur: 0 }); }
  b.ell(bone, [t[0], y * 0.26, t[2] + r * (0.35 + len * 0.3)], [r * 0.72, y * 0.16, r * len * 0.42], [0.1, 0, 0], { k: r * 0.12, mat: M.skin, col: skin, fur: 0 });
}

/** Capybara: barrel body highest over the loins, short legs, deep square head with everything set high. */
function capybara(y: boolean): Body {
  const b = new Body(), f = y ? 0.42 : 1, S = 0.56 * f, leg = y ? 1.12 : 1; b.voxel = 0.0122 * f; b.furLen = y ? 0.022 : 0.04;
  beast(b, { sh: S, zf: y ? 0.36 : 0.42, zr: y ? -0.33 : -0.4, hh: 1.0, caps: [0.06, 0.06], k: 0.085, legK: 0.7,
    trunk: y ? [['hips', -0.55, 0.8, 0.48, 0.13], ['hips', -0.47, 0.95, 0.42, 0.21], ['hips', -0.33, 1.045, 0.385, 0.265], ['spine', -0.14, 1.075, 0.35, 0.3], ['spine', 0.07, 1.05, 0.34, 0.3], ['chest', 0.25, 1.0, 0.36, 0.275], ['chest', 0.4, 1.0, 0.42, 0.24], ['neck1', 0.52, 1.01, 0.49, 0.22], ['neck2', 0.62, 1.02, 0.57, 0.205], ['head', 0.72, 1.0, 0.63, 0.185]] : [['hips', -0.66, 0.8, 0.5, 0.12], ['hips', -0.56, 0.95, 0.43, 0.2], ['hips', -0.4, 1.05, 0.395, 0.25], ['spine', -0.18, 1.095, 0.36, 0.28], ['spine', 0.08, 1.075, 0.345, 0.285], ['chest', 0.3, 1.02, 0.35, 0.26], ['chest', 0.48, 0.985, 0.4, 0.225], ['neck1', 0.64, 0.97, 0.48, 0.195], ['neck2', 0.78, 0.985, 0.56, 0.175], ['head', 0.9, 1.0, 0.62, 0.16]], neck: y ? [0.76, 0.5] : [0.76, 0.6], head: y ? [0.86, 0.68] : [0.84, 0.86],
    fore: [0.2, 0.135, 0.095 * leg, 0.076 * leg, 0.054 * leg, 0.06 * leg], hind: [0.205, 0.115, 0.108 * leg, 0.058 * leg, 0.062 * leg], stance: 0.155, hstance: 0.16, fy: [0.36, 0.125, 0.045], hy: [0.4, 0.22, 0.045], fz: [0.07, -0.045, -0.01, 0.02], hz: [0.12, -0.085, -0.03],
    tail: { n: 1, y: 0.66, z: y ? -0.555 : -0.7, len: 0.02, r0: 0.012, r1: 0.01, dir: [0, -0.5, -1] } });
  const red: RGB = y ? [0.2, 0.125, 0.068] : [0.18, 0.076, 0.035], dkb: RGB = [0.065, 0.034, 0.02], hay: RGB = [0.33, 0.2, 0.1], slate: RGB = [0.085, 0.07, 0.062], ash: RGB = [0.3, 0.23, 0.16];
  b.both((q, N) => { webFoot(b, 'toe' + N, 0.075 * S * leg, q, 4, 1.15, slate); webFoot(b, 'pto' + N, 0.075 * S * leg, q, 3, 1.5, slate); });
  { const s = y ? 0.8 : 1, m = y ? 0.6 : 1, F = y ? 0.36 : 0.42, G = y ? -0.33 : -0.4; relief(b, S, ([['chest', 0.68, F - 0.23 * s, 0.22, 0.07, 0.034, 0.06, 0.2], ['spine', 0.66, G + 0.23 * s, 0.18, 0.09, 0.034, 0.075, -0.3], ['hips', 0.47, G + 0.17 * s, 0.09, 0.04, 0.036, 0.03, 0.3], ['chest', 0.82, F - 0.06 * s, 0.15, 0.065, -0.026, 0.055, 0.32], ['chest', 0.58, F - 0.01, 0.12, 0.08, -0.026, 0.04, -0.3], ['hips', 0.98, G + 0.03 * s, 0.05, 0.07, -0.024, 0.04, 0.4], ['hips', 0.66, G - 0.01, 0.2, 0.13, -0.036, 0.045, 0.2]] as [string, number, number, number, number, number, number, number?][]).map(([n, u, z, ry, rz, d, k, t]) => [n, u, z, ry, rz * s, d * m, k, t])); b.both((_q, N) => { b.ell('tar' + N, add(b.at('tar' + N), [0, 0.02 * S, -0.045 * S]), [0.038 * S, 0.055 * S, 0.035 * S], [0.3, 0, 0], { k: 0.03 * S }); }); }
  const L = 0.52 * S * (y ? 1.32 : 1.04), ms = y ? 0.7 : 0.97, Z = (z: number) => (z > 0.5 ? 0.5 + (z - 0.5) * ms : z), hs = headSpace([0, b.at('head')[1], b.at('head')[2] + 0.02 * S], L, 0.12), { H, R, T, D } = hs, k = 0.07 * L, sec = (z: number, t: number, bt: number, w: number, n = 2.6, bone = 'head') => hs.sec(Z(z), t, bt, w, n, bone);
  b.loft(-0.12, [sec(-0.08, 0.27, -0.33, 0.25), sec(0.1, 0.31, -0.32, 0.285), sec(0.3, 0.325, -0.35, 0.28), sec(0.5, 0.315, -0.36, 0.225), sec(0.66, 0.298, -0.355, 0.182, 3), sec(0.8, 0.275, -0.335, 0.165, 3.6), sec(0.9, 0.25, -0.315, 0.158, 4), sec(0.965, 0.215, -0.295, 0.15, 4)], 0.1 * L, 0.035 * L, { k: k * 1.5 });
  b.j('jaw', 'head', H(0, -0.12, 0.15)); b.j('mouth', 'head', H(0, -0.26, Z(0.93)));
  b.loft(-0.12, [sec(0.06, -0.1, -0.4, 0.22, 2.3, 'jaw'), sec(0.3, -0.12, -0.41, 0.2, 2.3, 'jaw'), sec(0.55, -0.14, -0.4, 0.165, 2.4, 'jaw'), sec(0.74, -0.16, -0.395, 0.14, 2.5, 'jaw'), sec(0.87, -0.18, -0.38, 0.108, 2.5, 'jaw')], 0.1 * L, 0.05 * L, { k: 0.06 * L });
  const r = rng(23);
  b.both((q, N) => {
    // chewing muscle, brow ridge, swollen upper lip
    b.ell('head', H(0.17 * q, -0.1, 0.25), R(0.13, 0.23, 0.24), T(), { k: k * 1.3 }); b.ell('head', H(0.078 * q, -0.15, Z(0.885)), R(0.08, 0.115, 0.085), T(0.05, q * 0.15, 0), { k: k * 0.7 });
    const e0 = H(0.2 * q, 0.28, 0.1); b.j('ear' + N, 'head', e0); b.ell('ear' + N, H(0.215 * q, 0.255, 0.07), R(0.085, 0.075, 0.08), T(0, 0, q * -0.5), { k: k * 1.4 });
    { const e = y ? 1.1 : 1, E = (x: number, u: number, z: number): V3 => H((0.2 + x * e) * q, 0.255 + u * e, 0.075 + z * e); fleshEar(b, 'ear' + N, [E(0, 0, 0), E(0.025, 0.055, -0.012), E(0.05, 0.11, -0.03), E(0.062, 0.15, -0.045)], D(0.62 * q, -0.05, 0.75), (t) => 0.078 * L * e * Math.sqrt(Math.max(0.12, 1 - Math.pow(Math.max(0, (t - 0.45) / 0.6), 2))), 0.022 * L); }
    for (let i = 0; i < 420; i++) { const u = r() * 2 - 1, v = r(); b.strand('ear' + N, H((0.21 + 0.07 * u) * q, 0.27 + 0.02 * v, 0.115 + 0.03 * v - 0.03 * Math.abs(u)), [(0.45 + 0.4 * u) * q, 0.85, -0.2 + 0.2 * v], (0.05 + 0.06 * r()) * L, 0.0008 * (0.4 + 0.6 * f), mix(dkb, hay, r() * 0.7), 0.35, 0.4 * u); }
    for (let i = 0; i < 34; i++) { const u = r(), v = r(); b.strand('head', H((0.12 + 0.05 * u) * q, -0.03 - 0.18 * v, Z(0.93 - 0.17 * u)), [0.85 * q, -0.4 - 0.4 * v, 0.3 - 0.6 * u], (0.07 + 0.12 * r()) * L, 0.0004 * (0.5 + 0.5 * f), mix(slate, [0.4, 0.35, 0.28], r()), 0.25, 0.25 * (r() - 0.5)); }
    // nostrils: slits near the top corner of the blunt snout, set wide apart
    b.ell('head', H(0.09 * q, 0.085, Z(0.972)), R(0.045, 0.052, 0.03), T(0.3, q * 0.4, 0), { k: 0.045 * L }); b.ell('head', H(0.083 * q, 0.08, Z(1.008)), R(0.015, 0.036, 0.03), T(0.35, q * 0.35, q * 0.6), { cut: true, k: 0.012 * L, col: [0.01, 0.007, 0.007] });
  });
  b.cone('head', H(0, -0.09, Z(1.0)), H(0, -0.31, Z(0.985)), 0.003 * L, 0.016 * L, { cut: true, k: 0.02 * L, col: [0.05, 0.036, 0.03] }); lips(b, hs, L, (_x, z) => -0.285 - 0.045 * smooth(Z(0.95), Z(0.7), z), 0.14, Z(0.7), Z(0.96), [0.02, 0.013, 0.012]); b.both((q) => { for (const [bone, u0, u1] of [['head', -0.2, -0.3], ['jaw', -0.31, -0.25]] as [string, number, number][]) b.tube(bone, [H(0.022 * q, u0, Z(0.86)), H(0.022 * q, (u0 + u1) / 2, Z(0.87)), H(0.021 * q, u1, Z(0.86))], [0.021 * L, 0.02 * L, 0.014 * L], [0.5, 0.4, 0.22], M.horn, 8); });
  leather(b, 'head', H(0, 0.06, Z(0.97)), D(0, 0.35, 1), 0.112 * L, 0.07 * L, M.skin, (a) => 1 + 0.1 * Math.cos(2 * a) - 0.12 * Math.max(0, -Math.sin(a)) + 0.02 * Math.sin(9 * a), (u, v) => mix(mix(mix(slate, ash, 0.3), [0.06, 0.047, 0.042], 0.5 - 0.5 * smooth(0.3, 0.95, Math.hypot(u, v))), [0.01, 0.007, 0.007], smooth(1, 0.5, Math.hypot((Math.abs(u) - 0.6 + (v - 0.1) * 0.25) / 0.15, (v - 0.1) / 0.4))));
  sight(b, H(0.23, 0.2, 0.47), D(0.93, 0.16, 0.34), 0.05 * L * (y ? 1.2 : 1), { deep: 0.7, round: 1.5, iris: [0.045, 0.024, 0.013], lid: [0.04, 0.027, 0.02], open: [0.27, 0.36], irisR: 0.9, tilt: 0.06, wide: 1.35, socket: 0.78, furred: { col: () => (y ? [0.13, 0.085, 0.05] : [0.075, 0.048, 0.032]), len: 0.003 * f, rim: 0.12, gloss: true } }); b.bare = [1.02, 0.95, 1.8];
  b.fine = [{ axis: 2, from: H(0, 0, 0)[2] - 0.05 * L, to: H(0, 0, 0)[2] + 0.17 * L, k: 0.45 }, { axis: 2, from: b.at('head')[2] + 0.3 * L, to: 9, k: 0.33 }, { axis: 0, from: -0.25 * L, to: 0.25 * L, k: 0.55 }, { axis: 1, from: 0, to: 0.08 * S, k: 0.42 }];
  /** 1 on the nearly naked dark skin round the nostrils and on top of the snout. */
  const bare = (p: V3) => { const [x, u, z0] = hs.rel(p), z = z0 > 0.5 ? 0.5 + (z0 - 0.5) / ms : z0; return Math.max((y ? 1 : 0.7) * smooth(0.88, 1.0, z) * smooth(-0.08, 0.06, u), y ? 0 : 0.6 * smooth(1.05, 0.55, Math.hypot(x / 0.085, (z - 0.74) / 0.15)) * (u > 0.15 ? 1 : 0)); };
  b.paint = (p, n, bone) => {
    const g = grain(p), u = p[1] / S;
    if (HEAD.test(bone)) { const [x, v, z] = hs.rel(p); let c = mix(mix(red, hay, 0.45), dkb, 0.55 * g); c = mix(c, mix(ash, slate, g * 0.7), 0.5 * smooth(0.6, 0.95, z)); c = mix(c, mix(slate, ash, 0.15 + 0.2 * g), bare(p)); c = mix(c, mix(slate, [0.27, 0.215, 0.155], g), 0.6 * smooth(-0.18, -0.26, v) * smooth(0.6, 0.8, z)); const e = eyeDist(b, p); c = mix(c, hay, 0.65 * smooth(3.4, 2, e) * smooth(1.2, 1.6, e)); void x; return mix(c, [0.05, 0.035, 0.026], (y ? 0.5 : 0.6) * smooth(1.3, 1.1, e)); }
    const face = smooth(-0.75, 0.05, hs.rel(p)[2]) * (/^(neck|chest)/.test(bone) ? 1 : 0); let c = mix(mix(mix(red, hay, 0.4 * face), dkb, smooth(0.35, 0.95, g) * lerp(0.85, 0.6, face)), hay, 0.55 * smooth(0.22, 0.02, g)); c = mix(c, dkb, 0.35 * smooth(0.3, 0.95, n[1])); c = mix(c, hay, 0.3 * smooth(0.55, 0.38, u) * smooth(0.2, -0.6, n[1])); return mix(c, mix(mix(dkb, red, 0.2), slate, 0.3 + 0.3 * g), LIMB.test(bone) ? 0.85 * smooth(0.48, 0.1, u + 0.16 * (g - 0.5)) : 0);
  };
  b.mark = (_p, _n, bone) => [0, 0, /^(spine|chest|hips)/.test(bone) ? 1 : 0, 0.6];
  b.coat = (p, n, bone) => { if (HEAD.test(bone)) { const [, , z] = hs.rel(p); return lerp(lerp(0.65, 0.17, smooth(0.1, 0.6, z)), 0.03, bare(p)); } const u = p[1] / S; return LIMB.test(bone) && u < 0.46 ? lerp(0.24, 0.95, smooth(0.08, 0.46, u)) * (0.8 + 0.4 * grain(p)) : 0.95 + 0.35 * smooth(-0.6, -0.4, -Math.abs(p[2] / S)) * smooth(0.2, 0.8, n[1]) + 0.3 * smooth(0.2, -0.7, n[1]); };
  b.comb = (p, n, bone) => { if (LIMB.test(bone) && p[1] < 0.42 * S) return down(n, p[1] / S); if (LEGS.test(bone) || /^ear/.test(bone)) return null; if (HEAD.test(bone)) { const [x, u, z] = hs.rel(p); return norm3([Math.sign(p[0]) * 0.35 * Math.min(1, x * 10), z > 0.7 ? -0.3 : 0.1 - 0.5 * smooth(0.1, -0.2, u), -1]); } const g: V3 = [0, -0.35 - 0.75 * smooth(0.9, 0.1, Math.abs(n[1])) * smooth(1.0, 0.5, p[1] / S), -1], d = g[0] * n[0] + g[1] * n[1] + g[2] * n[2]; return norm3([g[0] - n[0] * d, g[1] - n[1] * d, g[2] - n[2] * d]); };
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 2 : LEGS.test(bone) ? 1.3 : 1); b.hair = { n: y ? 110000 : 126000, w: (y ? 0.00118 : 0.0015) * (0.5 + 0.5 * f), lift: y ? 0.3 : 0.24, curl: y ? 0.35 : 0.4, fine: 0.55, clump: [0.028 * (0.4 + 0.6 * f), 0.5] }; void sat; void add; return b;
}
FURRY.capybara = { pattern: 0, dark: [0, 0, 0], rough: 0.5, gait: { spine: 0.7, bounce: 0.8, dip: [0.8, 0.2, 0.16], bow: 0.2, tail: { up: 0, sway: 0, droop: 0 } }, build: capybara };
