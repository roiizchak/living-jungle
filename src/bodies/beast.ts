import { M, add, mixV, norm, type Body, type RGB, type Sec, type V3 } from './sdf';
import { lids, type Lids } from './lids';
import { lerp } from '../sim/rng';

/** Four-legged body whose outline comes from measured cross-sections. Lengths in shoulder heights. */
export interface Beast {
  sh: number; /** Shoulder joint and hip joint along the body (z). */ zf: number; zr: number; hh: number;
  /** [bone, z, top, bottom, half width, squareness]: from the tail root to the head. */
  trunk: [string, number, number, number, number, number?][]; tilt?: number; caps: [number, number];
  /** Head joint: y, z. */ head: [number, number]; neck: [number, number];
  /** Radii: shoulder blade, upper arm, elbow, forearm, wrist, cannon. */ fore: number[]; /** thigh, knee, calf, hock, cannon */ hind: number[];
  stance: number; hstance: number; /** Heights of elbow, wrist, front toe joint; knee, hock, hind toe joint. */ fy: [number, number, number]; hy: [number, number, number];
  /** z offsets from zf / zr of shoulder point, elbow, wrist, toe; knee, hock, toe. */ fz: [number, number, number, number]; hz: [number, number, number];
  tail: { n: number; y: number; z: number; len: number; r0: number; r1: number; dir: V3 }; k?: number; /** Below 1: less swelling where the parts of a leg meet. */ legK?: number;
}
export function beast(b: Body, q: Beast) {
  const S = q.sh, k = (q.k ?? 0.075) * S, Y = (v: number) => v * S; b.meta.size = S / 0.7; b.meta.sh = S;
  const cy = Y(0.72), hy = Y(q.hh * 0.78), zc = Y(q.zf), zh = Y(q.zr);
  b.j('hips', null, [0, hy, zh]); b.j('spine', 'hips', [0, lerp(hy, cy, 0.4), lerp(zh, zc, 0.38)]); b.j('chest', 'spine', [0, cy, lerp(zh, zc, 0.8)]); b.j('neck1', 'chest', [0, Y(q.neck[0]), Y(q.neck[1])]); b.j('neck2', 'neck1', [0, Y((q.neck[0] + q.head[0]) / 2), Y((q.neck[1] + q.head[1]) / 2)]); b.j('head', 'neck2', [0, Y(q.head[0]), Y(q.head[1])]);
  b.loft(q.tilt ?? 0, q.trunk.map(([bone, z, t, bt, w, n]): Sec => ({ bone, p: [Y((t + bt) / 2), Y(z)], w: Y(w), t: Y((t - bt) / 2), b: Y((t - bt) / 2), n })), Y(q.caps[0]), Y(q.caps[1]), { k });
  let tp: V3 = [0, Y(q.tail.y), Y(q.tail.z)], prev = 'hips'; const td = norm(q.tail.dir);
  for (let i = 1; i <= q.tail.n; i++) { b.j('tail' + i, prev, tp); prev = 'tail' + i; const nx = add(tp, td, Y(q.tail.len) / q.tail.n), r = (j: number) => Y(lerp(q.tail.r0, q.tail.r1, j / q.tail.n)); b.cone(prev, tp, nx, r(i - 1), r(i), { k: i === 1 ? k * 0.8 : 0.012 * S }); tp = nx; }
  b.both((s, N) => {
    const x = Y(q.stance) * s, [fs, fu, fe, ff, fw, fc] = q.fore.map(Y), z = (v: number) => zc + Y(v), sc: V3 = [x * 0.6, Y(0.95), z(-0.1)], hu: V3 = [x * 0.98, Y(0.62), z(q.fz[0])], el: V3 = [x, Y(q.fy[0]), z(q.fz[1])], wr: V3 = [x, Y(q.fy[1]), z(q.fz[2])], to: V3 = [x, Y(q.fy[2]), z(q.fz[3])], o = (kk: number) => ({ k: k * kk * (kk < 0.4 ? q.legK ?? 1 : 1) });
    b.j('scap' + N, 'chest', sc); b.j('hum' + N, 'scap' + N, hu); b.j('rad' + N, 'hum' + N, el); b.j('car' + N, 'rad' + N, wr); b.j('toe' + N, 'car' + N, to);
    // shoulder blade, point of the shoulder, triceps, forearm muscles, wrist
    b.ell('scap' + N, add(mixV(sc, hu, 0.52), [s * fs * 0.1, 0, -fs * 0.2]), [fs * 0.62, Y(0.19), fs * 1.35], [0.42, 0, s * 0.1], o(1)); b.ell('hum' + N, add(hu, [0, 0, 0]), [fu * 0.8, fu * 1.15, fu * 1.0], [0, 0, 0], o(0.9)); b.ell('hum' + N, add(mixV(hu, el, 0.45), [0, Y(0.02), -fu * 0.62]), [fu * 0.82, Y(0.14), fu * 1.12], [-0.4, 0, 0], o(0.9)); b.cone('hum' + N, hu, el, fu * 0.85, fe, o(0.7));
    b.ell('rad' + N, add(mixV(el, wr, 0.2), [s * fe * 0.1, 0, fe * 0.2]), [fe * 0.92, Math.abs(el[1] - wr[1]) * 0.36, fe * 1.1], [0.1, 0, 0], o(0.5)); b.cone('rad' + N, el, mixV(el, wr, 0.55), fe * 0.92, ff, o(0.5)); b.cone('rad' + N, mixV(el, wr, 0.5), wr, ff * 1.02, fw, o(0.3)); b.cone('car' + N, wr, to, fw * 1.0, fc, o(0.25)); b.ell('car' + N, add(wr, [0, 0, fw * 0.1]), [fw * 1.06, fw * 1.25, fw * 1.1], [0, 0, 0], o(0.25));
    const X = Y(q.hstance) * s, [ht, hk, hc, hb, hm] = q.hind.map(Y), zz = (v: number) => zh + Y(v), fm: V3 = [X * 0.8, Y(q.hh * 0.76), zh], kn: V3 = [X * 1.06, Y(q.hy[0]), zz(q.hz[0])], ho: V3 = [X, Y(q.hy[1]), zz(q.hz[1])], pt: V3 = [X, Y(q.hy[2]), zz(q.hz[2])];
    b.j('fem' + N, 'hips', fm); b.j('tib' + N, 'fem' + N, kn); b.j('tar' + N, 'tib' + N, ho); b.j('pto' + N, 'tar' + N, pt);
    // big thigh, hamstrings, knee, calf, heel tendon
    b.ell('fem' + N, add(mixV(fm, kn, 0.5), [s * ht * 0.12, 0, -ht * 0.12]), [ht * 0.66, Y(0.2), ht * 1.18], [-0.42, 0, s * 0.06], o(1)); b.ell('fem' + N, add(mixV(fm, kn, 0.55), [0, 0, -ht * 0.85]), [ht * 0.52, Y(0.17), ht * 0.62], [0.12, 0, 0], o(0.9)); b.ell('fem' + N, add(fm, [0, Y(0.03), -ht * 0.4]), [ht * 0.62, Y(0.13), ht * 1.0], [0, 0, 0], o(1)); b.ell('fem' + N, kn, [hk, hk * 1.1, hk * 1.05], [0, 0, 0], o(0.7));
    b.cone('tib' + N, kn, ho, hk * 0.86, hb, o(0.55)); b.ell('tib' + N, add(mixV(kn, ho, 0.32), [0, 0, -hc * 0.42]), [hc * 0.72, Y(0.105), hc * 0.86], [0.75, 0, 0], o(0.55)); b.cone('tib' + N, add(mixV(kn, ho, 0.45), [0, 0, -hc * 0.55]), add(ho, [0, hb * 0.35, -hb * 0.75]), hb * 0.75, hb * 0.55, o(0.35)); b.ell('tar' + N, add(ho, [0, 0, -hb * 0.12]), [hb * 0.92, hb * 1.35, hb * 1.25], [0.3, 0, 0], o(0.25)); b.cone('tar' + N, ho, pt, hb * 0.98, hm, o(0.25));
  });
  b.meta.headY = Y(q.head[0]); b.meta.headZ = Y(q.head[1]);
}
/** Soft cat foot: four toes with a pad; r = half width of the foot. */
export function paw(b: Body, bone: string, r: number, len = 1) {
  const t = b.at(bone), y = t[1]; b.ell(bone, [t[0], y * 0.98, t[2] + r * 0.3], [r * 0.92, y * 1.0, r * 1.12 * len], [0.12, 0, 0], { k: r * 0.4 });
  for (let i = 0; i < 4; i++) { const u = (i - 1.5) / 1.5, c: V3 = [t[0] + u * r * 0.68, y * 0.66, t[2] + r * (1.42 * len - Math.abs(u) * 0.36)]; b.ell(bone, c, [r * 0.33, y * 0.68, r * 0.6], [0.18, u * 0.16, 0], { k: r * 0.1 }); b.ell(bone, add(c, [0, -y * 0.1, r * 0.34]), [r * 0.25, y * 0.5, r * 0.28], [0, 0, 0], { k: r * 0.08 }); b.tube(bone, [add(c, [0, y * 0.06, r * 0.5]), add(c, [0, -y * 0.16, r * 0.66]), add(c, [0, -y * 0.42, r * 0.69])], [r * 0.055, r * 0.042, r * 0.008], [0.35, 0.29, 0.22], M.horn, 6); }
}
/** Places eye joints, opens the socket and builds ball and lids. */
export function sight(b: Body, at: V3, dir: V3, r: number, o: { iris: RGB; slit?: number; lid: RGB; open?: [number, number]; irisR?: number; tilt?: number; rim?: RGB; wide?: number; socket?: number; deep?: number; /** How far round the ball the lids reach: more for bulging eyes. */ round?: number; /** Lids covered with short hair in the colour of the coat, with a thin dark rim. */ furred?: { col: (p: V3) => RGB; len: number; rim: number; /** Forward direction of the iris, x = outwards. */ gaze?: V3; gloss?: boolean; arch?: number }; /** Lids as finer skin of their own instead of the plain ones, see lids.ts; then only iris, slit, irisR, open and tilt count besides. */ lids?: Lids }) {
  b.both((s, S) => { const d = norm([dir[0] * s, dir[1], dir[2]]), sk = o.socket ?? 1.0, seat = o.lids?.seat ?? 0.66, a0: V3 = [at[0] * s, at[1], at[2]]; let t = 5 * r; while (t > -5 * r && b.dist(add(a0, d, t)) > -r * (o.deep ?? 0.72)) t -= r * 0.05; const p = o.lids ? add(b.hit(add(a0, d, 6 * r), [-d[0], -d[1], -d[2]], 14 * r), d, -r * seat) /* true depth: the field is no real distance on lofts */ : add(a0, d, t); /* the ball sits just under the skin, wherever the skin is */ if (o.lids) b.ell('head', add(p, d, r * seat), [r * 1.12, r * 1.12, r * 1.12], [0, 0, 0], { cut: true, k: r * 0.15 }); /* wider than the opening: the lids close it */ else b.ell('head', add(p, d, r * 0.55), [r * sk, r * sk, r * sk], [0, 0, 0], { cut: true, k: r * 0.35 }); b.j('eye' + S, 'head', p); b.j('lid' + S, 'head', p); (b.joints[b.joints.length - 1] as any).axis = norm([d[2], 0, -d[0]]); if (o.lids) { (b.prims[b.prims.length - 1] as any).socket = true; const g = o.lids.gaze; lids(b, S as 'R' | 'L', p, d, { r, iris: o.iris, irisR: o.irisR ?? 0.68, slit: o.slit ?? 0, open: o.open ?? [0.55, 0.5], tilt: o.tilt ?? 0, deep: seat }, { ...o.lids, gaze: g && [g[0] * s, g[1], g[2]] }); b.eyes.push({ bone: b.id('eye' + S), pos: p, r, dir: d, iris: o.iris, slit: o.slit ?? 0, lid: b.id('lid' + S) }); return; } b.eye(S, d, r, o.iris, o.slit ?? 0, o.lid, o.open ?? [0.55, 0.5], o.irisR ?? 0.68, o.tilt ?? 0, o.rim, o.wide, o.round, o.furred && { ...o.furred, gaze: o.furred.gaze && [o.furred.gaze[0] * s, o.furred.gaze[1], o.furred.gaze[2]] }); });
}

