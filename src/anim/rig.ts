import type { Joint, V3 } from '../bodies/sdf';
import { angDiff, clamp, lerp, sat, smooth } from '../sim/rng';

/** Skeleton state: one 3x3 rotation and one position per joint, all in world space. */
export class Rig {
  readonly n: number; readonly R: Float64Array; readonly P: Float64Array; readonly rest: Float64Array; readonly ix: Record<string, number> = {};
  /** 12 floats per bone: rows of [R | t], relative to a chosen origin. */
  readonly out: Float32Array;
  constructor(readonly joints: Joint[], readonly scale = 1) {
    this.n = joints.length; this.R = new Float64Array(this.n * 9); this.P = new Float64Array(this.n * 3); this.rest = new Float64Array(this.n * 3); this.out = new Float32Array(this.n * 12);
    joints.forEach((j, i) => { this.ix[j.name] = i; for (let k = 0; k < 3; k++) this.rest[i * 3 + k] = j.pos[k] * scale; });
  }
  has(n: string) { return this.ix[n] !== undefined; }
  restOf(n: string): V3 { const i = this.ix[n] * 3; return [this.rest[i], this.rest[i + 1], this.rest[i + 2]]; }
  pos(n: string): V3 { const i = this.ix[n] * 3; return [this.P[i], this.P[i + 1], this.P[i + 2]]; }
  rot(n: string): Float64Array { const i = this.ix[n] * 9; return this.R.subarray(i, i + 9); }
  set(n: string, r: ArrayLike<number>, p: V3) { const i = this.ix[n]; for (let k = 0; k < 9; k++) this.R[i * 9 + k] = r[k]; this.P[i * 3] = p[0]; this.P[i * 3 + 1] = p[1]; this.P[i * 3 + 2] = p[2]; }
  /** Where a rest-pose point of a bone is now. */
  point(n: string, q: V3): V3 { const i = this.ix[n], r = this.R, a = i * 9, x = q[0] - this.rest[i * 3], y = q[1] - this.rest[i * 3 + 1], z = q[2] - this.rest[i * 3 + 2]; return [this.P[i * 3] + r[a] * x + r[a + 1] * y + r[a + 2] * z, this.P[i * 3 + 1] + r[a + 3] * x + r[a + 4] * y + r[a + 5] * z, this.P[i * 3 + 2] + r[a + 6] * x + r[a + 7] * y + r[a + 8] * z]; }
  /** Child follows its parent with an extra local turn (pitch about x, yaw about y, roll about z). Positive pitch = nose down. */
  fk(n: string, pitch = 0, yaw = 0, roll = 0, sc = 1) {
    const i = this.ix[n], p = this.joints[i].parent, P = this.joints[p].name, q = this.point(P, [this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2]]);
    const m = mul3(this.rot(P), euler(pitch, yaw, roll)); if (sc !== 1) for (let k = 0; k < 9; k++) m[k] *= sc; this.set(n, m, q);
  }
  /** Turns bone n so that its rest direction to child c points along d, keeping sideways axis near side. */
  aim(n: string, c: string, p: V3, d: V3, side: V3) {
    const a = this.restOf(n), b = this.restOf(c), rd: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    this.set(n, mulT(frame(d, side), frame(rd, [1, 0, 0])), p);
  }
  finish(ox: number, oy: number, oz: number) {
    const o = this.out, R = this.R, P = this.P, q = this.rest, s = this.scale;
    for (let i = 0; i < this.n; i++) { const a = i * 9, b = i * 12, x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2]; for (let k = 0; k < 3; k++) { const r0 = R[a + k * 3], r1 = R[a + k * 3 + 1], r2 = R[a + k * 3 + 2]; o[b + k * 4] = r0 * s; o[b + k * 4 + 1] = r1 * s; o[b + k * 4 + 2] = r2 * s; o[b + k * 4 + 3] = P[i * 3 + k] - (r0 * x + r1 * y + r2 * z) - (k === 0 ? ox : k === 1 ? oy : oz); } }
    return o;
  }
}
export const euler = (p: number, y: number, r: number): number[] => {
  const cp = Math.cos(p), sp = Math.sin(p), cy = Math.cos(y), sy = Math.sin(y), cr = Math.cos(r), sr = Math.sin(r);
  // Ry * Rx * Rz
  return [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp, cp * sr, cp * cr, -sp, -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp];
};
export const mul3 = (a: ArrayLike<number>, b: ArrayLike<number>): number[] => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; };
export const mulT = (a: number[], b: number[]): number[] => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j * 3] + a[i * 3 + 1] * b[j * 3 + 1] + a[i * 3 + 2] * b[j * 3 + 2]; return o; };
export const app = (m: ArrayLike<number>, q: V3): V3 => [m[0] * q[0] + m[1] * q[1] + m[2] * q[2], m[3] * q[0] + m[4] * q[1] + m[5] * q[2], m[6] * q[0] + m[7] * q[1] + m[8] * q[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
/** Orthonormal frame with columns (side, up, dir). */
export const frame = (d: V3, side: V3): number[] => {
  const l = len(d) || 1, z: V3 = [d[0] / l, d[1] / l, d[2] / l]; let k = side[0] * z[0] + side[1] * z[1] + side[2] * z[2], x: V3 = [side[0] - z[0] * k, side[1] - z[1] * k, side[2] - z[2] * k], m = len(x);
  if (m < 1e-4) { x = [z[1], -z[0], 0.001]; k = x[0] * z[0] + x[1] * z[1] + x[2] * z[2]; x = [x[0] - z[0] * k, x[1] - z[1] * k, x[2] - z[2] * k]; m = len(x); }
  x = [x[0] / m, x[1] / m, x[2] / m]; const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
};
/** Two-bone IK: middle joint for a -> ? -> c with lengths l1, l2, bending towards pole. */
export function ik2(a: V3, c: V3, l1: number, l2: number, pole: V3, keep?: { b: V3 | null }, dt = 0): { mid: V3; end: V3 } {
  let dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2]; const d0 = Math.hypot(dx, dy, dz) || 1e-6, d = clamp(d0, Math.abs(l1 - l2) * 1.03 + 1e-4, (l1 + l2) * 0.998); dx /= d0; dy /= d0; dz /= d0;
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), k = pole[0] * dx + pole[1] * dy + pole[2] * dz; let px = pole[0] - dx * k, py = pole[1] - dy * k, pz = pole[2] - dz * k; let pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
  // The bend direction turns smoothly and hardly at all while it is undefined (limb pointing at the pole).
  if (keep) { if (keep.b) { const w = (1 - Math.exp(-22 * dt)) * Math.min(1, pl * 2.5), q = keep.b, j = q[0] * dx + q[1] * dy + q[2] * dz; px = lerp(q[0] - dx * j, px, w); py = lerp(q[1] - dy * j, py, w); pz = lerp(q[2] - dz * j, pz, w); pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl; } keep.b = [px, py, pz]; }
  return { mid: [a[0] + dx * x + px * h, a[1] + dy * x + py * h, a[2] + dz * x + pz * h], end: [a[0] + dx * d, a[1] + dy * d, a[2] + dz * d] };
}

