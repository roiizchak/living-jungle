import type { V3 } from '../bodies/sdf';
import { angDiff, clamp, lerp, sat, smooth } from '../sim/rng';
import { QuadAnim, Rig, app, damp, euler, frame, ik2, mul3, mulT, newAct, type Act, type Body3, type GaitCfg, type GroundFn, type Leg } from './rig';

const nz = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const addV = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Elephant: a trunk that hangs, sways, picks things up and curls to the mouth; ears that fan. */
export class ElephantAnim extends QuadAnim {
  private pts: V3[] = []; private tgt: V3 | null = null; private readonly seg: number; private readonly names: string[];
  constructor(rig: Rig, cfg: GaitCfg, seed: number, seg: number) { super(rig, cfg, seed); this.names = rig.joints.map((j) => j.name).filter((n) => n.startsWith('trunk')); this.seg = seg * rig.scale; }
  protected extra(A: Act, act: Act, b: Body3, dt: number, ground: GroundFn) {
    const rig = this.rig, N = this.names.length, L = this.seg, H = rig.rot('head'), base = rig.point('head', rig.restOf('trunk1')), up = app(H, [0, 1, 0]), fw: V3 = [Math.sin(b.yaw), 0, Math.cos(b.yaw)], rt: V3 = [fw[2], 0, -fw[0]], mouth = rig.point('head', this.mouth);
    const sw = Math.sin(this.t * 0.9) * 0.16 + Math.sin(this.t * 0.37) * 0.1, sf = Math.sin(this.t * 0.6 + 1) * 0.1; let want: V3 = addV(addV([base[0], base[1] - N * L * 0.93, base[2]], fw, (0.22 + sf) * N * L * 0.5), rt, sw * N * L * 0.4);
    const feed = Math.max(A.eat, A.headDown); if (feed > 0.3 && !act.reach) { const c = (this.t % 5.2) / 5.2, g = addV(addV(base, fw, 0.55 * this.L), rt, Math.sin(Math.floor(this.t / 5.2) * 2.4) * 0.3 * this.L); g[1] = ground(g[0], g[2]) + 0.05; want = c < 0.5 ? g : c < 0.6 ? addV(g, fw, -0.2) : addV(mouth, up, -0.02 * this.L); }
    if (act.reach) want = act.reach; if (A.call > 0.3) want = addV(addV(base, fw, N * L * 0.72), [0, 1, 0], N * L * 0.42); if (A.dead > 0.4) { want = addV(base, fw, N * L * 0.9); want[1] = ground(want[0], want[2]) + 0.06; }
    this.tgt = this.tgt ? mixV(this.tgt, want, 1 - Math.exp(-2.6 * dt)) : want; const T = this.tgt;
    if (!this.pts.length) for (let i = 0; i <= N; i++) this.pts.push([base[0], base[1] - i * L, base[2]]);
    const p = this.pts, d0 = app(H, nz([0, -0.86, 0.5])), shift: V3 = [base[0] - p[0][0], base[1] - p[0][1], base[2] - p[0][2]]; for (const q of p) for (let k = 0; k < 3; k++) q[k] += shift[k];
    const was = p.map((q) => [...q] as V3), ease = 1 - Math.exp(-9 * dt);
    for (let it = 0; it < 7; it++) {
      // Even bending: pull every knot towards the middle of its neighbours, with a slight forward bow.
      for (let i = 1; i < N; i++) for (let k = 0; k < 3; k++) p[i][k] = lerp(p[i][k], (p[i - 1][k] + p[i + 1][k]) / 2 + fw[k] * L * 0.05, 0.42);
      p[N] = [...T]; for (let i = N - 1; i >= 0; i--) { const d = nz([p[i][0] - p[i + 1][0], p[i][1] - p[i + 1][1], p[i][2] - p[i + 1][2]]); p[i] = addV(p[i + 1], d, L); }
      p[0] = [...base]; for (let i = 1; i <= N; i++) { let d = nz([p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]]); if (i <= 2) d = nz(mixV(d, d0, i === 1 ? 0.75 : 0.35)); p[i] = addV(p[i - 1], d, L); const g = ground(p[i][0], p[i][2]) + 0.035 * this.L; if (p[i][1] < g) p[i][1] = g; }
    }
    // Follow the solution smoothly, then restore the segment lengths from the root out.
    for (let i = 1; i <= N; i++) p[i] = mixV(was[i], p[i], ease); for (let i = 1; i <= N; i++) p[i] = addV(p[i - 1], nz([p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]]), L);
    this.names.forEach((n, i) => { const d: V3 = [p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1], p[i + 1][2] - p[i][2]], nx = this.names[i + 1]; if (nx) rig.aim(n, nx, p[i], d, rt); else rig.set(n, rig.rot(this.names[i - 1]), p[i]); });
    const flap = Math.sin(this.t * 1.3) * 0.14 * (0.4 + 0.6 * Math.max(0, Math.sin(this.t * 0.23))), sp = Math.max(A.call, A.rear) * 0.95; for (const [S, s] of [['R', 1], ['L', -1]] as const) rig.fk('ear' + S, 0, -s * (flap + 0.05 + sp * 0.85), 0); // yaw turns the rear edge of the ear outwards
  }
}

