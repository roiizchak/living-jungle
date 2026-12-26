import { M, add, mixV, norm, type Body, type RGB, type V3 } from './sdf';
import { lerp, smooth } from '../sim/rng';

/** Shared four-legged body plan. All lengths in metres; heights measured at the top of the back. */
export interface Quad {
  sh: number; hh: number; len: number;
  /** Half width and half depth of ribcage, belly, rump. */
  chest: [number, number]; belly: [number, number]; rump: [number, number];
  neck: { len: number; up: number; r0: number; r1: number }; head: number;
  /** Bone radius at the wrist; leg muscle factors. */
  bone: number; thigh: number; arm: number; foot: 'paw' | 'hoof' | 'toes' | 'bear' | 'pillar'; stance: number; hstance?: number;
  tail: { n: number; len: number; r: number; dir: V3 }; elbow?: number; k?: number;
}
export function quad(b: Body, q: Quad) {
  const { sh, hh, len } = q, zc = len / 2, zh = -len / 2, cy = sh - q.chest[1] * 1.02, hy = hh - q.rump[1] * 0.98, k = (q.k ?? 0.055) * sh / 0.7;
  b.meta.size = sh / 0.7; b.meta.sh = sh;
  const digi = q.foot === 'paw' || q.foot === 'hoof' || q.foot === 'toes';
  b.j('hips', null, [0, hy, zh]); b.j('spine', 'hips', [0, lerp(hy, cy, 0.4), lerp(zh, zc, 0.4)]); b.j('chest', 'spine', [0, cy, zc - 0.12 * len]);
  // trunk
  b.ell('chest', [0, cy, zc - 0.1 * len], [q.chest[0], q.chest[1], len * 0.36], [0.08, 0, 0], { k }); b.ell('spine', [0, lerp(hy, cy, 0.45) - 0.03 * sh, lerp(zh, zc, 0.42)], [q.belly[0], q.belly[1], len * 0.4], [0, 0, 0], { k });
  b.ell('hips', [0, hy, zh + 0.03 * len], [q.rump[0], q.rump[1], len * 0.27], [-0.1, 0, 0], { k });
  b.cone('spine', [0, cy, zc - 0.16 * len], [0, hy, zh + 0.1 * len], q.chest[1] * 0.93, q.rump[1] * 0.92, { k, flat: Math.min(q.chest[0] / q.chest[1], q.rump[0] / q.rump[1]) * 1.02 });
  b.cone('spine', [0, sh - 0.09 * sh, zc - 0.12 * len], [0, hh - 0.09 * sh, zh + 0.05 * len], 0.075 * sh, 0.075 * sh, { k: k * 1.2 });
  // neck
  const n0: V3 = [0, cy + q.chest[1] * 0.42, zc + 0.02 * len], nd: V3 = norm([0, Math.sin(q.neck.up), Math.cos(q.neck.up)]), nm = add(n0, nd, q.neck.len * 0.5), hd = add(n0, nd, q.neck.len);
  b.j('neck1', 'chest', n0); b.j('neck2', 'neck1', nm); b.j('head', 'neck2', hd);
  b.cone('neck1', add(n0, nd, -0.1 * sh), nm, q.neck.r0, lerp(q.neck.r0, q.neck.r1, 0.55), { k: k * 1.5, flat: 0.86 }); b.cone('neck2', nm, hd, lerp(q.neck.r0, q.neck.r1, 0.55), q.neck.r1, { k: k * 1.2, flat: 0.9 });
  // tail
  let tp: V3 = [0, hh - q.rump[1] * 0.42, zh - 0.22 * len], prev = 'hips'; const td = norm(q.tail.dir);
  for (let i = 1; i <= q.tail.n; i++) { b.j('tail' + i, prev, tp); prev = 'tail' + i; const nx = add(tp, td, q.tail.len / q.tail.n), f = (i - 1) / q.tail.n; b.cone(prev, tp, nx, q.tail.r * (1 - 0.4 * f), q.tail.r * (1 - 0.4 * (f + 1 / q.tail.n)), { k: i === 1 ? k : 0.015 }); tp = nx; }
  b.both((s, S) => {
    const x = q.stance * s, B = q.bone, A = q.arm, F = q.thigh;
    // ---- front leg ----
    const scT: V3 = [x * 0.62, sh * 0.96, zc - 0.1 * sh], hu: V3 = [x * 0.98, sh * 0.63, zc + 0.08 * sh], el: V3 = [x * 1.0, sh * (q.elbow ?? 0.47), zc - 0.075 * sh], wr: V3 = digi ? [x, sh * (q.foot === 'hoof' ? 0.27 : 0.155), zc - 0.01 * sh] : [x, sh * 0.09, zc - 0.03 * sh], to: V3 = digi ? [x, q.foot === 'hoof' ? sh * 0.045 : sh * 0.045, zc + (q.foot === 'hoof' ? 0.01 : 0.045) * sh] : [x, sh * 0.045, zc + 0.045 * sh];
    b.j('scap' + S, 'chest', scT); b.j('hum' + S, 'scap' + S, hu); b.j('rad' + S, 'hum' + S, el); b.j('car' + S, 'rad' + S, wr); b.j('toe' + S, 'car' + S, to);
    b.ell('scap' + S, mixV(scT, hu, 0.45), [0.075 * sh * A, 0.21 * sh, 0.135 * sh], [0.35, 0, s * 0.12], { k }); b.ell('hum' + S, add(mixV(hu, el, 0.4), [0, 0.02 * sh, -0.03 * sh]), [0.068 * sh * A, 0.15 * sh, 0.1 * sh * A], [-0.45, 0, 0], { k }); b.ell('hum' + S, add(hu, [0, 0, 0.0]), [0.062 * sh * A, 0.08 * sh, 0.07 * sh], [0, 0, 0], { k });
    b.cone('rad' + S, el, mixV(el, wr, 0.55), 0.064 * sh * A, B * 1.22, { k: k * 0.7 }); b.cone('rad' + S, mixV(el, wr, 0.5), wr, B * 1.25, B, { k: k * 0.4 }); b.cone('car' + S, wr, to, B * 1.02, B * (digi ? 0.92 : 1.05), { k: k * 0.35 });
    // ---- hind leg ----
    const X = (q.hstance ?? q.stance) * s, fe: V3 = [X * 0.8, hy + 0.0 * hh, zh + 0.03 * len], kn: V3 = [X * 1.05, hh * 0.47, zh + 0.03 * len + (q.foot === 'pillar' ? 0.05 : 0.13) * hh], ho: V3 = digi ? [X, hh * (q.foot === 'hoof' ? 0.33 : 0.265), zh - 0.105 * hh] : [X, hh * 0.1, zh - (q.foot === 'pillar' ? 0.005 : 0.05) * hh], pt: V3 = digi ? [X, hh * 0.045, zh - 0.045 * hh] : [X, hh * 0.045, zh + 0.05 * hh];
    b.j('fem' + S, 'hips', fe); b.j('tib' + S, 'fem' + S, kn); b.j('tar' + S, 'tib' + S, ho); b.j('pto' + S, 'tar' + S, pt);
    b.ell('fem' + S, add(mixV(fe, kn, 0.42), [0, 0, -0.035 * hh]), [0.085 * hh * F, 0.215 * hh, 0.145 * hh * F], [-0.35, 0, 0], { k }); b.ell('fem' + S, add(fe, [0, 0.03 * hh, -0.05 * hh]), [0.08 * hh * F, 0.12 * hh, 0.14 * hh], [0, 0, 0], { k });
    b.cone('tib' + S, kn, mixV(kn, ho, 0.5), 0.075 * hh * F, 0.048 * hh * F, { k: k * 0.9 }); b.cone('tib' + S, mixV(kn, ho, 0.45), ho, 0.05 * hh * F, B * 1.02, { k: k * 0.5 }); b.ell('tar' + S, ho, [B * 0.95, B * 1.2, B * 1.35], [0, 0, 0], { k: k * 0.4 }); b.cone('tar' + S, ho, pt, B * 1.0, B * (digi ? 0.95 : 1.1), { k: k * 0.35 });
    foot(b, q, 'toe' + S, to, s, 1); foot(b, q, 'pto' + S, pt, s, 0.93);
  });
  b.meta.headY = hd[1]; b.meta.headZ = hd[2];
  return hd;
}
function foot(b: Body, q: Quad, bone: string, t: V3, s: number, f: number) {
  const B = q.bone * f, y = t[1];
  if (q.foot === 'paw' || q.foot === 'bear') {
    const w = q.foot === 'bear' ? 1.25 : 1; b.ell(bone, [t[0], y * 0.95, t[2] + B * 0.7], [B * 1.42 * w, y * 0.98, B * 1.75], [0, 0, 0], { k: 0.02 });
    for (let i = 0; i < (w > 1 ? 5 : 4); i++) { const n = w > 1 ? 5 : 4, u = (i - (n - 1) / 2) / ((n - 1) / 2), c: V3 = [t[0] + u * B * 1.05 * w, y * 0.72, t[2] + B * (2.15 - Math.abs(u) * 0.45)]; b.ell(bone, c, [B * 0.46, y * 0.72, B * 0.72], [0, 0, 0], { k: 0.007 }); if (w > 1) b.tube(bone, [add(c, [0, y * 0.25, B * 0.4]), add(c, [0, y * 0.1, B * 1.05]), add(c, [0, -y * 0.45, B * 1.45])], [B * 0.17, B * 0.13, B * 0.02], [0.75, 0.68, 0.5], M.horn, 6); }
  } else if (q.foot === 'hoof') {
    for (const u of [-1, 1]) { const c: V3 = [t[0] + u * B * 0.55, 0, t[2] + B * 0.2]; b.cone(bone, [c[0], y * 1.3, c[2]], [c[0], y * 0.42, c[2] + B * 0.75], B * 0.62, B * 0.66, { k: 0.008, mat: M.horn, col: [0.045, 0.04, 0.035], fur: 0 }); }
    b.ell(bone, [t[0], y * 1.7, t[2] - B * 0.1], [B * 0.98, B * 1.1, B * 1.05], [0, 0, 0], { k: 0.012 });
  } else if (q.foot === 'toes') {
    b.ell(bone, [t[0], y, t[2] + B * 0.35], [B * 1.25, y * 0.95, B * 1.3], [0, 0, 0], { k: 0.02 });
    for (const u of [-1, 0, 1]) { const c: V3 = [t[0] + u * B * 1.0, y * 0.55, t[2] + B * (1.75 - Math.abs(u) * 0.55)]; b.ell(bone, c, [B * 0.52, y * 0.62, B * 0.8], [0, u * 0.35, 0], { k: 0.008 }); b.ell(bone, add(c, [u * B * 0.12, y * 0.05, B * 0.6]), [B * 0.42, y * 0.42, B * 0.36], [0, u * 0.35, 0], { k: 0.003, mat: M.horn, col: [0.07, 0.06, 0.05], fur: 0 }); }
  }
  void s;
}
/** Places eye and lid joints and builds the eyeball. */
export function eyes(b: Body, at: V3, dir: V3, r: number, iris: RGB, slit: number, lid: RGB, open = 0.5, socket = 1.15) {
  b.both((s, S) => {
    const p: V3 = [at[0] * s, at[1], at[2]], d = norm([dir[0] * s, dir[1], dir[2]]);
    b.ell('head', add(p, d, r * 0.35), [r * socket, r * socket * 0.86, r * socket], [0, 0, 0], { cut: true, k: r * 0.5 });
    b.j('eye' + S, 'head', p); b.j('lid' + S, 'head', p); (b.joints[b.joints.length - 1] as any).axis = norm([d[2], 0, -d[0]]); b.eye(S, d, r, iris, slit, lid, open);
  });
}

