import { Body, M, add, cross, mixV, norm, type RGB, type Sec, type V3 } from './sdf';
import { beast, headSpace, hoof, sight } from './beast';
import { crest, curve, eyeDist, face, fineFace, fleshEar, grain, lay, leaf, LEGS, mix, mott, oval, relief, shank, taper, tuft } from './hoofed';
import { lerp, smooth } from '../sim/rng';
import type { Def } from './species';

const HEAD = /^(head|jaw|eye|lid|ear)/, TRUNK = /^(spine|chest|hips)/;
type Row = [string, number, number, number, number];
export const HEAVY: Record<string, Def> = {};

/** Buffalo horn: flattened, thick at the root, with uneven rings on the lower two thirds and a smooth dark tip. up = the wide flat side at the root. */
function ribbed(b: Body, pts: V3[], r0: number, r1: number, up: V3, seed: number) {
  const N = 110, S = 24, id = b.id('head'), s0 = b.ex.length;
  const rad = (t: number, h: number): number => { const w = t * 42 + Math.sin(t * 17 + seed) * 1.6 + Math.sin(t * 41 + seed) * 0.5 + 0.12 * Math.sin(h * 2 + seed), ring = Math.pow(Math.abs(Math.sin(w * Math.PI)), 0.6) * smooth(0.72, 0.5, t) * (0.7 + 0.3 * Math.sin(Math.floor(w) * 2.4 + seed)), fl = lerp(0.5, 0.85, t), c = Math.cos(h), s = Math.sin(h), e = 1 / Math.sqrt(c * c + (s * s) / (fl * fl)), ridge = 1 + 0.1 * smooth(0.8, 1, c) * (1 - t); return lerp(r0, r1, Math.pow(t, 1.15)) * lerp(0.45, 1, smooth(0, 0.07, t)) * Math.sqrt(Math.max(0.0005, 1 - Math.pow(smooth(0.9, 1, t), 2) * 0.98)) * e * ridge * (0.955 + 0.05 * ring + 0.012 * Math.sin(h * 7 + t * 23 + seed) * Math.sin(t * 61 + h * 3) * (1 - t)); };
  for (let k = 0; k <= N; k++) { const t = k / N, p = curve(pts, t), d = norm(add(curve(pts, Math.min(1, t + 0.01)), curve(pts, Math.max(0, t - 0.01)), -1)), a = lay(up, d), c = cross(d, a);
    for (let i = 0; i < S; i++) { const h = (i / S) * 6.28318, q = rad(t, h), u = add([a[0] * Math.cos(h), a[1] * Math.cos(h), a[2] * Math.cos(h)], c, Math.sin(h)), dt = (rad(Math.min(1, t + 0.004), h) - rad(Math.max(0, t - 0.004), h)) / 0.008 / 0.8, low = smooth(0.0, 0.03, q / lerp(r0, r1, t) - 0.9 * rad(t, h + 0.4) / lerp(r0, r1, t)); b.vert(add(p, u, q), norm(add(u, d, -dt)), mix(mix([0.062, 0.055, 0.047], [0.135, 0.12, 0.1], Math.pow(Math.abs(Math.sin((t * 30 + Math.sin(t * 17 + seed) * 0.7) * Math.PI)), 0.8)), [0.032, 0.028, 0.026], smooth(0.4, 0.8, t)), M.horn, id, 0, lerp(0.75, 1, low), d); } }
  for (let k = 0; k < N; k++) for (let i = 0; i < S; i++) { const p = s0 + k * S + i, q = s0 + k * S + ((i + 1) % S); b.exI.push(p, p + S, q, q, p + S, q + S); }
}

