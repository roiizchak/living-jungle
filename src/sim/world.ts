import { Noise2, clamp, hash, hash01, lerp, sat, smooth } from './rng';
import { buildRock, fieldOf, floorOf, steepOf, type Rock, type Steep } from './rock';

export const CHUNK = 64;
export const REGIONS = ['amazon', 'congo', 'asia'] as const;
export type RegionId = 0 | 1 | 2;

/** Everything known about one ground point. Reused to avoid garbage. */
export interface Ground {
  h: number;
  /** Water surface height; only meaningful where shore < ~6. */
  water: number;
  /** Signed distance to the water edge (negative = in the channel), capped at 200. */
  shore: number;
  /** Flow direction times speed (m/s). */
  fx: number;
  fz: number;
  /** Bare-rock amount from outcrops and cliffs. */
  rock: number;
  /** 1 = the nearest water is a wide river. */
  big?: number;
}
export const newGround = (): Ground => ({ h: 0, water: -1e9, shore: 200, fx: 0, fz: 0, rock: 0 });

interface Node { x: number; z: number; h: number; i: number; j: number }
interface Seg {
  ax: number; az: number; bx: number; bz: number;
  ha: number; hb: number; wa: number; wb: number;
  /** Waterfall position 0..1 along the segment (or -1) and its share of the drop. */
  fall: number; fallH: number; len: number; lake: boolean; id: number; /** Part of a wide river. */ big: boolean;
}
export interface Waterfall { x: number; z: number; top: number; bottom: number; dx: number; dz: number; width: number; id: number; /** Made for drawing: the falling sheet, where it hits the pool, and its half width. */ sheet?: Float32Array; ix?: number; iz?: number; iy?: number; hw?: number; time?: number }
export interface Clearing { x: number; z: number; r: number }

const HEX = 1500;
const NODE = 420;
const REACH = 200;
const RCELL = 100;

