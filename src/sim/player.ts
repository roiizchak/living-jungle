import { angDiff, clamp, lerp, sat } from './rng';
import { KINDS, trunkAxis, type Solid, type Spot } from './flora';
import type { World } from './world';

export interface Input { f: number; r: number; run: boolean; jump: boolean; crouch: boolean; use: boolean; hold: boolean; yaw: number; pitch: number }
export const noInput = (): Input => ({ f: 0, r: 0, run: false, jump: false, crouch: false, use: false, hold: false, yaw: 0, pitch: 0 });
export type Mode = 'walk' | 'swim' | 'climb' | 'perch' | 'swing';
/** Finds solid things and usable spots near a point. */
export interface Near { solids(x: number, z: number, r: number, f: (s: Solid) => void): void; spots(x: number, z: number, r: number, f: (s: Spot) => void): void }

const R = 0.32, EYE = 1.68, LOW = 0.92, STEP = 0.5;
/** First-person body: walking, jumping, swimming, climbing and vine swinging. y is the height of the feet. */
export class Player {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0; yaw = 0; pitch = 0; mode: Mode = 'walk'; grounded = true; eye = EYE; crouched = false;
  /** Distance walked, for steps and camera bob. */ stride = 0; speed = 0; airTime = 0; landed = 0; submerged = false; waterDepth = 0;
  tree: Solid | null = null; private ang = 0; climbH = 0; vine: Spot | null = null; private rope = 1; private safe = { x: 0, y: 0, z: 0 }; private safeT = 0; private stuck = 0; jumped = false; private useHeld = false;
  /** Hand height above the feet while hanging. */ static readonly HANG = 2.05;
  constructor(private w: World, private near: Near) {}
  place(x: number, z: number, yaw = this.yaw) { this.x = x; this.z = z; this.y = this.w.groundHeight(x, z); const wl = this.w.waterHeight(x, z); if (wl > this.y + 1.3) this.y = wl - 1.4; else this.y = this.w.stand(x, z); this.vx = this.vy = this.vz = 0; this.yaw = yaw; this.mode = 'walk'; this.tree = this.vine = null; this.push(); this.y = Math.max(this.y, this.ground(this.x, this.z)); this.safe = { x: this.x, y: this.y, z: this.z }; }
  /** Drawn ground or rock under the body. Inside rock (a step that is too high) the feet stay where they are. */
  private ground(x: number, z: number, feet = this.y) { const g = this.w.floorAt(x, z, feet + STEP); return g === g ? g : feet; }
  /** Slope of what is under the feet, over half a metre. */
  private slope(x: number, z: number): [number, number, number] { if (this.w.solid(x, this.y - 0.4, z) >= 1) return this.w.groundNormal(x, z); const e = 0.28, g = (u: number, v: number) => { const h = this.w.floorAt(u, v, this.y + 1); return h === h ? h : this.y + 1; }, a = (g(x - e, z) - g(x + e, z)) / (2 * e), b = (g(x, z - e) - g(x, z + e)) / (2 * e), l = 1 / Math.hypot(a, 1, b); return [a * l, l, b * l]; }
  /** Keep the body out of rock walls and roofs: three points between knee and head. */
  private pushRock() {
    let hit = false; const w = this.w; for (let it = 0; it < 2; it++) for (const h of [STEP + 0.12, (STEP + this.eye) * 0.55, this.eye]) {
      const y = this.y + h, f = w.solid(this.x, y, this.z); if (f >= R) continue; const e = 0.2; let gx = w.solid(this.x + e, y, this.z) - w.solid(this.x - e, y, this.z), gz = w.solid(this.x, y, this.z + e) - w.solid(this.x, y, this.z - e); const l = Math.hypot(gx, gz); if (l < 0.02) continue; gx /= l; gz /= l;
      const m = Math.min(0.2, R - f); this.x += gx * m; this.z += gz * m; const vn = this.vx * gx + this.vz * gz; if (vn < 0) { this.vx -= gx * vn; this.vz -= gz * vn; } hit = true;
    }
    return hit;
  }
  /** Height of something solid to stand on, if the feet can reach it. */
  private floor(x: number, z: number, feet: number) { let h = this.ground(x, z, feet); this.near.solids(x, z, 1.5, (s) => { const t = dome(s, x, z); if (t > h && t <= feet + 0.5) h = t; }); return h; }
  private push() {
    let hit = this.pushRock();
    for (let it = 0; it < 2; it++) this.near.solids(this.x, this.z, R + 0.6, (s) => {
      if (s === this.tree) return; const k = KINDS[s.kind].form, soft = k === 'rock' || k === 'log'; if (this.y > s.top - 0.05) return; if (soft && dome(s, this.x, this.z) <= this.y + 0.5) return;
      let cx = s.x, cz = s.z; if (s.len) { const c = Math.cos(s.yaw), n = -Math.sin(s.yaw), t = clamp((this.x - s.x) * c + (this.z - s.z) * n, -s.len / 2, s.len / 2); cx += c * t; cz += n * t; }
      const dx = this.x - cx, dz = this.z - cz, d = Math.hypot(dx, dz) || 1e-3, m = s.r + R; if (d >= m) return; hit = true;
      this.x = cx + (dx / d) * m; this.z = cz + (dz / d) * m; const vn = (this.vx * dx + this.vz * dz) / d; if (vn < 0) { this.vx -= (dx / d) * vn; this.vz -= (dz / d) * vn; }
    });
    return hit;
  }
  /** What E would do here: a climbable trunk or a vine in reach and in view. */
  target(): { kind: 'climb'; s: Solid } | { kind: 'vine'; s: Spot } | null {
    if (this.mode !== 'walk' && this.mode !== 'swim') return null; let best: any = null, bd = 9;
    const see = (x: number, z: number, d: number) => d < 0.9 || Math.abs(angDiff(Math.atan2(-Math.sin(this.yaw), -Math.cos(this.yaw)), Math.atan2(x - this.x, z - this.z))) < 0.9;
    this.near.spots(this.x, this.z, 4, (p) => { const d = Math.hypot(p.x - this.x, p.z - this.z); if (p.type === 'vine' && d < 1.9 && d < bd && see(p.x, p.z, d)) { bd = d; best = { kind: 'vine', s: p }; } });
    this.near.spots(this.x, this.z, 5, (p) => { if (p.type !== 'climb') return; this.near.solids(p.x, p.z, 0.5, (s) => { if (s.id !== p.id) return; const d = Math.hypot(p.x - this.x, p.z - this.z) - s.r; if (d < 1.1 && d < bd && see(p.x, p.z, d)) { bd = d; best = { kind: 'climb', s }; } }); });
    return best;
  }
  private axis(s: Solid, h: number): [number, number] { const q = trunkAxis(s.kind, s.v).at(sat(h / (s.h * 0.9))), c = Math.cos(s.yaw), n = Math.sin(s.yaw); return [s.x + (q[0] * c + q[2] * n) * s.scale, s.z + (q[2] * c - q[0] * n) * s.scale]; }
  get lookH() { return this.tree ? this.tree.h * 0.985 : 0; }