/** Okapi: high withers, back that falls to the rump, long neck, long narrow face with a black muzzle, velvet coat; white rings on rump and upper legs, white stockings. */
function okapi(y: boolean): Body {
  const b = new Body(), f = y ? 0.55 : 1, S = 1.5 * f, up = y ? 0.09 : 0, w = y ? 0.84 : 1, lz = y ? 0.78 : 0.87; b.voxel = 0.022 * f; b.furLen = y ? 0.013 : 0.0085;
  const nk: [number, number] = [0.84, 0.42 * lz], hd: [number, number] = y ? [1.19, 0.56] : [1.185, 0.745];
  beast(b, { sh: S, zf: 0.34 * lz, zr: -0.39 * lz, hh: 0.9, caps: [0.11, 0.09], k: 0.065, legK: 0.45,
    trunk: ([['hips', -0.5, 0.835, 0.58, 0.115], ['hips', -0.36, 0.9, 0.5, 0.158], ['spine', -0.17, 0.94, 0.395, 0.198], ['spine', 0.04, 0.965, 0.38, 0.205], ['chest', 0.2, 0.995, 0.425, 0.176], ['chest', 0.34, 1.01, 0.475, 0.145], ['chest', 0.45, 0.975, 0.57, 0.12]] as Row[]).map(([n, z, t, d, q]) => [n, z * lz, t, d + up, q * w]), neck: [0.76, 0.33 * lz], head: hd,
    fore: [0.155 * w, 0.1 * w, 0.08 * w, 0.049, 0.033, 0.02], hind: [0.18 * w, 0.09 * w, 0.078 * w, 0.032, 0.02], stance: 0.092, hstance: 0.098, fy: [0.55, 0.3, 0.045], hy: [0.55, 0.305, 0.045], fz: [0.085, -0.045, 0.0, 0.02], hz: [0.085, -0.115, -0.085],
    tail: { n: 4, y: 0.79, z: -0.575 * lz, len: 0.36, r0: 0.018, r1: 0.008, dir: [0, -1, -0.12] } }); taper(b, S, y ? 0.056 : 0.066, 0.032, 0.12); shank(b, S, 0.0265, 0.105);
  relief(b, S, [['chest', 0.74, 0.13 * lz, 0.19, 0.045, 0.024], ['spine', 0.76, -0.2 * lz, 0.13, 0.07, 0.028], ['chest', 0.86, 0.44 * lz, 0.16, 0.035, 0.016], ['spine', 0.52, -0.3 * lz, 0.05, 0.05, 0.02]]);
  const dk: RGB = [0.036, 0.019, 0.016], red: RGB = [0.115, 0.037, 0.019], blk: RGB = [0.018, 0.013, 0.013], pal: RGB = [0.44, 0.4, 0.36], wht: RGB = [0.56, 0.5, 0.42], tan: RGB = [0.33, 0.2, 0.115];
  for (const N of ['R', 'L']) { hoof(b, 'toe' + N, 0.041 * S, [0.12, 0.11, 0.105], 0); hoof(b, 'pto' + N, 0.039 * S, [0.12, 0.11, 0.105], 0); }
  const L = 0.375 * S * (y ? 1.12 : 1), P = 0.52, o: V3 = [0, hd[0] * S, hd[1] * S], h = face(o, L, P, y ? 0.74 : 1), { H, R, T, D, sec } = h, k = 0.05 * L, na = Math.atan2(hd[0] - nk[0], hd[1] - nk[1]), m = y ? 0.86 : 1;
  { const a: V3 = [0, nk[0] * S, (nk[1] - 0.02) * S], q = (t: number, bone: string, hh: number, mv: number, wd: number): Sec => { const c = mixV(a, o, t); return { bone, p: [c[1] + mv * Math.cos(na) * S, c[2] - mv * Math.sin(na) * S], w: wd * S, t: hh * S, b: hh * S, n: 2.1 }; };
    b.loft(na, [q(-0.2, 'chest', 0.225 * m, -0.02, 0.13 * w), q(0.06, 'neck1', 0.18 * m, -0.012, 0.11 * m), q(0.35, 'neck1', 0.138 * m, -0.004, 0.084 * m), q(0.7, 'neck2', 0.108 * m, 0, 0.068 * m), q(1.02, 'head', 0.092 * m, 0.0, 0.06 * m)], 0.05 * S, 0.03 * S, { k: 0.05 * S }); }
  b.loft(-P, [sec(-0.04, 0.16, -0.21, 0.135), sec(0.1, 0.215, -0.265, 0.17), sec(0.26, 0.215, -0.27, 0.178), sec(0.4, 0.175, -0.232, 0.158), sec(0.55, 0.122, -0.178, 0.122), sec(0.7, 0.085, -0.135, 0.097, 2.3), sec(0.84, 0.066, -0.114, 0.09, 2.4), sec(0.95, 0.045, -0.092, 0.076, 2.3)], 0.06 * L, 0.045 * L, { k: k * 1.6 });
  b.j('jaw', 'head', H(0, -0.1, 0.1)); b.j('mouth', 'head', H(0, -0.1, 0.98));
  b.loft(-P, [sec(0.06, -0.06, -0.315, 0.12, 2.2, 'jaw'), sec(0.3, -0.1, -0.3, 0.108, 2.2, 'jaw'), sec(0.58, -0.09, -0.208, 0.076, 2.2, 'jaw'), sec(0.8, -0.08, -0.162, 0.064, 2.2, 'jaw'), sec(0.9, -0.075, -0.145, 0.054, 2.2, 'jaw')], 0.07 * L, 0.04 * L, { k: 0.045 * L });
  const { r, hair } = tuft(b, 21, 0.6 + 0.4 * f);
  b.both((q, N) => {
    b.ell('head', H(0.058 * q, 0.02, 0.965), R(0.014, 0.026, 0.05), T(0.4, q * 0.7, q * 0.5), { cut: true, k: 0.014 * L, mat: M.wet, fur: 0, col: [0.008, 0.006, 0.006] }); b.ell('head', H(0.06 * q, 0.03, 0.9), R(0.034, 0.03, 0.06), T(0, q * 0.3, 0), { k: 0.03 * L });
    if (!y) b.ell('head', H(0.135 * q, 0.165, 0.33), R(0.045, 0.03, 0.09), T(0.2, q * -0.2, 0), { k: k * 2 }); b.ell('head', H(0.13 * q, -0.01, 0.42), R(0.036, 0.034, 0.13), T(0.12, q * -0.25, 0), { k: k * 1.8 }); b.ell('head', H(0.11 * q, -0.14, 0.18), R(0.07, 0.14, 0.13), T(), { k: k * 1.3 });
    // short horns under skin, bare worn tips
    const c0 = H(0.085 * q, 0.19, 0.25), c1 = H(0.112 * q, y ? 0.25 : 0.335, y ? 0.2 : 0.115), cm = H(0.098 * q, y ? 0.23 : 0.27, 0.19); b.cone('head', c0, cm, 0.046 * L, 0.031 * L, { k }); if (!y) { b.cone('head', cm, c1, 0.031 * L, 0.021 * L, { k: 0.02 * L }); const u = norm(add(c1, cm, -1)); b.tube('head', [add(c1, u, 0.0), add(c1, u, 0.03 * L), add(c1, u, 0.05 * L), add(c1, u, 0.058 * L)], [0.0215 * L, 0.018 * L, 0.011 * L, 0.001], [0.1, 0.08, 0.065], M.horn, 12); }
    const e0 = H(0.135 * q, 0.13, 0.03), g = y ? 1.05 : 1, E = (x: number, u: number, z: number): V3 => add(e0, D(x * q, u, z), L * g); b.j('ear' + N, 'head', e0); b.ell('ear' + N, H(0.12 * q, 0.12, -0.01), R(0.04, 0.045, 0.04), T(), { k: k * 2 });
    const rim = leaf(b, 'ear' + N, [E(-0.02, -0.03, 0.0), E(0.14, 0.085, -0.06), E(0.29, 0.19, -0.12), E(0.42, 0.31, -0.165)], add(D(0.5 * q, -0.15, 0), [0, 0, 0.9]), 0.155 * L * g, oval(0.5, 0.48, 1.6, 0.02), (t) => lerp(2.2, 1.15, smooth(0, 0.5, t)), { out: mix(red, dk, 0.4), inn: [0.12, 0.075, 0.06], rim: blk, fur: 0.006 * f, edge: 0.78, thick: 0.14, root: 0.36 });
    for (let i = 0; i < 520; i++) { const t = 0.08 + 0.8 * r(), s = r() < 0.5 ? -1 : 1, a = rim(t, s), c = rim(t, -s), e = rim(Math.min(1, t + 0.2), s); hair('ear' + N, mixV(a, c, 0.05 + 0.25 * r() * r()), add(add(norm(add(e, a, -1)), norm(add(c, a, -1)), 0.5 * r()), [0, 0, 0.3]), 0.07 * L, mix(tan, dk, 0.3 + 0.7 * r()), 0.00045, 0.1); }
  });
  sight(b, H(0.17, 0.07, 0.36), D(0.9, 0.06, 0.42), 0.05 * L * (y ? 1.05 : 1), { deep: 0.8, iris: [0.016, 0.009, 0.006], lid: [0.03, 0.022, 0.019], open: [0.66, 0.48], irisR: 1.1, round: 1.2, tilt: 0.1, furred: { col: () => [0.05, 0.035, 0.03], len: 0.002 * f, rim: 0.16, gloss: true } });
  { const t = b.at('tail4'); for (let i = 0; i < 420; i++) hair('tail4', add(t, [(r() - 0.5) * 0.012, -0.09 * S * r(), (r() - 0.5) * 0.012]), [(r() - 0.5) * 0.4, -1, (r() - 0.5) * 0.4], 0.12 * S, blk, 0.001, 0.1); }
  if (y) crest(b, r, 1500, 0.72 * S * lz, 0.05 * S, 0.012 * S, () => 0.028, (q) => mix(dk, blk, q), 0.0009, 0.8, (q) => [(q - 0.5) * 0.5, 0.8, -0.8]);
  // ---- white rings, drawn on the skin round the axis of the leg ----
  const ring = (q: number, cx: number, cz: number, u: (a: number) => number, a0: number, a1: number, wd: number, far = 1) => { const n = 16, P: V3[] = [], W: number[] = []; for (let i = 0; i <= n; i++) { const t = i / n, a = lerp(a0, a1, t) * 0.01745, sx = Math.sin(a), R0 = sx < 0 ? Math.min(0.3 * S, (cx - 0.004 * S) / -sx) : 0.3 * S, d: V3 = [sx * q, 0, Math.cos(a)], from: V3 = [cx * q + d[0] * R0, u(a) * S, cz + d[2] * R0]; P.push(b.hit(from, [-d[0], 0, -d[2]], 0.6 * S)); W.push(wd * S * Math.pow(Math.sin(Math.PI * lerp(0.05, 0.95, t)), 0.45) * (0.85 + 0.3 * r())); } for (let i = 0; i < n; i++) if (Math.hypot(...add(P[i], P[i + 1], -1)) < 0.14 * S && Math.hypot(P[i][0] - cx * q, P[i][2] - cz) < far * S) b.ink(P[i], P[i + 1], W[i], W[i + 1]); };
  for (const q of [1, -1]) {
    const N = q > 0 ? 'R' : 'L', kn = b.at('tib' + N), ho = b.at('tar' + N), fe = b.at('fem' + N), el = b.at('rad' + N), wr = b.at('car' + N), nH = 16;
    for (let j = 0; j < nH; j++) { const v = (j + 0.35 * (r() - 0.5)) / (nH - 1), u0 = lerp(0.8, 0.375, v), t = smooth(0.55, 0.32, u0), cz = (u0 * S > kn[1] ? lerp(kn[2] - 0.06 * S, fe[2] - 0.03 * S, smooth(kn[1], fe[1], u0 * S)) : lerp(ho[2], kn[2] - 0.05 * S, smooth(ho[1], kn[1], u0 * S))), cx = lerp(0.075, 0.095, t) * S, ph = r() * 6, sl = 0.012 + 0.02 * r(), a0 = lerp(128, 45, Math.pow(v, 0.8)) + 26 * (r() - 0.5), a1 = lerp(188, 262, v) + 14 * r(); const u = (a: number) => u0 + sl * Math.sin(a * 1.1 - 1.3) + 0.003 * Math.sin(a * 5 + ph); ring(q, cx, cz, u, a0, a1, 0.0048 + 0.008 * r() * r() + 0.002 * v); if (r() < 0.6) { const am = lerp(a0, a1, 0.3 + 0.4 * r()), dn = r() < 0.5 ? -1 : 1; ring(q, cx, cz, (a) => u(a) + dn * 0.024 * smooth(0, 55, Math.abs(a - am)), am, am + (r() < 0.5 ? -1 : 1) * (45 + 40 * r()), 0.0045 + 0.004 * r()); } }
    for (let j = 0; j < 6; j++) { const u0 = lerp(0.5, 0.34, j / 5) + 0.008 * (r() - 0.5), t = (u0 * S - wr[1]) / (el[1] - wr[1]), ph = r() * 6; ring(q, 0.092 * S, lerp(wr[2], el[2], t), (a) => u0 + 0.01 * Math.sin(a + ph) + 0.004 * Math.sin(a * 4 + ph), -95 + 40 * r(), 235 - 30 * r(), j === 0 ? 0.014 : j === 5 ? 0.012 : 0.005 + 0.006 * r(), 0.125); }
  }
  b.inkCol = wht;
  fineFace(b, h, L, S, 0.17, 0.88);
  b.paint = (p, n, bone) => {
    const gr = grain(b, p); if (/^ear/.test(bone)) return mix(red, dk, 0.5);
    if (HEAD.test(bone)) { const [x, u, z] = h.rel(p), eD = eyeDist(b, p), w0 = 0.03 * (mott(p, 0.05 * f) - 0.5); let c = mix(pal, [0.3, 0.27, 0.25], smooth(0.4, 0.62, z)); // pale cheek, red-brown forehead, black muzzle that runs back to the corner of the mouth
      c = mix(c, mix(red, dk, 0.25 + 0.3 * smooth(0.3, 0.1, x * 2)), Math.max(smooth(0.1, 0.17, u + w0) * smooth(0.62, 0.44, z), smooth(0.11, 0.07, x + w0) * smooth(0.7, 0.4, z) * smooth(0, 0.05, u), smooth(0.05, -0.08, z) * smooth(-0.1, 0.02, u))); c = mix(c, [0.2, 0.17, 0.155], 0.9 * smooth(0.095, 0.05, x + w0) * smooth(0.4, 0.55, z)); c = mix(c, [0.12, 0.098, 0.092], 0.8 * smooth(0.48, 0.66, z + 1.2 * w0)); c = mix(c, blk, smooth(0.6, 0.84, z + w0 + 0.5 * smooth(-0.05, -0.16, u) * smooth(0.45, 0.65, z) * 0.35)); c = mix(c, blk, smooth(1.55, 1.2, eD));
      const lip = smooth(0.012, 0.004, Math.abs(u + 0.112 - (z - 0.8) * 0.12)) * smooth(0.5, 0.58, z); return mix(c, [0.01, 0.008, 0.008], lip * 0.9); }
    const u = p[1] / S, z = p[2] / S, inn = smooth(0.1, -0.6, Math.sign(p[0]) * n[0]); if (/^tail/.test(bone)) return dk;
    if (/^(rad|car|toe)/.test(bone)) { const front = smooth(0.35, 0.75, n[2]), cannon = smooth(0.265, 0.235, u + 0.01 * Math.sin(p[0] * 60)) * smooth(0.125, 0.155, u + 0.03 * n[2]); let c = mix(dk, blk, 0.6); c = mix(c, wht, cannon * (1 - 0.95 * front)); return mix(c, wht, 0.95 * smooth(0.042, 0.05, u) * smooth(0.074, 0.064, u)); }
    if (/^(tib|tar|pto)/.test(bone)) { const back = smooth(-0.2, -0.75, n[2]); let c = mix(dk, blk, 0.5); c = mix(c, wht, smooth(0.355, 0.325, u - 0.03 * n[2] + 0.045 * back) * smooth(0.105, 0.13, u)); c = mix(c, wht, 0.8 * inn * smooth(0.52, 0.4, u)); return mix(c, wht, 0.95 * smooth(0.042, 0.05, u) * smooth(0.074, 0.064, u)); }
    // velvet: nearly black on shoulder, chest and back, wine red on the belly and along the neck; a pale collar behind the jaw
    const low = smooth(0.78, 0.55, u) * smooth(0.28, 0.05, z) * smooth(-0.45, -0.25, z), nt = smooth(0.4 * lz, 0.62 * lz, z), top = smooth(0, 0.8, n[1]); let c = mix(dk, red, Math.min(1, 0.6 * low * (0.5 + 0.8 * mott(p, 0.3 * f)) + nt * (0.12 + 0.5 * top) + 0.2 * gr - 0.05)); c = mix(c, blk, 0.5 * smooth(0.6, 0.0, gr) * smooth(0.12, 0.3, z) * smooth(0.5 * lz, 0.35, z)); if (/^(fem|hips)/.test(bone)) c = mix(c, wht, 0.75 * inn * smooth(0.62, 0.45, u) * (bone[0] === 'f' ? 1 : 0));
    const [, hv, hz] = h.rel(p); return mix(c, pal, smooth(-0.11, -0.02, hz + 0.05 * (mott(p, 0.06 * f) - 0.5)) * smooth(0.12, -0.05, hv) * smooth(-0.42, -0.33, hv) * 0.9);
  };
  b.mark = (_p, _n, bone) => [0, 1, TRUNK.test(bone) ? 1 : 0, 0.6];
  b.coat = (p, _n, bone) => { if (HEAD.test(bone)) { const [, , z] = h.rel(p); return lerp(0.75, 0.3, smooth(0.1, 0.7, z)); } return LEGS.test(bone) ? 0.6 : 1; };
  b.comb = (p, n, bone) => { if (HEAD.test(bone) || LEGS.test(bone) || /^tail/.test(bone)) return null; const e = smooth(0.25, 0.55, p[2] / S); return lay([0, lerp(-0.4, -1, e), lerp(-1, -0.6, e)], n); };
  b.thick = (_p, _n, bone) => (HEAD.test(bone) ? 2.6 : LEGS.test(bone) ? 1.5 : 1); b.hair = { n: 122000, w: 0.00105 * (0.55 + 0.45 * f), lift: 0.07, curl: 0.12 }; return b;
}