export function catHead(b: Body, h: V3, s: number, o: { iris: RGB; nose: RGB; lid: RGB; ear: number; jowl: number; whisk?: number; earOut?: RGB }) {
  const H = (x: number, y: number, z: number): V3 => [h[0] + x * s, h[1] + y * s, h[2] + z * s], R = (x: number, y: number, z: number): V3 => [x * s, y * s, z * s], k = 0.16 * s;
  b.j('jaw', 'head', H(0, -0.12, 0.1)); b.j('mouth', 'head', H(0, -0.3, 1.25));
  b.ell('head', H(0, 0.16, -0.05), R(0.62, 0.55, 0.72), [0, 0, 0], { k: k * 1.4 }); b.cone('head', H(0, 0.34, 0.2), H(0, 0.1, 1.05), 0.36 * s, 0.24 * s, { k, flat: 1.12 });
  b.ell('jaw', H(0, -0.34, 0.45), R(0.42, 0.24, 0.6), [0.1, 0, 0], { k }); b.ell('jaw', H(0, -0.36, 1.02), R(0.22, 0.17, 0.24), [0, 0, 0], { k: k * 0.7 });
  b.both((q, S) => {
    b.ell('head', H(0.45 * q, -0.08, 0.2), R(0.3 * o.jowl, 0.4, 0.46), [0, 0, 0], { k }); b.ell('head', H(0.36 * q, 0.12, 0.52), R(0.24, 0.16, 0.34), [0, q * 0.3, 0], { k: k * 0.8 });
    b.ell('head', H(0.165 * q, -0.13, 1.1), R(0.225, 0.19, 0.27), [0, 0, 0], { k: k * 0.6 }); b.ell('head', H(0.3 * q, 0.42, 0.56), R(0.17, 0.09, 0.22), [0.3, q * 0.4, 0], { k: k * 0.8 });
    b.j('ear' + S, 'head', H(0.46 * q, 0.56, -0.18)); b.ear('ear' + S, H(0.42 * q, 0.47, -0.16), [0.42 * q, 0.9, -0.12], [0.5 * q, 0.05, 0.86], 0.4 * o.ear * s, 0.225 * o.ear * s, o.earOut ?? [0.05, 0.04, 0.035], [0.55, 0.44, 0.36], 0.9, 0.4);
    for (const [x, z] of [[0.13, 1.17]]) { b.tube('head', [H(x * q, -0.2, z), H(x * q, -0.36, z + 0.01), H(x * q * 0.95, -0.47, z - 0.05)], [0.045 * s, 0.035 * s, 0.006 * s], [0.86, 0.81, 0.68], M.horn, 6); b.tube('jaw', [H(x * q * 0.9, -0.34, z + 0.04), H(x * q * 0.95, -0.24, z + 0.05), H(x * q, -0.13, z + 0.04)], [0.036 * s, 0.03 * s, 0.005 * s], [0.86, 0.81, 0.68], M.horn, 6); }
    for (let i = 0; i < 6; i++) { const y = -0.12 - (i % 3) * 0.055, z = 1.12 - (i % 2) * 0.09, a = H(0.33 * q, y, z), L = (o.whisk ?? 0.75) * (0.8 + 0.25 * (i % 3)); b.tube('head', [a, add(a, R(0.34 * q * L, 0.02 - 0.05 * (i % 3), 0.02)), add(a, R(0.75 * q * L, -0.1 - 0.07 * (i % 3), -0.12))], [0.006 * s, 0.005 * s, 0.001 * s], [0.85, 0.85, 0.8], M.horn, 3); }
  });
  b.ell('head', H(0, 0.03, 1.33), R(0.13, 0.085, 0.09), [0.35, 0, 0], { k: k * 0.2, mat: M.wet, col: o.nose, fur: 0 }); b.both((q) => b.ell('head', H(0.062 * q, 0.005, 1.41), R(0.03, 0.022, 0.05), [0, 0, 0], { cut: true, k: 0.02 * s, col: [0.03, 0.02, 0.02] }));
  b.ell('head', H(0, -0.245, 0.95), R(0.34, 0.018, 0.52), [0.06, 0, 0], { cut: true, k: 0.03 * s, col: [0.05, 0.03, 0.03] });
  eyes(b, H(0.3, 0.215, 0.765), [0.45, 0.12, 0.88], 0.1 * s, o.iris, 0, o.lid, 0.42);
  void smooth;
}

