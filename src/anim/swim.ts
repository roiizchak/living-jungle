import type { V3 } from '../bodies/sdf';
import { angDiff, clamp, lerp, sat, smooth } from '../sim/rng';
import { Rig, app, damp, euler, ik2, mul3, mulT, newAct, type Act, type Body3, type GroundFn } from './rig';

/** What every swimmer needs: smoothed orders, turn rate, climb angle, blinking. */
class Swimmer {
  protected t: number; protected ph: number; protected A = newAct(); private last: V3 | null = null; private yaw0 = 0; protected rate = 0; protected vy = 0; protected v = 0; protected push = 0; protected pitch = 0; private blink = 1; private nb = 2; slide = 0; readonly mouth: V3;
  constructor(readonly rig: Rig, protected seed = 0) { this.t = seed * 17; this.ph = seed * 6.28; this.mouth = rig.restOf('mouth'); }
  protected sense(b: Body3, act: Act, dt: number, L: number) {
    const A = this.A; this.t += dt; if (!this.last) { this.last = [b.x, b.y, b.z]; this.yaw0 = b.yaw; this.v = b.speed; Object.assign(A, act); }
    for (const k of ['headDown', 'jaw', 'lie', 'sleep', 'crouch', 'dead', 'rear', 'swim', 'shake', 'eat', 'call'] as const) A[k] = damp(A[k], act[k], k === 'jaw' || k === 'shake' ? 12 : k === 'crouch' ? 5 : 3, dt);
    if (dt > 0) { this.rate = damp(this.rate, clamp(angDiff(this.yaw0, b.yaw) / dt, -5, 5), 5, dt); this.vy = damp(this.vy, clamp((b.y - this.last[1]) / dt, -8, 8), 6, dt); const v0 = this.v; this.v = damp(this.v, Math.max(0, b.speed), 8, dt); this.push = damp(this.push, sat((this.v - v0) / dt / (4 * L)), 5, dt); }
    this.last = [b.x, b.y, b.z]; this.yaw0 = b.yaw; this.pitch = damp(this.pitch, clamp(-Math.atan2(this.vy, Math.max(this.v, 0.35 * L)), -1.05, 1.05) * A.swim * (1 - A.dead), 6, dt);
  }
  /** shut below 0: no lids that move (fish). */
  protected eyes(shutBy: number, dt: number) {
    const r = this.rig; this.nb -= dt; if (this.nb < 0) { this.nb = 2.5 + ((this.t * 7.31) % 1) * 6; this.blink = 0; } this.blink = Math.min(1, this.blink + dt * 5); const shut = shutBy < 0 ? 0 : Math.max(1 - Math.abs(this.blink * 2 - 1), shutBy), k = shut * 1.05, c = Math.cos(k), q = Math.sin(k), t = 1 - c;
    for (const S of ['R', 'L']) { r.fk('eye' + S); const n = 'lid' + S; r.fk(n); if (shut < 0.001) continue; const [x, y, z] = (r.joints[r.ix[n]] as any).axis as V3, o = mul3(r.rot(n), [t * x * x + c, t * x * y - q * z, t * x * z + q * y, t * x * y + q * z, t * y * y + c, t * y * z - q * x, t * x * z - q * y, t * y * z + q * x, t * z * z + c]); r.R.set(o, r.ix[n] * 9); }
  }
  /** The body turns about its own origin, the middle line. */
  protected root(b: Body3, R: number[]) { const o = app(R, this.rig.restOf('hips')); this.rig.set('hips', R, [b.x + o[0], b.y + o[1], b.z + o[2]]); }
  /** Direction to the point it looks at, relative to the body. */
  protected gaze(act: Act, yaw: number, pitch: number, my: number, mp: number): [number, number] { if (!act.look || this.A.dead > 0.3) return [0, 0]; const h = this.rig.pos('head'), dx = act.look[0] - h[0], dz = act.look[2] - h[2]; return [clamp(angDiff(yaw, Math.atan2(dx, dz)), -my, my), clamp(-Math.atan2(act.look[1] - h[1], Math.hypot(dx, dz) || 1) - pitch, -mp, mp)]; }
}
/** The backbone behind the root: place (0 root .. 1 tail) and length of each joint. */
const chain = (rig: Rig, end: string) => { const z = (n: string) => rig.restOf(n)[2], h = z('hips'), e = z(end), f: number[] = [], seg: number[] = []; for (let i = 1; rig.has('tail' + i); i++) { f.push((h - z('tail' + i)) / (h - e)); seg.push(z('tail' + i) - (rig.has('tail' + (i + 1)) ? z('tail' + (i + 1)) : e)); } return { f, seg }; };