/** What the brain asks the body to do. Everything is 0..1 unless noted. */
export interface Act {
  /** World position to look at, or null. */ look: V3 | null;
  headDown: number; jaw: number; lie: number; sleep: number; sit: number; crouch: number; dead: number; rear: number; swim: number; shake: number; limp: number;
  /** Primates: reach hand to mouth; elephants: trunk. */ eat: number; reach: V3 | null; groom: number; chest: number; hood: number; fly: number; hang: number; call: number;
}
export const newAct = (): Act => ({ look: null, headDown: 0, jaw: 0, lie: 0, sleep: 0, sit: 0, crouch: 0, dead: 0, rear: 0, swim: 0, shake: 0, limp: 0, eat: 0, reach: null, groom: 0, chest: 0, hood: 0, fly: 0, hang: 0, call: 0 });
export interface Body3 { x: number; y: number; z: number; yaw: number; speed: number }
export type GroundFn = (x: number, z: number) => number;

export interface Leg { names: [string, string, string, string]; scap: string | null; front: boolean; s: number; off: V3; hip: V3; l1: number; l2: number; foot: V3; from: V3; plant: V3; swing: number; stance: boolean; step: number; tilt: number; ts: number; phase: number; bend: { b: V3 | null } }
export interface GaitCfg { /** How far the body tips up when it stands on the hind legs. */ up?: number; /** Standing: how far one front and one hind foot stand before the other, in leg lengths. */ stagger?: [number, number]; /** On land the head hangs lower than in the rest pose. */ nod?: number; /** Mouth wide open: turn of the jaw, and how far the head is thrown back with it. */ gape?: [number, number]; /** Swimming: how far down the feet paddle, in lengths of the upper leg. Long cannon bones need more, or the leg folds up and flips. */ paddle?: number; /** Walking cats carry the head lower than standing ones: extra bend of the neck. */ prowl?: number; /** Standing feet are not side by side: shift along the body of left hind, right hind, left fore, right fore, in leg lengths. */ stand?: [number, number, number, number]; walkOnly?: boolean; bounce?: number; stride?: number; sprawl?: number; spine?: number; kneeOut?: number; tail?: { up: number; sway: number; droop: number; stiff?: number }; plant?: number; knuckle?: boolean; hop?: number; hands?: boolean; /** Beats a root in front with both hands, not the chest. */ drum?: boolean; /** Hangs with straight arms and grips with the feet too. */ climb?: boolean; /** Share of a lowered head that neck1, neck2 and head turn: a short stiff neck bends at its root. */ dip?: [number, number, number]; /** How far the forequarters sink when the head goes to the ground. */ bow?: number; /** Low bodies: share of the hip height kept while lying, and while dead on the side. */ rest?: [number, number]; /** Always the trot, at any speed. */ trot?: boolean; /** Very small legs: shortest time of a stride in seconds and longest stride in metres. */ quick?: [number, number]; /** Side bend of the trunk in time with the steps, in radians. */ wave?: number; /** Bodies that rest with the chest propped up: how far the trunk levels out while walking or lying flat, in radians. A little rear = push-up. */ level?: number }

