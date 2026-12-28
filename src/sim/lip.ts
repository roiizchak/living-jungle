import { hash, rng } from './rng';
import { newGround, type Waterfall, type World } from './world';

/** Dry places in the lip of a fall, where the river parts: middle and half width in metres along the lip. */
export interface Rib { s: number; r: number }
export interface Stone { x: number; z: number; y: number; scale: number; slab: boolean; yaw: number }
/** Lip of a fall: columns [x, z, metres along], length, direction of the water per column, dry ribs, and the boulders on the lip and in the pool below. */
export interface Lip { P: number[][]; D: number[][]; all: number; ribs: Rib[]; stones: Stone[] }

const COLS = 96;
const lips = new WeakMap<World, Map<number, Lip | null>>();
export function lipOf(w: World, f: Waterfall): Lip | null { let m = lips.get(w); if (!m) lips.set(w, (m = new Map())); let l = m.get(f.id); if (l === undefined) { if (m.size > 60) m.clear(); m.set(f.id, (l = make(w, f))); } return l; }

/** The line where the river has sunk 0.35 m below its level upstream, followed from the middle to both banks. */
function lipLine(w: World, f: Waterfall) {
  const g = newGround(), at = (x: number, z: number) => { w.sample(x, z, g); return g.water; }, up = at(f.x - f.dx * 5, f.z - f.dz * 5), iso = Math.min(up, f.top + 0.6) - 0.35;
  let x = f.x, z = f.z, hit = false; for (let q = -7; q < 7; q += 0.25) if (at(f.x + f.dx * q, f.z + f.dz * q) < iso) { x = f.x + f.dx * q; z = f.z + f.dz * q; hit = true; break; } if (!hit) return [];
  const down = (px: number, pz: number) => { const e = 0.3, a = at(px - e, pz) - at(px + e, pz), b = at(px, pz - e) - at(px, pz + e), l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
  const half = (s: number) => { const out: number[][] = []; let px = x, pz = z, n = down(px, pz), t = [-n[1] * s, n[0] * s]; for (let i = 0, end = Math.min(110, (f.width * 2 + 3) / 0.35); i < end; i++) { px += t[0] * 0.35; pz += t[1] * 0.35; for (let k = 0; k < 6; k++) { n = down(px, pz); const v = at(px, pz) - iso; if (Math.abs(v) < 0.03) break; const m = Math.max(-0.12, Math.min(0.12, v * 0.2)); px += n[0] * m; pz += n[1] * m; } const c = [-n[1] * s, n[0] * s]; if (c[0] * t[0] + c[1] * t[1] < 0) break; t = c; w.sample(px - n[0] * 0.5, pz - n[1] * 0.5, g); if (g.shore > -0.05) break; out.push([px, pz]); } return out; };
  const L = [...half(-1).reverse(), [x, z], ...half(1)];
  for (let k = 0; k < 6; k++) { const o = L.map((p) => [...p]); for (let i = 1; i < L.length - 1; i++) for (const c of [0, 1]) L[i][c] = (o[i - 1][c] + 2 * o[i][c] + o[i + 1][c]) / 4; }
  return L;
}

function make(w: World, f: Waterfall): Lip | null {
  const L = lipLine(w, f), g = newGround(); if (L.length < 5) return null;
  const len = [0]; for (let i = 1; i < L.length; i++) len.push(len[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1])); const all = len[len.length - 1];
  const P: number[][] = []; for (let i = 0, k = 0; i < COLS; i++) { const s = (i / (COLS - 1)) * all; while (k < L.length - 2 && len[k + 1] < s) k++; const m = Math.min(1, (s - len[k]) / (len[k + 1] - len[k] || 1)); P.push([L[k][0] + (L[k + 1][0] - L[k][0]) * m, L[k][1] + (L[k + 1][1] - L[k][1]) * m, s]); }
  // Which way the water is thrown: square to the lip, smoothed so that paths do not cross in the bends.
  let D = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(COLS - 1, i + 1)], x = b[1] - a[1], z = a[0] - b[0], l = Math.hypot(x, z) || 1; return [x / l, z / l]; }); { const lev = (p: number[], d: number[], a: number) => { w.sample(p[0] + d[0] * a, p[1] + d[1] * a, g); return g.water; }; if (P.reduce((q, p, i) => q + Math.max(-1, Math.min(1, lev(p, D[i], -2.5) - lev(p, D[i], 2.5))), 0) < 0) D = D.map((d) => [-d[0], -d[1]]); } // the water behind the whole lip is the higher one; a single point of a wavy lip can face backwards
  for (let k = 0; k < 70; k++) D = D.map((d, i) => { const a = D[Math.max(0, i - 1)], b = D[Math.min(COLS - 1, i + 1)], x = a[0] + 2 * d[0] + b[0], z = a[1] + 2 * d[1] + b[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; });
  const r = rng(hash(f.id, 77)), big = Math.max(0.4, Math.min(1.25, all / 18)), ribs: Rib[] = [], stones: Stone[] = [];
  const at = (s: number) => { const c = Math.max(0, Math.min(COLS - 1, Math.round((s / all) * (COLS - 1)))); return [P[c], D[c]]; };
  // On the lip: jets of 1 to 7 m with dry ribs between them, most of them held by a boulder.
  for (let s = (0.7 + 3 * r()) * big; s < all; ) {
    const h = (0.3 + 1.1 * r() * r()) * big; if (s + h > all - 0.7) break; ribs.push({ s, r: h });
    for (let k = 0, n = r() < 0.72 ? (r() < 0.45 ? 2 : 1) : 0; k < n; k++) { const scale = Math.max(0.35, (h / 0.85) * (k ? 0.6 : 1.05)), q = s + (k ? (r() - 0.5) * 2.2 * h : 0), [p, d] = at(q), o = 0.3 + scale * (0.75 + 0.4 * r()), x = p[0] - d[0] * o, z = p[1] - d[1] * o; w.sample(x, z, g); stones.push({ x, z, y: g.water + scale * (0.25 + 0.3 * r()) - scale * 0.85, scale, slab: false, yaw: r() * 6.2832 }); }
    s += h * 2 + (1.1 + 5 * r() * r()) * big;
  }
  // In the river before the lip: boulders big enough to stand on the bed.
  for (let i = 0, n = Math.round(all * 0.4); i < n; i++) { const [p, d] = at(r() * all), o = 2 + 11 * r(), up = r(), yaw = r() * 6.2832, x = p[0] - d[0] * o, z = p[1] - d[1] * o; w.sample(x, z, g); const deep = g.water - g.h, scale = Math.max(0.5 + 0.8 * up, (deep + 0.15) / 0.7); if (g.shore > 0.3 || g.water < f.top - 1.5 || scale > 2.6) continue; stones.push({ x, z, y: Math.min(g.water + scale * (0.1 + 0.25 * up) - scale * 0.85, g.h - 0.03), scale, slab: false, yaw }); }
  // In the pool: boulders that the water strikes or runs around.
  const reach = 1.3 * Math.sqrt((2 * Math.max(1, f.top - f.bottom)) / 9.81);
  for (let i = 0, n = Math.round(4 + all * 0.45); i < n; i++) { const [p, d] = at(r() * all), o = reach + (r() - 0.25) * 7 * big, s0 = (0.5 + 1.7 * r() * r()) * (0.6 + 0.5 * big), x = p[0] + d[0] * o, z = p[1] + d[1] * o, slab = r() < 0.25, yaw = r() * 6.2832, up = r(); w.sample(x, z, g); const deep = g.water - g.h, scale = Math.max(s0, deep / 0.72); if (g.water > f.bottom + 1.5 || g.shore > 0.3 || scale > (up < 0.5 ? s0 : 1.7 + 1.6 * big)) continue; const y = Math.min(g.water + scale * (0.05 + 0.3 * up) - scale * 0.8, g.h - 0.04 * scale); if (y + scale * (slab ? 0.55 : 0.9) > g.water) stones.push({ x, z, y, scale, slab, yaw }); }
  return { P, D, all, ribs, stones };
}