/** Wild water buffalo: deep barrel on strong legs, level back, low carried head with a wide wet nose, crescent horns, thin hair on slate hide, dried mud, two pale chevrons under the throat, grey-white stockings. */
function buffalo(y: boolean): Body {
  const b = new Body(), f = y ? 0.5 : 1, S = 1.68 * f, up = y ? 0.14 : 0, w = y ? 0.7 : 1, lz = y ? 0.8 : 1, lg = y ? 0.74 : 1; b.defMat = M.skin; b.voxel = 0.027 * f; b.furLen = y ? 0.013 : 0.022;
  beast(b, { sh: S, zf: 0.36 * lz, zr: -0.36 * lz, hh: 0.96, caps: [0.08, 0.05], k: 0.075, legK: 0.35,
    trunk: ([['hips', -0.49, 0.79, 0.54, 0.1], ['hips', -0.38, 0.91, 0.46, 0.178], ['spine', -0.2, 0.965, 0.375, 0.235], ['spine', 0.0, 0.965, 0.325, 0.262], ['chest', 0.18, 0.99, 0.345, 0.24], ['chest', 0.34, 1.01, 0.39, 0.195], ['chest', 0.47, 0.965, 0.455, 0.155], ['neck1', 0.6, y ? 0.96 : 0.915, 0.525, 0.122], ['neck2', 0.74, y ? 0.97 : 0.875, y ? 0.6 : 0.565, 0.104], ['head', 0.88, y ? 0.97 : 0.865, y ? 0.65 : 0.6, 0.1]] as Row[]).map(([n, z, t, d, q]) => [n, z * lz, y && z < 0.5 ? 0.4 * t + 0.57 : t, d + up * (z > 0.4 ? 0.5 : 1), q * w]), neck: [0.68, 0.38 * lz], head: [y ? 0.87 : 0.775, 0.82 * lz],
    fore: [0.19 * w, 0.125 * w, 0.098 * w, 0.066 * lg, 0.047 * lg, 0.034 * lg], hind: [0.215 * w, 0.135 * w, 0.1 * w, 0.045 * lg, 0.034 * lg], stance: 0.115, hstance: 0.12, fy: [0.45, 0.235, 0.05], hy: [0.47, 0.265, 0.05], fz: [0.085, -0.045, 0.0, 0.02], hz: [0.085, -0.1, -0.065],
    tail: { n: 5, y: 0.845, z: -0.6 * lz, len: 0.57, r0: 0.019, r1: 0.009, dir: [0, -1, -0.06] } }); taper(b, S, 0.1 * (y ? 0.82 : 1.2), 0.047 * lg, 0.12); shank(b, S, 0.036 * lg, 0.1);
  if (!y) relief(b, S, [['chest', 0.7, 0.14, 0.22, 0.045, 0.028], ['spine', 0.77, -0.17, 0.14, 0.075, 0.042], ['chest', 0.84, 0.31, 0.13, 0.05, -0.02], ['hips', 0.87, -0.28, 0.05, 0.055, -0.03], ['spine', 0.62, -0.06, 0.18, 0.016, -0.009], ['spine', 0.62, 0.0, 0.19, 0.016, -0.009], ['spine', 0.62, 0.06, 0.19, 0.016, -0.008], ['neck1', 0.72, 0.52, 0.16, 0.02, 0.016], ['neck1', 0.7, 0.6, 0.14, 0.018, 0.014], ['neck2', 0.7, 0.68, 0.12, 0.016, 0.012]]);
  if (!y) b.both((q, N) => b.ell('fem' + N, [0.125 * w * q * S, 0.53 * S, -0.46 * lz * S], [0.085 * w * S, 0.2 * S, 0.105 * S], [0.12, 0, 0], { k: 0.1 * S }));
  const slate: RGB = y ? [0.2, 0.155, 0.115] : [0.092, 0.084, 0.08], dk: RGB = [0.036, 0.031, 0.029], mud: RGB = [0.25, 0.215, 0.175], pal: RGB = [0.36, 0.33, 0.29], blk: RGB = [0.014, 0.012, 0.012];
  for (const N of ['R', 'L']) { hoof(b, 'toe' + N, 0.056 * lg * S, [0.055, 0.048, 0.042], 1); hoof(b, 'pto' + N, 0.053 * lg * S, [0.055, 0.048, 0.042], 1); }
  const L = 0.405 * S * (y ? 1.08 : 1), P = 0.46, h = face([0, b.at('head')[1], b.at('head')[2]], L, P, y ? 0.68 : 1), { H, R, T, D, sec } = h, k = 0.05 * L;
  b.loft(-P, [sec(-0.06, 0.2, -0.23, 0.175), sec(0.09, 0.262, -0.285, 0.21), sec(0.25, 0.258, -0.3, 0.215), sec(0.4, 0.208, -0.268, 0.185), sec(0.55, 0.165, -0.232, 0.16), sec(0.7, 0.138, -0.2, 0.15, 2.5), sec(0.84, 0.132, -0.182, 0.162, 2.7), sec(0.95, 0.105, -0.15, 0.15, 2.6)], 0.07 * L, 0.05 * L, { k: k * 1.6 });
  b.j('jaw', 'head', H(0, -0.12, 0.12)); b.j('mouth', 'head', H(0, -0.14, 0.99));
  b.loft(-P, [sec(0.08, -0.08, -0.34, 0.14, 2.2, 'jaw'), sec(0.32, -0.12, -0.335, 0.13, 2.2, 'jaw'), sec(0.6, -0.12, -0.262, 0.1, 2.2, 'jaw'), sec(0.8, -0.11, -0.222, 0.088, 2.3, 'jaw'), sec(0.9, -0.11, -0.2, 0.076, 2.3, 'jaw')], 0.08 * L, 0.045 * L, { k: 0.045 * L });
  b.ell('head', H(0, 0.008, 0.965), R(0.15, 0.09, 0.066), T(0.1), { k: 0.02 * L, mat: M.wet, col: [0.03, 0.026, 0.026], fur: 0 });
  const { r, hair } = tuft(b, 33, 0.6 + 0.4 * f);
  b.both((q, N) => {
    b.ell('head', H(0.088 * q, 0.022, 0.99), R(0.026, 0.036, 0.055), T(0.2, q * 0.75, q * 0.45), { cut: true, k: 0.018 * L, mat: M.wet, fur: 0, col: [0.008, 0.007, 0.007] }); b.ell('head', H(0.1 * q, 0.045, 0.92), R(0.045, 0.04, 0.06), T(0, q * 0.4, 0), { k: 0.035 * L });
    b.ell('head', H(0.17 * q, 0.175, 0.31), R(0.055, 0.036, 0.1), T(0.2, q * -0.2, 0), { k: k * 2 }); b.ell('head', H(0.165 * q, -0.02, 0.44), R(0.04, 0.034, 0.15), T(0.1, q * -0.25, 0), { k }); b.ell('head', H(0.135 * q, -0.14, 0.18), R(0.085, 0.16, 0.16), T(), { k: k * 1.3 });
    if (!y) { const a0 = H(0.12 * q, 0.2, 0.09), A = (x: number, u: number, z: number): V3 => add(a0, [x * q * S, u * S, z * S]); b.ell('head', a0, R(0.13, 0.115, 0.12), T(0, 0, q * -0.3), { k: k * 1.4 }); ribbed(b, [A(-0.035, 0, 0.01), A(0.075, -0.012, -0.01), A(0.17, -0.006, -0.055), A(0.262, 0.035, -0.115), A(0.32, 0.115, -0.175), A(0.322, 0.205, -0.21), A(0.268, 0.285, -0.215)], 0.076 * S, 0.0075 * S, [0.1 * q, 0.3, 1], 1.7 * q); }
    else b.cone('head', H(0.12 * q, 0.2, 0.1), H(0.2 * q, 0.26, 0.06), 0.05 * L, 0.03 * L, { k: k * 1.5 });
    // big hairy ears that stick out below the horns and sag
    const e0 = H(0.185 * q, 0.035, 0.02), E = (x: number, u: number, z: number): V3 => add(e0, [x * q * L, u * L, z * L]); b.j('ear' + N, 'head', e0); const g = y ? 1.25 : 1, dr = y ? 0.25 : 1, EP = [E(-0.03, 0.02, 0), E(0.14 * g, -0.04 * dr, -0.04), E(0.3 * g, -0.13 * dr, -0.07), E(0.42 * g, -0.25 * dr, -0.08)];
    if (!y) for (let i = 0; i < 420; i++) hair('head', H(0.17 * r() * q, 0.235 + 0.03 * r(), 0.02 + 0.2 * r()), D(0.35 * q * (r() - 0.3), 0.25, 0.9), 0.17 * L, mix([0.13, 0.11, 0.09], dk, r()), 0.0011, 0.35);
    fleshEar(b, 'ear' + N, EP, [0.15 * q, -0.45, 1], (t) => L * 0.125 * oval(0.5, 0.45, 1.6, 0.1)(t), 0.03 * L, M.fur);
    for (let i = 0; i < 460; i++) { const t = 0.12 + 0.85 * r(), c = curve(EP, t), s = r() < 0.65 ? -1 : 1; hair('ear' + N, add(c, [0, s * L * 0.1 * (0.5 + 0.45 * r()) * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.8)), 0.02 * L]), [0.8 * q, s * 0.7 - 0.5, 0.3 * r()], 0.13 * L, mix([0.2, 0.175, 0.15], dk, 0.2 + 0.7 * r()), 0.0011, 0.1); }
    if (!y) for (let i = 0; i < 26; i++) hair('jaw', H(0.09 * q * r(), -0.2, 0.62 + 0.25 * r()), D(0.5 * q, -1, 0.2), 0.07 * L, dk, 0.0007, 0.5);
  });
  sight(b, H(0.21, 0.075, 0.34), D(0.88, 0.08, 0.46), 0.042 * L * (y ? 1.15 : 1), { deep: 0.86, iris: [0.007, 0.005, 0.004], lid: mix(slate, dk, 0.6), open: [0.5, 0.42], irisR: 1.15, round: 1.25, tilt: 0.12, wide: 1.3, furred: { col: () => mix(slate, dk, 0.6), len: 0, rim: 0.16, gloss: true } });
  { const t = b.at('tail5'); for (let i = 0; i < 420; i++) hair('tail5', add(t, [(r() - 0.5) * 0.02, -0.09 * S * r(), (r() - 0.5) * 0.02]), [(r() - 0.5) * 0.4, -1, (r() - 0.5) * 0.4], 0.12 * S, dk, 0.0014, 0.1); }
  fineFace(b, h, L, S, 0.24, 0.86);
  b.paint = (p, n, bone) => {
    const u = p[1] / S, z = p[2] / S; if (/^ear/.test(bone)) return mix([0.17, 0.15, 0.13], slate, 0.4); if (b.perHair) return HEAD.test(bone) ? mix(y ? slate : [0.12, 0.1, 0.085], dk, 0.2 + 0.7 * grain(b, p)) : mix(y ? slate : [0.15, 0.13, 0.11], y ? [0.1, 0.075, 0.055] : [0.07, 0.06, 0.052], grain(b, p));
    if (HEAD.test(bone)) { const [x, v, hz] = h.rel(p), eD = eyeDist(b, p); let c = mix(slate, dk, 0.3 + 0.35 * mott(p, 0.09 * f)); c = mix(c, pal, 0.4 * smooth(-0.2, -0.28, v) * smooth(0.2, 0.4, hz)); c = mix(c, pal, 0.35 * smooth(0.12, 0.09, Math.abs(hz - 0.44)) * smooth(0.1, 0.13, x) * smooth(0.02, 0.05, v) * smooth(0.13, 0.09, v)); c = mix(c, dk, smooth(0.78, 0.92, hz)); c = mix(c, blk, smooth(1.6, 1.2, eD)); const lip = smooth(0.012, 0.004, Math.abs(v + 0.15 - (hz - 0.8) * 0.1)) * smooth(0.5, 0.58, hz); return mix(c, blk, lip * 0.9); }
    let c = mix(slate, dk, 0.45 * smooth(0.55, 0.3, u) + 0.25 * mott(p, 0.35 * f)); if (LEGS.test(bone)) c = mix(mix(slate, dk, 0.6), pal, 0.5 * smooth(0.25, 0.18, u) * smooth(0.07, 0.11, u)); if (/^tail/.test(bone)) return mix(slate, dk, 0.5); c = mix(c, [0.2, 0.13, 0.11], 0.3 * smooth(-0.3, -0.8, n[1]));
    // pale bands across throat and chest
    const under = smooth(0.35, -0.2, n[1]) * smooth(0.36, 0.48, z), v1 = smooth(0.028, 0.012, Math.abs(z - 0.66 * lz - 0.35 * Math.abs(p[0]) / S)), v2 = smooth(0.032, 0.014, Math.abs(z + 0.5 * (u - 0.6) - 0.52 * lz - 0.3 * Math.abs(p[0]) / S)); c = mix(c, pal, 0.8 * under * Math.max(v1, v2)); return y ? c : mix(c, mud, 0.55 * smooth(0.55, 1, u + 0.15 * (mott(p, 0.5) - 0.5)));
  };
  /** Mud (above 0 = may lie here), folds, breathing, grain. */
  b.mark = (p, n, bone) => { const u = p[1] / S, z = p[2] / S; if (/^ear/.test(bone)) return [0, 0, 0, 0.6 * f]; if (HEAD.test(bone)) { const [, v, hz] = h.rel(p); return [y ? 0 : 0.45 * smooth(0.12, 0.22, v) * smooth(0.6, 0.3, hz), 0.25, 0, 0.6 * f]; } return [y ? 0 : LEGS.test(bone) ? 0.5 * smooth(0.3, 0.15, u) : 0.42 + 0.35 * smooth(0.1, 0.9, n[1]) + 0.2 * smooth(0, -0.4, z), LEGS.test(bone) ? 0.3 : (0.3 + 0.65 * smooth(0.34, 0.5, z)) * smooth(0.95, 0.35, n[1]), TRUNK.test(bone) ? 1 : 0, f]; };
  b.coat = (p, _n, bone) => { if (/^ear/.test(bone)) return 0.7; if (HEAD.test(bone)) { const [, v, z] = h.rel(p); return 0.35 + 1.6 * smooth(0.12, 0.24, v) * smooth(0.42, 0.2, z) - 0.2 * smooth(0.6, 0.9, z); } return LEGS.test(bone) ? 0.4 : 1 + 0.5 * smooth(0.3, 0.6, p[2] / S); };
  b.comb = (p, n, bone) => { if (HEAD.test(bone) || LEGS.test(bone) || /^tail/.test(bone)) return null; const q = Math.sin(p[2] * 9 / f + p[1] * 5 / f) * 0.35; return lay([0, -0.8 + q, -0.8], n); };
  b.thick = (p, n, bone) => { if (/^ear/.test(bone)) return 6; if (HEAD.test(bone)) { const [, v, z] = h.rel(p); return z > 0.86 ? 0 : 1.4 + 5 * smooth(0.12, 0.22, v) * smooth(0.42, 0.2, z); } return LEGS.test(bone) ? 0.8 : 0.7 + 0.9 * smooth(0.4, 0.95, n[1]); };
  b.hair = { n: y ? 80000 : 90000, w: 0.0008 * (0.55 + 0.45 * f), lift: 0.12, curl: 0.35, hide: true }; return b;
}