/** Monkeys and apes: sitting upright, hands to the mouth, hanging, chest beating. */
export class PrimateAnim extends QuadAnim {
  protected limb(l: Leg, q: V3, A: Act, act: Act): V3 {
    if (A.dead > 0.3) return q; const r = this.rig, bodyP = (n: string, o: V3): V3 => { const R = r.rot(n), P = r.pos(n), d = app(R, o); return [P[0] + d[0], P[1] + d[1], P[2] + d[2]]; }, L = this.L;
    if (l.front) {
      if (A.hang > 0.3) { const alt = smooth(0.15, 0.9, this.v2) * Math.sin(this.t * 4.2 + (l.s > 0 ? 0 : 3.14)), h = r.pos('chest'); return [h[0] + Math.cos(this.y3) * l.s * 0.14 * L + Math.sin(this.y3) * alt * 0.55 * L, h[1] + L * (1.05 - 0.12 * Math.abs(alt)), h[2] - Math.sin(this.y3) * l.s * 0.14 * L + Math.cos(this.y3) * alt * 0.55 * L]; }
      if (A.chest > 0.3) { const k = Math.max(0, Math.sin(this.t * 17 + (l.s > 0 ? 0 : 3.14))); return bodyP('chest', [l.s * 0.1 * L * 1.3, -0.34 * L - k * 0.22 * L, 0.1 * L]); }
      if (act.reach && l.s > 0) return act.reach;
      if (A.eat > 0.3 && A.sit > 0.4) { const c = (this.t * 0.42 + (l.s > 0 ? 0 : 0.5)) % 1, k = smooth(0.35, 0.55, c) * smooth(0.98, 0.85, c), m = r.point('head', this.mouth), low = bodyP('hips', [l.s * 0.22 * L, 0.42 * L, 0.42 * L]); return mixV([low[0], Math.max(low[1], q[1] + 0.12 * L), low[2]], m, k); }
      if (A.groom > 0.3 && A.sit > 0.3) { const c = Math.sin(this.t * 5 + l.s), t = bodyP('chest', [l.s * 0.12 * L, -0.25 * L, 0.55 * L]); return [t[0], t[1] + c * 0.04 * L, t[2]]; }
      if (A.sit > 0.4) return bodyP('hips', [l.s * 0.3 * L, 0.38 * L, 0.52 * L]);
    } else if (A.hang > 0.3) { const h = r.pos('hips'), sw = Math.sin(this.t * 2.1 + l.s) * 0.12 * L; return [h[0] + Math.cos(this.y3) * l.s * 0.12 * L + Math.sin(this.y3) * (0.25 * L + sw), h[1] - L * 0.72, h[2] - Math.sin(this.y3) * l.s * 0.12 * L + Math.cos(this.y3) * (0.25 * L + sw)]; }
    return q;
  }
  private v2 = 0; private y3 = 0;
  update(b: Body3, act: Act, dt: number, ground: GroundFn, air = false) { this.v2 = b.speed; this.y3 = b.yaw; super.update(b, act, dt, ground, air); }
  protected extra(A: Act) { const grip = Math.max(A.hang, A.eat * A.sit, A.sit * 0.5, A.chest); for (const S of ['R', 'L', 'FR', 'FL']) if (this.rig.has('fin' + S)) this.rig.fk('fin' + S, grip * (S.length > 1 ? 0.5 : 1.15), 0, 0); }
}