/** The infinite world: a pure function of (seed, x, z). Caches never change results. */
export class World {
  readonly seed: number;
  private n1: Noise2; private n2: Noise2; private n3: Noise2; private n4: Noise2;
  private nodes = new Map<number, Node>();
  private targets = new Map<number, Node | null>();
  private flows = new Map<number, number>();
  private segs = new Map<number, Seg[]>();
  private crags = new Map<number, { x: number; z: number; r: number; h: number } | null>();
  private hc = new Map<number, Float32Array>();
  private g0 = newGround();
  readonly start: { x: number; z: number; yaw: number; clearing: Clearing };

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.n1 = new Noise2(hash(seed, 1));
    this.n2 = new Noise2(hash(seed, 2));
    this.n3 = new Noise2(hash(seed, 3));
    this.n4 = new Noise2(hash(seed, 4));
    this.start = { x: 0, z: 0, yaw: 0, clearing: { x: 0, z: 0, r: 0 } };
    this.start = this.findStart();
  }

  /** Blend weights of [amazon, congo, asia]; they sum to 1. */
  regions(x: number, z: number, out: number[] = [0, 0, 0]): number[] {
    const wx = x + 170 * this.n1.at(x / 900, z / 900 + 40) + 25 * this.n2.at(x / 130, z / 130);
    const wz = z + 170 * this.n1.at(x / 900 + 70, z / 900) + 25 * this.n2.at(x / 130 + 9, z / 130);
    // The lattice is shifted so that (0,0) is half way from an Amazon centre to a three-way corner.
    const px = wx + 375, pz = wz + 216.5;
    const r = pz / (HEX * 0.8660254), q = px / HEX - r / 2;
    // Round in cube coordinates so (q0, r0) really is the nearest centre.
    let q0 = Math.round(q), r0 = Math.round(r);
    const s0 = Math.round(-q - r), eq = Math.abs(q0 - q), er = Math.abs(r0 - r), es = Math.abs(s0 + q + r);
    if (eq > er && eq > es) q0 = -r0 - s0; else if (er > es) r0 = -q0 - s0;
    let d0 = 1e9, d1 = 1e9, d2 = 1e9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (a * b > 0) continue;
      const cq = q0 + a, cr = r0 + b;
      const dx = (cq + cr / 2) * HEX - px, dz = cr * HEX * 0.8660254 - pz;
      const d = Math.sqrt(dx * dx + dz * dz);
      const c = (((cq - cr) % 3) + 3) % 3;
      if (c === 0) { if (d < d0) d0 = d; } else if (c === 1) { if (d < d1) d1 = d; } else if (d < d2) d2 = d;
    }
    const m = Math.min(d0, d1, d2), B = 300;
    const a = Math.max(0, 1 - (d0 - m) / B), b = Math.max(0, 1 - (d1 - m) / B), c = Math.max(0, 1 - (d2 - m) / B);
    const s = 1 / (a + b + c);
    out[0] = a * s; out[1] = b * s; out[2] = c * s;
    return out;
  }
  regionAt(x: number, z: number): RegionId {
    const w = this.regions(x, z);
    return (w[0] >= w[1] && w[0] >= w[2] ? 0 : w[1] >= w[2] ? 1 : 2) as RegionId;
  }

  private rw = [0, 0, 0];
  /** Large landforms only. Rivers follow this. */
  private base(x: number, z: number): number {
    const w = this.regions(x, z, this.rw);
    const amp = w[0] * 0.55 + w[1] * 0.8 + w[2] * 1.25;
    const big = this.n1.at(x / 2600, z / 2600) * 85 + this.n2.at(x / 1000, z / 1000) * 38;
    return 200 + amp * (big + this.n3.at(x / 400, z / 400) * 13);
  }

  private node(i: number, j: number): Node {
    const k = i * 1048583 + j;
    let n = this.nodes.get(k);
    if (!n) {
      const cx = (i + j / 2) * NODE, cz = j * NODE * 0.8660254;
      let best = 1e9, bx = cx, bz = cz;
      for (let t = 0; t < 6; t++) {
        const a = hash01(this.seed, i, j, t) * 6.2832, r = Math.sqrt(hash01(this.seed, i, j, t + 50)) * NODE * 0.2;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = this.base(x, z);
        if (h < best) { best = h; bx = x; bz = z; }
      }
      n = { x: bx, z: bz, h: best, i, j };
      this.nodes.set(k, n);
    }
    return n;
  }
  private target(i: number, j: number): Node | null {
    const k = i * 1048583 + j;
    let t = this.targets.get(k);
    if (t === undefined) {
      const n = this.node(i, j);
      t = null;
      let best = n.h - 0.4;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) {
        const m = this.node(i + a, j + b);
        if (m.h < best) { best = m.h; t = m; }
      }
      this.targets.set(k, t);
    }
    return t;
  }
  /** Number of springs upstream, this node included. Ends because water only goes down. */
  private flow(i: number, j: number): number {
    const k = i * 1048583 + j;
    let f = this.flows.get(k);
    if (f === undefined) {
      f = 1;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) {
        const t = this.target(i + a, j + b);
        if (t && t.i === i && t.j === j) f += this.flow(i + a, j + b);
      }
      this.flows.set(k, f);
    }
    return f;
  }
  private static halfWidth = (flow: number) => 0.7 + 1.35 * Math.sqrt(flow - 0.6);

  private mains = new Map<number, Node | null>(); private bigs = new Map<number, number>();
  /** Every region cell has one wide river. It starts at the node whose way down is longest, flattest and stays in the region. */
  private main(q: number, r: number): Node | null {
    const k = q * 1048583 + r; let best = this.mains.get(k); if (best !== undefined) return best; best = null;
    const cx = (q + r / 2) * HEX - 375, cz = r * HEX * 0.8660254 - 216.5, reg = (((q - r) % 3) + 3) % 3, home = q === 0 && r === 0, j0 = Math.round(cz / (NODE * 0.8660254)), i0 = Math.round(cx / NODE - j0 / 2); let top = -1e9;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const n = this.node(i0 + a, j0 + b), d = Math.hypot(n.x - cx, n.z - cz); if (d > 620) continue;
      let s = -d / 500 + this.flow(n.i, n.j) * 0.15, at = n, hops = 0;
      for (; hops < 3; hops++) { const t = this.target(at.i, at.j); if (!t) break; const mx = (at.x + t.x) / 2, mz = (at.z + t.z) / 2, drop = at.h - t.h; s += (this.regionAt(mx, mz) === reg ? 4 : 0) + 1 - Math.max(0, drop - 18) / 5; if (home && hops === 0) s -= Math.hypot(mx, mz) / 130; at = t; }
      if (hops && s > top) { top = s; best = n; }
    }
    this.mains.set(k, best); return best;
  }
  /** Steps since a wide river began: 0 = no wide river leaves this node, 1 = it begins here. */
  private big(i: number, j: number): number {
    const k = i * 1048583 + j; let b = this.bigs.get(k); if (b !== undefined) return b;
    const n = this.node(i, j), rr = (n.z + 216.5) / (HEX * 0.8660254), qq = (n.x + 375) / HEX - rr / 2, r0 = Math.round(rr), q0 = Math.round(qq); b = 0;
    for (let a = -1; a <= 1 && !b; a++) for (let c = -1; c <= 1; c++) { const m = this.main(q0 + a, r0 + c); if (m && m.i === i && m.j === j) { b = 1; break; } }
    for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) { const t = this.target(i + a, j + c); if (t && t.i === i && t.j === j) { const u = this.big(i + a, j + c); if (u) b = Math.max(b, u + 1); } }
    this.bigs.set(k, b); return b;
  }
  private static bigWidth = (b: number) => 10.5 + 6.5 * (1 - Math.exp(-(b - 1) / 1.6));

  private segsNear(x: number, z: number): Seg[] {
    const ci = Math.floor(x / RCELL), cj = Math.floor(z / RCELL), k = ci * 1048583 + cj;
    let list = this.segs.get(k);
    if (list) return list;
    if (this.segs.size > 20000) this.segs.clear();
    list = [];
    const mx = (ci + 0.5) * RCELL, mz = (cj + 0.5) * RCELL, lim = REACH + RCELL * 0.71 + 75;
    const j0 = Math.round(mz / (NODE * 0.8660254)), i0 = Math.round(mx / NODE - j0 / 2);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      if (Math.abs(a + b) > 2) continue;
      const i = i0 + a, j = j0 + b, n = this.node(i, j), t = this.target(i, j), id = hash(this.seed, i, j, 7);
      const fl = this.flow(i, j), bg = this.big(i, j);
      if (t) {
        const vx = t.x - n.x, vz = t.z - n.z, len = Math.hypot(vx, vz);
        const s = clamp(((mx - n.x) * vx + (mz - n.z) * vz) / (len * len), 0, 1);
        if (Math.hypot(n.x + vx * s - mx, n.z + vz * s - mz) > lim) continue;
        const drop = n.h - t.h, has = drop > (bg ? 5 : 7) && (bg > 0 || id % 100 < 75), cap = 5 + Math.min(27, 10 + 2.2 * fl) * hash01(id, 3);
        list.push({
          ax: n.x, az: n.z, bx: t.x, bz: t.z, ha: n.h, hb: t.h, len, lake: false, id, big: bg > 0,
          wa: bg ? World.bigWidth(bg) : World.halfWidth(fl), wb: bg ? World.bigWidth(bg + 1) : World.halfWidth(fl + 0.5),
          fall: has ? 0.3 + 0.4 * hash01(id, 1) : -1, // a wide river is flat between its falls, so the fall takes nearly the whole drop
          fallH: !has ? 0 : bg ? clamp(drop - 2.5, 3, 18 + 15 * hash01(id, 3)) / drop : clamp(drop * (0.35 + 0.4 * hash01(id, 2)), 3.5, cap) / drop,
        });
      } else if (Math.hypot(n.x - mx, n.z - mz) < lim) {
        const R = Math.max(clamp(16 + fl * 5, 20, 62), bg ? 30 : 0);
        list.push({ ax: n.x, az: n.z, bx: n.x, bz: n.z, ha: n.h, hb: n.h, len: 1, lake: true, id, big: bg > 0, wa: R, wb: R, fall: -1, fallH: 0 });
      }
    }
    this.segs.set(k, list);
    return list;
  }

  private crag(ci: number, cj: number) {
    const k = ci * 1048583 + cj;
    let c = this.crags.get(k);
    if (c === undefined) {
      c = null;
      if (hash01(this.seed, ci, cj, 91) < 0.55) {
        let best = -1e9, bx = 0, bz = 0;
        for (let t = 0; t < 8; t++) {
          const x = (ci + 0.2 + 0.6 * hash01(this.seed, ci, cj, 100 + t)) * 600, z = (cj + 0.2 + 0.6 * hash01(this.seed, ci, cj, 120 + t)) * 600;
          const h = this.base(x, z);
          if (h > best) { best = h; bx = x; bz = z; }
        }
        c = { x: bx, z: bz, r: 26 + 22 * hash01(this.seed, ci, cj, 92), h: 9 + 13 * hash01(this.seed, ci, cj, 93) };
      }
      this.crags.set(k, c);
    }
    return c;
  }
  /** Rocky lookout nearest to a point (within its 600 m cell), if there is one. */
  lookout(x: number, z: number) { return this.crag(Math.floor(x / 600), Math.floor(z / 600)); }

  /** Exact terrain at any point. All other height queries are built on this. */
  sample(x: number, z: number, o: Ground = newGround()): Ground {
    const n2 = this.n2, n3 = this.n3, n4 = this.n4;
    let H = this.base(x, z) + n4.at(x / 120, z / 120) * 5.5 + n2.at(x / 36, z / 36) * 1.3 + n3.at(x / 11, z / 11) * 0.28 + n4.at(x / 3.3, z / 3.3) * 0.06;
    let rock = 0;
    const cr = this.crag(Math.floor(x / 600), Math.floor(z / 600));
    if (cr) {
      const d = Math.hypot(x - cr.x, z - cr.z) + n4.at(x / 17, z / 17) * 5;
      if (d < cr.r) {
        const t = 1 - d / cr.r;
        const ledge = t * 3.2 + 0.25 * n2.at(x / 9, z / 9), fl = Math.floor(ledge);
        const terr = (fl + smooth(0.55, 0.95, ledge - fl)) / 3.2;
        H += cr.h * lerp(smooth(0, 0.8, t), sat(terr * 1.05), 0.65);
        rock = smooth(0.05, 0.3, t);
      }
    }
    // Domain warp makes straight channels meander.
    const px = x + 24 * n1at(this.n1, x / 330, z / 330 + 11) + 3.2 * n3.at(x / 58, z / 58 + 5);
    const pz = z + 24 * n1at(this.n1, x / 330 + 23, z / 330) + 3.2 * n3.at(x / 58 + 17, z / 58);
    const list = this.segsNear(px, pz);
    let emin = 200;
    const m = list.length;
    const E = scratchE, W = scratchW, G = scratchG;
    let depth = 1, fx = 0, fz = 0, cliff = 0;
    for (let k = 0; k < m; k++) {
      const s = list[k];
      let d: number, w: number, wl: number, dep: number, rise = 0, sx = 0, sz = 0, c = 0;
      if (s.lake) {
        const dx = px - s.ax, dz = pz - s.az;
        d = Math.sqrt(dx * dx + dz * dz) + n4.at(x / 26, z / 26) * 5;
        w = s.wa; wl = s.ha; dep = 2.3 + w * 0.06;
      } else {
        const vx = s.bx - s.ax, vz = s.bz - s.az;
        const t = clamp(((px - s.ax) * vx + (pz - s.az) * vz) / (s.len * s.len), 0, 1);
        const dx = px - s.ax - vx * t, dz = pz - s.az - vz * t;
        d = Math.sqrt(dx * dx + dz * dz);
        w = lerp(s.wa, s.wb, t) * (s.big ? 1 + 0.2 * n2.at(x / 90, z / 90) : 1 + 0.3 * n2.at(x / 45, z / 45));
        dep = s.big ? 3.6 + 0.08 * w : 0.42 + 0.44 * w;
        let u = t;
        const slope = (s.ha - s.hb) / s.len;
        let speed = 0.35 + slope * 14;
        if (s.fall >= 0) {
          const along = (t - s.fall) * s.len + n2.at(x / 5.5, z / 5.5) * 1.3 + n4.at(x / 17, z / 17) * 2.2 * smooth(2, 9, d);
          u = t * (1 - s.fallH) + s.fallH * smooth(-0.9, 0.9, along);
          const pool = smooth(0, 5, along) * (1 - smooth(9, 24, along));
          w += pool * (3.2 + w * 0.5); dep += pool * 1.9;
          c = (1 - smooth(4, 14, Math.abs(along))) * smooth(2, 5, s.fallH * (s.ha - s.hb));
          speed *= 1 - s.fallH * 0.8;
          // Beside the water the cliff goes down in broken ledges.
          const led = smooth(w + 0.3, w + 2.6, d);
          if (led > 0 && along > -4 && along < 9) { const j = n2.at(x / 11, z / 11) * 1.3, k = n4.at(x / 7, z / 7) * 1.2, st = 0.42 * smooth(-0.8 + j, 0.4 + j, along) + 0.34 * smooth(1.7 + k, 2.8 + k, along) + 0.24 * smooth(4.3 - j, 5.5 - j, along); rise = (s.hb - s.ha) * s.fallH * (st - smooth(-0.9, 0.9, along)) * led; }
        }
        wl = lerp(s.ha, s.hb, u);
        speed = Math.min(speed, 2.6);
        sx = (vx / s.len) * speed; sz = (vz / s.len) * speed;
      }
      const e = d - w;
      E[k] = e; W[k] = wl; G[k] = rise;
      if (e < emin) { emin = e; depth = dep; fx = sx; fz = sz; cliff = c; o.big = s.big ? 1 : 0; }
    }
    o.fx = fx; o.fz = fz; o.shore = emin; o.water = -1e9;
    if (emin < REACH - 1) {
      let sw = 0, wl = 0, gr = 0;
      for (let k = 0; k < m; k++) {
        const q = Math.exp(-(E[k] - emin) / 4);
        sw += q; wl += q * W[k]; gr += q * G[k];
      }
      wl /= sw; gr /= sw;
      o.water = wl;
      const under = H + Math.max(0, wl + 1.3 + 0.35 * n2.at(x / 14, z / 14) - H) * (1 - smooth(12, 80, emin));
      if (emin < 0) {
        const q = sat(-emin / Math.max(1.2, depth * 1.6));
        H = wl - depth * (1 - (1 - q) * (1 - q)) - 0.02 + n3.at(x / 5, z / 5) * 0.08 * q;
      } else {
        const bank = wl + 0.62 * (1 - Math.exp(-emin / 1.6)) + 0.12 * n4.at(x / 4, z / 4) * sat(emin / 2) + emin * 0.02;
        H = lerp(bank + gr, Math.max(under, bank + gr), smooth(1.5, 62, emin)) + cliff * smooth(0.4, 2.5, emin) * (n2.at(x / 2.3, z / 2.3) * 0.35 + n3.at(x / 5, z / 5) * 0.6);
      }
      rock = Math.max(rock * smooth(0, 10, emin), cliff * smooth(14, 2, emin) * 0.95);
    }
    o.h = H; o.rock = rock;
    return o;
  }

  /** 1 m lattice heights of one chunk (65 x 65), cached. This is what is drawn and walked on. */
  heights(ci: number, cj: number): Float32Array {
    const k = ci * 1048583 + cj;
    let a = this.hc.get(k);
    if (!a) {
      if (this.hc.size > 700) { let n = 200; for (const q of this.hc.keys()) { this.hc.delete(q); if (!--n) break; } }
      a = new Float32Array(65 * 65);
      for (let j = 0; j <= 64; j++) for (let i = 0; i <= 64; i++) a[j * 65 + i] = this.sample(ci * CHUNK + i, cj * CHUNK + j, this.g0).h;
      this.hc.set(k, a);
    }
    return a;
  }
  setHeights(ci: number, cj: number, a: Float32Array) { this.hc.set(ci * 1048583 + cj, a); }
  /** Forget a chunk that was unloaded; without this the store grows with every chunk ever visited. */
  dropHeights(ci: number, cj: number) { this.hc.delete(ci * 1048583 + cj); this.rocks.delete(ci * 1048583 + cj); }
  private steeps = new Map<number, Steep | null>();
  /** Where steep ground is, for chunks being built (workers and tests). */
  steep(ci: number, cj: number): Steep | null { const k = ci * 1048583 + cj; let s = this.steeps.get(k); if (s === undefined) { if (this.steeps.size > 40) this.steeps.clear(); s = steepOf(this, ci, cj); this.steeps.set(k, s); } return s; }
  private rocks = new Map<number, Rock | null>();
  /** Detailed rock of a chunk, if it has any and it is loaded. Without streaming (tests, tools) it is built here. */
  rock(ci: number, cj: number): Rock | null { const k = ci * 1048583 + cj; let r = this.rocks.get(k); if (r === undefined) { if (this.points) return null; if (this.rocks.size > 150) this.rocks.clear(); r = buildRock(this, ci, cj); this.rocks.set(k, r); } return r; }
  /** Signed distance to loaded rock at a point: below 0 is inside. Capped at 1, also where there is none. */
  solid(x: number, y: number, z: number): number { const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), r = this.rock(ci, cj); return r ? fieldOf(r, x - ci * CHUNK, y, z - cj * CHUNK) : 1; }
  /** What one stands on at a point, seen from a height: drawn ground or rock, whichever comes first below. NaN when that height is inside rock. */
  floorAt(x: number, z: number, from: number): number { const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), r = this.rock(ci, cj); return r ? floorOf(r, x - ci * CHUNK, z - cj * CHUNK, from) ?? this.groundHeight(x, z) : this.groundHeight(x, z); }
  /** River bed for swimmers: without the hollows that were cut into the rock under a bank. */
  bed(x: number, z: number): number { return this.groundHeight(x, z); }
  /** Ground or rock as seen from above. */
  stand(x: number, z: number): number { const h = this.groundHeight(x, z), f = this.floorAt(x, z, h + 0.7); return f === f ? f : this.floorAt(x, z, h + 9); }
  /** Workers build rock around a fall and must not keep it. */
  forgetRocks() { this.rocks.clear(); }
  setRock(ci: number, cj: number, r: Rock | null) { this.rocks.set(ci * 1048583 + cj, r); }
  get heldChunks() { return this.hc.size; }

  /** Set on the main thread: outside the loaded chunks compute single points, because a whole chunk of heights takes ~30 ms. */
  points = false;
  /** Height of the drawn triangle surface (diagonal from +x to +z). */
  groundHeight(x: number, z: number): number {
    const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), a = this.points && !this.hc.has(ci * 1048583 + cj) ? null : this.heights(ci, cj);
    if (!a) { const i = Math.floor(x), j = Math.floor(z), fu = x - i, fv = z - j, h = (p: number, q: number) => this.sample(i + p, j + q, this.g0).h, b = h(1, 0), c = h(0, 1); if (fu + fv <= 1) { const o = h(0, 0); return o + (b - o) * fu + (c - o) * fv; } const o = h(1, 1); return o + (c - o) * (1 - fu) + (b - o) * (1 - fv); }
    const u = x - ci * CHUNK, v = z - cj * CHUNK, i = Math.min(63, Math.floor(u)), j = Math.min(63, Math.floor(v));
    const fu = u - i, fv = v - j, k = j * 65 + i;
    const h10 = a[k + 1], h01 = a[k + 65];
    return fu + fv <= 1 ? a[k] + (h10 - a[k]) * fu + (h01 - a[k]) * fv : a[k + 66] + (h01 - a[k + 66]) * (1 - fu) + (h10 - a[k + 66]) * (1 - fv);
  }
  groundNormal(x: number, z: number, o: [number, number, number] = [0, 1, 0]): [number, number, number] {
    const e = 0.5;
    const dx = (this.groundHeight(x + e, z) - this.groundHeight(x - e, z)) / (2 * e), dz = (this.groundHeight(x, z + e) - this.groundHeight(x, z - e)) / (2 * e);
    const l = 1 / Math.hypot(dx, 1, dz);
    o[0] = -dx * l; o[1] = l; o[2] = -dz * l;
    return o;
  }
  /** Water surface height at a point, or -Infinity when it is dry. */
  waterHeight(x: number, z: number): number {
    const g = this.sample(x, z, this.g0);
    return g.shore < 1.5 && this.groundHeight(x, z) < g.water ? g.water : -Infinity;
  }

  /** Waterfalls whose lip is within r of a point. */
  waterfalls(x: number, z: number, r: number): Waterfall[] {
    const out: Waterfall[] = [], seen = new Set<number>();
    for (let a = -r; a <= r; a += RCELL) for (let b = -r; b <= r; b += RCELL) for (const s of this.segsNear(x + a, z + b)) {
      if (s.fall < 0 || seen.has(s.id)) continue;
      seen.add(s.id);
      const tx = lerp(s.ax, s.bx, s.fall), tz = lerp(s.az, s.bz, s.fall);
      // Undo the domain warp by fixed-point iteration.
      let wx = tx, wz = tz;
      for (let i = 0; i < 25; i++) { const w = this.warp(wx, wz); wx += tx - w[0]; wz += tz - w[1]; }
      if (Math.hypot(wx - x, wz - z) > r) continue;
      const drop = s.ha - s.hb, q = s.fall * (1 - s.fallH);
      const e = 3, u = this.warp(wx + e, wz), v = this.warp(wx, wz + e), w0 = this.warp(wx, wz);
      // World direction of flow = inverse Jacobian * segment direction.
      const vx = (s.bx - s.ax) / s.len, vz = (s.bz - s.az) / s.len;
      const A = (u[0] - w0[0]) / e, C = (u[1] - w0[1]) / e, B = (v[0] - w0[0]) / e, D = (v[1] - w0[1]) / e, det = A * D - B * C;
      let dx = (D * vx - B * vz) / det, dz = (-C * vx + A * vz) / det;
      const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      out.push({ x: wx, z: wz, top: s.ha - drop * q, bottom: s.ha - drop * (q + s.fallH), dx, dz, width: lerp(s.wa, s.wb, s.fall), id: s.id });
    }
    return out;
  }
  private warp(x: number, z: number): [number, number] {
    return [
      x + 24 * this.n1.at(x / 330, z / 330 + 11) + 3.2 * this.n3.at(x / 58, z / 58 + 5),
      z + 24 * this.n1.at(x / 330 + 23, z / 330) + 3.2 * this.n3.at(x / 58 + 17, z / 58),
    ];
  }

  /** 0 = open clearing, 1 = closed forest. */
  forest(x: number, z: number): number {
    let f = 1;
    const ci = Math.floor(x / 260), cj = Math.floor(z / 260);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const i = ci + a, j = cj + b;
      if (hash01(this.seed, i, j, 61) > 0.42) continue;
      const cx = (i + hash01(this.seed, i, j, 62)) * 260, cz = (j + hash01(this.seed, i, j, 63)) * 260, r = 11 + 17 * hash01(this.seed, i, j, 64);
      const d = Math.hypot(x - cx, z - cz) + this.n4.at(x / 13, z / 13) * 4;
      f = Math.min(f, smooth(r * 0.75, r * 1.15, d));
    }
    const s = this.start.clearing;
    if (s.r > 0 && Math.abs(x - s.x) < 60 && Math.abs(z - s.z) < 60) f = Math.min(f, smooth(s.r * 0.75, s.r * 1.15, Math.hypot(x - s.x, z - s.z) + this.n4.at(x / 13, z / 13) * 3));
    const c = this.crag(Math.floor(x / 600), Math.floor(z / 600));
    if (c) f = Math.min(f, smooth(c.r * 0.55, c.r * 0.95, Math.hypot(x - c.x, z - c.z)));
    return f;
  }
  /** Slow variation used for species patches and density. */
  patch(x: number, z: number, scale: number, k: number): number { return this.n4.at(x / scale + k * 13.7, z / scale - k * 7.1); }
  /** 1 = open forest floor, where little light comes down and only low plants grow: there one sees far, and animals like to walk and rest there. 0 = thicket. */
  glade(x: number, z: number): number { return smooth(-0.2, 0.2, this.patch(x, z, 34, 41)); }

  private findStart() {
    let best = -1e9, res = { x: 0, z: 0, yaw: 0, clearing: { x: 0, z: 0, r: 17 } };
    const g = newGround();
    for (let r = 0; r <= 420; r += 14) for (let a = 0; a < 6.283; a += r ? 14 / r : 7) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      this.sample(x, z, g);
      if (g.shore < 9 || g.shore > 16) continue;
      const w = this.regions(x, z);
      const h = g.h, e = 7;
      const gx = this.sample(x + e, z, g).shore - this.sample(x - e, z, g).shore, gz = this.sample(x, z + e, g).shore - this.sample(x, z - e, g).shore, l = Math.hypot(gx, gz) || 1;
      const dx = -gx / l, dz = -gz / l; // towards the water
      const mid = this.sample(x + dx * 17, z + dz * 17, g), wide = -mid.shore, level = h - mid.water;
      const back = this.sample(x - dx * 14, z - dz * 14, g).h;
      const falls = this.waterfalls(x, z, 60).length ? 6 : 0;
      const score = Math.min(wide, 9) * 1.6 + falls - Math.abs(level - 1.2) * 2.2 - Math.abs(back - h) * 1.2 - r / 90 + (w[0] > 0.95 ? 5 : 0);
      if (score > best) {
        best = score;
        // Stand at the clearing's landward edge and look across it to the water.
        const sx = x + dx * 3.5, sz = z + dz * 3.5;
        res = { x: sx, z: sz, yaw: Math.atan2(-dx, -dz), clearing: { x: x + dx * 1, z: z + dz * 1, r: 18 } };
      }
    }
    return res;
  }
}
const n1at = (n: Noise2, x: number, y: number) => n.at(x, y);
const scratchE = new Float64Array(64);
const scratchW = new Float64Array(64), scratchG = new Float64Array(64);
