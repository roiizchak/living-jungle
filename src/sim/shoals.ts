import { clamp, hash, hash01, lerp, smooth } from './rng';
import type { Animal, Ctx } from './fauna';

/** A shoal of small fish or piranhas. pos, old and vel hold x, y, z per fish; slot is its place in the shoal. */
export interface Shoal { id: number; piranha: boolean; tint: number; size: number; n: number; full: number; x: number; y: number; z: number; hx: number; hz: number; tx: number; tz: number; ty: number; vx: number; vz: number; t: number; spread: number; scare: number; regrow: number; food: Animal | null; boil: number; wl: number; /** Swims past the player's eyes until this time, coming from this side. */ guest: number; side: number; pos: Float32Array; old: Float32Array; vel: Float32Array; slot: Float32Array }
const CELL = 44, NEAR = 58;

/** Fish near the player. Every fish keeps its place in the shoal and swims round danger on its own side, so a shoal parts and joins again. */
export class Shoals {
  readonly live = new Map<number, Shoal>(); private left = new Map<number, { n: number; t: number }>(); private slow = 0; private time = 0; density = 1;
  constructor(private c: Ctx, private rnd: (a?: number, b?: number) => number) {}

  private make(ci: number, cj: number, q: number): Shoal | null {
    const w = this.c.w, s = hash(w.seed, ci, cj, 8800 + q), H = (k: number) => hash01(s, k); let bx = 0, bz = 0, depth = 0;
    for (let i = 0; i < 7; i++) { const x = (ci + H(10 + i)) * CELL, z = (cj + H(20 + i)) * CELL, g = w.sample(x, z); if (g.shore < -0.8 && g.water - g.h > depth) { depth = g.water - g.h; bx = x; bz = z; } }
    if (depth < 0.7 || H(1) > (depth > 2 ? 0.95 : 0.8) * this.density) return null;
    const piranha = depth > 2 && H(2) < 0.34 && w.regionAt(bx, bz) === 0, n = piranha ? 12 + Math.floor(H(3) * 14) : 10 + Math.floor(H(3) * 26), wl = w.waterHeight(bx, bz), old = this.left.get(s), now = old ? Math.min(n, old.n + Math.floor((this.time - old.t) / 25)) : n, y = lerp(wl - depth + 0.4, wl - 0.35, 0.3 + 0.4 * H(4));
    const S: Shoal = { id: s, piranha, tint: H(5), size: piranha ? 0.24 + 0.05 * H(6) : 0.09 + 0.14 * H(6) * H(7), n: now, full: n, x: bx, y, z: bz, hx: bx, hz: bz, tx: bx, tz: bz, ty: y, vx: 0, vz: 0, t: 0, spread: 1, scare: 0, regrow: 0, food: null, boil: 0, wl, guest: -99, side: 1, pos: new Float32Array(n * 3), old: new Float32Array(n * 3), vel: new Float32Array(n * 3), slot: new Float32Array(n * 3) };
    const R = Math.cbrt(n) * S.size * 1.9; for (let i = 0; i < n; i++) { const a = hash01(s, i, 1) * 6.283, u = Math.sqrt(hash01(s, i, 2)); S.slot[i * 3] = Math.cos(a) * u * R; S.slot[i * 3 + 1] = (hash01(s, i, 3) - 0.5) * R * 0.7; S.slot[i * 3 + 2] = Math.sin(a) * u * R * 1.7; S.pos[i * 3] = S.old[i * 3] = bx + S.slot[i * 3]; S.pos[i * 3 + 1] = S.old[i * 3 + 1] = y + S.slot[i * 3 + 1] * 0.5; S.pos[i * 3 + 2] = S.old[i * 3 + 2] = bz + S.slot[i * 3 + 2]; }
    return S;
  }
  /** Shoals come and go beyond the distance at which a fish can be seen. */
  private manage() {
    const p = this.c.p; for (const [k, s] of this.live) if (Math.hypot(s.x - p.x, s.z - p.z) > NEAR + 12) { this.left.set(k, { n: s.n, t: this.time }); this.live.delete(k); }
    const ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const mx = (ci + a + 0.5) * CELL, mz = (cj + b + 0.5) * CELL; if (Math.hypot(mx - p.x, mz - p.z) > NEAR + 30 || !this.c.ready(mx, mz)) continue; for (let q = 0; q < 2; q++) { const id = hash(this.c.w.seed, ci + a, cj + b, 8800 + q); if (this.live.has(id) || this.none.has(id)) continue; const s = this.make(ci + a, cj + b, q); if (!s) { this.none.add(id); if (this.none.size > 4000) this.none.clear(); } else if (Math.hypot(s.x - p.x, s.z - p.z) < NEAR) this.live.set(id, s); } }
  }
  private lone = 0;
  /** A diver who has seen no fish for some seconds gets a visit from the nearest shoal. */
  private invite() {
    const p = this.c.p, wl = this.c.w.waterHeight(p.x, p.z); if (!p.swimming || p.y + 1.5 > wl) return; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); let best: Shoal | null = null, b = 1e9, shown = false;
    for (const s of this.live.values()) { const dx = s.x - p.x, dz = s.z - p.z, f = dx * fx + dz * fz, l = dz * fx - dx * fz, d = Math.hypot(dx, dz); if (s.n > 4 && f > 1 && Math.abs(l) < f * 0.8 && d < 5.5) shown = true; if (s.n < 5 || s.food || Math.abs(s.wl - wl) > 1 || d > 50 || this.time - s.guest < 12) continue; const q = d + (s.piranha ? 6 : 0) + (f < 0 ? 12 : 0) + Math.max(0, 60 - (this.time - s.guest)) * 0.3; if (q < b) { b = q; best = s; s.side = l < 0 ? -1 : 1; } }
    this.lone = shown ? -7 : this.lone + 0.7; if (this.lone > 2.5 && best) { this.lone = -6; best.guest = this.time + 18; }
  }
  private none = new Set<number>();
  nearest(x: number, z: number, r: number, piranha = false): Shoal | null { let best: Shoal | null = null, b = r; for (const s of this.live.values()) { if (s.n < 3 || s.piranha !== piranha) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < b) { b = d; best = s; } } return best; }
  /** Catch the fish nearest to a mouth, if one is in reach. */
  take(s: Shoal, x: number, y: number, z: number, r: number): boolean { let k = -1, b = r * r; const P = s.pos; for (let i = 0; i < s.n; i++) { const dx = P[i * 3] - x, dy = P[i * 3 + 1] - y, dz = P[i * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < b) { b = d; k = i; } } if (k < 0) return false; s.n--; for (const A of [s.pos, s.old, s.vel, s.slot]) for (let j = 0; j < 3; j++) A[k * 3 + j] = A[s.n * 3 + j]; s.scare = 1; return true; }

  tick(dt: number, hunters: Animal[], dead: Animal[]) {
    this.time += dt; if ((this.slow -= dt) <= 0) { this.slow = 0.7; this.manage(); this.invite(); for (const s of this.live.values()) if (s.piranha) { s.food = null; let b = 60; for (const f of dead) { const d = Math.hypot(f.x - s.x, f.z - s.z); if (f.meat > 0 && d < b && this.c.w.waterHeight(f.x, f.z) > this.c.w.groundHeight(f.x, f.z) + 0.5) { b = d; s.food = f; } } } }
    const p = this.c.p, w = this.c.w, wet = p.swimming, threats: number[] = []; if (wet) threats.push(p.x, p.y + 0.8, p.z, 2.6); for (const a of hunters) if (a.swim && a.state !== 'dead' && Math.hypot(a.x - p.x, a.z - p.z) < 70) threats.push(a.x, a.y + 0.1, a.z, a.v > 2 ? 3 : 1.4 + a.r);
    for (const s of this.live.values()) {
      s.t -= dt; s.scare = Math.max(0, s.scare - dt * 0.22); const f = s.food; if (f && (f.meat <= 0 || f.state !== 'dead')) s.food = null;
      if (s.t <= 0 || (s.scare > 0.9 && s.t > 2)) { s.t = s.scare > 0.5 ? 1.8 : this.rnd(5, 14); let best = -1e9; for (let i = 0; i < 6; i++) { const a = this.rnd(6.283), m = s.scare > 0.5 ? 9 : this.rnd(3, 15), x = (s.scare > 0.5 ? s.x : s.hx) + Math.cos(a) * m, z = (s.scare > 0.5 ? s.z : s.hz) + Math.sin(a) * m, g = w.sample(x, z), dep = g.water - g.h; if (g.shore > -0.9 || dep < 0.6) continue; let v = this.rnd() + Math.min(dep, 2) * 0.3 - Math.hypot(x - s.hx, z - s.hz) * 0.03; for (let k = 0; k < threats.length; k += 4) v += Math.min(12, Math.hypot(x - threats[k], z - threats[k + 2])) * 0.12; if (v > best) { best = v; s.tx = x; s.tz = z; s.wl = g.water; s.ty = lerp(g.h + 0.35, g.water - 0.3, 0.25 + 0.55 * this.rnd()); } } }
      let sp = s.piranha ? 0.55 : 0.32; if (s.scare > 0.4) sp = 1.9; let tx = s.tx, ty = s.ty, tz = s.tz; const guest = s.guest > this.time && p.swimming && !s.food; if (guest) { const age = 18 - (s.guest - this.time), f = 3.3 + p.speed * 0.8, l = s.side * Math.max(-2.5, 2 - Math.max(0, age - 6) * 0.45), sy = -Math.sin(p.yaw), cy = -Math.cos(p.yaw); tx = p.x + sy * f - cy * l; tz = p.z + cy * f + sy * l; ty = clamp(p.y + 1.35, w.bed(s.x, s.z) + 0.35, s.wl - 0.35); sp = 3; } if (s.food) { tx = s.food.x; ty = s.food.y - 0.1; tz = s.food.z; sp = 2.2; }
      const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz) || 1, v = Math.min(sp, d * 0.8), k = 1 - Math.exp(-1.6 * dt); s.vx += ((dx / d) * v - s.vx) * k; s.vz += ((dz / d) * v - s.vz) * k; s.x += s.vx * dt; s.z += s.vz * dt; s.y += clamp(ty - s.y, guest ? -dt : -0.5 * dt, guest ? dt : 0.5 * dt);
      const eat = s.food && d < 2.2 ? 1 : 0, two = eat ? 0 : smooth(0.35, 0.8, Math.sin(this.time * 0.09 + s.tint * 40)) * 1.6; s.spread += ((eat ? 0.5 : s.scare > 0.4 ? 0.8 : 1) - s.spread) * k; if (eat && s.food) { s.food.meat -= (dt * s.n) / 2600; if ((s.boil -= dt) < 0) { s.boil = this.rnd(0.25, 0.7); this.c.emit({ t: 'splash', x: s.food.x + this.rnd(-0.5, 0.5), y: s.wl, z: s.food.z + this.rnd(-0.5, 0.5), k: 0.45 }); } }
      const yaw = Math.atan2(s.vx, s.vz), cs = Math.cos(yaw), sn = Math.sin(yaw), P = s.pos, O = s.old, V = s.vel, S = s.slot; O.set(P);
      for (let i = 0; i < s.n; i++) {
        const j = i * 3, wob = this.time * (0.5 + (i % 5) * 0.13) + i * 2.4, lx = S[j] * s.spread + (S[j] > 0 ? two : -two) * 0.9 + Math.sin(wob) * s.size * 0.8, lz = S[j + 2] * s.spread + Math.cos(wob * 0.7) * s.size * 1.2, ly = S[j + 1] * s.spread; let ax = (s.x + lx * cs + lz * sn - P[j]) * 2.4, ay = (s.y + ly - P[j + 1]) * 2, az = (s.z - lx * sn + lz * cs - P[j + 2]) * 2.4;
        if (eat) { const a = this.time * (2 + (i % 3)) + i; ax += Math.cos(a) * 1.6; az += Math.sin(a) * 1.6; ay += Math.sin(a * 1.7) * 0.5; }
        let mx = guest ? 3.2 : s.piranha ? 1.6 : 1; for (let q = 0; q < threats.length; q += 4) { const ex = P[j] - threats[q], ey = P[j + 1] - threats[q + 1], ez = P[j + 2] - threats[q + 2], R = threats[q + 3], e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 0.01; if (e < R) { const m = (1 - e / R) * 9; ax += (ex / e) * m; ay += (ey / e) * m * 0.4; az += (ez / e) * m; mx = 3.2; if (e < R * 0.6) s.scare = Math.max(s.scare, 0.5); } }
        if (s.scare > 0.4) mx = Math.max(mx, 2.4); const l = Math.sqrt(ax * ax + ay * ay + az * az), c = l > mx ? mx / l : 1, q = 1 - Math.exp(-5 * dt); V[j] += (ax * c - V[j]) * q; V[j + 1] += (ay * c - V[j + 1]) * q; V[j + 2] += (az * c - V[j + 2]) * q;
        const nx = P[j] + V[j] * dt, nz = P[j + 2] + V[j + 2] * dt, gy = w.bed(nx, nz) + s.size * 0.5; if (gy > s.wl - 0.1 - s.size * 0.4) { V[j] = (s.x - P[j]) * 0.6; V[j + 2] = (s.z - P[j + 2]) * 0.6; const ux = P[j] + V[j] * dt, uz = P[j + 2] + V[j + 2] * dt; if (w.bed(ux, uz) + s.size * 0.5 < s.wl - 0.1) { P[j] = ux; P[j + 2] = uz; } continue; } P[j] = nx; P[j + 2] = nz; P[j + 1] = clamp(P[j + 1] + V[j + 1] * dt, gy, s.wl - 0.05 - s.size * 0.4);
      }
    }
  }
}