/** Fish: a wave runs down the body and grows towards the tail; the fins steer, brake and hover; gill covers pump. */
export class FishAnim extends Swimmer {
  private L: number; private amp = 0.3; private c: { f: number[]; seg: number[] };
  constructor(rig: Rig, seed: number, meta: Record<string, number>, private stiff: number) { super(rig, seed); this.L = meta.fishL * rig.scale; this.c = chain(rig, 'caud1'); }
  update(b: Body3, act: Act, dt: number, _g: GroundFn) {
    const r = this.rig, A = this.A, L = this.L, { f, seg } = this.c; this.sense(b, act, dt, L); const alive = 1 - A.dead, dry = (1 - A.swim) * alive, v = this.v / L, coast = v < 2.2 ? smooth(0.1, 0.75, Math.sin(this.t * 1.1 + this.seed * 9)) * smooth(0.2, 0.7, v) : 0;
    // beat, burst and coast; out of the water it lies on its side and flops
    const hz = clamp(0.55 + v * 1.5 + this.push * 2, 0, 9) * lerp(1, 0.75, sat(L - 0.5)), want = (lerp(0.34, 0.8, smooth(0.05, 1.1, v)) + this.push * 0.4) * (1 - 0.55 * coast) * alive + A.shake * 0.7 + dry * smooth(0.55, 0.95, Math.sin(this.t * 1.7)) * 1.3; this.amp = damp(this.amp, Math.min(want, 1.05), 5, dt); this.ph += dt * 6.28318 * lerp(hz, 5.4 / Math.sqrt(Math.max(0.5, L)), Math.max(A.shake, dry * 0.6));
    const k = this.amp * this.stiff, wave = (q: number) => k * (0.1 + 0.62 * Math.pow(q, 1.3)) * Math.sin(this.ph - q * 4.6), turn = (clamp(this.rate / Math.max(this.v, 0.7 * L), -2.4 / L, 2.4 / L) + (Math.sin(this.t * 0.43 + this.seed * 11) * 0.28 * this.stiff) / L) * alive, w0 = wave(0) * 0.8 - this.amp * 0.03 * Math.sin(this.ph + 0.5);
    this.root(b, euler(this.pitch + Math.sin(this.t * 0.7 + this.seed * 5) * 0.015, b.yaw + w0, -clamp(this.rate * 0.1, -0.35, 0.35) * alive + A.dead * 3.0 + dry * 1.42 + Math.sin(this.t * 0.9) * 0.02));
    r.fk('head', A.headDown * 0.1, turn * L * 0.22 - w0 * 0.85, 0); let was = w0; f.forEach((q, i) => { const w = wave(q); r.fk('tail' + (i + 1), 0, w - was - turn * seg[i] * 0.8, 0); was = w; });
    r.fk('caud1', 0, k * 0.34 * Math.sin(this.ph - 5.6) - turn * L * 0.05, 0); r.fk('caud2', 0, k * 0.5 * Math.sin(this.ph - 6.3), 0); r.fk('dors', 0, 0, Math.sin(this.ph - 2.4) * 0.12 * this.amp + turn * L * 0.05); r.fk('anal', 0, 0, -Math.sin(this.ph - 3.0) * 0.12 * this.amp);
    // slow: the breast fins fan and hold the fish in place; fast: they lie against the body
    const slow = smooth(1.2, 0.15, v) * alive, fold = smooth(0.6, 2, v) * 0.42, beat = this.t * (3.2 / Math.sqrt(Math.max(0.35, L)) + 1.2), br = Math.sin(this.t * (5.2 / Math.sqrt(Math.max(0.5, L * 2))));
    for (const [S, s] of [['R', 1], ['L', -1]] as [string, number][]) { const p = beat + (s > 0 ? 0 : 2.4), brake = sat(turn * L * s * 0.6); r.fk('pec' + S, Math.sin(p) * 0.16 * slow, s * (fold - 0.3 * slow - 0.5 * brake + Math.cos(p) * 0.18 * slow), s * (Math.sin(p + 0.6) * 0.3 * slow - fold * 0.3)); r.fk('pec2' + S, Math.sin(p - 0.9) * 0.2 * slow, s * Math.cos(p - 0.9) * 0.25 * slow, s * Math.sin(p - 0.4) * 0.22 * slow); r.fk('pel' + S, 0, s * fold * 0.4, s * Math.sin(p * 0.6) * 0.08 * slow); r.fk('pel2' + S, 0, 0, s * Math.sin(p * 0.6 - 0.8) * 0.1 * slow); r.fk('gill' + S, 0, -s * (Math.max(0, -br) * 0.075 * alive + A.shake * 0.05 + A.dead * 0.06), 0); }
    r.fk('jaw', Math.max(0, br) * alive * 0.055 + A.jaw * 0.55 + (act.eat > 0.3 ? Math.max(0, Math.sin(this.t * 13)) * 0.25 : 0) + A.dead * 0.16); r.fk('mouth'); this.eyes(-1, dt);
  }
}

