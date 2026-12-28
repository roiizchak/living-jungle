import type { V3 } from '../bodies/sdf';
import { angDiff, clamp, lerp, smooth } from '../sim/rng';
import { app, damp, euler, ik2, mul3, newAct, type Act, type Body3, type GroundFn, type Rig } from './rig';
import { axis } from './others';

interface Limb { n: [string, string, string]; par: string; s: number; front: boolean; /** Where it holds, along the branch from the origin. */ z: number; /** Wrist seen from the hold. */ off: V3; l1: number; l2: number; at: V3 | null; from: V3; t: number; T: number; bend: { b: V3 | null }; free: number }
const mixV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const len = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Sloth: hangs by four hooks from a branch along its yaw, b = top of the branch between the hands. A hook lets go, swings on and holds again while the other three stay where they are. The rest pose is the hanging pose. */
export class SlothAnim {
  private t: number; private A = newAct(); private limbs: Limb[]; private init = false; private v = 0; private yaw0 = 0; private gaze: [number, number] = [0, 0]; private want: [number, number] = [0, 0]; private next = 5; private blink = 1; private nb = 2.5; private readonly S: number; slide = 0; readonly mouth: V3;
  constructor(readonly rig: Rig, seed = 0) {
    this.t = seed * 40; this.mouth = rig.restOf('mouth'); this.S = -rig.restOf('chest')[1] / 0.335;
    this.limbs = ['hum,rad,hook', 'fem,tib,hok'].flatMap((k, i) => ['R', 'L'].map((N): Limb => { const n = k.split(',').map((q) => q + N) as Limb['n'], q = n.map((j) => rig.restOf(j)); return { n, par: i ? 'hips' : 'chest', s: N === 'R' ? 1 : -1, front: !i, z: q[2][2], off: [q[2][0], q[2][1], 0], l1: len(q[0], q[1]), l2: len(q[1], q[2]), at: null, from: [0, 0, 0], t: 1, T: 1, bend: { b: null }, free: 0 }; }));
  }
  update(b: Body3, act: Act, dt: number, ground: GroundFn) {
    const r = this.rig, A = this.A, S = this.S; this.t += dt; if (!this.init) { Object.assign(A, act); this.yaw0 = b.yaw; this.v = b.speed; }
    for (const k of ['hang', 'sleep', 'dead', 'eat', 'jaw', 'call'] as const) A[k] = damp(A[k], act[k], k === 'jaw' ? 7 : 2, dt); this.v = damp(this.v, b.speed, 4, dt); this.yaw0 += angDiff(this.yaw0, b.yaw) * (this.init ? 1 - Math.exp(-6 * dt) : 1);
    const yaw = this.yaw0, fw: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], rt: V3 = [fw[2], 0, -fw[0]], h = smooth(0.15, 0.85, A.hang), dead = A.dead, v = this.v, slope = (1 - h) * clamp((ground(b.x + fw[0] * 0.2 * S, b.z + fw[2] * 0.2 * S) - ground(b.x - fw[0] * 0.2 * S, b.z - fw[2] * 0.2 * S)) / (0.4 * S), -0.5, 0.5);
    // on the ground it crawls on its belly: the body turns over, the head stays level
    const over = Math.PI * (1 - h) * (1 - dead), hp = r.restOf('hips'), sway = Math.sin(this.t * 0.7) * 0.02 + Math.sin(this.t * 0.31 + 2) * 0.015, R = euler(-Math.atan(slope), yaw, over + sway * h), low = 0.115 * S, P: V3 = [b.x + fw[0] * hp[2] + rt[0] * sway * 0.2 * S, 0, b.z + fw[2] * hp[2] + rt[2] * sway * 0.2 * S];
    P[1] = lerp(b.y + low, b.y + hp[1] + slope * hp[2] + Math.sin(this.t * 1.1) * 0.0015 * S, h); r.set('hips', R, P); r.fk('spine', Math.sin(this.t * 0.45) * 0.02, sway * 0.6); r.fk('chest', 0, sway * 0.6);
    // head: long still, then a slow turn, further round than any other neck
    this.next -= dt; if (this.next < 0) { this.next = 4 + ((this.t * 3.7) % 1) * 7; this.want = [(((this.t * 5.3) % 1) - 0.5) * 2.6, (((this.t * 7.1) % 1) - 0.45) * 0.6]; }
    let [gy, gp] = this.want; if (act.look && dead < 0.3) { const q = r.pos('neck1'), dx = act.look[0] - q[0], dz = act.look[2] - q[2]; gy = clamp(angDiff(yaw, Math.atan2(dx, dz)), -2.3, 2.3); gp = clamp(-Math.atan2(act.look[1] - q[1], Math.hypot(dx, dz)), -0.7, 0.9); }
    if (A.sleep > 0.4) { gy = 0.25; gp = 0.75; } if (A.eat > 0.4) { gy *= 0.3; gp = 0; } this.gaze[0] = damp(this.gaze[0], gy, 1.3, dt); this.gaze[1] = damp(this.gaze[1], gp, 1.3, dt); const y1 = this.gaze[0] * h, p1 = this.gaze[1] + Math.atan(slope) * 0.6, un = -over / 3;
    r.fk('neck1', p1 * 0.25, y1 * 0.3, un); r.fk('neck2', p1 * 0.3, y1 * 0.34, un); r.fk('head', p1 * 0.45, y1 * 0.36 + this.gaze[0] * 0.4 * (1 - h), un + Math.sin(this.t * 0.23) * 0.05); r.fk('jaw', A.jaw * 0.45 + A.call * 0.25 + (act.eat > 0.3 ? Math.max(0, Math.sin(this.t * 5)) * 0.13 : 0) + dead * 0.1);
    this.nb -= dt; if (this.nb < 0) { this.nb = 2.5 + ((this.t * 3.3) % 1) * 6; this.blink = 0; } this.blink = Math.min(1, this.blink + dt * 2.6); const shut = Math.max(1 - Math.abs(this.blink * 2 - 1), smooth(0.2, 0.8, A.sleep), dead * 0.6); for (const N of ['R', 'L']) { r.fk('eye' + N); r.fk('lid' + N); const i = r.ix['lid' + N], m = mul3(r.rot('lid' + N), axis((r.joints[i] as any).axis, shut * 1.05)); for (let k = 0; k < 9; k++) r.R[i * 9 + k] = m[k]; }
    // ---- hooks ----
    const T = clamp((0.04 * S) / Math.max(v, 0.01), 0.16, 1.1), hold = (l: Limb, lead: number): V3 => { const z = l.z + lead; return [b.x + fw[0] * z, b.y + slope * z, b.z + fw[2] * z]; }, along = (p: V3) => (p[0] - b.x) * fw[0] + (p[2] - b.z) * fw[2], glide = smooth(0.3 * S, 0.7 * S, v);
    let busy = 0, far: Limb | null = null, m = 0.045 * S; for (const l of this.limbs) { if (!l.at || Math.abs(along(l.at) - l.z) > 0.22 * S || Math.abs((l.at[0] - b.x) * rt[0] + (l.at[2] - b.z) * rt[2]) > 0.05 * S) { l.at = hold(l, 0); l.t = 1; } if (l.t < 1) busy++; else if (Math.abs(along(l.at) - l.z) > m) { m = Math.abs(along(l.at) - l.z); far = l; } }
    if (far && glide < 1 && busy < (v > 0.12 * S ? 2 : 1)) { far.t = 0; far.T = T; far.from = far.at!; }
    const B = r.rot('hips'), side = app(B, [1, 0, 0]);
    for (const l of this.limbs) {
      if (l.t < 1) { l.t = Math.min(1, l.t + dt / l.T); l.at = mixV(l.from, hold(l, v * l.T * 1.2), smooth(0, 1, l.t)); } if (glide > 0) l.at = mixV(l.at!, hold(l, 0), glide);
      const a = r.point(l.par, r.restOf(l.n[0])), open = l.t < 1 ? Math.sin(l.t * Math.PI) : 0, H = euler(-Math.atan(slope), yaw, -l.s * 0.75 * open), o = app(H, l.off), out = 0.035 * S * open; let w: V3 = [l.at![0] + o[0] + rt[0] * l.s * out, b.y + slope * along(l.at!) + o[1] + out * 0.6, l.at![2] + o[2] + rt[2] * l.s * out], turn = H;
      // the front right hand brings leaves to the mouth
      if (l.front && l.s > 0) { l.free = damp(l.free, act.eat > 0.3 && act.hang > 0.5 && dead < 0.3 && v < 0.02 ? 1 : 0, 1.6, dt); if (l.free > 0.01) { const c = smooth(-0.35, 0.6, Math.sin(this.t * 0.9)), mo = r.point('head', this.mouth), at = (p: V3, f: number, q: number, u: number): V3 => [p[0] + (fw[0] * f + rt[0] * q) * S, p[1] + u * S, p[2] + (fw[2] * f + rt[2] * q) * S]; w = mixV(w, mixV(at([b.x, b.y, b.z], 0.33, 0.09, -0.17), at(mo, 0.03, 0.035, -0.05), c), l.free); turn = euler(-Math.atan(slope) + l.free * 0.5, yaw - l.free * 0.5, -0.75 * open - l.free * 0.3); } }
      if (h < 1) { const lat = l.s * Math.cos(over) * 0.13 * S, st = ((l.front ? 0.1 : -0.03) + Math.sin(this.t * 2.2 + (l.front === l.s > 0 ? 0 : Math.PI)) * smooth(0, 0.1, v) * (1 - dead) * 0.05) * S; w = mixV([a[0] + rt[0] * lat + fw[0] * st, lerp(b.y + 0.03 * S, a[1] + 0.1 * S, dead), a[2] + rt[2] * lat + fw[2] * st], w, h); turn = euler(-Math.atan(slope), yaw, over * 0.5 * l.s - l.s * 0.75 * open); }
      const k = ik2(a, w, l.l1, l.l2, app(B, [l.s * 0.8, -0.05, l.front ? -0.7 : 0.55]), l.bend, dt); r.aim(l.n[0], l.n[1], a, [k.mid[0] - a[0], k.mid[1] - a[1], k.mid[2] - a[2]], side); r.aim(l.n[1], l.n[2], k.mid, [k.end[0] - k.mid[0], k.end[1] - k.mid[1], k.end[2] - k.mid[2]], side); r.set(l.n[2], turn, k.end);
    }
    this.init = true;
  }
}
