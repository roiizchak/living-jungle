import type { V3, Wing } from '../bodies/sdf';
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
      // Sitting: the arms hang over the knees towards the feet (the legs are placed first).
      const N = l.s > 0 ? 'R' : 'L', knee = mixV(r.pos('tib' + N), r.pos('pto' + N), 0.5); knee[0] += Math.sin(this.y3) * 0.16 * L; knee[1] += 0.12 * L; knee[2] += Math.cos(this.y3) * 0.16 * L; if (this.cfg.climb) { knee[0] += Math.sin(this.y3) * 0.3 * L; knee[1] = lerp(knee[1], q[1], 0.55); knee[2] += Math.cos(this.y3) * 0.3 * L; } /* arms too long for the knees reach out past the feet */
      if (A.hang > 0.3 && this.cfg.climb) { // an arm of a slow climber stays straight until the hand lets go
        const sl = smooth(0.1, 0.6, this.v2), c = Math.sin(this.t * 2.4 + (l.s > 0 ? 0 : 3.14)), h = r.pos('chest'), up = (l.l1 + l.l2) * (l.s > 0 ? 0.98 : lerp(0.72, 0.98, sl)) * (1 - 0.18 * sl * Math.max(0, Math.cos(this.t * 2.4 + (l.s > 0 ? 0 : 3.14)))), fw = (sl * c * 0.55 + (l.s > 0 ? 0 : 0.3 * (1 - sl))) * L, sd = l.s * 0.16 * L; return [h[0] + Math.cos(this.y3) * sd + Math.sin(this.y3) * fw, h[1] + up, h[2] - Math.sin(this.y3) * sd + Math.cos(this.y3) * fw]; }
      if (A.hang > 0.3) { const alt = smooth(0.15, 0.9, this.v2) * Math.sin(this.t * 4.2 + (l.s > 0 ? 0 : 3.14)), h = r.pos('chest'); return [h[0] + Math.cos(this.y3) * l.s * 0.14 * L + Math.sin(this.y3) * alt * 0.55 * L, h[1] + L * (1.05 - 0.12 * Math.abs(alt)), h[2] - Math.sin(this.y3) * l.s * 0.14 * L + Math.cos(this.y3) * alt * 0.55 * L]; }
      if (A.chest > 0.3 && this.cfg.drum) { const k = Math.sin(this.t * 12 + (l.s > 0 ? 0 : 3.14)), h = r.pos('chest'), fw = (l.l1 + l.l2) * (0.78 - 0.1 * k), sd = l.s * 0.26 * L; return [h[0] + Math.cos(this.y3) * sd + Math.sin(this.y3) * fw, h[1] + L * (-0.12 + 0.42 * k), h[2] - Math.sin(this.y3) * sd + Math.cos(this.y3) * fw]; }
      if (A.chest > 0.3) { const k = Math.max(0, Math.sin(this.t * 17 + (l.s > 0 ? 0 : 3.14))); return bodyP('chest', [l.s * 0.1 * L * 1.3, -0.34 * L - k * 0.22 * L, 0.1 * L]); }
      if (act.reach && l.s > 0) return act.reach;
      if (A.eat > 0.3 && A.sit > 0.4) { const c = (this.t * 0.42 + (l.s > 0 ? 0 : 0.5)) % 1, k = smooth(0.35, 0.55, c) * smooth(0.98, 0.85, c), m = r.point('head', this.mouth), low = knee; return mixV([low[0], Math.max(low[1], q[1] + 0.12 * L), low[2]], m, k); }
      if (A.groom > 0.3 && A.sit > 0.3) { const c = Math.sin(this.t * 5 + l.s), t = bodyP('chest', [l.s * 0.12 * L, -0.25 * L, 0.55 * L]); return [t[0], t[1] + c * 0.04 * L, t[2]]; }
      if (A.sit > 0.4) return knee;
    } else if (A.hang > 0.3 && this.cfg.climb) { const h = r.pos('hips'), sl = smooth(0.1, 0.6, this.v2), fw = L * (0.62 + 0.14 * l.s + 0.18 * sl * Math.sin(this.t * 2.4 + l.s * 1.57)), sd = l.s * 0.26 * L; return [h[0] + Math.cos(this.y3) * sd + Math.sin(this.y3) * fw, h[1] - L * (0.16 - 0.16 * l.s), h[2] - Math.sin(this.y3) * sd + Math.cos(this.y3) * fw];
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

/** Lizards: the long tail lies on the ground in a bow, trails after turns and swings against the steps in a run. */
export class LizardAnim extends QuadAnim {
  private k = 0; private yaw: number[] = [];
  protected extra(A: Act, _a: Act, b: Body3, dt: number, g: GroundFn) {
    const r = this.rig; let n = 1; while (r.has('tail' + (n + 1))) n++; this.k = damp(this.k, sat(b.speed / 0.4) * (1 - A.dead), 7, dt); const k = this.k, side = app(r.rot('hips'), [1, 0, 0]), sl = Math.hypot(...r.restOf('tail2').map((q, i) => q - r.restOf('tail1')[i])), old = this.yaw.length > 0; let el = Math.asin(clamp(-app(r.rot('hips'), [0, 0, 1])[1], -1, 1));
    for (let i = 1; i < n; i++) {
      const p = r.point(i === 1 ? 'hips' : 'tail' + (i - 1), r.restOf('tail' + i)), f = i / n, aim = b.yaw + (1 - k) * 0.6 * Math.sin(f * 4 - 0.3) * smooth(0, 0.3, f), was = this.yaw[i] ?? aim, y = (this.yaw[i] = old ? was + angDiff(was, aim) * (1 - Math.exp(-(15 - 9 * f) * dt)) : aim), a = y + k * (0.16 + 0.3 * f) * Math.sin(this.phase * 6.28318 - i * 0.62 + 2.6) + Math.PI;
      const q: V3 = [p[0] + Math.sin(a) * sl, 0, p[2] + Math.cos(a) * sl], want = Math.asin(clamp((g(q[0], q[2]) + r.restOf('tail' + (i + 1))[1] + k * 0.35 * this.L * (1 - f) - p[1]) / sl, -0.75, 0.75)), up = Math.sin((el = clamp(want, el - 0.2, el + 0.2))), c = Math.cos(el), d: V3 = [Math.sin(a) * c, up, Math.cos(a) * c]; r.aim('tail' + i, 'tail' + (i + 1), p, d, side);
    }
    r.fk('tail' + n, 0, 0, 0);
  }
}

/** Birds: every flight feather hangs on its own joint, folded as modelled or fanned out on a beating arm; perching legs, quick head turns. */
export class BirdAnim {
  protected t: number; protected A = newAct(); private ph = 0; private last: V3 | null = null; private vy = 0; private bank = 0; private yaw0 = 0; protected gaze: [number, number] = [0, 0]; private want: [number, number] = [0, 0]; private next = 0; private blink = 1; private nb = 2; slide = 0; private pitch: number; private f: number; mouth: V3; private glide = 0;
  /** Trunk angle with the head down; where the feet hang in the air, in leg lengths; how far the toes fold back. */ protected bow = 0.1; protected trail: V3 = [0, -0.416, -0.68]; protected toeBack = 2.3; /** Dead: pitch, roll and height of the hips. */ protected dead = [0, 2.9, 0.42];
  /** Slope of the trunk and of the neck in the rest pose, which is the standing pose. */ private readonly slope: number; private readonly rise: number; private readonly parts: { n: string; w: Wing; s: number; rest: number[]; par: string }[];
  constructor(readonly rig: Rig, private wing: number, seed = 0, slope = 0.44, rise = 1.1) {
    this.t = seed * 10; this.ph = seed * 40; /* a flock does not beat as one */ this.f = 1.87 / Math.max(0.3, wing * rig.scale); /* beats per second: grey parrot 5.5, macaw 3.6, hornbill 2.5 */ this.mouth = rig.restOf('mouth'); this.wing *= rig.scale; this.slope = slope; this.rise = rise; this.pitch = -slope;
    this.parts = rig.joints.filter((j) => j.wing).map((j) => ({ n: j.name, w: j.wing!, s: j.name.endsWith('R') ? 1 : -1, rest: frame(j.wing!.d, crossV(j.wing!.n, j.wing!.d)), par: rig.joints[j.parent].name }));
  }
  update(b: Body3, act: Act, dt: number, ground: GroundFn) {
    const r = this.rig, A = this.A; this.t += dt; if (!this.last) { this.last = [b.x, b.y, b.z]; this.yaw0 = b.yaw; Object.assign(A, act); }
    for (const k of ['fly', 'headDown', 'eat', 'sleep', 'dead', 'jaw', 'call', 'groom'] as const) A[k] = damp(A[k], act[k], k === 'fly' ? 7 : k === 'jaw' ? 14 : 4, dt);
    if (dt > 0) { this.vy = damp(this.vy, clamp((b.y - this.last[1]) / dt, -9, 9), 6, dt); this.bank = damp(this.bank, clamp(angDiff(this.yaw0, b.yaw) / dt, -3, 3), 5, dt); } this.last = [b.x, b.y, b.z]; this.yaw0 = b.yaw;
    const fly = A.fly, sp = Math.max(1, b.speed), climb = clamp(this.vy / sp, -0.7, 0.9), hipY = r.restOf('hips')[1]; this.glide = damp(this.glide, this.vy < -0.6 ? 0.85 : Math.max(0, Math.sin(this.t * 0.7) - 0.72) * 3, 3, dt); const beat = 1 - sat(this.glide) * 0.9; this.ph += dt * this.f * 6.28318 * (0.65 + 0.35 * beat) * (1 + Math.max(0, climb) * 0.5);
    // trunk angle against the horizon, minus = breast up
    this.pitch = damp(this.pitch, fly > 0.5 ? -climb * 0.65 - 0.24 - (sp < 3 ? 0.42 : 0) : act.headDown > 0.4 ? this.bow : -this.slope, 6, dt); const tip = this.pitch + this.slope;
    const roll = -this.bank * 0.32 * fly + A.dead * this.dead[1], bob = -Math.sin(this.ph) * 0.05 * this.wing * fly * beat, hop = this.stand(b, act, dt, fly, ground), R = euler(lerp(tip, this.dead[0], A.dead), b.yaw, roll);
    const hy = b.y + lerp(hipY + hop + Math.sin(this.t * 2.2) * 0.001, bob, fly) * (1 - A.dead) + A.dead * hipY * this.dead[2]; r.set('hips', R, [b.x + Math.sin(b.yaw) * r.restOf('hips')[2] * (1 - fly), hy, b.z + Math.cos(b.yaw) * r.restOf('hips')[2] * (1 - fly)]); r.fk('chest', 0, 0, 0, 1 + Math.sin(this.t * 3) * 0.004);
    // head: still, then a sudden turn
    this.next -= dt; if (this.next < 0) { this.next = 0.4 + ((this.t * 5.7) % 1) * 2.6; this.want = [(((this.t * 13.1) % 1) - 0.5) * 1.5, (((this.t * 7.7) % 1) - 0.5) * 0.4]; }
    let gy = this.want[0] * (1 - fly), gp = this.want[1] * (1 - fly); if (act.look) { const h = r.pos('chest'), dx = act.look[0] - h[0], dz = act.look[2] - h[2]; gy = clamp(angDiff(b.yaw, Math.atan2(dx, dz)), -2, 2) * 0.85; gp = clamp(-Math.atan2(act.look[1] - h[1], Math.hypot(dx, dz)), -0.8, 0.9); } if (A.sleep > 0.5) { gy = 2.7; gp = 0.3; } if (A.groom > 0.4) { gy = 1.6 + 0.3 * Math.sin(this.t * 7); gp = 0.8; }
    this.gaze[0] = damp(this.gaze[0], gy, 16, dt); this.gaze[1] = damp(this.gaze[1], gp, 14, dt); this.neck(b, act, dt, tip, fly); r.fk('jaw', Math.max(A.jaw, A.call) * 0.5 + (A.eat > 0.4 ? Math.max(0, Math.sin(this.t * 11)) * 0.2 : 0));
    this.nb -= dt; if (this.nb < 0) { this.nb = 2 + ((this.t * 3.3) % 1) * 5; this.blink = 0; } this.blink = Math.min(1, this.blink + dt * 6); const shut = Math.max(1 - Math.abs(this.blink * 2 - 1), A.sleep, A.dead * 0.7);
    for (const S of ['R', 'L']) { r.fk('eye' + S); const n = 'lid' + S, ax: V3 = (r.joints[r.ix[n]] as any).axis; r.fk(n); const m = mul3(r.rot(n), axis(ax, shut * 1.6)), i = r.ix[n] * 9; for (let k = 0; k < 9; k++) r.R[i + k] = m[k]; }
    r.fk('tail1', -0.25 * fly * climb + (fly > 0.5 && sp < 3 ? 0.4 : 0) - fly * 0.12 + (1 - fly) * 0.03 * Math.sin(this.t * 1.7), this.bank * 0.1 * fly);
    this.wings(fly, beat);
    // legs
    this.slide = 0; for (const S of ['R', 'L']) { const h = r.point('hips', r.restOf('fem' + S)), l1 = dist(r.restOf('fem' + S), r.restOf('tib' + S)), l2 = dist(r.restOf('tib' + S), r.restOf('toe' + S)), s = S === 'R' ? 1 : -1, H = r.rot('hips'), per = this.foot(S, b, hop);
      let tk = addV(h, app(H, this.trail), l1 + l2); if (A.dead > 0.3) tk = addV(h, app(H, [s * 0.2, -1, 0.1]), (l1 + l2) * 0.9); const land = fly > 0.4 && act.fly < 0.5 ? 0.6 : 0, away = Math.max(fly * (1 - land), A.dead), tg = mixV(per.at, tk, away);
      const k = ik2(h, tg, l1, l2, app(H, [0, -0.2, -1])); r.aim('fem' + S, 'tib' + S, h, [k.mid[0] - h[0], k.mid[1] - h[1], k.mid[2] - h[2]], app(H, [1, 0, 0])); r.aim('tib' + S, 'toe' + S, k.mid, [k.end[0] - k.mid[0], k.end[1] - k.mid[1], k.end[2] - k.mid[2]], app(H, [1, 0, 0])); r.set('toe' + S, mul3(euler(0, per.yaw, 0), euler(lerp(away * this.toeBack, away * 1.5, A.dead) + per.curl * 0.5, 0, 0)), k.end); r.fk('tcF' + S, away * 0.6 + per.curl * 0.8); r.fk('tcB' + S, away * -0.9 - per.curl * 0.5); }
  }
  /** Height of the body above its place while it moves on its feet: small birds hop. */
  protected stand(b: Body3, _act: Act, _dt: number, fly: number, _g: GroundFn) { return fly < 0.5 && b.speed > 0.15 ? Math.abs(Math.sin(this.t * 9)) * this.rig.restOf('hips')[1] * 0.175 : 0; }
  protected foot(S: string, b: Body3, hop: number): { at: V3; yaw: number; curl: number } { const o = app(euler(0, b.yaw, 0), this.rig.restOf('toe' + S)); return { at: [b.x + o[0], b.y + o[1] + hop, b.z + o[2]], yaw: b.yaw, curl: 0 }; }
  protected neck(_b: Body3, _act: Act, _dt: number, tip: number, fly: number) {
    const r = this.rig, A = this.A; const lev = -tip * (1 - A.dead), dn = A.headDown * 1.1 + A.eat * Math.max(0, Math.sin(this.t * 4)) * 0.6, st = fly * (this.rise - this.slope - 0.28);
    r.fk('neck1', lev * 0.2 * (1 - fly) + st * 0.6 + dn * 0.45, this.gaze[0] * 0.2, 0); r.fk('neck2', lev * 0.3 * (1 - fly) + st * 0.4 + dn * 0.35, this.gaze[0] * 0.3, 0); r.fk('head', lev * lerp(0.5, 1, fly) - st + dn * 0.2 + this.gaze[1], this.gaze[0] * 0.5, 0);
  }
  /** The open wing: shoulder, elbow and wrist from the beat, then each feather from its place on the arm. */
  private wings(fly: number, beat: number) {
    const r = this.rig, k = smooth(0.02, 0.98, fly), C = r.rot('chest'); if (k <= 0) { for (const p of this.parts) r.set(p.n, r.rot(p.par), r.point(p.par, r.restOf(p.n))); return; }
    const B = mul3(C, euler(-this.slope, 0, 0)), ph = this.ph, up = Math.max(0, Math.cos(ph)) * beat, dw = Math.max(0, -Math.cos(ph)) * beat, el = Math.sin(ph) * 0.74 * beat + 0.24, e = 1 - 0.32 * up * up, tw = 0.12 * dw - 0.14 * up, /* the wing bows: forearm and hand follow the shoulder a little later */ A3 = [el, (Math.sin(ph + 0.28) * 0.7 - 0.1) * beat + 0.18, (Math.sin(ph + 0.62) * 0.78 - 0.16) * beat + 0.1], c = this.wing / 1.5; let D: V3 = [0, 0, 1], N: V3 = [0, 1, 0];
    for (const s of [1, -1]) {
      const S = s > 0 ? 'R' : 'L', basis = (a: number): [V3, V3, V3] => { const ca = Math.cos(a), sa = Math.sin(a), n0: V3 = [-s * sa, ca, 0], ct = Math.cos(tw), st = Math.sin(tw); return [[s * ca, sa, 0], [n0[0] * ct, n0[1] * ct, st], [n0[0] * st, n0[1] * st, -ct]]; }, along = (i: number, q: number): V3 => { const [l, , bk] = basis(A3[i]); return addV([0, 0, 0], [l[0] * Math.cos(q) + bk[0] * Math.sin(q), l[1] * Math.cos(q) + bk[1] * Math.sin(q), l[2] * Math.cos(q) + bk[2] * Math.sin(q)]); };
      const len = (n: string) => r.joints[r.ix[n]].wing!.back * r.scale, P0 = r.point('chest', r.restOf('wA' + S)), dir = [along(0, lerp(1.0, 0.5, e)), along(1, lerp(-0.75, -0.34, e)), along(2, lerp(0.6, 0.08, e))], P1 = addV(P0, app(B, dir[0]), len('wA' + S)), P2 = addV(P1, app(B, dir[1]), len('wB' + S)), P3 = addV(P2, app(B, dir[2]), len('wC' + S)), knots = [P0, P1, P2, P3];
      for (const p of this.parts) {
        const w = p.w; if (p.s !== s) continue; if (w.seg === 6) { r.fk(p.n, 0, -s * w.phi * w.t * 5 * fly * (0.7 + 0.5 * sat(1 - beat)), 0); continue; }
        let d: V3, n: V3, at: V3;
        if (w.seg === 5) { const be = k * (0.36 * dw - 0.1 * up + 0.12) * (0.5 + 0.75 * w.t) * (0.8 + 0.4 * ((w.t * 47.3) % 1)), cb = Math.cos(be), sb = Math.sin(be); r.fk(p.n); const D1: V3 = [D[0] * cb + N[0] * sb, D[1] * cb + N[1] * sb, D[2] * cb + N[2] * sb], N1: V3 = [N[0] * cb - D[0] * sb, N[1] * cb - D[1] * sb, N[2] * cb - D[2] * sb]; r.set(p.n, mulT(frame(D1, crossV(N1, D1)), p.rest), r.pos(p.n)); continue; }
        if (w.seg === 4) { const i = w.t; d = dir[i]; n = basis(A3[i])[1]; at = knots[i]; }
        else {
          const a = w.seg === 0 ? lerp(A3[0], A3[1], w.t * 0.45) : w.seg === 1 ? lerp(A3[1], A3[2], 0.4 * smooth(0.4, 1, w.t)) : w.seg === 2 ? lerp(A3[1], A3[2], 0.45 + 0.55 * smooth(0, 0.6, w.t)) : lerp(A3[0], A3[1], 0.5), [l, n0, bk] = basis(a), q = w.phi * (w.seg === 2 ? lerp(0.45, 1, e) : 1), cq = Math.cos(q), sq = Math.sin(q);
          d = [bk[0] * cq + l[0] * sq, bk[1] * cq + l[1] * sq, bk[2] * cq + l[2] * sq]; const ld: V3 = [l[0] * cq - bk[0] * sq, l[1] * cq - bk[1] * sq, l[2] * cq - bk[2] * sq]; n = w.seg === 3 ? n0 : nz(addV(n0, ld, -0.06)); /* camber: the trailing feathers droop, most near the body */ const cb = w.seg === 0 ? 0.24 : w.seg === 1 ? lerp(0.24, 0.15, w.t) : w.seg === 2 ? 0.13 * (1 - w.t) : 0; if (cb) { const d1 = nz(addV(d, n, -cb)); n = nz(addV(n, d, cb)); d = d1; }
          at = w.seg === 3 ? [0, 1, 2].map((i) => P0[i] * (1 - w.t - w.u!) + P1[i] * w.t + P2[i] * w.u!) as V3 : mixV(knots[w.seg], knots[w.seg + 1], w.t); at = addV(at, app(B, n0), w.lay * c);
        }
        const rest = r.point('chest', r.restOf(p.n)); D = nz(mixV(app(C, w.d), app(B, d), k)); N = nz(mixV(app(C, w.n), app(B, n), k)); r.set(p.n, mulT(frame(D, crossV(N, D)), p.rest), mixV(rest, at, k));
      }
    }
  }
}
const crossV = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const axis = (x: V3, k: number): number[] => { const c = Math.cos(k), q = Math.sin(k), t = 1 - c; return [t * x[0] * x[0] + c, t * x[0] * x[1] - q * x[2], t * x[0] * x[2] + q * x[1], t * x[0] * x[1] + q * x[2], t * x[1] * x[1] + c, t * x[1] * x[2] - q * x[0], t * x[0] * x[2] - q * x[1], t * x[1] * x[2] + q * x[0], t * x[2] * x[2] + c]; };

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
      const f = i / this.n, h = A.hood * smooth(0.0, 0.04, f) * smooth(0.17, 0.07, f); if (h > 0.01) { const o = r.ix[n] * 9; for (const k of [0, 3, 6]) { r.R[o + k] *= 1 + 2.9 * h; r.R[o + k + 1] *= 1 - 0.5 * h; } } });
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