/** River dolphin: beats up and down, turns its neck, banks, rolls over while gliding, lifts the blowhole at the surface. */
export class DolphinAnim extends Swimmer {
  private L: number; private amp = 0.3; private c: { f: number[]; seg: number[] }; private bank = 0; private gz: [number, number] = [0, 0];
  constructor(rig: Rig, seed: number, meta: Record<string, number>) { super(rig, seed); this.L = meta.fishL * rig.scale; this.c = chain(rig, 'fluke1'); }
  update(b: Body3, act: Act, dt: number, _g: GroundFn) {
    const r = this.rig, A = this.A, L = this.L, { f, seg } = this.c; this.sense(b, act, dt, L); const alive = 1 - A.dead, v = this.v / L, coast = smooth(0.15, 0.8, Math.sin(this.t * 0.62 + this.seed * 8)) * (v < 1.4 ? 1 : 0.2), spin = A.shake * 0.8, tw = Math.sin(this.t * 17);
    const want = (lerp(0.3, 0.85, smooth(0.02, 1.1, v)) + this.push * 0.5) * (1 - 0.7 * coast) * alive + A.shake * 0.7; this.amp = damp(this.amp, want, 3.5, dt); this.ph += dt * 6.28318 * lerp(clamp(0.32 + v * 1.15 + this.push * 1.2, 0, 4.2), 3, A.shake);
    const wave = (q: number) => this.amp * (0.06 + 0.62 * Math.pow(q, 1.3)) * Math.sin(this.ph - q * 2.7), turn = clamp(this.rate / Math.max(this.v, 0.6 * L), -1.5 / L, 1.5 / L) * alive; this.bank = damp(this.bank, -clamp(this.rate * 0.42, -0.95, 0.95) + Math.sin(this.t * 0.31 + this.seed * 6) * 0.22 * coast, 3, dt);
    const w0 = wave(0) - this.amp * 0.035 * Math.sin(this.ph + 0.8); this.root(b, euler(this.pitch - A.rear * 0.95 * alive + w0, b.yaw, this.bank * alive * A.swim + A.dead * 3.0 + tw * 0.25 * spin));
    let was = w0; f.forEach((q, i) => { const w = wave(q) - 0.3 * q * alive; r.fk('tail' + (i + 1), w - was, -turn * seg[i] * 0.85 + Math.sin(this.t * 17 - i) * 0.06 * spin, 0); was = w; }); r.fk('fluke1', this.amp * 0.55 * Math.sin(this.ph - 3.9));
    const [gy, gp] = this.gaze(act, b.yaw, this.pitch, 1.15, 0.75); this.gz[0] = damp(this.gz[0], gy + turn * L * 0.22 + (act.look ? 0 : Math.sin(this.t * 0.53 + this.seed * 3) * 0.1 * alive), 3, dt); this.gz[1] = damp(this.gz[1], gp - this.pitch * 0.15 + A.headDown * 0.5, 3, dt); const [y, p] = this.gz;
    r.fk('chest', p * 0.1 - w0 * 0.35, y * 0.14, 0); r.fk('neck1', p * 0.4 - w0 * 0.35, y * 0.42, 0); r.fk('head', p * 0.5 - A.call * 0.12 - w0 * 0.2, y * 0.44 + Math.sin(this.t * 17 + 1) * 0.2 * spin, 0);
    const steer = clamp(this.rate * 0.25, -0.5, 0.5) * alive, hover = smooth(0.5, 0.05, v) * alive; for (const [S, s] of [['R', 1], ['L', -1]] as [string, number][]) { const q = this.t * 1.5 + (s > 0 ? 0 : 1.1); r.fk('pec' + S, s * steer * 0.6 - this.pitch * 0.35 + Math.cos(q) * 0.22 * hover, s * smooth(0.6, 2, v) * 0.35, -s * Math.sin(q) * 0.2 * hover); r.fk('pec2' + S, Math.cos(q - 0.7) * 0.1 * hover, 0, -s * Math.sin(q - 0.8) * 0.16 * hover); }
    r.fk('jaw', A.jaw * 0.42 + (act.eat > 0.3 ? Math.max(0, Math.sin(this.t * 8)) * 0.14 : 0) + A.call * 0.05 + A.dead * 0.1); r.fk('mouth'); r.fk('blow', A.call * 0.6); this.eyes(Math.max(A.sleep, A.dead * 0.6), dt);
  }
}