/** Crocodile: the tail drives the swim, legs fold back in the water. */
export class CrocAnim extends QuadAnim {
  protected limb(l: Leg, q: V3, A: Act): V3 { if (A.swim < 0.4 || A.dead > 0.3) return q; const n = l.front ? 'chest' : 'hips', R = this.rig.rot(n), P = this.rig.pos(n), d = app(R, [l.s * 0.27, -0.1, -0.34]); return [P[0] + d[0], P[1] + d[1], P[2] + d[2]]; }
  private sp = 0; private ph = 0;
  update(b: Body3, act: Act, dt: number, g: GroundFn, air = false) { this.sp = b.speed; super.update(b, act, dt, g, air); }
  protected extra(A: Act, _a: Act, _b: Body3, dt: number) { if (A.swim < 0.05) return; this.ph += dt * (1.6 + this.sp * 2.6); const k = A.swim * (0.05 + Math.min(0.2, this.sp * 0.13)); for (let i = 1; this.rig.has('tail' + i); i++) this.rig.fk('tail' + i, i < 4 ? -0.02 : 0, Math.sin(this.ph - i * 0.62) * k * (0.5 + i * 0.13), 0); }
}

/** Birds: folded and beating wings built from feather groups, perching legs, quick head turns. */
export class BirdAnim {
  private t: number; private A = newAct(); private ph = 0; private last: V3 | null = null; private vy = 0; private bank = 0; private yaw0 = 0; private gaze: [number, number] = [0, 0]; private want: [number, number] = [0, 0]; private next = 0; private blink = 1; private nb = 2; private toe: Record<string, V3> = {}; slide = 0; private pitch = -0.9; private f: number; mouth: V3; private glide = 0;
  constructor(readonly rig: Rig, private wing: number, seed = 0) { this.t = seed * 10; this.f = 2.05 / Math.sqrt(Math.max(0.12, wing * rig.scale)); this.mouth = rig.restOf('mouth'); this.wing *= rig.scale; }
  update(b: Body3, act: Act, dt: number, ground: GroundFn) {
    const r = this.rig, A = this.A; this.t += dt; if (!this.last) { this.last = [b.x, b.y, b.z]; this.yaw0 = b.yaw; Object.assign(A, act); }
    for (const k of ['fly', 'headDown', 'eat', 'sleep', 'dead', 'jaw', 'call', 'groom'] as const) A[k] = damp(A[k], act[k], k === 'fly' ? 7 : k === 'jaw' ? 14 : 4, dt);
    if (dt > 0) { this.vy = damp(this.vy, clamp((b.y - this.last[1]) / dt, -9, 9), 6, dt); this.bank = damp(this.bank, clamp(angDiff(this.yaw0, b.yaw) / dt, -3, 3), 5, dt); } this.last = [b.x, b.y, b.z]; this.yaw0 = b.yaw;
    const fly = A.fly, sp = Math.max(1, b.speed), climb = clamp(this.vy / sp, -0.7, 0.9), leg = -r.restOf('toeR')[1]; this.glide = damp(this.glide, this.vy < -0.6 ? 0.85 : Math.max(0, Math.sin(this.t * 0.7) - 0.72) * 3, 3, dt); const beat = 1 - sat(this.glide) * 0.9; this.ph += dt * this.f * 6.28318 * (0.65 + 0.35 * beat) * (1 + Math.max(0, climb) * 0.5);
    const a = Math.sin(this.ph) * 0.82 * beat + 0.12, up = Math.cos(this.ph) > 0 ? Math.cos(this.ph) * beat : 0; this.pitch = damp(this.pitch, fly > 0.5 ? -climb * 0.65 - 0.06 - (sp < 3 ? 0.5 : 0) : act.headDown > 0.4 ? -0.25 : -0.82, 6, dt);
    const roll = -this.bank * 0.32 * fly + A.dead * 2.9, bob = -Math.sin(this.ph) * 0.05 * this.wing * fly * beat, hop = fly < 0.5 && b.speed > 0.15 ? Math.abs(Math.sin(this.t * 9)) * leg * 0.35 : 0, R = euler(this.pitch * (1 - A.dead), b.yaw, roll);
    const hy = b.y + lerp(leg * 0.86 + hop + Math.sin(this.t * 2.2) * 0.002, bob, fly) * (1 - A.dead) + A.dead * leg * 0.7; r.set('hips', R, [b.x, hy, b.z]); r.fk('chest', 0, 0, 0, 1 + Math.sin(this.t * 3) * 0.006);
    // head: still, then a sudden turn
    this.next -= dt; if (this.next < 0) { this.next = 0.4 + ((this.t * 5.7) % 1) * 2.6; this.want = [(((this.t * 13.1) % 1) - 0.5) * 2.2, (((this.t * 7.7) % 1) - 0.5) * 0.7]; }
    let gy = this.want[0] * (1 - fly), gp = this.want[1] * (1 - fly); if (act.look) { const h = r.pos('chest'), dx = act.look[0] - h[0], dz = act.look[2] - h[2]; gy = clamp(angDiff(b.yaw, Math.atan2(dx, dz)), -2, 2) * 0.85; gp = clamp(-Math.atan2(act.look[1] - h[1], Math.hypot(dx, dz)), -0.8, 0.9); } if (A.sleep > 0.5) { gy = 2.7; gp = 0.3; } if (A.groom > 0.4) { gy = 1.6 + 0.3 * Math.sin(this.t * 7); gp = 0.8; }
    this.gaze[0] = damp(this.gaze[0], gy, 16, dt); this.gaze[1] = damp(this.gaze[1], gp, 14, dt); const lev = -this.pitch * (1 - A.dead) * (fly > 0.5 ? 0.9 : 1), dn = A.headDown * 1.5 + A.eat * Math.max(0, Math.sin(this.t * 4)) * 0.8, st = fly * 0.62; r.fk('neck1', lev * 0.25 + st + dn * 0.4, this.gaze[0] * 0.25, 0); r.fk('neck2', lev * 0.3 + dn * 0.35, this.gaze[0] * 0.3, 0); r.fk('head', lev * 0.45 - st + dn * 0.25 + this.gaze[1], this.gaze[0] * 0.45, 0); r.fk('jaw', Math.max(A.jaw, A.call) * 0.5 + (A.eat > 0.4 ? Math.max(0, Math.sin(this.t * 11)) * 0.2 : 0));
    this.nb -= dt; if (this.nb < 0) { this.nb = 2 + ((this.t * 3.3) % 1) * 5; this.blink = 0; } this.blink = Math.min(1, this.blink + dt * 6); const shut = Math.max(1 - Math.abs(this.blink * 2 - 1), A.sleep, A.dead * 0.7);
    for (const S of ['R', 'L']) { r.fk('eye' + S); const n = 'lid' + S, ax: V3 = (r.joints[r.ix[n]] as any).axis; r.fk(n); const m = mul3(r.rot(n), axis(ax, shut * 1.15)), i = r.ix[n] * 9; for (let k = 0; k < 9; k++) r.R[i + k] = m[k]; }
    r.fk('tail1', -0.25 * fly * climb + (fly > 0.5 && sp < 3 ? 0.4 : 0) + (1 - fly) * 0.06 * Math.sin(this.t * 1.7), this.bank * 0.1 * fly);
    // wings
    const C = r.rot('chest'), W = this.wing; for (const [S, s] of [['R', 1], ['L', -1]] as [string, number][]) {
      r.fk('wA' + S, 0, 0, 0, 1 - 0.35 * fly); const sh = r.point('chest', r.restOf('wA' + S)), a2 = a * 0.55 - up * 0.15, d1 = nz([s * Math.cos(a), Math.sin(a), -0.28 + up * -0.25]), d2 = nz([s * Math.cos(a2), Math.sin(a2), 0.24 - up * 0.2]), d3 = nz([s * Math.cos(a2 - up * 0.7 + Math.max(0, -Math.cos(this.ph)) * 0.25 * beat), Math.sin(a2 - up * 0.7 + Math.max(0, -Math.cos(this.ph)) * 0.25 * beat), -0.12]);
      const E = addV(sh, app(C, d1), W * 0.26), Wr = addV(E, app(C, d2), W * 0.3), T = addV(Wr, app(C, d3), W * 0.17);
      for (let g = 1; g <= 7; g++) { const n = 'f' + g + S, u = (g - 1) / 6, open = g <= 3 ? mixV(E, Wr, (g - 1) / 2.6 - 0.12) : mixV(Wr, T, (g - 4) / 3), bk: V3 = [0, 0, -1], dl = g <= 3 ? nz([s * 0.1 * g, 0, -1]) : nz(mixV([s * 0.42, 0, -1], [d3[0], d3[1], d3[2]], Math.pow((g - 3) / 4, 1.1) * 0.95)), tilt = g <= 3 ? a2 : a2 - up * 0.5; dl[1] += (g <= 3 ? -0.1 : 0) - Math.sin(this.ph + 1.5) * -0.12 * beat * u;
        const pf = r.point('chest', r.restOf(n)), p = mixV(pf, open, fly), d = app(C, nz(mixV(bk, dl, smooth(0, 0.9, fly)))), side = app(C, nz(mixV([0, 1, 0], nz([-Math.sin(tilt) * 0.0 + s * 0.0, 0.02, 1]), smooth(0.05, 0.6, fly)))); const sd: V3 = g > 3 ? nz(mixV(side, app(C, [-s * 0.9, 0, 0.5]), fly * 0.8 * ((g - 3) / 4))) : side;
        // The blade's sideways axis is +y at rest and the leading edge in flight.
        r.set(n, mulT(frame(d, sd), REST), p); }
    }
    // legs
    this.slide = 0; for (const S of ['R', 'L']) { const h = r.point('hips', r.restOf('fem' + S)), l1 = dist(r.restOf('fem' + S), r.restOf('tib' + S)), l2 = dist(r.restOf('tib' + S), r.restOf('toe' + S)), s = S === 'R' ? 1 : -1, w = Math.abs(r.restOf('toeR')[0]), cy = Math.cos(b.yaw), sy = Math.sin(b.yaw), H = r.rot('hips');
      const per: V3 = [b.x + cy * s * w, b.y + 0.004 + hop, b.z - sy * s * w]; let tk = addV(h, app(H, [s * 0.1, -0.5, -0.8]), (l1 + l2) * 0.75); if (A.dead > 0.3) { tk = addV(h, app(H, [s * 0.2, -1, 0.1]), (l1 + l2) * 0.9); } const land = fly > 0.4 && act.fly < 0.5 ? 0.6 : 0, tg = mixV(per, tk, Math.max(fly * (1 - land), A.dead)); this.toe[S] = this.toe[S] ? tg : tg;
      const k = ik2(h, tg, l1, l2, app(H, [0, -0.2, -1])); r.aim('fem' + S, 'tib' + S, h, [k.mid[0] - h[0], k.mid[1] - h[1], k.mid[2] - h[2]], app(H, [1, 0, 0])); r.aim('tib' + S, 'toe' + S, k.mid, [k.end[0] - k.mid[0], k.end[1] - k.mid[1], k.end[2] - k.mid[2]], app(H, [1, 0, 0])); r.set('toe' + S, euler(fly * 1.1, b.yaw, 0), k.end); }
    void ground;
  }
}
const REST = frame([0, 0, -1], [0, 1, 0]);
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const axis = (x: V3, k: number): number[] => { const c = Math.cos(k), q = Math.sin(k), t = 1 - c; return [t * x[0] * x[0] + c, t * x[0] * x[1] - q * x[2], t * x[0] * x[2] + q * x[1], t * x[0] * x[1] + q * x[2], t * x[1] * x[1] + c, t * x[1] * x[2] - q * x[0], t * x[0] * x[2] - q * x[1], t * x[1] * x[2] + q * x[0], t * x[2] * x[2] + c]; };