interface Foot { s: number; foot: V3; plant: V3; from: V3; stance: boolean; step: number; swing: number; lift: number; yaw: number }
/** Heron: an S-neck of five joints that strikes, slow steps with planted feet, neck folded and legs trailing in the air. */
export class HeronAnim extends BirdAnim {
  legs: Foot[] = [1, -1].map((s) => ({ s, foot: [0, 0, 0], plant: [0, 0, 0], from: [0, 0, 0], stance: true, step: 1, swing: 0, lift: 0, yaw: 0 })); protected bow = -0.16; protected trail: V3 = [0, -0.3, -0.93]; protected toeBack = 2.8; protected dead = [0.5, 1.5, 0.15];
  private phase = 0; private going = false; private v = 0; private hy = NaN; private hit = 0; private es: number[] | null = null; private turned = 0; private held: (V3 | null)[] = [null, null];
  private readonly names = ['neck1', 'neck2', 'neck3', 'neck4', 'head'];
  /** Elevation of every neck piece in the rest pose: 0 = forward, a quarter turn = up, more = backwards; the last one is the bill. */
  private readonly e0 = this.names.map((n, i) => { if (i === 4) return 0; const a = this.rig.restOf(n), c = this.rig.restOf(this.names[i + 1]); return Math.atan2(c[1] - a[1], c[2] - a[2]); });
  update(b: Body3, act: Act, dt: number, ground: GroundFn) {
    super.update(b, act, dt, ground);
    this.legs.forEach((l, i) => { const p = this.rig.pos(i ? 'toeL' : 'toeR'), q = this.held[i], on = l.stance && this.A.fly < 0.01 && this.A.dead < 0.01 && this.v < 1; if (on && q) this.slide = Math.max(this.slide, Math.hypot(p[0] - q[0], p[2] - q[2])); this.held[i] = on ? p : null; });
  }
  protected stand(b: Body3, act: Act, dt: number, fly: number, g: GroundFn) {
    const r = this.rig, H = r.restOf('femR'), toe = r.restOf('toeR'), an = r.restOf('tibR'), reach = (Math.hypot(H[1] - an[1], H[2] - an[2]) + Math.hypot(an[1] - toe[1], an[2] - toe[2])) * 0.984, air = act.fly > 0.5 || fly > 0.6, sn = Math.sin(b.yaw), cs = Math.cos(b.yaw);
    this.v = damp(this.v, b.speed, 8, dt); const v = this.v, L = H[1], duty = clamp(0.7 - 0.1 * v, 0.35, 0.7), D = Math.min(0.95, (0.68 + 1.8 * v) * duty) * L, T = D / duty / Math.max(v, 0.05), moving = v > 0.05 && !air; if (moving && !this.going) { const bk = this.legs.map((l) => (l.plant[0] - b.x) * sn + (l.plant[2] - b.z) * cs); this.phase = bk[0] <= bk[1] ? 0.8 : 0.3; } /* the hind foot goes first */ this.going = moving; if (moving) this.phase = (this.phase + dt / T) % 1;
    let low = 1e9, mean = 0; const busy = this.legs.some((l) => l.step < 1);
    for (const l of this.legs) {
      const at = (f: number, w: number): V3 => { const x = b.x + sn * f + cs * w, z = b.z - sn * w + cs * f; return [x, g(x, z), z]; }, n = at(toe[2], toe[0] * l.s * 0.8), p = (this.phase + (l.s > 0 ? 0 : 0.5)) % 1; l.lift = 0;
      if (air || Number.isNaN(this.hy)) { l.foot = n; l.plant = n; l.stance = !air; l.step = 1; l.swing = 0; l.yaw = b.yaw; if (air) { mean += b.y / 2; continue; } }
      else if (moving) {
        l.step = 1; if (p < duty) { if (!l.stance) { l.stance = true; l.plant = [l.foot[0], g(l.foot[0], l.foot[2]), l.foot[2]]; } l.foot = l.plant; }
        else {
          if (l.stance) { l.stance = false; l.from = l.foot; l.swing = p; } const s = sat((p - l.swing) / Math.max(0.05, 1 - l.swing)), e = s * s * (3 - 2 * s), to = at(toe[2] + v * (1 - p) * T + D * 0.5, toe[0] * l.s * 0.8), x = lerp(l.from[0], to[0], e), z = lerp(l.from[2], to[2], e);
          l.lift = Math.sin(Math.PI * Math.pow(s, 0.85)); l.foot = [x, Math.max(lerp(l.from[1], to[1], e), g(x, z)) + l.lift * L * 0.26, z]; l.yaw += angDiff(l.yaw, b.yaw) * (1 - Math.exp(-8 * dt));
        }
      } else { // standing: one foot at a time, and only when it is far from its place
        if (l.step >= 1) { if (!l.stance || (!busy && Math.hypot(n[0] - l.plant[0], n[2] - l.plant[2]) > 0.24 * L)) { l.step = 0; l.stance = false; l.from = l.foot; } else l.foot = l.plant; }
        if (l.step < 1) { l.step = Math.min(1, l.step + dt / 0.7); const e = l.step * l.step * (3 - 2 * l.step), x = lerp(l.from[0], n[0], e), z = lerp(l.from[2], n[2], e); l.lift = Math.sin(Math.PI * l.step); l.foot = [x, Math.max(lerp(l.from[1], n[1], e), g(x, z)) + l.lift * L * 0.18, z]; l.yaw += angDiff(l.yaw, b.yaw) * (1 - Math.exp(-6 * dt)); if (l.step >= 1) { l.stance = true; l.plant = [x, g(x, z), z]; l.foot = l.plant; } }
      }
      const hx = b.x + sn * H[2] + cs * H[0] * l.s, hz = b.z - sn * H[0] * l.s + cs * H[2], d = Math.min(reach * 0.85, Math.hypot(l.foot[0] - hx, l.foot[2] - hz)), y = l.stance ? l.foot[1] : g(l.foot[0], l.foot[2]); mean += y / 2; if (l.stance) low = Math.min(low, y + toe[1] + Math.sqrt(reach * reach - d * d) - H[1]);
    }
    // the hips sink just so far that the standing leg still reaches its foot
    const want = Math.min(low, mean); this.hy = Number.isNaN(this.hy) || air ? want : Math.min(damp(this.hy, want, 16, dt), low + 0.012 * reach); return (this.hy - b.y) * (1 - fly);
  }
  protected foot(S: string) { const l = this.legs[S === 'R' ? 0 : 1], y = this.rig.restOf('toe' + S)[1]; return { at: [l.foot[0], l.foot[1] + y, l.foot[2]] as V3, yaw: l.yaw, curl: l.lift }; }
  protected neck(b: Body3, act: Act, dt: number, tip: number, fly: number) {
    const r = this.rig, A = this.A, t = this.t, c = r.point('chest', r.restOf('neck1')), lk = act.look, far = lk ? Math.hypot(lk[0] - c[0], lk[2] - c[2]) : 0, prey = lk && lk[1] < c[1] - 0.15 * this.rig.restOf('head')[1] && far < 9 ? 1 : 0, still = smooth(0.12, 0.03, this.v);
    let e = [...this.e0]; const to = (p: number[], w: number) => { e = e.map((x, i) => lerp(x, p[i], w)); };
    to([1.15, 1.6, 1.82, 1.5, 0], lk && !prey ? 0.9 : 0); to([0.2, 1.9, 2.65, 1.0, -0.06], Math.max(lk ? 0 : 0.22, 0.75 * still * (lk ? 0 : 1) * smooth(0.1, 0.8, Math.sin(t * 0.11)), act.sleep)); to([0.3, 1.25, 1.95, 0.75, -0.5], prey); to([0.7, 1.5, 2.2, 0.1, -1.7 + 0.25 * Math.sin(t * 7)], act.groom); e[4] += 0.45 * act.eat * Math.max(0, Math.sin(t * 2.5));
    this.es = this.es ? this.es.map((x, i) => damp(x, e[i], 4.5, dt)) : e; e = [...this.es]; to([-0.15, 1.95, 2.8, 0.95, 0.02], fly);
    const nod = 0.1 * Math.sin(this.phase * 12.566) * smooth(0.05, 0.2, this.v) * (1 - fly); e[1] += nod; e[2] -= nod; e[3] += nod * 0.5; // the head waits while the body walks on
    this.hit = damp(this.hit, act.headDown, act.headDown > this.hit ? 17 : 4, dt); if (this.hit > 0.002) { const q = lk ?? [b.x + Math.sin(b.yaw) * 0.8, b.y, b.z + Math.cos(b.yaw) * 0.8], full = this.names.reduce((s, n, i) => { const a = r.restOf(n), z = i < 4 ? r.restOf(this.names[i + 1]) : this.mouth; return s + Math.hypot(z[1] - a[1], z[2] - a[2]); }, 0), dh = Math.hypot(q[0] - c[0], q[2] - c[2]), al = clamp(Math.atan2(q[1] - c[1], dh), -1.35, 0.4), be = Math.acos(clamp(Math.hypot(dh, q[1] - c[1]) / full, 0.35, 1)); to([al + be, al + be * 0.8, al, al - be * 0.7, al - be], this.hit); }
    this.turned = damp(this.turned, this.gaze[0] * (1 - A.sleep) * (1 - this.hit) * (1 - 0.4 * A.groom), 7, dt); let up = lerp(tip, this.dead[0], A.dead); for (let i = 0; i < 5; i++) { const w = (this.e0[i] - e[i] + (i === 4 ? this.gaze[1] * (1 - this.hit) * (1 - A.sleep) * 0.6 : 0)) * (1 - A.dead) + this.dead[0] * A.dead; r.fk(this.names[i], w - up, this.turned * [0.04, 0.06, 0.15, 0.3, 0.45][i], 0); up = w; }
  }
}