interface TLeg { names: [string, string, string]; front: boolean; s: number; off: V3; l1: number; l2: number; foot: V3; from: V3; plant: V3; stance: boolean; step: number; sw: number; ph: number; bend: { b: V3 | null }; tilt: number; R: number[] | null }
/** Turtles: a stiff box on four rowing legs; the neck reaches out, looks around and draws in. */
export class TurtleAnim extends Swimmer {
  legs: TLeg[] = []; private C: number; private cyc = 0; private init = false; private y = 0; private gp = 0; private gr = 0; private gz: [number, number] = [0, 0]; private want: [number, number] = [0, 0]; private next = 1; private row = 0; private rise: number; private flip: number; private tuck: number;
  constructor(rig: Rig, seed: number, meta: Record<string, number>) {
    super(rig, seed); this.C = meta.shellL * rig.scale; /* on its back the dome lies on the ground */ this.flip = meta.flip * rig.scale; this.tuck = meta.tuck * rig.scale; const d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), h = rig.restOf('head'), n = rig.restOf('neck1'); this.rise = Math.atan2(h[1] - n[1], h[2] - n[2]);
    for (const [S, s] of [['L', -1], ['R', 1]] as [string, number][]) for (const front of [false, true]) { const names = (front ? ['hum', 'rad', 'toe'] : ['fem', 'tib', 'pto']).map((q) => q + S) as TLeg['names'], q = names.map((q) => rig.restOf(q)); this.legs.push({ names, front, s, off: q[2], l1: d(q[0], q[1]), l2: d(q[1], q[2]), foot: [0, 0, 0], from: [0, 0, 0], plant: [0, 0, 0], stance: true, step: 1, sw: 0, ph: (s > 0 ? 0.5 : 0) + (front ? 0.25 : 0), bend: { b: null }, tilt: 0, R: null }); }
  }
  update(b: Body3, act: Act, dt: number, ground: GroundFn, air = false) {
    const r = this.rig, A = this.A, C = this.C; this.sense(b, act, dt, C); const alive = 1 - A.dead, v = this.v, wet = A.swim > 0.5 || air, sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), inn = A.crouch, tucked = inn > 0.35, W2 = (o: V3): V3 => [b.x + cs * o[0] + sn * o[2], 0, b.z - sn * o[0] + cs * o[2]];
    // ---- the box follows the ground under its feet ----
    let gf = 0, gb = 0, gR = 0, gL = 0; for (const l of this.legs) { const p = W2(l.off), h = ground(p[0], p[2]) / 2; if (l.front) gf += h; else gb += h; if (l.s > 0) gR += h; else gL += h; } const ln = this.legs[1].off[2] - this.legs[0].off[2], wd = this.legs[2].off[0] * 2;
    const moving = !wet && v > 0.015 && !tucked && A.lie < 0.4 && A.dead < 0.3, T = clamp((0.42 * C) / Math.max(v, 0.01), 0.3, 3.4), duty = 0.72; if (moving) this.cyc = (this.cyc + dt / T) % 1; const c2 = this.cyc * 6.28318, mv = moving ? smooth(0.01, 0.06, v) : 0;
    const tp = wet ? this.pitch : clamp(-Math.atan2(gf - gb, ln), -0.7, 0.7), tr = wet ? -clamp(this.rate * 0.35, -0.5, 0.5) : clamp(Math.atan2(gR - gL, wd), -0.5, 0.5), ty = wet ? b.y : (gf + gb) / 2 - Math.max(A.lie, inn) * 0.04 * C + A.dead * this.flip; if (!this.init) { this.gp = tp; this.gr = tr; this.y = ty; } this.gp = damp(this.gp, tp, 7, dt); this.gr = damp(this.gr, tr, 7, dt); this.y = damp(this.y, ty, wet ? 25 : 12, dt);
    const R = euler(this.gp * alive - (wet ? 0 : 0.05 * alive * (1 - inn)) + Math.sin(c2 * 2) * 0.018 * mv, b.yaw + Math.sin(c2 + 0.8) * 0.045 * mv, this.gr + Math.sin(c2) * 0.045 * mv + A.dead * 3.0 + A.shake * Math.sin(this.t * 14) * 0.15); r.set('hips', R, [b.x, this.y + r.restOf('hips')[1] + Math.abs(Math.sin(c2 * 2)) * 0.012 * C * mv, b.z]); r.fk('shell');
    // ---- legs ----
    this.slide = 0; const calm = wet || tucked || A.lie > 0.35 || A.dead > 0.35, gait = clamp(v / C, 0, 2.5); this.row += dt * (1.6 + gait * 2.6); let busy = 0; for (const l of this.legs) if (!l.stance) busy++;
    for (const l of this.legs) {
      const n = W2(l.off), before: V3 = [...l.foot], plant0 = l.stance ? l.plant : null, s0 = l.s; n[1] = ground(n[0], n[2]); if (!this.init) { l.foot = [...n]; l.plant = [...n]; } const p = (this.cyc + 1 - l.ph) % 1, sh = r.point('hips', r.restOf(l.names[0]));
      if (calm) {
        let q: V3, tilt = 0; if (A.dead > 0.35) q = [s0 * 0.38, 0.12 + 0.02 * Math.sin(this.t + l.ph * 9), l.front ? 0.42 : -0.42]; else if (tucked) q = [s0 * (l.front ? 0.27 : 0.25), 0.1, l.front ? 0.36 : -0.33]; else if (!wet) q = l.front ? [s0 * 0.44, 0.05, 0.44] : [s0 * 0.4, 0.05, -0.55];
        else { /* opposite legs pull together; the web stands across on the way back and lies flat on the way forward */ const a = this.row + (l.front === s0 > 0 ? 0 : 3.14159), sw = Math.sin(a), up = Math.cos(a), k = smooth(0, 0.35, gait) * 0.75 + 0.25; q = l.front ? [s0 * (0.4 - 0.05 * sw * k), 0.13 + 0.05 * up * k, 0.4 + 0.17 * sw * k] : [s0 * (0.33 + 0.07 * up * k), 0.11 + 0.03 * up * k, 0.13 * sw * k - 0.44]; tilt = 0.35 + up * 0.75 * k; }
        l.tilt = damp(l.tilt, tilt, 9, dt); const w = r.point('hips', [q[0] * C, q[1] * C, q[2] * C]); if (!wet) { const g = ground(w[0], w[2]); w[1] = A.lie > 0.35 && !tucked && A.dead < 0.35 ? g : Math.max(w[1] - 0.045 * C, g); } const k = this.init ? 1 - Math.exp(-(wet ? 11 : 7) * dt) : 1; l.foot = [lerp(before[0], w[0], k), lerp(before[1], w[1], k), lerp(before[2], w[2], k)]; l.stance = false; l.step = 0; l.from = [...l.foot];
      } else if (moving && p >= duty && (l.stance || l.step >= 1)) {
        if (l.stance) { l.stance = false; l.step = 1; l.from = [...l.foot]; l.sw = p; } const s = sat((p - l.sw) / Math.max(0.05, 1 - l.sw)), left = (1 - p) * T, e = smooth(0, 1, s), ya = b.yaw + this.rate * left * 0.6, D = Math.min(v * duty * T, 0.5 * C) * 0.5, gx = b.x + sn * v * left + Math.cos(ya) * l.off[0] + Math.sin(ya) * (l.off[2] + D), gz = b.z + cs * v * left - Math.sin(ya) * l.off[0] + Math.cos(ya) * (l.off[2] + D), fx = lerp(l.from[0], gx, e), fz = lerp(l.from[2], gz, e);
        l.foot = [fx, Math.max(lerp(l.from[1], ground(gx, gz), e), ground(fx, fz)) + Math.sin(Math.PI * s) * 0.075 * C, fz]; l.tilt = Math.sin(Math.PI * s) * 0.6;
      } else {
        const far = Math.hypot(l.foot[0] - n[0], l.foot[2] - n[2]); if (l.stance && ((!moving && far > 0.09 * C && busy < 2) || far > 0.42 * C)) { l.stance = false; l.step = 0; l.from = [...l.foot]; busy++; }
        if (!l.stance && l.step < 1) { l.step = Math.min(1, l.step + dt / 0.34); const e = smooth(0, 1, l.step), x = lerp(l.from[0], n[0], e), z = lerp(l.from[2], n[2], e); l.foot = [x, Math.max(lerp(l.from[1], n[1], e), ground(x, z)) + Math.sin(Math.PI * l.step) * 0.05 * C, z]; }
        if (!l.stance && l.step >= 1) { l.stance = true; l.plant = [l.foot[0], ground(l.foot[0], l.foot[2]), l.foot[2]]; } if (l.stance) l.foot = [...l.plant]; l.tilt = damp(l.tilt, 0, 12, dt);
      }
      if (this.init && l.stance && l.plant === plant0) this.slide = Math.max(this.slide, Math.hypot(l.foot[0] - before[0], l.foot[2] - before[2]));
      // shoulder and elbow stand out to the side; the foot lies flat or paddles
      const [a, m, f] = l.names, flat = wet || tucked || A.dead > 0.35, wr: V3 = [l.foot[0], l.foot[1] + (flat ? 0 : l.off[1]), l.foot[2]], k = ik2(sh, wr, l.l1, l.l2, app(R, [s0, 0.12, l.front ? -0.35 : 0.45]), l.bend, dt), up = app(R, [0, 1, 0]), bone = (n: string, c: string, at: V3, to: V3) => { const u = r.restOf(n), w = r.restOf(c); r.set(n, mulT(axes([to[0] - at[0], to[1] - at[1], to[2] - at[2]], up), axes([w[0] - u[0], w[1] - u[1], w[2] - u[2]], [0, 1, 0])), at); }; bone(a, m, sh, k.mid); bone(m, f, k.mid, k.end);
      const lift = Math.max(l.tilt, 0), want = flat ? mul3(R, euler(l.front ? lift * 0.9 : 0.5 + lift * 0.6, s0 * (l.front ? 0.35 : 1.5), wet ? s0 * (0.35 - l.tilt) * 0.9 : 0)) : mul3(euler(this.gp, b.yaw, this.gr), euler(lift * 0.8, 0, 0)), kk = 1 - Math.exp(-14 * dt); l.R = l.R ? l.R.map((q, j) => lerp(q, want[j], kk)) : want; l.R = axes([l.R[2], l.R[5], l.R[8]], [l.R[1], l.R[4], l.R[7]]); r.set(f, l.R, k.end);
    }
    // ---- neck: looks about, reaches down to eat, draws in ----
    this.next -= dt; if (this.next < 0) { this.next = 1.6 + ((this.t * 5.7) % 1) * 4; this.want = [(((this.t * 13.1) % 1) - 0.5) * 1.1, (((this.t * 7.7) % 1) - 0.55) * 0.4]; } const [ly, lp] = this.gaze(act, b.yaw, 0, 1.4, 0.8), idle = act.look || A.lie > 0.5 ? 0.15 : 1; this.gz[0] = damp(this.gz[0], ly + this.want[0] * idle * (wet ? 0.5 : 1) + clamp(this.rate * 0.4, -0.4, 0.4), 2.6, dt); this.gz[1] = damp(this.gz[1], lp + this.want[1] * idle - this.gp * 0.7, 2.6, dt);
    const out = (1 - inn) * alive, y = this.gz[0] * out, down = Math.max(A.headDown, A.sleep * 0.7) * out, pt = this.gz[1] * out + (wet ? 0.18 : 0) - A.lie * 0.1, bob = Math.sin(c2 * 2 + 0.7) * 0.03 * mv, rise = this.rise;
    r.fk('neck1', pt * 0.3 + down * (0.35 + rise * 0.5) + inn * rise + bob, y * 0.3, 0); r.fk('neck2', pt * 0.2 + down * 0.25, y * 0.25, 0); r.fk('neck3', pt * 0.15 + down * 0.15 - bob, y * 0.2, 0); r.fk('head', pt * 0.35 - down * 0.35 - inn * (rise - 0.12) - bob, y * 0.3 + A.shake * Math.sin(this.t * 20) * 0.35, 0);
    if (inn > 0.001) { const y0 = r.restOf('neck1')[1]; for (const [n, z] of [['neck1', 0.28], ['neck2', 0.31], ['neck3', 0.345], ['head', 0.385]] as [string, number][]) { const q = r.point('hips', [0, y0 + this.tuck, z * C]); for (let c = 0; c < 3; c++) r.P[r.ix[n] * 3 + c] = lerp(r.P[r.ix[n] * 3 + c], q[c], inn); } }
    r.fk('jaw', A.jaw * 0.5 + (act.eat > 0.3 ? Math.max(0, Math.sin(this.t * 7)) * 0.3 : 0) + A.dead * 0.1); r.fk('mouth'); this.eyes(Math.max(A.sleep, A.dead * 0.6), dt); r.fk('tail1', 0, Math.sin(c2) * 0.15 * mv); r.fk('tail2', 0, Math.sin(c2 - 0.6) * 0.2 * mv + inn * 0.9); this.init = true;
  }
}
/** Columns: side, up, direction d, with up as near to u as it can be. */
const axes = (d: V3, u: V3): number[] => { const l = Math.hypot(...d) || 1, z: V3 = [d[0] / l, d[1] / l, d[2] / l]; let x: V3 = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; const m = Math.hypot(...x) || 1; x = [x[0] / m, x[1] / m, x[2] / m]; return [x[0], z[1] * x[2] - z[2] * x[1], z[0], x[1], z[2] * x[0] - z[0] * x[2], z[1], x[2], z[0] * x[1] - z[1] * x[0], z[2]]; };