/** Snakes: the body follows the exact track of the head, so it never slides sideways. */
export class SnakeAnim {
  private t: number; private A = newAct(); private path: { p: V3; s: number }[] = []; private s = 0; private n: number; private L: number; slide = 0; mouth: V3; private names: string[]; private coilA = 0; private gaze = 0; private cur: V3[] = []; private jaw = 0;
  constructor(readonly rig: Rig, len: number, seed = 0, /** low0.. = how far the belly lies under each joint */ private meta: Record<string, number> = {}) { this.t = seed * 10; this.L = len * rig.scale; this.names = rig.joints.map((j) => j.name).filter((n) => n === 'hips' || /^s\d/.test(n)); this.n = this.names.length; this.mouth = rig.restOf('mouth'); }
  update(b: Body3, act: Act, dt: number, ground: GroundFn) {
    const r = this.rig, A = this.A, L = this.L; this.t += dt; if (!this.path.length) { Object.assign(A, act); for (let i = 90; i >= 0; i--) this.path.push({ p: [b.x - Math.sin(b.yaw) * i * L / 85, 0, b.z - Math.cos(b.yaw) * i * L / 85], s: (90 - i) * L / 85 }); this.s = 90 * L / 85; this.coilA = b.yaw; }
    for (const k of ['sit', 'hood', 'dead', 'lie'] as const) A[k] = damp(A[k], act[k], k === 'dead' ? 3 : 2.2, dt); this.jaw = damp(this.jaw, Math.max(act.jaw, act.call * 0.5), 16, dt); const last = this.path[this.path.length - 1], d = Math.hypot(b.x - last.p[0], b.z - last.p[2]);
    if (d > 3) { const dx = b.x - last.p[0], dz = b.z - last.p[2]; for (const q of this.path) { q.p[0] += dx; q.p[2] += dz; } } else if (d > L * 0.008) { this.s += d; this.path.push({ p: [b.x, 0, b.z], s: this.s }); if (this.path.length > 420) this.path.splice(0, 60); }
    const head = this.s + Math.min(d, L * 0.008), wave = (L * 0.045) * (1 - A.dead * 0.4), kw = 6.28318 / (L * 0.36), at = (s: number): V3 => { let i = this.path.length - 1; while (i > 1 && this.path[i - 1].s > s) i--; const a = this.path[Math.max(0, i - 1)], c = this.path[i], t = c.s > a.s ? clamp((s - a.s) / (c.s - a.s), -3, 1.2) : 1, dx = c.p[0] - a.p[0], dz = c.p[2] - a.p[2], m = Math.hypot(dx, dz) || 1, o = Math.sin(s * kw) * wave * smooth(0, L * 0.12, head - s + 0.02); return [lerp(a.p[0], c.p[0], t) + (dz / m) * o, 0, lerp(a.p[2], c.p[2], t) - (dx / m) * o]; };
    const pts: V3[] = [], S = 0.32 * L, coil = Math.max(A.sit, A.lie); for (let i = 0; i <= this.n; i++) {
      const f = i / this.n, q = f * L; let p = at(head - q); if (coil > 0.01) { const a = this.coilA + 0.4 + q / (0.07 * L + 0.075 * L * f) * 0.86, R = L * (0.035 + 0.115 * f), c: V3 = [b.x + Math.sin(a) * R, 0, b.z + Math.cos(a) * R]; p = mixV(p, c, smooth(0, 1, coil)); }
      const rad = r.scale * (this.meta['low' + i] !== undefined ? this.meta['low' + i] / 0.84 : RAD(f, L)); p[1] = ground(p[0], p[2]) + rad * 0.8 + coil * (1 - f) * rad * 1.1 * (f < 0.4 ? 1 : 0.4); if (A.hood > 0.01 && q < S) { const base = at(head - S), k = smooth(0, 1, A.hood), sw = Math.sin(this.t * 1.3) * 0.05 * S, N = 40, m = Math.round((1 - q / S) * N); let fx = 0, hy = 0; for (let j = 0; j < m; j++) { const u = (j + 0.5) / N, th = k * (1.82 * smooth(0, 0.38, u) - 0.22 * smooth(0.35, 0.7, u) - 1.5 * smooth(0.7, 1.02, u)); fx += (Math.cos(th) * S) / N; hy += (Math.sin(th) * S) / N; } const u = m / N, w = sw * u * k; p = mixV(p, [base[0] + Math.sin(b.yaw) * fx + Math.cos(b.yaw) * w, Math.max(ground(base[0], base[2]) + rad * 0.84 + hy, p[1]), base[2] + Math.cos(b.yaw) * fx - Math.sin(b.yaw) * w], smooth(0, 0.35, A.hood)); }
      pts.push(p);
    }
    this.cur = this.cur.length ? this.cur.map((c, i) => mixV(c, pts[i], 1 - Math.exp(-30 * dt))) : pts; const P = this.cur;
    this.names.forEach((n, i) => { const p = P[i], q = P[i + 1], dv: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], m = Math.hypot(...dv) || 1; const ro = A.dead * 2.7 * smooth(0.1, 0.3, i / this.n), sd: V3 = nz([-dv[2] / m, 0, dv[0] / m]), fix: V3 = [Math.cos(b.yaw), 0, -Math.sin(b.yaw)], up = smooth(0, 0.35, A.hood) * smooth(0.34, 0.27, i / this.n), side: V3 = Math.hypot(dv[0], dv[2]) < 0.02 * m ? fix : up > 0 ? nz(mixV(sd, fix, up)) : sd; const w: V3 = nz([side[0] * Math.cos(ro), Math.sin(ro), side[2] * Math.cos(ro)]); if (this.names[i + 1]) r.aim(n, this.names[i + 1], p, dv, w); else r.set(n, mulT(frame(dv, w), REST2), p);
      // Hood: neck ribs spread sideways.
      const f = i / this.n, h = A.hood * smooth(0.0, 0.04, f) * smooth(0.17, 0.07, f); if (h > 0.01) { const o = r.ix[n] * 9; for (const k of [0, 3, 6]) { r.R[o + k] *= 1 + 2.3 * h; r.R[o + k + 1] *= 1 - 0.5 * h; } } });
    const hp = P[0]; let gy = 0, gp = 0; if (act.look) { const dx = act.look[0] - hp[0], dz = act.look[2] - hp[2]; gy = clamp(angDiff(b.yaw, Math.atan2(dx, dz)), -1, 1); gp = clamp(-Math.atan2(act.look[1] - hp[1], Math.hypot(dx, dz)), -0.6, 0.6); } this.gaze = damp(this.gaze, gy, 4, dt); r.set('head', euler(gp * Math.max(A.hood, coil) - coil * 0.25 * (1 - A.hood) - this.jaw * 0.5, b.yaw + this.gaze, A.dead * 2.4), hp); r.fk('jaw', this.jaw * 1.1); for (const s of ['R', 'L']) { r.fk('eye' + s); r.fk('lid' + s); }
  }
}
const REST2 = frame([0, 0, -1], [1, 0, 0]);
const RAD = (f: number, L: number) => (L < 2 ? 0.05 : 0.031) * (f > 0.6 ? 1 - (f - 0.6) * 2.2 : 1) * (L < 2 ? L / 1.35 : L / 3.1);