export interface Head {
  /** Skull half sizes; muzzle: end point, start and end radius, width factor; jaw depth. Units of head size s. */
  skull: V3; muz: { y0: number; y1: number; z1: number; r0: number; r1: number; flat: number }; jaw: number; cheek: number;
  ear: { at: V3; r: V3; rot: V3; col?: RGB; tip?: RGB; inn?: RGB; round?: number }; eye: { at: V3; dir: V3; r: number; iris: RGB; slit: number; lid: RGB; open?: number };
  nose: 'pad' | 'disc' | 'rodent' | 'bear' | 'trunk' | 'deer'; noseCol: RGB; brow?: number;
}
/** Long-faced heads: rodents, tapirs, pigs, deer, bears. */
export function longHead(b: Body, h: V3, s: number, o: Head) {
  const H = (x: number, y: number, z: number): V3 => [h[0] + x * s, h[1] + y * s, h[2] + z * s], R = (a: V3): V3 => [a[0] * s, a[1] * s, a[2] * s], k = 0.13 * s, m = o.muz, zj = m.z1;
  b.j('jaw', 'head', H(0, m.y0 - 0.25, 0.05)); b.j('mouth', 'head', H(0, m.y1 - m.r1 * 0.9, zj + m.r1 * 0.5));
  b.ell('head', H(0, 0.08, 0), R(o.skull), [0, 0, 0], { k: k * 1.4 }); b.cone('head', H(0, m.y0, 0.25), H(0, m.y1, zj), m.r0 * s, m.r1 * s, { k: k * 1.2, flat: m.flat });
  b.cone('jaw', H(0, m.y0 - m.r0 * 0.72, 0.1), H(0, m.y1 - m.r1 * 0.82, zj * 0.93), o.jaw * s, o.jaw * 0.6 * s, { k, flat: m.flat * 0.92 });
  b.both((q, S) => {
    b.ell('head', H(o.skull[0] * 0.62 * q, m.y0 - 0.12, 0.12), R([o.cheek, o.cheek * 1.25, 0.42]), [0, 0, 0], { k }); b.ell('head', H(o.eye.at[0] * 0.95 * q, o.eye.at[1] + o.eye.r * 1.25, o.eye.at[2] - 0.03), R([0.13, 0.07 * (o.brow ?? 1), 0.2]), [0.2, 0, 0], { k: k * 0.8 });
    const e = o.ear, ax = norm([-Math.sin(e.rot[2] * q) * Math.cos(e.rot[0]), Math.cos(e.rot[2]) * Math.cos(e.rot[0]), Math.sin(e.rot[0])]), base = add(H(e.at[0] * q, e.at[1], e.at[2]), ax, -e.r[1] * s); b.j('ear' + S, 'head', base);
    b.ear('ear' + S, base, ax, [Math.sin(e.rot[1] * q), 0, Math.cos(e.rot[1])], e.r[1] * 2 * s, e.r[0] * s, e.col ?? [0.16, 0.11, 0.08], e.inn ?? [0.34, 0.24, 0.2], e.round ?? 0.4, 0.55, e.tip);
    b.ell('ear' + S, add(base, ax, 0.01 * s), R([e.r[0] * 0.55, e.r[0] * 0.5, e.r[0] * 0.5]), [0, 0, 0], { k: k * 0.6 });
  });
  const nz = zj + m.r1 * 0.78, ny = m.y1 + m.r1 * 0.12, hole = (x: number, y: number, z: number, r: number) => b.both((q) => b.ell('head', H(x * q, y, z), R([r, r * 0.75, r * 1.7]), [0, q * 0.4, 0], { cut: true, k: 0.02 * s, col: [0.02, 0.015, 0.015] }));
  if (o.nose === 'disc') { b.cone('head', H(0, m.y1, zj), H(0, m.y1 + 0.01, zj + m.r1 * 0.75), m.r1 * 1.08 * s, m.r1 * 1.1 * s, { k: k * 0.3, mat: M.wet, col: o.noseCol, fur: 0 }); hole(m.r1 * 0.45, m.y1 + 0.02, zj + m.r1 * 1.82, m.r1 * 0.24); }
  else if (o.nose === 'rodent') { b.ell('head', H(0, ny + m.r1 * 0.35, nz + 0.02), R([m.r1 * 0.95 * m.flat, m.r1 * 0.5, m.r1 * 0.35]), [0, 0, 0], { k: k * 0.4, fur: 0.15, col: o.noseCol }); hole(m.r1 * 0.55, ny + m.r1 * 0.42, nz + m.r1 * 0.36, 0.05); }
  else if (o.nose === 'trunk') { b.cone('head', H(0, m.y1 + 0.02, zj), H(0, m.y1 - 0.17, zj + 0.33), m.r1 * 0.92 * s, m.r1 * 0.6 * s, { k: k * 0.7, fur: 0.4 }); b.ell('head', H(0, m.y1 - 0.24, zj + 0.41), R([m.r1 * 0.62, m.r1 * 0.5, m.r1 * 0.4]), [0, 0, 0], { k: k * 0.3, mat: M.skin, col: o.noseCol, fur: 0 }); hole(m.r1 * 0.26, m.y1 - 0.22, zj + 0.52, 0.045); }
  else { const w = o.nose === 'bear' ? 0.62 : 0.8; b.ell('head', H(0, ny + m.r1 * 0.32, nz), R([m.r1 * w * m.flat, m.r1 * 0.5, m.r1 * 0.42]), [0.2, 0, 0], { k: k * 0.25, mat: M.wet, col: o.noseCol, fur: 0 }); hole(m.r1 * 0.42, ny + m.r1 * 0.32, nz + m.r1 * 0.38, m.r1 * 0.17); }
  b.ell('head', H(0, m.y1 - m.r1 * 0.62, zj * 0.72), R([m.r1 * 1.25 * m.flat, 0.016, zj * 0.42]), [(m.y0 - m.y1) * 0.35, 0, 0], { cut: true, k: 0.025 * s, col: [0.04, 0.025, 0.025] });
  const e = o.eye; eyes(b, H(...e.at), e.dir, e.r * s, e.iris, e.slit, e.lid, e.open ?? 0.5);
}