  tick(i: Input, dt: number) {
    this.yaw = i.yaw; this.pitch = i.pitch; this.jumped = false; this.landed = 0; const use = i.use && !this.useHeld; this.useHeld = i.use;
    if (use) { const t = this.target(); if (t?.kind === 'climb') { this.mode = 'climb'; this.tree = t.s; this.climbH = 0.3; this.ang = Math.atan2(this.x - t.s.x, this.z - t.s.z); this.vx = this.vy = this.vz = 0; } else if (t?.kind === 'vine') this.grab(t.s); else if (this.mode === 'swing') this.release(); else if (this.mode === 'climb' || this.mode === 'perch') this.letGo(); }
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), l = Math.hypot(i.f, i.r) || 1, wx = (-sn * i.f + cs * i.r) / Math.max(1, l), wz = (-cs * i.f - sn * i.r) / Math.max(1, l);
    if (this.mode === 'climb') this.climb(i, dt); else if (this.mode === 'perch') this.perch(i, wx, wz, dt); else if (this.mode === 'swing') this.swing(i, wx, wz, dt); else this.move(i, wx, wz, dt);
    this.rescue(dt);
  }
  private move(i: Input, wx: number, wz: number, dt: number) {
    const wl = this.w.waterHeight(this.x, this.z), g0 = this.ground(this.x, this.z), depth = wl > g0 ? wl - g0 : 0, dip = wl - this.y; this.waterDepth = Math.max(0, Math.min(depth, dip));
    const swim = wl > -1e6 && depth > 1.2 && dip > (this.mode === 'swim' ? 0.95 : 1.15); if (swim !== (this.mode === 'swim')) this.mode = swim ? 'swim' : 'walk';
    if (swim) {
      const cp = Math.cos(this.pitch), up = i.f * Math.sin(this.pitch), sp = i.run ? 2.5 : 1.6, g = this.w.sample(this.x, this.z), k = 1 - Math.exp(-3.2 * dt), surf = wl - 1.42;
      let ty = up * sp * (this.y < surf - 0.1 || up < 0 ? 1 : 0) + (i.jump ? 1.5 : 0) - (i.crouch ? 1.4 : 0); if (!i.jump && !i.crouch && Math.abs(up) < 0.25) ty += clamp((surf - this.y) * 1.8, -0.3, 0.7);
      this.vx = lerp(this.vx, wx * sp * (Math.abs(i.f) > 0 ? cp : 1) + g.fx * 0.7, k); this.vz = lerp(this.vz, wz * sp * (Math.abs(i.f) > 0 ? cp : 1) + g.fz * 0.7, k); this.vy = lerp(this.vy, ty, k);
      this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; this.push(); const fl = this.ground(this.x, this.z) + 0.25; if (this.y < fl) { this.y = fl; this.vy = Math.max(0, this.vy); }
      if (this.y > surf + 0.25) { this.y = surf + 0.25; this.vy = Math.min(this.vy, 0); }
      this.grounded = false; this.airTime = 0; this.crouched = false; this.speed = Math.hypot(this.vx, this.vz); this.stride += Math.hypot(this.vx, this.vy, this.vz) * dt; this.eye += (1.52 - this.eye) * (1 - Math.exp(-6 * dt)); this.submerged = this.y + this.eye < wl - 0.02; return;
    }
    this.submerged = false; this.crouched = i.crouch; const wade = 1 - 0.55 * sat(this.waterDepth / 1.1), run = i.run && !i.crouch && i.f > 0, sp = (i.crouch ? 1.15 : run ? 6.6 : 2.6) * wade * (i.f < 0 ? 0.75 : 1);
    const n = this.slope(this.x, this.z), moving = wx || wz, steep = n[1] < 0.62 && this.grounded && this.y - g0 < 0.1, k = 1 - Math.exp(-(this.grounded ? (moving ? 9 : 12) : 1.6) * dt), hill = 1 - clamp(-(n[0] * wx + n[2] * wz), -0.1, 0.5) * 0.7;
    this.vx = lerp(this.vx, wx * sp * hill, k); this.vz = lerp(this.vz, wz * sp * hill, k);
    if (steep) { const s = (0.62 - n[1]) * 40; this.vx += n[0] * s * dt * 3; this.vz += n[2] * s * dt * 3; }
    if (i.jump && this.grounded && this.airTime < 0.08) { this.vy = 4.7 * (0.75 + 0.25 * wade); this.grounded = false; this.jumped = true; this.airTime = 0.1; }
    // Climbing a wall by walking is not possible: block moves that rise too sharply.
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt, far = this.w.floorAt(nx, nz, this.y + 1.2), rise = (far === far ? far : this.y + 1.2) - this.y, dist = Math.hypot(nx - this.x, nz - this.z), ahead = rise > 0.15 && rise < STEP && dist > 1e-4 && this.w.solid(nx, this.y - 0.1, nz) < 0.3 ? this.w.floorAt(nx + (this.vx * dt * 0.3) / dist, nz + (this.vz * dt * 0.3) / dist, this.y + 1.2) - this.y : NaN;
    // A low ledge of rock with a flat top is a step, not a wall.
    if (rise > 0.15 + dist * 2.2 && rise > dist * 2.2 && !(ahead < STEP + 0.12)) { const m = this.slope(nx, nz), hl = Math.hypot(m[0], m[2]) || 1, into = (this.vx * m[0] + this.vz * m[2]) / hl; if (into < 0) { this.vx -= (m[0] / hl) * into * 1.02; this.vz -= (m[2] / hl) * into * 1.02; } }
    this.x += this.vx * dt; this.z += this.vz * dt; this.push(); this.vy = Math.max(-32, this.vy - 9.81 * dt); if (this.vy > 0 && this.w.solid(this.x, this.y + this.eye + 0.14, this.z) < 0.06) this.vy = 0; const was = this.y; this.y += this.vy * dt;
    const fl = this.floor(this.x, this.z, Math.max(was, this.y) + (this.grounded ? 0.05 : 0));
    if (this.y <= fl + 0.001 || (this.grounded && this.vy <= 0 && this.y - fl < 0.32)) { if (!this.grounded && this.airTime > 0.15) this.landed = Math.min(1, Math.abs(this.vy) / 9); if (this.y < fl) this.y = this.grounded || fl - this.y > 0.6 ? fl : fl; else this.y = lerp(this.y, fl, 1 - Math.exp(-22 * dt)); this.vy = 0; this.grounded = true; this.airTime = 0; } else { this.grounded = false; this.airTime += dt; }
    this.speed = Math.hypot(this.vx, this.vz); if (this.grounded) this.stride += this.speed * dt; this.eye += ((i.crouch || (this.eye < EYE - 0.1 && this.w.solid(this.x, this.y + this.eye + 0.25, this.z) < 0.12) ? LOW : EYE) - this.eye) * (1 - Math.exp(-9 * dt));
  }
  private climb(i: Input, dt: number) {
    const s = this.tree!, up = i.f * (i.run ? 2.6 : 1.5); this.climbH += up * dt; this.ang += i.r * 0.9 * dt / Math.max(0.5, s.r); this.speed = Math.abs(up); this.stride += this.speed * dt; const top = s.h * 0.9;
    const [ax, az] = this.axis(s, this.climbH), taper = lerp(s.r / 1.1, s.r * 0.3, sat(this.climbH / top)) + 0.42; this.x = ax + Math.sin(this.ang) * taper; this.z = az + Math.cos(this.ang) * taper; this.y = s.y + this.climbH; this.grounded = false; this.eye += (1.55 - this.eye) * (1 - Math.exp(-6 * dt));
    if (i.jump) { this.vx = Math.sin(this.ang) * 2.4; this.vz = Math.cos(this.ang) * 2.4; this.vy = 1.5; this.letGo(false); return; }
    if (this.climbH <= 0.05 && i.f < 0) { this.letGo(); return; } this.climbH = Math.max(0, this.climbH);
    if (this.climbH >= top) { this.mode = 'perch'; this.climbH = this.lookH; const c = this.axis(s, top); this.x = c[0]; this.z = c[1]; this.y = s.y + this.lookH; }
  }
  /** Standing on the lookout in the crown: a small platform. */
  private perch(i: Input, wx: number, wz: number, dt: number) {
    const s = this.tree!, c = this.axis(s, s.h), k = 1 - Math.exp(-9 * dt); this.vx = lerp(this.vx, wx * 1.5, k); this.vz = lerp(this.vz, wz * 1.5, k); this.x += this.vx * dt; this.z += this.vz * dt; const dx = this.x - c[0], dz = this.z - c[1], d = Math.hypot(dx, dz); if (d > 1.05) { this.x = c[0] + (dx / d) * 1.05; this.z = c[1] + (dz / d) * 1.05; }
    this.y = s.y + this.lookH; this.speed = Math.hypot(this.vx, this.vz); this.grounded = true; this.eye += ((i.crouch ? LOW : EYE) - this.eye) * (1 - Math.exp(-9 * dt));
    if (i.crouch && i.f < 0) { this.mode = 'climb'; this.climbH = s.h * 0.9 - 0.4; this.ang = Math.atan2(dx, dz); }
    if (i.jump) { this.vy = 3.2; this.vx = wx * 3; this.vz = wz * 3; this.letGo(false); }
  }
  private letGo(stop = true) { this.mode = 'walk'; this.tree = null; this.grounded = false; this.airTime = 0.2; if (stop) this.vx = this.vz = this.vy = 0; }
  /** Anchor of the held vine. */
  private get top(): [number, number, number] { const v = this.vine!; return [v.x, v.y + v.h, v.z]; }
  private grab(v: Spot) { this.mode = 'swing'; this.vine = v; const a = this.top, hy = this.y + Player.HANG, d = Math.hypot(this.x - a[0], hy - a[1], this.z - a[2]); this.rope = Math.min(d, v.h - 1.9); this.vy = 0; }
  private release() { const k = 1.12; this.vx *= k; this.vz *= k; this.vy = this.vy * k + 1.6; this.mode = 'walk'; this.vine = null; this.grounded = false; this.airTime = 0.2; }
  private swing(i: Input, wx: number, wz: number, dt: number) {
    const a = this.top; this.rope = clamp(this.rope - (i.crouch ? -1 : 0) * dt, 2.5, this.vine!.h - 1.7); let hx = this.x, hy = this.y + Player.HANG, hz = this.z;
    this.vy -= 9.81 * dt; const pump = hy < a[1] - this.rope * 0.55 ? 4.2 : 1; this.vx += wx * pump * dt; this.vz += wz * pump * dt; const dr = Math.exp(-0.09 * dt); this.vx *= dr; this.vy *= dr; this.vz *= dr;
    hx += this.vx * dt; hy += this.vy * dt; hz += this.vz * dt; const dx = hx - a[0], dy = hy - a[1], dz = hz - a[2], d = Math.hypot(dx, dy, dz) || 1; const nx = dx / d, ny = dy / d, nz = dz / d;
    if (d > this.rope * 0.98) { hx = a[0] + nx * this.rope; hy = a[1] + ny * this.rope; hz = a[2] + nz * this.rope; const vn = this.vx * nx + this.vy * ny + this.vz * nz; if (vn > 0) { this.vx -= nx * vn; this.vy -= ny * vn; this.vz -= nz * vn; } }
    this.x = hx; this.y = hy - Player.HANG; this.z = hz; if (this.push()) { this.vx *= 0.7; this.vz *= 0.7; } const g = this.ground(this.x, this.z); if (this.y < g) { this.y = g; this.vy = Math.max(0, this.vy); this.vx *= 1 - 1.5 * dt; this.vz *= 1 - 1.5 * dt; }
    this.speed = Math.hypot(this.vx, this.vy, this.vz); this.eye += (EYE - this.eye) * (1 - Math.exp(-6 * dt)); this.grounded = false; if (i.jump) this.release();
  }
  /** Never leave the player under the ground, inside a tree or lost to a bad number. */
  private rescue(dt: number) {
    if (![this.x, this.y, this.z, this.vx, this.vy, this.vz].every(Number.isFinite)) { Object.assign(this, this.safe); this.vx = this.vy = this.vz = 0; this.mode = 'walk'; this.tree = this.vine = null; return; }
    const g = this.ground(this.x, this.z); if (this.y < g - 0.25) { this.y = g; this.vy = 0; this.grounded = true; }
    let deep = this.mode !== 'climb' && this.mode !== 'perch' && this.w.solid(this.x, this.y + 0.9, this.z) < -0.12; if (this.mode === 'walk') this.near.solids(this.x, this.z, 1, (s) => { if (!s.len && KINDS[s.kind].form !== 'rock' && this.y < s.top - 0.5 && Math.hypot(this.x - s.x, this.z - s.z) < s.r * 0.6) deep = true; });
    this.stuck = deep ? this.stuck + dt : 0; if (this.stuck > 0.7) { this.x = this.safe.x; this.y = this.safe.y; this.z = this.safe.z; this.stuck = 0; }
    this.safeT += dt; if (this.safeT > 0.5 && this.grounded && !deep && this.mode === 'walk') { this.safeT = 0; this.safe = { x: this.x, y: this.y, z: this.z }; }
  }
}
/** Top surface of a rounded solid at a point (rocks and logs); trunks are not walkable. */
export function dome(s: Solid, x: number, z: number): number {
  const f = KINDS[s.kind].form; if (f !== 'rock' && f !== 'log') return -Infinity; let dx = x - s.x, dz = z - s.z;
  if (s.len) { const c = Math.cos(s.yaw), n = -Math.sin(s.yaw), t = clamp(dx * c + dz * n, -s.len / 2, s.len / 2); dx -= c * t; dz -= n * t; }
  const d = Math.hypot(dx, dz) / s.r; return d >= 1 ? -Infinity : s.y + (s.top - s.y) * Math.sqrt(1 - d * d * 0.9);
}