/** Local head space in head lengths: x right, v up, z forward from the skull base; the whole head tilts nose-down by pitch. */
export function headSpace(o: V3, L: number, pitch: number) {
  const c = Math.cos(pitch), s = Math.sin(pitch), H = (x: number, v: number, z: number): V3 => [o[0] + x * L, o[1] + (v * c - z * s) * L, o[2] + (z * c + v * s) * L];
  return { L, H, pitch, R: (x: number, v: number, z: number): V3 => [x * L, v * L, z * L], D: (x: number, v: number, z: number): V3 => [x, v * c - z * s, z * c + v * s], T: (rx = 0, ry = 0, rz = 0): V3 => [pitch + rx, ry, rz], rel: (p: V3): V3 => { const y = (p[1] - o[1]) / L, z = (p[2] - o[2]) / L; return [Math.abs(p[0]) / L, y * c + z * s, z * c - y * s]; },
    sec: (z: number, t: number, bt: number, w: number, n = 2.2, bone = 'head'): Sec => { const q = H(0, (t + bt) / 2, z); return { bone, p: [q[1], q[2]], w: w * L, t: ((t - bt) / 2) * L, b: ((t - bt) / 2) * L, n }; } };
}
/** Two small hooves with dew claws behind; r = half width. */
export function hoof(b: Body, bone: string, r: number, col: RGB, dew = 0) {
  const t = b.at(bone), y = t[1]; b.ell(bone, [t[0], y * 1.25, t[2]], [r * 0.86, r * 0.9, r * 0.95], [0, 0, 0], { k: r * 0.3 });
  for (const u of [-1, 1]) { const x = t[0] + u * r * 0.47; b.loft(-0.5, [{ bone, p: [y * 1.35, t[2] - r * 0.1], w: r * 0.42, t: r * 0.55, b: r * 0.55 }, { bone, p: [y * 0.62, t[2] + r * 0.62], w: r * 0.42, t: r * 0.42, b: r * 0.6, n: 2.6 }] as Sec[], r * 0.2, r * 0.45, { k: r * 0.08, mat: M.horn, col, fur: 0 }); shiftX(b, x); if (dew) b.ell(bone, [t[0] + u * r * 0.55, y * 1.5, t[2] - r * 0.95], [r * 0.2, r * 0.32, r * 0.22], [0.5, 0, 0], { k: r * 0.1, mat: M.horn, col, fur: 0 }); }
  b.ell(bone, [t[0], -r * 0.5, t[2]], [r * 3, r * 0.5, r * 3], [0, 0, 0], { cut: true, k: r * 0.05 });
}
/** Lofts are built on the middle plane; this moves the last one sideways. */
export function shiftX(b: Body, x: number) { const p = b.prims[b.prims.length - 1]; p.a = [x, p.a[1], p.a[2]]; p.c = [x, p.c[1], p.c[2]]; p.R += 0.001; }