export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));

/** Walks any four-legged body: gaits from real stride data, planted feet, IK legs, head and tail. */
export class QuadAnim {
  legs: Leg[] = []; phase = 0; protected t: number; private yaw0 = 0; private yawRate = 0; private v = 0; private a: Act = newAct();
  private pitch = 0; private rollG = 0; private y = 0; private init = false; private g: [number, number, number] = [1, 0, 0]; private hipLag = 0; private gaze: [number, number] = [0, 0]; private blink = 1; private nextBlink = 2; private ears = 0; private nextEar = 1; readonly L: number; private tailA: number[] = []; private neckDown = 0;
  /** Largest distance a planted foot moved in the last frame, for tests. */ slide = 0;
  private readonly tails: string[]; readonly mouth: V3;
  constructor(readonly rig: Rig, readonly cfg: GaitCfg = {}, seed = 0) {
    this.t = seed * 10; this.L = rig.restOf('femR')[1];
    for (const [nm, front] of [['L', false], ['R', false], ['L', true], ['R', true]] as [string, boolean][]) {
      const names = (front ? ['hum', 'rad', 'car', 'toe'] : ['fem', 'tib', 'tar', 'pto']).map((n) => n + nm) as Leg['names'], q = names.map((n) => rig.restOf(n)), d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const base = rig.restOf(front ? 'chest' : 'hips');
      this.legs.push({ names, scap: front && rig.has('scap' + nm) ? 'scap' + nm : null, front, s: nm === 'R' ? 1 : -1, off: [q[3][0], 0, q[3][2]], hip: [q[0][0] - base[0], q[0][1] - base[1], q[0][2] - base[2]], l1: d(q[0], q[1]), l2: d(q[1], q[2]), foot: [0, 0, 0], from: [0, 0, 0], plant: [0, 0, 0], swing: 0, stance: true, step: 1, tilt: 0, ts: 0, phase: 0, bend: { b: null } });
    }
    this.tails = rig.joints.map((j) => j.name).filter((n) => /^tail/.test(n)); this.tailA = this.tails.map(() => 0);
    const h = rig.restOf('head'); this.mouth = rig.has('mouth') ? rig.restOf('mouth') : [0, h[1] - 0.1, h[2] + 0.2];
  }
  /** Advances the pose by dt seconds. b is the interpolated body state; b.y is only used when swimming, hanging or airborne. */
  update(b: Body3, act: Act, dt: number, ground: GroundFn, air = false) {
    const rig = this.rig, c = this.cfg, L = this.L, A = this.a; this.t += dt;
    if (!this.init) { this.yaw0 = b.yaw; this.v = b.speed; Object.assign(A, act); this.hipLag = 0; }
    for (const k of ['headDown', 'jaw', 'lie', 'sleep', 'sit', 'crouch', 'dead', 'rear', 'swim', 'shake', 'limp', 'eat', 'groom', 'chest', 'call', 'hang', 'hood', 'fly'] as const) A[k] = damp(A[k], act[k], k === 'jaw' || k === 'rear' || k === 'hang' ? 9 : k === 'dead' ? 3.2 : k === 'headDown' ? 3 : 2.6, dt);
    const dy = angDiff(this.yaw0, b.yaw); this.yaw0 = b.yaw; if (dt > 0) this.yawRate = damp(this.yawRate, clamp(dy / dt, -5, 5), 7, dt); this.v = damp(this.v, b.speed, 9, dt);
    const v = Math.max(0, this.v), sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), fwd: V3 = [sn, 0, cs], right: V3 = [cs, 0, -sn];
    const rest = Math.max(A.lie, A.dead), w2 = (o: V3): V3 => [b.x + right[0] * o[0] + fwd[0] * o[2], 0, b.z + right[2] * o[0] + fwd[2] * o[2]];
    // ---- gait from dimensionless speed (Alexander & Jayes 1983) ----
    const Fr = (v * v) / (9.81 * L), run = c.walkOnly ? 0 : c.trot ? 1 : smooth(0.35, 0.6, Fr), gal = c.walkOnly || c.trot ? 0 : smooth(2, 3.2, Fr), hop = c.hop ?? 0;
    const tgt: [number, number, number] = [1 - run, run * (1 - gal), gal]; for (let i = 0; i < 3; i++) this.g[i] = damp(this.g[i], tgt[i], 4, dt);
    const strideL = Math.min(c.quick?.[1] ?? 99, Math.max(0.35 * L, 2.35 * L * Math.pow(Math.max(Fr, 0.004), 0.34) * (c.stride ?? 1))), T = v > 0.02 ? clamp(strideL / v, c.quick?.[0] ?? 0.22, 3.2) : 3, duty = clamp(0.54 * Math.pow(Math.max(Fr, 0.02), -0.14), 0.3, 0.76), moving = v > 0.06 && rest < 0.3 && A.sit < 0.5 && !air;
    if (moving) this.phase = (this.phase + dt / T) % 1;
    const off = (l: Leg) => { const i = (l.front ? 2 : 0) + (l.s > 0 ? 1 : 0), W = [0, 0.5, 0.25, 0.75][i], Tr = [0, 0.5, 0.5, 1][i], Ga = [0, 0.11 + 0, 0.52, 0.64][i]; return W * this.g[0] + Tr * this.g[1] + lerp(Ga, [0, 0.03, 0.5, 0.53][i], hop) * this.g[2]; };
    // ---- ground under the body ----
    const gh = (p: V3) => ground(p[0], p[2]); let gy = 0, gf = 0, gb = 0, gl = 0, gr = 0;
    for (const l of this.legs) { const h = gh(w2(l.off)); gy += h / 4; if (l.front) gf += h / 2; else gb += h / 2; if (l.s > 0) gr += h / 2; else gl += h / 2; }
    const least = c.quick ? 0.02 : 0.1, zl = Math.max(least, this.legs[2].off[2] - this.legs[0].off[2]), wd = Math.max(least, this.legs[1].off[0] - this.legs[0].off[0]);
    const pT = clamp(-Math.atan2(gf - gb, zl), -0.75, 0.75) * (air ? 0 : 1), rT = clamp(Math.atan2(gr - gl, wd), -0.4, 0.4) * 0.45;
    const free = air || A.swim > 0.5 || A.hang > 0.3, yT = free ? b.y : gy;
    if (!this.init) { this.pitch = pT; this.rollG = rT; this.y = yT; }
    this.pitch = damp(this.pitch, pT, 8, dt); this.rollG = damp(this.rollG, rT, 6, dt); this.y = free ? b.y : damp(this.y, yT, 14, dt);
    // ---- body height and posture ----
    const hipsR = rig.restOf('hips'), chR = rig.restOf('chest'), th2 = this.phase * 6.28318, k2 = smooth(0, 0.4, v), bo = c.bounce ?? 1;
    const half = rig.restOf('scap' + 'R')[1] * 0.27, low = hipsR[1] * (c.rest?.[0] ?? 0.36);
    const push = c.level ? sat(A.rear * 2.6) : 0, drop = Math.max(A.lie * (hipsR[1] - low) * (1 - push * 0.7), A.crouch * hipsR[1] * 0.24, A.dead * (hipsR[1] - (c.rest ? hipsR[1] * c.rest[1] : half * 0.95)));
    const bob = (Math.sin(th2 * 2 + 0.6) * 0.012 * this.g[0] + Math.sin(th2 * 2 + 2.6) * 0.03 * this.g[1] + Math.sin(th2 + 1.2) * 0.05 * this.g[2]) * L * k2 * bo;
    const gp = Math.sin(th2 + 2.7) * 0.13 * this.g[2] * k2 * (c.spine ?? 1), sp = A.sit * 0.82 - A.rear * 0.95, br = Math.sin(this.t * (1.5 + v * 0.7)) * (c.quick ? 0.02 * L : 0.004) * (1 - A.dead);
    const pitch = this.pitch * (1 - A.dead) + gp + (c.level ?? 0) * Math.max(k2, rest) * (1 - push) + A.headDown * (c.bow ?? 0) * (1 - Math.max(rest, A.sit)) - A.sit * (c.hands ? 0.95 : 0.8) - A.rear * (c.up ?? (c.hands ? 0.9 : 0.55)) - A.hang * 1.3, roll = this.rollG + A.dead * 1.5 * (this.t % 2 > -1 ? 1 : 1) + Math.sin(th2) * 0.03 * this.g[0] * k2 * bo - this.yawRate * v * 0.012, yawS = clamp(this.yawRate * 0.22, -0.5, 0.5);
    this.hipLag = damp(this.hipLag, yawS, 8, dt);
    const hy = this.y + hipsR[1] - drop - A.sit * hipsR[1] * 0.62 + bob + br - A.rear * L * 0.12;
    const cR = Math.cos(b.yaw - this.hipLag), sR = Math.sin(b.yaw - this.hipLag), hz = hipsR[2];
    const Rb = euler(pitch, b.yaw - this.hipLag, -roll), waist = (Math.sin(th2) * 0.05 * this.g[0] + Math.cos(th2 - 0.4) * (c.wave ?? 0)) * k2;
    // Rotate about the middle of the body so slopes do not lift the hips.
    const mid: V3 = [0, 0, -hz], back = app(euler(pitch * (1 - A.sit) * (1 - A.rear), 0, 0), mid), hips: V3 = [b.x - sR * back[2], hy - back[1] * 1, b.z - cR * back[2]];
    rig.set('hips', mul3(Rb, euler(0, waist, 0)), hips);
    const flex = Math.sin(th2 + 0.9) * 0.24 * this.g[2] * k2 * (c.spine ?? 1);
    rig.fk('spine', -flex * 0.6 + sp * 0.12 - A.lie * 0.02, this.hipLag * 0.9 - waist * 0.8 + A.lie * 0.12 + A.groom * 0.35, 0); rig.fk('chest', flex + sp * 0.12, this.hipLag * 0.9 - waist * 0.9 + A.lie * 0.08 + A.groom * 0.35, 0);
    void chR;
    // ---- legs ----
    this.slide = 0; const sprawl = c.sprawl ?? 0; let stepping = 0; for (const l of this.legs) if (!l.stance) stepping++;
    for (const l of this.legs) {
      const S: V3 = rig.rot(l.front ? 'chest' : 'hips') as any, base = l.front ? 'chest' : 'hips', p = (this.phase + 1 - off(l) + 1) % 1; l.phase = p;
      const loose = Math.max(rest, A.sit, free ? 1 : 0, A.rear);
      const neutral: V3 = l.front ? [l.off[0], 0, l.off[2] + A.lie * L * 0.3 + A.sit * -L * 0.1] : [l.off[0] * (1 + A.lie * 0.75 + A.sit * 0.5), 0, l.off[2] + A.lie * L * 0.42 + A.sit * L * 0.32]; if (c.stagger) neutral[2] += l.s * c.stagger[l.front ? 0 : 1] * L * (1 - k2) * (1 - loose);
      if (c.stand && !moving && loose < 0.35 && !free) neutral[2] += c.stand[(l.front ? 2 : 0) + (l.s > 0 ? 1 : 0)] * L;
      const n = w2(neutral); n[1] = gh(n); const D = v * duty * T;
      if (!this.init) { l.foot = [...n]; l.plant = [...n]; l.from = [...n]; l.stance = true; }
      let lift = 0; const before = l.foot;
      if (loose > 0.35 || free || (l.front && A.chest > 0.3)) {
        // Feet belong to the body while lying, sitting, swimming or in the air.
        let q: V3 = n;
        if (free || A.dead > 0.35 || (A.rear > 0.35 && l.front)) {
          const pad = (this.t * (1.1 + v * 0.8) + off(l)) % 1, sw = Math.sin(pad * 6.28318), h0 = rig.point(base, rig.restOf(l.names[0])), reach = (l.l1 + l.l2) * (A.dead > 0.3 ? 0.94 : c.paddle ?? 0.8), mo = free ? 1 : 0;
          const d = app(S, [l.s * (0.1 + sprawl * 0.8), -1, A.dead > 0.3 ? (l.front ? 0.24 : -0.16) + (l.s > 0 ? 0.13 : -0.1) : sw * 0.55 * mo + (A.rear > 0.35 ? 0.42 : air ? (l.front ? 0.5 : -0.45) : 0.1)]), k = 1 / len(d); q = [h0[0] + d[0] * k * reach, h0[1] + d[1] * k * reach + (free ? Math.max(0, Math.cos(pad * 6.28318)) * L * 0.12 : 0), h0[2] + d[2] * k * reach]; if (!free) q[1] = Math.max(q[1], gh(q) + 0.015 * L);
        }
        q = this.limb(l, q, A, act);
        const kk = 1 - Math.exp(-(air ? 14 : 6) * dt); l.foot = [lerp(before[0], q[0], kk), lerp(before[1], q[1], kk), lerp(before[2], q[2], kk)]; if (!free && A.dead < 0.3) l.foot[1] = Math.max(l.foot[1], gh(l.foot)); l.plant = [...l.foot]; l.from = [...l.foot]; l.stance = true; l.step = 1; l.tilt = damp(l.tilt, free ? 0.5 : 0, 6, dt);
      } else if (moving && l.step >= 1) {
        const far = Math.hypot(l.plant[0] - n[0], l.plant[2] - n[2]) > Math.max(0.62 * D, 0.2 * L) + 0.32 * L, st = p < duty;
        if (st && far && l.stance) { l.step = 0; l.stance = false; l.from = [...l.foot]; } // too far behind: take a quick extra step
        else if (st) {
          if (!l.stance) { l.stance = true; l.plant = [l.foot[0], 0, l.foot[2]]; l.plant[1] = gh(l.plant); }
          l.foot = [...l.plant]; const e = p / duty; l.tilt = (l.front ? 0.35 : 0.55) * smooth(0.62, 1, e) * (0.6 + 0.4 * this.g[2]) - 0.12 * smooth(0.25, 0, e);
        } else {
          if (l.stance) { l.stance = false; l.from = [...l.foot]; l.swing = p < duty ? duty : p; }
          const s0 = l.swing >= 1 ? 0 : l.swing, s = p < duty ? 1 : sat((p - s0) / Math.max(0.05, 1 - s0)), left = p < duty ? 0.02 : (1 - p) * T, yawL = b.yaw + this.yawRate * left * 0.7, sl = Math.sin(yawL), cl = Math.cos(yawL);
          const hx = b.x + fwd[0] * v * left, hz2 = b.z + fwd[2] * v * left, N = neutral, gx = hx + cl * N[0] * (1 - 0.25 * this.g[2]) + sl * (N[2] + D * 0.5), gz = hz2 - sl * N[0] * (1 - 0.25 * this.g[2]) + cl * (N[2] + D * 0.5), e = s * s * (3 - 2 * s);
          const x = lerp(l.from[0], gx, e), z = lerp(l.from[2], gz, e); lift = Math.sin(Math.PI * Math.pow(s, 0.8)) * L * (0.09 + 0.1 * run + 0.06 * gal) * (sprawl ? 0.7 : 1);
          l.foot = [x, Math.max(lerp(l.from[1], ground(gx, gz), e), ground(x, z)) + lift, z]; l.tilt = lerp(0.55, -0.1, e) + Math.sin(Math.PI * s) * (l.front ? 0.9 : 0.35) * (0.5 + 0.5 * run);
          if (p < duty) { l.stance = true; l.plant = [l.foot[0], ground(l.foot[0], l.foot[2]), l.foot[2]]; }
        }
      } else {
        // Standing: shift one foot at a time when it is far from where it should be.
        const dx = n[0] - l.plant[0], dz = n[2] - l.plant[2];
        if (l.step >= 1) { l.foot[1] = l.foot[1]; if (!l.stance || (Math.hypot(dx, dz) > 0.17 * L && stepping < 1)) { l.step = 0; l.stance = false; l.from = [...l.foot]; stepping++; } else { l.foot = [...l.plant]; l.tilt = damp(l.tilt, 0, 10, dt); } }
        if (l.step < 1) { l.step = Math.min(1, l.step + dt / (0.3 + 0.12 * L)); const e = l.step * l.step * (3 - 2 * l.step), x = lerp(l.from[0], n[0], e), z = lerp(l.from[2], n[2], e); l.foot = [x, Math.max(lerp(l.from[1], n[1], e), ground(x, z)) + Math.sin(Math.PI * l.step) * 0.09 * L, z]; l.tilt = Math.sin(Math.PI * l.step) * 0.5; if (l.step >= 1) { l.stance = true; l.plant = [x, ground(x, z), z]; l.foot = [...l.plant]; } }
      }
      if (l.stance && this.init && loose < 0.35 && !free) { const q = Math.hypot(l.foot[0] - before[0], l.foot[2] - before[2]); if (before === l.plant || q < 1e9) this.slide = Math.max(this.slide, l.step >= 1 && Math.hypot(before[0] - l.plant[0], before[2] - l.plant[2]) < 1e-6 ? q : 0); }
      this.solveLeg(l, base, right, fwd, A, sprawl, dt);
    }
    // ---- neck and head ----
    let gyw = 0, gpt = 0; const lk = act.look;
    if (lk && A.dead < 0.3) { const h = rig.point('chest', rig.restOf('head')), dx = lk[0] - h[0], dz = lk[2] - h[2], dl = Math.hypot(dx, dz) || 1; gyw = clamp(angDiff(b.yaw, Math.atan2(dx, dz)), -1.45, 1.45); gpt = clamp(-Math.atan2(lk[1] - h[1], dl), -0.8, 0.8); }
    this.gaze[0] = damp(this.gaze[0], gyw * (1 - A.headDown * 0.8) + A.groom * 1.9, 4.5, dt); this.gaze[1] = damp(this.gaze[1], gpt * (1 - A.headDown) - pitch * (1 - A.headDown) * 0.75, 4.5, dt);
    const gq = this.gaze, swg = Math.sin(th2 * (this.g[2] > 0.5 ? 1 : 2) + 0.5) * 0.035 * k2, shk = A.shake * Math.sin(this.t * 34) * 0.4;
    const dip = c.dip ?? [0.5, 0.4, 0.24], neck = (d: number) => { const nd = d + (c.nod ?? 0) * (1 - A.swim) * (1 - A.lie) * (1 - down) * (1 - A.jaw) + (c.prowl ?? 0) * k2 * (1 - down) + A.lie * 0.1 + A.crouch * 0.28 - A.rear * 0.25; rig.fk('neck1', nd * dip[0] + gq[1] * 0.25 + swg + A.dead * 0.1, gq[0] * 0.28, 0); rig.fk('neck2', nd * dip[1] + gq[1] * 0.3 - swg, gq[0] * 0.3, shk * 0.4); rig.fk('head', -nd * (dip[2] + 0.2 * A.crouch) + gq[1] * 0.45 - swg * 0.5 - A.call * (rig.has('trunk1') ? 0.2 : 0.45) - A.jaw * (c.gape?.[1] ?? 0) + A.groom * 0.6, gq[0] * 0.42, shk + A.groom * 0.4); };
    // Lower the mouth to the ground by bisection when grazing, drinking or sleeping.
    const down = Math.max(A.headDown, A.sleep * A.lie);
    if (rig.has('trunk1')) neck(down * 0.45); /* the trunk goes to the ground, not the mouth */ else if (down > 0.02) { let lo = 0, hi = c.dip ? 1.55 : 2.6; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; neck(m); const q = rig.point('head', this.mouth); if (q[1] > ground(q[0], q[2]) + 0.02 * L) lo = m; else hi = m; } this.neckDown = damp(this.neckDown, (lo + hi) / 2, 9, dt); neck(this.neckDown * down); } else { this.neckDown = 0; neck(0); }
    const chew = act.eat > 0.3 && !rig.has('trunk1') ? Math.max(0, Math.sin(this.t * 9)) * 0.14 : 0;
    if (rig.has('jaw')) rig.fk('jaw', A.jaw * (c.gape?.[0] ?? 0.75) + chew + A.dead * 0.12 + A.call * 0.3);
    // The tapir's nose feels about, more while it eats or sniffs at the ground.
    if (rig.has('nose1')) { const w = Math.sin(this.t * 1.7) * Math.sin(this.t * 0.61), e = 0.5 + A.eat + 0.6 * A.headDown; rig.fk('nose1', w * 0.14 * e - A.eat * 0.12, Math.sin(this.t * 1.1) * 0.09 * e); rig.fk('nose2', w * 0.24 * e - A.eat * 0.2, Math.sin(this.t * 1.1 - 0.7) * 0.14 * e); }
    // ---- eyes, lids, ears, tail ----
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.nextBlink = 1.5 + ((this.t * 7.31) % 1) * 5; this.blink = 0; } this.blink = Math.min(1, this.blink + dt * 5.5); this.nextEar -= dt; if (this.nextEar < 0) { this.nextEar = 0.7 + ((this.t * 3.17) % 1) * 4; this.ears = ((this.t * 11.3) % 1) - 0.5; }
    const shut = Math.max(1 - Math.abs(this.blink * 2 - 1), A.sleep, A.dead * 0.55), er = Math.sin(clamp(this.nextEar * 5, 0, 3.14)) * this.ears;
    for (const s of ['R', 'L']) { if (rig.has('eye' + s)) { rig.fk('eye' + s, clamp(gpt - gq[1], -0.3, 0.3), clamp(gyw - gq[0], -0.4, 0.4)); rig.fk('lid' + s, 0, 0); this.lid(s, shut * 1.05); } if (rig.has('ear' + s)) rig.fk('ear' + s, -A.rear * 0.5 - A.crouch * 0.25, (s === 'R' ? 1 : -1) * er * 0.8 - (s === 'R' ? 1 : -1) * A.rear * 0.4, 0); }
    const tc = c.tail ?? { up: 0, sway: 0.12, droop: 0 }, nT = this.tails.length;
    this.tails.forEach((n, i) => { const f = i / nT, want = Math.sin(this.t * (0.9 + v * 0.35) - i * 0.55) * tc.sway * (0.5 + f) * (1 - rest * 0.8) - this.yawRate * 0.1 * (1 - f); this.tailA[i] = damp(this.tailA[i], want, 9 - 5 * f, dt); rig.fk(n, (i === 0 ? tc.droop - pitch * 0.6 : 0) + (tc.up * (f - 0.35) - run * 0.1 * (i < 3 ? 1 : 0)) * (1 - rest) * -1 + A.lie * (i === 0 ? 0.3 : -0.06), this.tailA[i]); });
    this.extra(A, act, b, dt, ground);
    this.init = true;
  }
  /** Lets species with hands move a free limb somewhere else. */
  protected limb(_l: Leg, q: V3, _A: Act, _act: Act): V3 { return q; }
  protected extra(_A: Act, _act: Act, _b: Body3, _dt: number, _g: GroundFn) {}
  private lid(s: string, k: number) { const e = this.rig; const n = 'lid' + s, x = this.rig.joints[e.ix[n]] as any, ax: V3 = x.axis ?? [1, 0, 0]; const c = Math.cos(k), q = Math.sin(k), t = 1 - c, m = [t * ax[0] * ax[0] + c, t * ax[0] * ax[1] - q * ax[2], t * ax[0] * ax[2] + q * ax[1], t * ax[0] * ax[1] + q * ax[2], t * ax[1] * ax[1] + c, t * ax[1] * ax[2] - q * ax[0], t * ax[0] * ax[2] - q * ax[1], t * ax[1] * ax[2] + q * ax[0], t * ax[2] * ax[2] + c]; const i = e.ix[n]; const r = mul3(e.R.subarray(i * 9, i * 9 + 9), m); for (let j = 0; j < 9; j++) e.R[i * 9 + j] = r[j]; }

  private solveLeg(l: Leg, base: string, right: V3, fwd: V3, A: Act, sprawl: number, dt: number) {
    const rig = this.rig, [a, bn, c, d] = l.names, S = rig.rot(base), tilt = (l.ts = damp(l.ts, l.tilt, 32, dt)), sideB: V3 = app(S, [1, 0, 0]), dn: V3 = app(S, [0, -1, 0]), fB: V3 = app(S, [0, 0, 1]);
    // The foot segment keeps its rest angle plus a roll-off tilt.
    const q3 = rig.restOf(d), q2 = rig.restOf(c), o: V3 = [q2[0] - q3[0], q2[1] - q3[1], q2[2] - q3[2]], body = Math.max(A.dead, A.swim);
    const ct = Math.cos(tilt), st = Math.sin(tilt), oy = o[1] * ct - o[2] * st * -1 * -1, oz = o[2] * ct + o[1] * st; // lean forward over the toes
    const R = (k: V3): V3 => { const w: V3 = [right[0] * k[0] + fwd[0] * k[2], k[1], right[2] * k[0] + fwd[2] * k[2]], e = app(S, k); return [lerp(w[0], e[0], body), lerp(w[1], e[1], body), lerp(w[2], e[2], body)]; };
    const lieK = A.lie * (1 - A.dead), oo = R([o[0], lerp(oy, o[1] * 0.35, lieK), lerp(oz, l.front ? -Math.hypot(o[1], o[2]) * 0.9 : -Math.hypot(o[1], o[2]) * 0.93, lieK)]);
    const wr: V3 = [l.foot[0] + oo[0], l.foot[1] + q3[1] + oo[1], l.foot[2] + oo[2]];
    const slideF = l.scap ? clamp((l.foot[0] - rig.P[rig.ix[base] * 3]) * fB[0] + (l.foot[2] - rig.P[rig.ix[base] * 3 + 2]) * fB[2] - l.hip[2], -this.L, this.L) : 0;
    if (l.scap) rig.fk(l.scap, clamp(-slideF / this.L, -0.7, 0.7) * 0.34, 0, 0);
    const h = rig.point(l.scap ?? base, rig.restOf(a)), out = sprawl * 1.4 + (this.cfg.kneeOut ?? 0) + A.lie * 0.45 + A.sit * (l.front ? 0 : 0.7);
    const pole: V3 = l.front ? [-fB[0] - dn[0] * sprawl + sideB[0] * l.s * out, -fB[1] - dn[1] * (sprawl + 0.12) + sideB[1] * l.s * out, -fB[2] - dn[2] * sprawl + sideB[2] * l.s * out] : [fB[0] - dn[0] * sprawl + sideB[0] * l.s * out, fB[1] - dn[1] * (sprawl + 0.12) + sideB[1] * l.s * out, fB[2] - dn[2] * sprawl + sideB[2] * l.s * out];
    if (l.front && this.cfg.hands) { const u = Math.max(A.sit, A.rear) * (1 - A.hang); pole[0] = lerp(pole[0], right[0] * l.s * 0.75 + fwd[0] * 0.15, u); pole[1] = lerp(pole[1], -1, u); pole[2] = lerp(pole[2], right[2] * l.s * 0.75 + fwd[2] * 0.15, u); }
    const k = ik2(h, wr, l.l1, l.l2, pole, l.bend, dt), s3: V3 = [sideB[0], sideB[1], sideB[2]];
    rig.aim(a, bn, h, [k.mid[0] - h[0], k.mid[1] - h[1], k.mid[2] - h[2]], s3); rig.aim(bn, c, k.mid, [k.end[0] - k.mid[0], k.end[1] - k.mid[1], k.end[2] - k.mid[2]], s3);
    const ft: V3 = [l.foot[0], l.foot[1] + q3[1], l.foot[2]], dd: V3 = [ft[0] - k.end[0], ft[1] - k.end[1], ft[2] - k.end[2]]; rig.aim(c, d, k.end, dd, s3);
    // Toes stay flat on the ground, or hang while the foot is up.
    const m = Math.hypot(o[0], o[1], o[2]), dl = len(dd) || 1, tp: V3 = [k.end[0] + (dd[0] / dl) * m, k.end[1] + (dd[1] / dl) * m, k.end[2] + (dd[2] / dl) * m], tl = l.stance ? 0 : clamp(tilt, -0.3, 0.9) * 0.6, flat = euler(tl, Math.atan2(fwd[0], fwd[2]), 0);
    rig.set(d, body > 0.4 ? mul3(S, euler(0.5, 0, 0)) : flat, tp);
  }
}