/** Frogs: sit, breathe at the throat, and jump with long hind legs. */
export class FrogAnim {
  private t: number; private leap = 0; private plant: Record<string, V3> = {}; slide = 0; mouth: V3; private dead = 0; private blink = 1; private nb = 2;
  /** Where a joint belongs while sitting; the legs of the mesh itself are spread. */ private sit(n: string): V3 { const m = this.meta, k = this.rig.scale; return m[n + 0] === undefined ? this.rig.restOf(n) : [m[n + 0] * k, m[n + 1] * k, m[n + 2] * k]; }
  constructor(readonly rig: Rig, seed = 0, private meta: Record<string, number> = {}) { this.t = seed * 10; this.mouth = rig.restOf('mouth'); }
  update(b: Body3, act: Act, dt: number, ground: GroundFn, air = false) {
    const r = this.rig; this.t += dt; this.leap = damp(this.leap, air ? 1 : 0, air ? 22 : 13, dt); this.dead = damp(this.dead, act.dead, 4, dt); const hy = r.restOf('hips')[1], y = air ? b.y : ground(b.x, b.z), R = euler(-0.35 * this.leap, b.yaw, this.dead * 2.9), br = Math.sin(this.t * 9) * 0.5 + 0.5; const hz = r.restOf('hips')[2]; r.set('hips', R, [b.x + Math.sin(b.yaw) * hz, y + hy * (1 - this.dead * 0.45) + this.leap * hy * 0.3, b.z + Math.cos(b.yaw) * hz]); r.fk('chest', -0.1 * this.leap); r.fk('head', act.call * -0.15, 0, 0); r.fk('jaw', act.jaw * 0.5, 0, 0, 1 + br * 0.05 + act.call * 0.55 * (0.5 + 0.5 * Math.sin(this.t * 30)));
    this.nb -= dt; if (this.nb < 0) { this.nb = 2 + ((this.t * 3.3) % 1) * 5; this.blink = 0; } this.blink = Math.min(1, this.blink + dt * 6); const shut = Math.max(1 - Math.abs(this.blink * 2 - 1), act.sleep, this.dead);
    for (const S of ['R', 'L']) { r.fk('eye' + S); const n = 'lid' + S; r.fk(n); const m = mul3(r.rot(n), axis((r.joints[r.ix[n]] as any).axis, shut * 1.2)), i = r.ix[n] * 9; for (let k = 0; k < 9; k++) r.R[i + k] = m[k]; }
    const sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), H = r.rot('hips'), px = app(H, [1, 0, 0]); this.slide = 0;
    for (const [S, s] of [['R', 1], ['L', -1]] as [string, number][]) for (const [hip, knee, ank, toe] of [['fem', 'tib', 'tar', 'pto'], ['hum', 'rad', 'toe', '']]) {
      const n = toe ? toe + S : ank + S, q = this.sit(n), k = hip + S; let g: V3 = [b.x + cs * q[0] + sn * q[2], 0, b.z - sn * q[0] + cs * q[2]]; g[1] = ground(g[0], g[2]) + q[1]; if (!this.plant[k] || air || Math.hypot(this.plant[k][0] - g[0], this.plant[k][2] - g[2]) > hy * 1.1) this.plant[k] = g; if (!air) g = this.plant[k];
      const h = r.point(toe ? 'hips' : 'chest', r.restOf(hip + S)), legL = toe ? dist(r.restOf(hip + S), r.restOf(knee + S)) + dist(r.restOf(knee + S), r.restOf(ank + S)) + dist(r.restOf(ank + S), r.restOf(toe + S)) : 0, back = addV(h, app(H, toe ? nz([s * 0.32, 0.02, -1]) : [s * 0.35, -0.5, 0.75]), toe ? legL * 0.95 : hy * 1.3), loose = addV(h, app(H, [s * 1.1, -0.35, toe ? -0.9 : 0.6]), hy * 1.2); g = mixV(mixV(g, back, this.leap), loose, this.dead); if (this.leap > 0.01) g[1] = Math.max(g[1], ground(g[0], g[2]) + q[1]);
      const l1 = dist(r.restOf(hip + S), r.restOf(knee + S)), l2 = dist(r.restOf(knee + S), r.restOf(ank + S)); let an = g, tdir: V3 | null = null; if (toe) { const o = this.sit(ank + S), m = Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]), dr = mixV([cs * (o[0] - q[0]) + sn * (o[2] - q[2]), o[1] - q[1], -sn * (o[0] - q[0]) + cs * (o[2] - q[2])], app(H, [0, 0.3 * m, m]), Math.max(this.leap, this.dead)), u = nz(dr); an = addV(g, u, m); tdir = [-u[0], -u[1], -u[2]]; }
      /* hind legs swing over by half a turn: the side follows the leg, so the knee does not wring */ const up = app(H, [0, 1, 0]), sd = (n: string, c: string, d: V3): V3 => { if (!toe) return px; const k = r.restOf(c)[2] < r.restOf(n)[2] ? -1 : 1; return [(up[1] * d[2] - up[2] * d[1]) * k, (up[2] * d[0] - up[0] * d[2]) * k, (up[0] * d[1] - up[1] * d[0]) * k]; }, ik = ik2(h, an, l1, l2, app(H, toe ? [s * 0.62, 0.12, 1] : [s * 0.8, 0.1, -0.7])); const d1 = addV(ik.mid, h, -1), d2 = addV(ik.end, ik.mid, -1); r.aim(hip + S, knee + S, h, d1, sd(hip + S, knee + S, d1)); r.aim(knee + S, ank + S, ik.mid, d2, sd(knee + S, ank + S, d2));
      if (toe && tdir) { r.aim(ank + S, toe + S, ik.end, tdir, sd(ank + S, toe + S, tdir)); const o = this.sit(ank + S), m = Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]); r.set(toe + S, euler(-0.25 * this.leap, b.yaw + s * 2.95 * this.leap, 0), addV(ik.end, tdir, m)); } else r.set(ank + S, euler(this.leap * 0.7, b.yaw, 0), ik.end);
    }
  }
}
