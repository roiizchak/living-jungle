import type { V3 } from '../bodies/sdf';
import { angDiff, clamp, lerp, smooth } from '../sim/rng';
import { QuadAnim, app, damp, euler, ik2, mul3, type Act, type Body3, type GaitCfg, type GroundFn, type Leg, type Rig } from './rig';

/** Otters: a loping walk on land, body waves in the water, upright like a periscope, food in the hands, rolling on the back. */
export class OtterAnim extends QuadAnim {
  private wet = 0; private up = 0; private eat = 0; private roll = 0; private hold = 0; private ph = 0; private clock: number; private vy = 0; private y0: number | null = null; private yaw1 = 0; private bend = 0; private v1 = 0; private look: [number, number] = [0, 0]; private readonly eyeH: number;
  constructor(rig: Rig, cfg: GaitCfg, seed = 0) { super(rig, cfg, seed); this.clock = seed * 20; this.ph = seed * 9; this.eyeH = rig.restOf('eyeR')[1]; }
  update(b: Body3, act: Act, dt: number, ground: GroundFn, air = false) {
    const first = this.y0 === null; if (first) { this.y0 = b.y; this.yaw1 = b.yaw; this.v1 = b.speed; this.wet = act.swim; } this.clock += dt;
    super.update(b, act.lie > 0.5 && act.shake ? { ...act, shake: 0, groom: 0 } : act, dt, ground, air); this.rig.fk('mouth'); /* nobody else poses this joint, and what follows moves every joint from where it is now */
    if (dt > 0) { this.vy = damp(this.vy, clamp((b.y - this.y0!) / dt, -3, 3), 5, dt); this.bend = damp(this.bend, clamp(angDiff(this.yaw1, b.yaw) / dt, -3, 3), 5, dt); } this.y0 = b.y; this.yaw1 = b.yaw; this.v1 = damp(this.v1, b.speed, 4, dt);
    const dead = act.dead > 0.3 ? 0 : 1; this.wet = damp(this.wet, act.swim * dead, 5, dt); this.up = damp(this.up, act.rear * dead, 3.5, dt); this.eat = damp(this.eat, act.eat * dead, 4, dt); this.hold = damp(this.hold, act.eat * Math.max(act.sit, act.swim, act.rear) * dead, 4, dt); this.roll = damp(this.roll, act.lie * Math.min(1, act.shake * 2) * (act.swim ? 0 : 1) * dead, 2.5, dt);
    if (this.wet > 0.004) this.swim(b, act, dt); if (this.wet < 0.99 && dead) this.settle(ground, b.yaw, 1 - this.wet); const st = this.up * (1 - this.wet); if (st > 0.02) for (const N of ['R', 'L']) this.rig.set('toe' + N, ortho(Array.from(this.rig.rot('toe' + N), (x, i) => lerp(x, mul3(this.rig.rot('car' + N), euler(0.9, 0, 0))[i], smooth(0.3, 0.8, st)))), this.rig.pos('toe' + N)); if (this.hold > 0.01) this.hands(b.yaw); if (this.roll > 0.004) this.tumble(b, ground);
  }
  /** Standing up on land: the arms hang down in front of the belly. */
  protected limb(l: Leg, q: V3, A: Act): V3 { if (!l.front || A.rear < 0.35 || A.dead > 0.3 || A.swim > 0.5) return q; const S = this.rig.rot('chest'), h = this.rig.point('chest', this.rig.restOf(l.names[0])), d = app(S, [l.s * 0.02, -0.42, -0.86]), k = (l.l1 + l.l2) * 0.95; return [h[0] + d[0] * k, h[1] + d[1] * k, h[2] + d[2] * k]; }
  /** On land the tail lies on the ground instead of in it (upright it is the third leg), and the head of a standing otter stays level. */
  private settle(ground: GroundFn, yaw: number, k: number) {
    const rig = this.rig, oR = rig.R.slice(), oP = rig.P.slice(), moved = new Set<number>(), side: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], up: Record<string, number> = { neck1: 0.24, neck2: 0.3, head: 0.3 };
    rig.joints.forEach((j, i) => { const q = j.parent, n = j.name; let R: ArrayLike<number> = oR.subarray(i * 9, i * 9 + 9), P: V3 = [oP[i * 3], oP[i * 3 + 1], oP[i * 3 + 2]], ch = false;
      if (q >= 0 && moved.has(q)) { const M = mul3(rig.R.subarray(q * 9, q * 9 + 9), tr(oR.subarray(q * 9, q * 9 + 9))), d = app(M, [P[0] - oP[q * 3], P[1] - oP[q * 3 + 1], P[2] - oP[q * 3 + 2]]); P = [rig.P[q * 3] + d[0], rig.P[q * 3 + 1] + d[1], rig.P[q * 3 + 2] + d[2]]; if (!/^tail/.test(n)) R = mul3(M, R); /* a tail joint keeps its own slope, so the tail follows the ground after touching it */ ch = true; }
      if (up[n] && this.up > 0.01) { R = mul3(R, euler(up[n] * this.up * k, 0, 0)); ch = true; }
      if (/^tail/.test(n)) { const nx = rig.has('tail' + (+n.slice(4) + 1)) ? n.slice(0, 4) + (+n.slice(4) + 1) : '', r0 = rig.restOf(n), r1 = nx ? rig.restOf(nx) : r0, d0: V3 = nx ? [r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]] : [0, 0, -0.1 * this.eyeH], d = app(R, d0), l = Math.hypot(...d) || 1, g = ground(P[0] + d[0], P[2] + d[2]) + this.eyeH * lerp(0.085, 0.035, +n.slice(4) / 8), y1 = P[1] + d[1]; if (y1 < g) { const e = Math.asin(clamp((g - P[1]) / l, -0.95, 0.95)) - Math.asin(clamp(d[1] / l, -1, 1)); R = mul3(spin(side, e * k), R); ch = true; } }
      if (ch) { moved.add(i); rig.set(n, Array.from(R), P); } });
  }
  /** A whole pose of its own, blended over the pose for land. The wave runs from the neck to the end of the tail. */
  private swim(b: Body3, act: Act, dt: number) {
    const rig = this.rig, oR = rig.R.slice(), oP = rig.P.slice(), up = this.up, eat = this.eat * (1 - up), v = this.v1, still = 1 - up * 0.85 - eat * 0.6; this.ph += dt * (2 + Math.min(4.6, v) * 2.1);
    const w = this.ph, a = (0.035 + Math.min(0.17, v * 0.05)) * still, dive = clamp(-Math.atan2(this.vy, Math.max(0.5, v)), -1, 1.1) * (1 - up), T0 = dive - up * 1.28 - eat * 0.8, bd = clamp(this.bend * 0.16, -0.35, 0.35), slow = smooth(1.6, 0.5, v), pad = this.clock * (1.1 + v * 0.5) * 6.283;
    let yaw = 0, pt = 0; if (act.look) { const h: V3 = [b.x, b.y, b.z], dx = act.look[0] - h[0], dz = act.look[2] - h[2]; yaw = clamp(angDiff(b.yaw, Math.atan2(dx, dz)), -1.3, 1.3); pt = clamp(-Math.atan2(act.look[1] - b.y - 0.2, Math.hypot(dx, dz) || 1), -0.6, 0.4); } this.look[0] = damp(this.look[0], yaw, 4, dt); this.look[1] = damp(this.look[1], pt, 4, dt);
    const set = new Set<string>(), fk = (n: string, p = 0, y = 0, r = 0) => { if (rig.has(n)) { rig.fk(n, p, y, r); set.add(n); } }, surf = smooth(-0.5, 0.1, dive * -1) * (1 - up);
    rig.set('hips', mul3(euler(0, b.yaw - bd, 0), euler(T0 + a * Math.sin(w - 1.1), 0, bd * -0.8)), [b.x, b.y, b.z]); set.add('hips'); const s1 = a * 1.1 * Math.sin(w - 0.1) - a * Math.sin(w - 1.1) + up * 0.1 + eat * 0.2, s2 = a * Math.sin(w + 0.9) - a * 1.1 * Math.sin(w - 0.1) + up * 0.12 + eat * 0.2; fk('spine', s1, bd * 0.7); fk('chest', s2, bd * 0.7);
    const rem = this.look[1] - (T0 + a * Math.sin(w - 1.1) + s1 + s2) * (1 - 0.45 * Math.min(1, Math.abs(dive)) * (1 - up)) - eat * 0.15, g = this.look[0] + bd * 0.4; fk('neck1', rem * 0.36 - surf * 0.34, g * 0.3); fk('neck2', rem * 0.34 - surf * 0.1, g * 0.3); fk('head', rem * 0.3 + surf * 0.42, g * 0.4, act.shake * Math.sin(this.clock * 26) * 0.18);
    for (let i = 1; rig.has('tail' + i); i++) fk('tail' + i, a * (0.75 + i * 0.11) * Math.sin(w - 1.6 - i * 0.55) + (i < 5 ? up * 0.27 + eat * 0.16 : -up * 0.06) - 0.02, -bd * 0.22 + 0.05 * Math.sin(this.clock * 0.9 - i * 0.5) * slow);
    for (const [N, s] of [['R', 1], ['L', -1]] as [string, number][]) { // paddling when slow; at speed the feet trail and the body does the work
      const p = Math.sin(pad + (s > 0 ? 0 : 3.1416)), q = Math.cos(pad + (s > 0 ? 0 : 3.1416)); fk('fem' + N, lerp(1.0, 0.55 + 0.45 * p, slow) * (1 - up * 0.55), s * 0.1, 0); fk('tib' + N, lerp(0.1, -0.35 + 0.3 * q, slow)); fk('tar' + N, lerp(1.0, 0.75 + 0.4 * p, slow)); fk('pto' + N, lerp(0.75, 0.5 + 0.35 * p, slow));
      fk('scap' + N, 0.1); fk('hum' + N, lerp(1.15, 0.6 + 0.4 * -p, slow) + up * 0.35); fk('rad' + N, lerp(-0.1, -0.5 + 0.3 * q, slow) * (1 - up * 0.5)); fk('car' + N, lerp(0.3, 0.2 - 0.4 * p, slow)); fk('toe' + N, lerp(0.7, 0.4 - 0.4 * p, slow)); }
    rig.joints.forEach((j, i) => { if (set.has(j.name) || j.parent < 0) return; const loc = mul3(tr(oR.subarray(j.parent * 9, j.parent * 9 + 9)), oR.subarray(i * 9, i * 9 + 9)), par = rig.joints[j.parent].name; rig.set(j.name, mul3(rig.rot(par), loc), rig.point(par, rig.restOf(j.name))); });
    // The eyes keep their height over the water while the body waves; the middle of the body follows the path.
    const e = rig.point('head', rig.restOf('eyeR')), m = rig.pos('hips'), c = rig.pos('chest'), dy = b.y + this.eyeH * lerp(lerp(0.33, 0.55, eat), 1.12, up) - e[1], dx = b.x - (m[0] + c[0]) / 2, dz = b.z - (m[2] + c[2]) / 2; for (let i = 0; i < rig.n; i++) { rig.P[i * 3] += dx; rig.P[i * 3 + 1] += dy; rig.P[i * 3 + 2] += dz; }
    const k = this.wet; if (k < 0.995) for (let i = 0; i < rig.n; i++) { for (let q = 0; q < 3; q++) rig.P[i * 3 + q] = lerp(oP[i * 3 + q], rig.P[i * 3 + q], k); const o = i * 9, M = Array.from({ length: 9 }, (_, q) => lerp(oR[o + q], rig.R[o + q], k)); ortho(M).forEach((x, q) => (rig.R[o + q] = x)); }
  }
  /** Both hands hold food at the mouth. */
  private hands(yaw: number) {
    const rig = this.rig, k = this.hold, S = rig.rot('chest'), side = app(S, [1, 0, 0]), hd = rig.rot('head'), sz = this.eyeH, m = rig.point('head', this.mouth), tug = Math.sin(this.clock * 5) * 0.012 * sz;
    for (const l of this.legs) if (l.front) { const [a, e, w, t] = l.names, off = app(hd, [l.s * 0.085 * sz, -0.1 * sz + tug, 0.05 * sz]), h: V3 = [m[0] + off[0], m[1] + off[1], m[2] + off[2]], to = rig.pos(t), g: V3 = [lerp(to[0], h[0], k), lerp(to[1], h[1], k), lerp(to[2], h[2], k)], A = rig.pos(a), r3 = rig.restOf(t), r2 = rig.restOf(w), len = Math.hypot(r3[0] - r2[0], r3[1] - r2[1], r3[2] - r2[2]), was = rig.pos(w);
      const dn = app(S, [l.s * 0.25, -0.75, -0.55]), wr: V3 = [lerp(was[0], h[0] + dn[0] * len, k), lerp(was[1], h[1] + dn[1] * len, k), lerp(was[2], h[2] + dn[2] * len, k)], p0 = app(S, [l.s * 0.55, -0.6, -0.6]), q = ik2(A, wr, l.l1, l.l2, p0); rig.aim(a, e, A, sub(q.mid, A), side); rig.aim(e, w, q.mid, sub(q.end, q.mid), side); const d = sub(g, q.end), dl = Math.hypot(...d) || 1, tp: V3 = [q.end[0] + (d[0] / dl) * len, q.end[1] + (d[1] / dl) * len, q.end[2] + (d[2] / dl) * len]; rig.aim(w, t, q.end, d, side);
      const R0 = rig.rot(t).slice(), R1 = mul3(euler(0, yaw, 0), euler(-1.0, -l.s * 0.75, l.s * 0.5)), M = Array.from({ length: 9 }, (_, i) => lerp(R0[i], R1[i], k)); rig.set(t, ortho(M), tp); }
  }
  /** Rolls on the back and wriggles: the whole pose turns about the long axis of the trunk, which stays one trunk radius above the ground. */
  private tumble(b: Body3, ground: GroundFn) {
    const rig = this.rig, c = rig.pos('chest'), h = rig.pos('hips'), an = this.roll * (2.75 + 0.55 * Math.sin(this.clock * 1.5) + 0.12 * Math.sin(this.clock * 6.1)), ax: V3 = [Math.sin(b.yaw), 0, Math.cos(b.yaw)], px = (c[0] + h[0]) / 2, pz = (c[2] + h[2]) / 2, py = lerp((c[1] + h[1]) / 2, ground(px, pz) + this.eyeH * 0.27, this.roll), pc = (c[1] + h[1]) / 2, R = spin(ax, an);
    for (let i = 0; i < rig.n; i++) { const q = app(R, [rig.P[i * 3] - px, rig.P[i * 3 + 1] - pc, rig.P[i * 3 + 2] - pz]); rig.P[i * 3] = px + q[0]; rig.P[i * 3 + 1] = py + q[1]; rig.P[i * 3 + 2] = pz + q[2]; const m = mul3(R, rig.R.subarray(i * 9, i * 9 + 9)); for (let k = 0; k < 9; k++) rig.R[i * 9 + k] = m[k]; }
  }
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], tr = (m: ArrayLike<number>): number[] => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
/** Nearest rotation to a mixed matrix (columns made square to each other). */
const ortho = (m: number[]): number[] => { const n = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, z = n([m[2], m[5], m[8]]); let x: V3 = [m[0], m[3], m[6]]; const k = x[0] * z[0] + x[1] * z[1] + x[2] * z[2]; x = n([x[0] - z[0] * k, x[1] - z[1] * k, x[2] - z[2] * k]); const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]; };
const spin = (a: V3, k: number): number[] => { const c = Math.cos(k), s = Math.sin(k), t = 1 - c, [x, y, z] = a; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