/** Foot of a hippo: four toes spread from a round pad, each with a blunt nail. */
function pad(b: Body, bone: string, r: number, col: RGB) {
  const t = b.at(bone), y = t[1]; b.ell(bone, [t[0], y * 0.95, t[2] + r * 0.05], [r * 1.0, y * 1.0, r * 1.05], [0, 0, 0], { k: r * 0.45 });
  for (const u of [-1.5, -0.5, 0.5, 1.5]) { const a = u * 0.48, c: V3 = [t[0] + Math.sin(a) * r * 0.95, y * 0.5, t[2] + Math.cos(a) * r * 0.92]; b.ell(bone, c, [r * 0.3, y * 0.55, r * 0.46], [0.15, a, 0], { k: r * 0.16 }); b.ell(bone, add(c, [Math.sin(a) * r * 0.3, y * 0.02, Math.cos(a) * r * 0.3]), [r * 0.23, y * 0.42, r * 0.2], [-0.2, a, 0], { k: r * 0.03, mat: M.horn, col }); }
  b.ell(bone, [t[0], -y, t[2]], [r * 4, y, r * 4], [0, 0, 0], { cut: true, k: r * 0.08 });
}
/** Hippo: a barrel on short pillars, folds round the neck, a head as wide as deep: raised eyes, nostrils and ears on one line, swollen muzzle, and a jaw that is its own skin and opens very wide. */
function hippo(y: boolean): Body {
  const b = new Body(), f = y ? 0.42 : 1, S = 1.42 * f, up = y ? 0.07 : 0, w = y ? 0.86 : 1, lz = y ? 0.84 : 1; b.defMat = M.skin; b.voxel = 0.027 * f; b.furLen = 0;
  beast(b, { sh: S, zf: 0.52 * lz, zr: -0.55 * lz, hh: 0.92, caps: [0.1, 0.06], k: 0.1,
    trunk: ([['hips', -0.8, 0.755, 0.45, 0.2], ['hips', -0.68, 0.875, 0.33, 0.285], ['spine', -0.42, 0.985, 0.225, 0.35], ['spine', -0.1, 1.025, 0.185, 0.385], ['spine', 0.2, 1.015, 0.195, 0.38], ['chest', 0.44, 0.98, 0.25, 0.345], ['chest', 0.59, 0.955, 0.31, 0.3], ['neck1', 0.655, 0.93, 0.345, 0.27], ['neck1', 0.71, 0.94, 0.335, 0.285], ['neck2', 0.76, 0.925, 0.375, 0.255], ['neck2', 0.81, 0.935, 0.43, 0.26], ['head', 0.86, 0.945, 0.6, 0.215]] as Row[]).map(([n, z, t, d, q]) => [n, z * lz, t, d + up, q * w]), neck: [0.66, 0.56 * lz], head: [0.7, 0.8 * lz],
    fore: [0.2, 0.155, 0.125, 0.105, 0.09, 0.086], hind: [0.225, 0.15, 0.12, 0.09, 0.086], stance: 0.2, hstance: 0.195, fy: [0.37, 0.16, 0.05], hy: [0.38, 0.17, 0.05], fz: [0.05, -0.03, 0.0, 0.02], hz: [0.07, -0.06, -0.03],
    tail: { n: 2, y: 0.73, z: -0.89 * lz, len: 0.28, r0: 0.045, r1: 0.022, dir: [0, -1, -0.14] } });
  const nail: RGB = [0.13, 0.1, 0.09], hide: RGB = y ? [0.15, 0.105, 0.1] : [0.1, 0.07, 0.069], dk: RGB = [0.036, 0.027, 0.031], pink: RGB = [0.3, 0.165, 0.145], flesh: RGB = [0.48, 0.2, 0.165];
  for (const N of ['R', 'L']) { pad(b, 'toe' + N, 0.098 * S, nail); pad(b, 'pto' + N, 0.092 * S, nail); }
  const L = 0.62 * S * (y ? 1.04 : 1), P = -0.1, /* nostrils, eyes and ears on one line: the water stands at 1.36 m */ h = face([0, 0.738 * S, (y ? 0.79 : 0.8) * lz * S], L, P, y ? 0.8 : 1), { H, R, T, D } = h, k = 0.05 * L;
  const lip = (z: number) => -0.135 + 0.05 * smooth(0.8, 0.5, z) + 0.075 * smooth(0.5, 0.24, z), jw = b.part(), sec = (z: number, bone: 'head' | 'jaw', edge: number, wd: number, n = 2.4): Sec => { const hi = bone === 'head', c = lip(z) + (hi ? 0.02 : -0.02), q = H(0, c, z); return { bone, p: [q[1], q[2]], w: wd * L, t: (hi ? edge - c : 0.05) * L, b: (hi ? 0.055 : c - edge) * L, n }; };
  const UW: [number, number, number, number][] = [[-0.08, 0.3, 0.25, 2.4], [0.06, 0.345, 0.275, 2.4], [0.18, 0.35, 0.275, 2.4], [0.3, 0.33, 0.255, 2.4], [0.42, 0.29, 0.232, 2.4], [0.54, 0.245, 0.215, 2.5], [0.66, 0.225, 0.225, 2.7], [0.77, 0.222, 0.258, 2.9], [0.87, 0.2, 0.272, 3], [0.95, 0.14, 0.245, 2.7]], LW: [number, number, number][] = [[0.1, -0.39, 0.2], [0.2, -0.43, 0.215], [0.33, -0.43, 0.235], [0.46, -0.405, 0.222], [0.6, -0.375, 0.2], [0.72, -0.35, 0.225], [0.81, -0.335, 0.235], [0.88, -0.29, 0.2]];
  b.loft(-P, UW.map(([z, t, wd, n]) => sec(z, 'head', t, wd, n)), 0.07 * L, 0.05 * L, { k: k * 1.4 }); b.j('jaw', 'head', H(0, -0.03, 0.07)); b.j('mouth', 'head', H(0, -0.14, 0.99));
  jw.loft(-P, LW.map(([z, t, wd]) => sec(z, 'jaw', t, wd, 2.5)), 0.05 * L, 0.05 * L, { k: 0.03 * L });
  const span = (l: number[][], i: number, z: number) => { let j = 0; while (j < l.length - 2 && z > l[j + 1][0]) j++; return lerp(l[j][i], l[j + 1][i], Math.min(1, Math.max(0, (z - l[j][0]) / (l[j + 1][0] - l[j][0])))); };
  // roof of the mouth and floor with the tongue
  b.ell('head', H(0, -0.12, 0.6), R(0.13, 0.075, 0.3), T(-0.05), { cut: true, k: 0.05 * L }); b.ell('head', H(0, -0.2, 0.42), R(0.165, 0.21, 0.4), T(), { cut: true, k: 0.05 * L }); jw.ell('jaw', H(0, -0.09, 0.52), R(0.135, 0.09, 0.32), T(0.06), { cut: true, k: 0.05 * L }); jw.ell('jaw', H(0, -0.155, 0.44), R(0.095, 0.05, 0.3), T(0.08), { k: 0.03 * L }); b.both((q) => { jw.ell('jaw', H(0.115 * q, -0.23, 0.13), R(0.17, 0.225, 0.2), T(), { k: 0.09 * L }); jw.ell('jaw', H(0.16 * q, -0.17, 0.32), R(0.085, 0.13, 0.14), T(0.3, 0, 0), { k: 0.08 * L }); jw.ell('jaw', H(0.12 * q, -0.2, 0.82), R(0.105, 0.075, 0.07), T(), { k: 0.05 * L }); });
  /** Cheek: behind the corner of the mouth the skin of the jaw stays with the head along the lip line and stretches when the mouth opens. */
  jw.hinge = (p) => { const [x, v, z] = h.rel(p), top = Math.max(smooth(0.24, 0.5, z), smooth(0.02, 0.2, z) * smooth(0.2, 0.13, x)); return lerp(top, 1, smooth(0.02, 0.3, lip(z) - v)); };
  const { r, hair } = tuft(b, 47, 0.6 + 0.4 * f), tooth = (bone: string, p: V3[], rr: number) => b.tube(bone, p, [rr * L, rr * 0.95 * L, rr * 0.75 * L, 0.003 * L], (t) => mix([0.3, 0.17, 0.07], [0.52, 0.4, 0.2], smooth(0.1, 0.8, t)), M.horn, 12);
  b.both((q, N) => {
    for (const [x, v, z, r1] of [[0.13, 0.4, 0.235, 0.09], [0.15, 0.27, 0.36, 0.075], [0.12, 0.37, 0.18, 0.1]]) b.ell('head', H((x + 0.09) * q, v, z), R(r1, 0.01, 0.016), T(0, 0, q * -0.5), { cut: true, k: 0.022 * L });
    // swollen lips over the tusks, nostrils that stand up, cheek, groove from eye to muzzle, knob of the eye
    b.ell('head', H(0.165 * q, -0.055, 0.825), R(0.135, 0.175, 0.15), T(0.1, q * 0.15, 0), { k: k * 1.6 }); b.ell('head', H(0.2 * q, -0.045, 0.56), R(0.05, 0.075, 0.16), T(-0.12, q * -0.12, 0), { k: k * 1.6 }); b.ell('neck2', H(0.12 * q, -0.21, -0.07), R(0.185, 0.24, 0.2), T(), { k: 0.09 * L }); b.ell('head', H(0.262 * q, -0.06, 0.4), R(0.012, 0.075, 0.016), T(0.5, 0, 0), { cut: true, k: 0.03 * L }); b.ell('head', H(0.105 * q, 0.185, 0.87), R(0.058, 0.05, 0.085), T(0.25, q * 0.25, 0), { k: k * 1.3 }); b.ell('head', H(0.112 * q, 0.236, 0.9), R(0.028, 0.045, 0.05), T(0.35, q * 0.6, q * -0.35), { cut: true, k: 0.02 * L, col: [0.02, 0.011, 0.01] });
    b.ell('head', H(0.185 * q, 0.03, 0.2), R(0.11, 0.17, 0.19), T(), { k: k * 1.6 }); b.ell('head', H(0.215 * q, 0.15, 0.54), R(0.045, 0.03, 0.12), T(0.35, q * -0.1, 0), { cut: true, k: 0.07 * L }); b.ell('head', H(0.16 * q, 0.325, 0.28), R(0.072, 0.07, 0.105), T(0, q * 0.3, 0), { k: k * 2.6 });
    if (!y) { const j = (x: number, v: number, z: number): V3 => H(x * q, v, z); tooth('jaw', [j(0.15, -0.2, 0.83), j(0.165, -0.1, 0.85), j(0.172, -0.01, 0.84), j(0.165, 0.055, 0.81)], 0.028); tooth('jaw', [j(0.045, -0.2, 0.84), j(0.047, -0.14, 0.89), j(0.05, -0.105, 0.925), j(0.05, -0.085, 0.95)], 0.021); tooth('head', [j(0.17, 0.0, 0.8), j(0.178, -0.14, 0.8), j(0.178, -0.2, 0.79), j(0.17, -0.235, 0.77)], 0.026); tooth('head', [j(0.06, 0.0, 0.86), j(0.062, -0.13, 0.87), j(0.063, -0.18, 0.87), j(0.063, -0.215, 0.86)], 0.018); }
    const e0 = H(0.215 * q, 0.325, 0.02), E = (x: number, u: number, z: number): V3 => add(e0, D(x * q, u, z), L * (y ? 1.2 : 1)); b.j('ear' + N, 'head', e0); b.ell('ear' + N, e0, R(0.05, 0.04, 0.05), T(), { k: k * 1.4 });
    leaf(b, 'ear' + N, [E(-0.005, -0.02, 0), E(0.02, 0.035, -0.005), E(0.04, 0.085, -0.008), E(0.05, 0.13, -0.01)], D(0.45 * q, 0.1, 0.85), 0.062 * L * (y ? 1.2 : 1), oval(0.62, 0.55, 2, 0.05), (t) => lerp(2.3, 1.3, smooth(0, 0.6, t)), { out: mix(hide, dk, 0.4), inn: pink, rim: mix(hide, pink, 0.5), fur: 0, edge: 0.8, thick: 0.3 });
    for (let i = 0; i < 90; i++) { const v = -0.13 + 0.2 * r(), z = 0.74 + 0.22 * r(); hair('head', H((0.27 - 0.02 * r()) * q, v, z), D(0.9 * q, -0.2 + 0.4 * r(), 0.5), 0.05 * L, dk, 0.0015, 0.9); } for (let i = 0; i < 40; i++) hair('head', H(0.2 * r() * q, -0.04 - 0.08 * r(), 1.05), D(0.4 * q * r(), -0.2 + 0.4 * r(), 1), 0.045 * L, dk, 0.0015, 0.9);
    for (let i = 0; i < 40; i++) hair('ear' + N, E(0.03 + 0.03 * r(), 0.06 + 0.06 * r(), 0.01), [0.4 * q, 0.6, 0.6], 0.035 * L, pink, 0.0007, 0.4);
  });
  sight(b, H(0.2, 0.352, 0.3), D(0.85, 0.12, 0.5), 0.03 * L * (y ? 1.35 : 1), { deep: 0.5, iris: [0.03, 0.016, 0.01], lid: mix(hide, dk, 0.3), open: [0.4, 0.36], irisR: 1, round: 1.35, tilt: 0.05, wide: 1.4, socket: 0.8, furred: { col: () => mix(hide, dk, 0.3), len: 0, rim: 0.16, gloss: true } });
  { const t = b.at('tail2'); for (let i = 0; i < 90; i++) hair('tail2', add(t, [(r() - 0.5) * 0.04 * f, -0.13 * S * r(), (r() - 0.5) * 0.02 * f]), [(r() - 0.5) * 0.8, -1, (r() - 0.5) * 0.3], 0.07 * S, dk, 0.0022, 0.3); }
  b.fine = [{ axis: 2, from: H(0, 0, 0.2)[2], to: H(0, 0, 0.38)[2], k: 0.36 }, { axis: 2, from: H(0, 0, 0.38)[2], to: 9, k: 0.46 }, { axis: 1, from: 0, to: 0.08 * S, k: 0.5 }, { axis: 1, from: H(0, 0.24, 0.3)[1], to: H(0, 0.44, 0.3)[1], k: 0.42 }, { axis: 0, from: -0.3 * L, to: 0.3 * L, k: 0.7 }];
  /** Inside of the shut mouth: the faces of both jaws. */
  const gum = (p: V3) => { const [x, v, z] = h.rel(p), l = lip(z); return z > 0.02 && x < (z < 0.45 ? 0.195 : span(LW, 2, z) - 0.035) && (z < 0.845 ? v < l + 0.12 && v > l - (z < 0.45 ? 0.2 : 0.12) : z < 0.9 && Math.abs(v - l) < 0.06); };
  b.kind = jw.kind = (p) => (p[2] > H(0, 0, 0)[2] && gum(p) ? M.mouth : null);
  b.paint = (p, n, bone) => {
    const u = p[1] / S, z = p[2] / S, q = mott(p, 0.3 * f); if (HEAD.test(bone)) { if (gum(p)) return mix(flesh, [0.3, 0.1, 0.09], mott(p, 0.07 * f)); const [x, v, hz] = h.rel(p), eD = eyeDist(b, p); let c = mix(hide, dk, 0.35 + 0.35 * q * smooth(-0.1, 0.2, v)); c = mix(c, pink, Math.max(0.4 * smooth(3.6, 1.5, eD), 0.2 * smooth(-0.12, -0.3, v), 0.4 * smooth(0.1, 0.05, Math.hypot(x - 0.2, v - 0.29, hz - 0.03)))); c = mix(c, mix(dk, hide, 0.35), 0.6 * smooth(0.72, 0.86, hz) * smooth(0.2, 0.0, v)); c = mix(c, [0.012, 0.008, 0.008], smooth(1.15, 0.75, Math.hypot((x - 0.112 + 0.25 * (hz - 0.9)) / 0.017, (hz - 0.9) / 0.04)) * smooth(0.12, 0.16, v)); return mix(c, dk, smooth(1.5, 1.2, eD) * 0.8); }
    const belly = smooth(-0.05, -0.75, n[1]), crease = Math.max(...[0.655, 0.76, 0.6].map((a) => smooth(0.03, 0.008, Math.abs(z / lz - a - 0.04 * Math.sin(u * 7))))), pit = LEGS.test(bone) ? 0.25 : /^(hum|fem|scap)/.test(bone) ? 0.35 * smooth(0.1, -0.6, Math.sign(p[0]) * n[0]) : 0; let c = mix(hide, dk, 0.55 * smooth(0.1, 0.9, n[1]) + 0.35 * q); return mix(c, pink, Math.min(0.75, Math.max((y ? 0.55 : 0.42) * belly, 0.3 * crease * smooth(0.95, 0.7, u), pit)));
  };
  /** Dashes, folds, breathing, grain. */
  b.mark = (p, n, bone) => { const u = p[1] / S, z = p[2] / S / lz; if (HEAD.test(bone)) return [0, 0.25, 0, 0.7 * f]; if (/^tail/.test(bone)) return [0, 0.3, 0, 0.7 * f]; const side = smooth(0.85, 0.3, Math.abs(n[1])); return [LEGS.test(bone) ? 0 : 0.85 * side * smooth(0.55, 0.3, z), LEGS.test(bone) ? 0.12 : 0.12 + 0.55 * smooth(0.45, 0.6, z) + 0.4 * smooth(0.4, 0.25, u), TRUNK.test(bone) ? 1 : 0, f]; };
  jw.paint = b.paint; jw.mark = b.mark; return b;
}
// rough below 1 = short smooth coat.
HEAVY.okapi = { rough: 0.72, pattern: 12, dark: [0.56, 0.5, 0.42], gait: { stagger: [-0.07, 0.12], dip: [1, 0.15, 0.4], bow: 0.3, paddle: 1.3, spine: 0.7, tail: { up: 0, sway: 0.12, droop: 0 } }, build: okapi };
HEAVY.buffalo = { pattern: 17, dark: [0, 0, 0], gait: { stagger: [0.07, -0.12], bow: 0.05, paddle: 1.15, spine: 0.4, bounce: 0.6, tail: { up: 0, sway: 0.16, droop: 0 } }, build: buffalo };
HEAVY.hippo = { pattern: 16, dark: [0, 0, 0], gait: { stagger: [0.08, -0.12], gape: [1.3, 0.75], nod: 0.82, spine: 0.25, bounce: 0.45, stride: 0.95, tail: { up: 0, sway: 0.1, droop: 0 } }, build: hippo };
