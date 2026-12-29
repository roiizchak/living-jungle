import { L } from '../sim/flora';
import { hash, lerp, rng, sat, smooth, type Rng } from '../sim/rng';

/** Paints leaf and ground textures pixel by pixel. No image files are used anywhere. */
export const TEX = 1024;
export interface Painted { color: Uint8Array; normal: Uint8Array }
/** The same picture at half size: every texel is the mean of four. */
export function halve(a: Uint8Array) { const S = Math.sqrt(a.length / 4), H = S / 2, o = new Uint8Array(H * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) for (let c = 0; c < 4; c++) { const i = (y * 2 * S + x * 2) * 4 + c; o[(y * H + x) * 4 + c] = (a[i] + a[i + 4] + a[i + S * 4] + a[i + S * 4 + 4] + 2) >> 2; } return o; }
type RGB = [number, number, number];

interface LeafOpt { col: RGB; col2?: RGB; prof?: (s: number) => number; veins?: number; fold?: number; rib?: number; curve?: number; dark?: number; holes?: number; ragged?: number }
const ELL = (s: number) => Math.pow(Math.sin(Math.PI * Math.pow(s, 0.8)), 0.8);
const LANCE = (s: number) => Math.pow(s, 0.45) * Math.pow(1 - s, 0.75) * 1.75;
const HEART = (s: number) => Math.pow(Math.min(1, s / 0.2), 0.45) * (s < 0.22 ? 1 : Math.pow(1 - (s - 0.22) / 0.78, 0.8) * (1 + 0.35 * (s - 0.22)));

class Canvas {
  c = new Uint8Array(TEX * TEX * 4);
  n = new Uint8Array(TEX * TEX * 4);
  constructor(public r: Rng, bg: RGB, public wrap = false) {
    for (let i = 0; i < TEX * TEX; i++) {
      this.c[i * 4] = bg[0] * 255; this.c[i * 4 + 1] = bg[1] * 255; this.c[i * 4 + 2] = bg[2] * 255;
      this.n[i * 4] = 128; this.n[i * 4 + 1] = 128; this.n[i * 4 + 2] = 128; this.n[i * 4 + 3] = 128;
    }
  }
  /** One leaf from (x, y) going along angle a; units are pixels; len and half-width w. */
  leaf(x: number, y: number, a: number, len: number, w: number, o: LeafOpt) {
    const r = this.r, prof = o.prof ?? ELL, ca = Math.cos(a), sa = Math.sin(a), k = o.curve ?? 0, m = w + Math.abs(k) * len * 0.5 + 2;
    const ex = [0, len].flatMap((s) => [-m, m].map((t) => [x + ca * s - sa * t, y + sa * s + ca * t]));
    const x0 = Math.floor(Math.min(...ex.map((e) => e[0]))), x1 = Math.ceil(Math.max(...ex.map((e) => e[0])));
    const y0 = Math.floor(Math.min(...ex.map((e) => e[1]))), y1 = Math.ceil(Math.max(...ex.map((e) => e[1])));
    const mo = mottle(), veins = o.veins ?? 9, fold = o.fold ?? 0.35, rib = o.rib ?? 0.05, dark = o.dark ?? 1, c2 = o.col2 ?? o.col, seed = r() * 100;
    const yel = r() < 0.12 ? r() * 0.5 : 0, bite = o.holes && r() < o.holes ? [0.3 + 0.5 * r(), r() < 0.5 ? -0.8 : 0.8, 0.12 + 0.12 * r()] : null;
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      if (!this.wrap && (px < 1 || py < 1 || px >= TEX - 1 || py >= TEX - 1)) continue;
      const dx = px + 0.5 - x, dy = py + 0.5 - y, s = (dx * ca + dy * sa) / len;
      if (s <= 0 || s >= 1) continue;
      let hw = prof(s) * w;
      const t0 = -dx * sa + dy * ca - k * len * s * s, side = t0 < 0 ? -1 : 1;
      if (o.ragged) { const u = s * 11 + seed + side * 3.3 + 0.8 * Math.sin(s * 9 + seed), q = Math.floor(u), d = hash(q, side + 5, 9) / 4294967296; hw *= 1 - o.ragged * d * d * Math.exp(-Math.pow((u - q - 0.5) * 9, 2)); }
      const t = t0 / Math.max(hw, 0.01), at = Math.abs(t);
      if (at > 1) continue;
      if (bite && Math.hypot((s - bite[0]) * len, t0 - bite[1] * w) < bite[2] * len) continue;
      const cov = sat((1 - at) * hw + 0.3);
      const mk = ((py + ((seed * 71) | 0)) & 1023) * TEX + ((px + ((seed * 37) | 0)) & 1023), blot = mo[mk];
      const vp = (s * veins - at * 0.9 * (w / len) * veins) % 1, vq = Math.min(Math.abs(vp), 1 - Math.abs(vp)), vein = smooth(0.09, 0.0, vq) * (1 - at * 0.6), net = smooth(0.62, 0.78, mo[((py * 3) & 1023) * TEX + ((px * 3 + mk) & 1023)]);
      const mid = smooth(rib, rib * 0.3, at * hw / w);
      const mott = 0.86 + 0.26 * blot;
      const old = smooth(0.84, 0.95, blot + 0.1 * at + yel * 0.3), f = dark * mott * (0.88 + 0.2 * vein + 0.34 * mid + 0.07 * net) * (0.86 + 0.14 * (1 - at)) * (0.96 + 0.07 * Math.sin(vq * 6.28));
      const q = ((py + TEX) % TEX) * TEX + ((px + TEX) % TEX), i = q * 4;
      if (cov < 0.5) { if (this.c[i + 3] < cov * 255) this.c[i + 3] = cov * 255; if (cov < 0.35) continue; }
      const m2 = sat(s * 0.7 + at * 0.4);
      for (let c = 0; c < 3; c++) {
        let v = lerp(o.col[c], c2[c], m2) * f;
        v = lerp(v, [0.42, 0.36, 0.08][c], yel * sat(at + s - 0.4)); v = lerp(v, [0.16, 0.1, 0.045][c] * dark, old * 0.55);
        this.c[i + c] = Math.min(255, v * 255);
      }
      this.c[i + 3] = Math.max(this.c[i + 3], cov * 255);
      const nt = side * fold * (0.4 + 0.6 * at) + (vp - 0.5) * 0.12, ns = (s - 0.4) * 0.25;
      this.n[i] = 128 + 127 * (ca * ns - sa * nt);
      this.n[i + 1] = 128 + 127 * (sa * ns + ca * nt);
      this.n[i + 2] = 255 * sat(0.82 - 0.4 * mid - 0.25 * vein) * dark; // light that passes through
      this.n[i + 3] = 255 * (0.42 + 0.14 * vein + 0.1 * r()); // roughness
    }
  }
  stem(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, col: RGB, bend = 0) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)), nx = -(y1 - y0) / n, ny = (x1 - x0) / n;
    for (let i = 0; i <= n; i++) {
      const t = i / n, b = Math.sin(t * Math.PI) * bend, cx = lerp(x0, x1, t) + nx * b, cy = lerp(y0, y1, t) + ny * b, w = lerp(w0, w1, t) * (y0 <= 8 ? Math.min(1, 0.12 + i / (w0 * 22)) : 1); // a stem that starts at the edge of the picture is thin there, not cut off
      for (let a = Math.floor(-w - 1); a <= w + 1; a++) for (let e = -1; e <= 1; e++) {
        const px = Math.round(cx + nx * a + ny * e * 0.5), py = Math.round(cy + ny * a - nx * e * 0.5), q = Math.abs(a) / w;
        if (q > 1 || px < 0 || py < 0 || px >= TEX || py >= TEX) continue;
        const k = (py * TEX + px) * 4, f = 1.1 - 0.5 * q * q;
        this.c[k] = Math.min(255, col[0] * 255 * f); this.c[k + 1] = Math.min(255, col[1] * 255 * f); this.c[k + 2] = Math.min(255, col[2] * 255 * f); this.c[k + 3] = 255;
        this.n[k] = 128 + 100 * nx * (a / w); this.n[k + 1] = 128 + 100 * ny * (a / w); this.n[k + 2] = 20; this.n[k + 3] = 190;
      }
    }
  }
  done(): Painted { return { color: this.c, normal: this.n }; }
}

let MOTTLE: Float32Array | null = null;
/** Uneven growth of leaf tissue, 0..1. */
const mottle = () => { if (!MOTTLE) { MOTTLE = tile(77, 10, 5, 0.62); for (let i = 0; i < MOTTLE.length; i++) MOTTLE[i] = sat(0.5 + MOTTLE[i] * 0.9); } return MOTTLE; };
const vary = (c: RGB, r: Rng, a = 0.18): RGB => { const f = 1 - a + 2 * a * r(), g = 1 - a * 0.5 + a * r(); return [c[0] * f * g, c[1] * f, c[2] * f * (2 - g)]; };
const GREEN: RGB = [0.105, 0.178, 0.045], DEEP: RGB = [0.052, 0.112, 0.034], LIME: RGB = [0.185, 0.255, 0.065], WOOD: RGB = [0.16, 0.11, 0.065];

function twig(cv: Canvas, o: { leaves: number; len: number; w: number; prof?: (s: number) => number; droop: number; col: RGB; veins: number; sub: number; fold?: number }) {
  const r = cv.r, S = TEX, tips: [number, number, number][] = [[S / 2, 8, Math.PI / 2]];
  cv.stem(S / 2, 0, S / 2 + 20, S * 0.72, 7, 3, WOOD, 26);
  for (let i = 0; i < o.sub; i++) {
    const t = 0.12 + (0.62 * i) / o.sub, sd = i % 2 ? 1 : -1, a = Math.PI / 2 - sd * (0.75 + 0.35 * r()) * (1.1 - t * 0.6), l = S * (0.42 - 0.2 * t) * (0.8 + 0.4 * r());
    const x = S / 2 + 26 * Math.sin(t * 1.4 * Math.PI) * 0.6, y = S * t, k1 = Math.min(1, (S / 2 - 46 - Math.abs(x - S / 2)) / Math.abs(Math.cos(a) * l || 1), (S - 40 - y) / Math.max(1, Math.sin(a) * l)), x1 = x + Math.cos(a) * l * k1, y1 = y + Math.sin(a) * l * k1; // stays inside the picture, or the branch looks sawn off
    cv.stem(x, y, x1, y1, 4, 1, WOOD, sd * 12);
    for (let k = 0; k < 6; k++) tips.push([lerp(x, x1, 0.25 + k * 0.15), lerp(y, y1, 0.25 + k * 0.15), a]);
  }
  for (let k = 0; k < 7; k++) tips.push([S / 2 + 18, S * (0.3 + k * 0.066), Math.PI / 2]);
  for (let i = 0; i < o.leaves; i++) {
    const t = tips[Math.floor(r() * tips.length)], sd = r() < 0.5 ? 1 : -1, d = i / o.leaves;
    const a = t[2] + sd * (0.35 + 0.75 * r()) - o.droop * Math.cos(t[2]) * (0.3 + r());
    const l = o.len * (0.65 + 0.5 * r());
    cv.leaf(t[0] + (r() - 0.5) * 14, t[1] + (r() - 0.5) * 14, a, l, o.w * (l / o.len) * (0.8 + 0.35 * r()), { col: vary(o.col, r), col2: vary(o.col, r, 0.3), prof: o.prof, veins: o.veins, curve: (r() - 0.5) * 0.35, dark: 0.55 + 0.45 * d, holes: 0.08, fold: o.fold ?? 0.35 });
  }
}

export function paintLeaf(layer: number): Painted {
  const r = rng(hash(4242, layer)), S = TEX;
  let cv = new Canvas(r, [0.08, 0.17, 0.035]);
  const frond = (n: number, y0: number, len: (t: number) => number, w: number, a: (t: number) => number, col: RGB, sub?: boolean) => {
    for (let i = 0; i < n; i++) for (const sd of [-1, 1]) {
      const t = i / n, y = lerp(y0, S * 0.985, t), l = len(t) * (0.93 + 0.12 * r()), g = Math.PI / 2 - sd * a(t) + (r() - 0.5) * 0.06;
      if (!sub) cv.leaf(S / 2, y, g, l, w * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, t + 0.25))), { col: vary(col, r, 0.12), prof: LANCE, veins: 2, rib: 0.16, fold: 0.5, curve: sd * -0.12 });
      else {
        // Each pinna of a fern carries its own small lobes.
        const m = Math.max(5, Math.round(l / 9));
        cv.stem(S / 2, y, S / 2 + Math.cos(g) * l, y + Math.sin(g) * l, 1.8, 0.8, [0.13, 0.16, 0.05]);
        for (let k = 0; k < m; k++) for (const s2 of [-1, 1]) {
          const u = (k + 0.4) / m, q = w * 1.15 * Math.pow(1 - u, 0.6) * Math.min(1, 0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, t + 0.3)));
          cv.leaf(S / 2 + Math.cos(g) * l * u, y + Math.sin(g) * l * u, g + s2 * 1.12, q + 2, Math.max(2.8, q * 0.3), { col: vary(col, r, 0.1), veins: 3, fold: 0.3, rib: 0.1 });
        }
      }
    }
    cv.stem(S / 2, 0, S / 2, S * 0.97, 6, 1.5, [0.15, 0.17, 0.05]);
  };
  switch (layer) {
    case L.broad: twig(cv, { leaves: 62, len: 190, w: 47, droop: 0.2, col: GREEN, veins: 9, sub: 7 }); break;
    case L.small: {
      // Bipinnate feathery sprays.
      for (let i = 0; i < 13; i++) {
        const t = i / 13, sd = i % 2 ? 1 : -1, a = Math.PI / 2 - sd * (0.95 - 0.55 * t), l = S * (0.47 - 0.13 * t), x = S / 2, y = S * (0.03 + 0.6 * t);
        const x1 = x + Math.cos(a) * l, y1 = Math.min(S - 30, y + Math.sin(a) * l);
        cv.stem(x, y, x1, y1, 2.6, 1.2, [0.13, 0.13, 0.05], sd * 16);
        for (let k = 0; k < 15; k++) for (const s2 of [-1, 1]) {
          const u = (k + 0.6) / 15, bx = lerp(x, x1, u) - Math.sin(a) * Math.sin(u * Math.PI) * sd * 16, by = lerp(y, y1, u) + Math.cos(a) * Math.sin(u * Math.PI) * sd * 16;
          cv.leaf(bx, by, a + s2 * 1.05, 62 * (1 - 0.35 * u), 14, { col: vary(GREEN, r), col2: vary(LIME, r), veins: 5, rib: 0.1, dark: 0.7 + 0.3 * r() });
        }
      }
      cv.stem(S / 2, 0, S / 2, S * 0.7, 5, 2, WOOD);
      break;
    }
    case L.long: twig(cv, { leaves: 74, len: 250, w: 32, prof: LANCE, droop: 0.75, col: [0.078, 0.155, 0.045], veins: 13, sub: 7, fold: 0.45 }); break;
    case L.clump: case L.clumpFine: {
      const fine = layer === L.clumpFine, n = fine ? 1000 : 430;
      for (let i = 0; i < n; i++) {
        const d = i / n, q = Math.sqrt(r()) * 0.4 * S, a = r() * 6.283, x = S / 2 + Math.cos(a) * q * (0.95 + 0.1 * Math.sin(a * 5 + 1)), y = S / 2 + Math.sin(a) * q * (0.95 + 0.1 * Math.cos(a * 7)), g = a + (r() - 0.5) * 2.2, l = (fine ? 44 : 92) * (0.7 + 0.6 * r());
        cv.leaf(x, y, g, l, l * (fine ? 0.24 : 0.26), { col: vary(GREEN, r, 0.25), col2: vary(DEEP, r, 0.25), veins: 7, dark: 0.3 + 0.7 * d * d, curve: (r() - 0.5) * 0.3 });
      }
      break;
    }
    case L.fern: frond(31, 80, (t) => S * 0.44 * Math.pow(Math.sin(Math.PI * (0.2 + 0.8 * Math.pow(1 - t, 0.85) * 0.62)), 1.1) * (1 - Math.pow(t, 5)), 17, (t) => 1.36 - 0.3 * t, [0.12, 0.205, 0.05], true); break;
    case L.palm: frond(44, 60, (t) => S * 0.46 * Math.sin(Math.PI * (0.22 + 0.72 * (1 - t))) * (1 - Math.pow(t, 6)) + 40, 15, (t) => 1.25 - 0.75 * t, [0.108, 0.185, 0.055]); break;
    case L.banana: cv.leaf(S / 2, 6, Math.PI / 2, S - 14, S * 0.235, { col: [0.115, 0.215, 0.05], col2: [0.15, 0.265, 0.06], prof: (s) => Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.55), veins: 42, rib: 0.045, fold: 0.22, ragged: 0.75 }); break;
    case L.ear:
      for (const sd of [-1, 1]) cv.leaf(S / 2, S * 0.34, -Math.PI / 2 + sd * 0.42, S * 0.31, S * 0.13, { col: [0.068, 0.15, 0.048], veins: 3, rib: 0.04, prof: (s) => Math.sqrt(Math.sin(Math.PI * (0.25 + 0.75 * s))) });
      cv.leaf(S / 2, S * 0.2, Math.PI / 2, S * 0.78, S * 0.36, { col: [0.068, 0.15, 0.048], col2: [0.09, 0.19, 0.055], prof: HEART, veins: 7, rib: 0.03, fold: 0.25 }); break;
    case L.grass: for (let i = 0; i < 74; i++) { const x = S * (0.3 + 0.4 * r()), a = Math.PI / 2 + (x / S - 0.5) * -2.4 + (r() - 0.5) * 0.35; cv.leaf(x, 0, a, S * (0.5 + 0.47 * r()), 10 + 8 * r(), { col: vary([0.12, 0.19, 0.05], r, 0.25), col2: vary([0.24, 0.27, 0.1], r, 0.2), prof: (s) => Math.pow(1 - s, 0.55), veins: 1, rib: 0.2, curve: (x / S - 0.5) * -0.9 * r(), dark: 0.6 + 0.4 * r() }); } break;
    case L.rosette: for (let i = 0; i < 19; i++) { const a = i * 2.39996, l = S * (0.47 - 0.018 * i); cv.leaf(S / 2 + Math.cos(a) * 16, S / 2 + Math.sin(a) * 16, a, l * 0.98, l * 0.25, { col: vary(GREEN, r), col2: vary(LIME, r, 0.2), veins: 8, dark: 0.55 + 0.45 * (i / 19), holes: 0.2 }); } break;
    case L.flower: {
      for (let i = 0; i < 9; i++) cv.leaf(S * (0.5 + (r() - 0.5) * 0.1), 0, Math.PI / 2 + (i - 4) * 0.24, S * 0.42, 34, { col: vary(GREEN, r), prof: LANCE, veins: 2 });
      for (let i = 0; i < 9; i++) {
        const x = S * (0.24 + 0.52 * r()), y = S * (0.5 + 0.4 * r()), R = 78 + 34 * r();
        cv.stem(S / 2, S * 0.2, x, y, 3, 2, [0.12, 0.2, 0.05], 18);
        for (let p = 0; p < 5; p++) cv.leaf(x, y, p * 1.2566 + r() * 0.2, R, R * 0.36, { col: [0.85, 0.82, 0.8], col2: [0.92, 0.5, 0.62], veins: 3, rib: 0.08, fold: 0.2 });
        cv.leaf(x - 11, y - 10, 0.8, 30, 12, { col: [0.9, 0.62, 0.1], veins: 1 });
      }
      break;
    }
    case L.creeper: {
      let x = S / 2;
      for (let i = 0; i < 56; i++) {
        const y = (i / 56) * S * 0.95, nx = S / 2 + Math.sin(i * 0.32) * 80;
        if (i) cv.stem(x, y - S * 0.017, nx, y, 4, 4, [0.13, 0.12, 0.06]);
        x = nx;
      }
      for (let i = 0; i < 60; i++) { const t = r(), y = t * S * 0.9 + 10, sd = r() < 0.5 ? -1 : 1, l = 150 * (0.6 + 0.6 * r()); cv.leaf(S / 2 + Math.sin(t * 0.95 * 56 * 0.32) * 80, y, Math.PI / 2 - sd * (0.7 + 0.9 * r()), l, l * 0.38, { col: vary(DEEP, r, 0.2), col2: vary(GREEN, r), prof: HEART, veins: 5, dark: 0.55 + 0.45 * r() }); }
      break;
    }
    case L.brom: cv.leaf(S / 2, 0, Math.PI / 2, S * 0.99, S * 0.13, { col: [0.13, 0.26, 0.06], col2: [0.5, 0.1, 0.05], prof: (s) => (s < 0.1 ? 1 : Math.pow(1 - (s - 0.1) / 0.9, 0.7)), veins: 1, rib: 0.1, fold: 0.6 }); break;
    case L.bamboo: twig(cv, { leaves: 100, len: 215, w: 18, prof: LANCE, droop: 0.5, col: [0.155, 0.235, 0.06], veins: 3, sub: 8 }); break;
    default: for (let i = 3; i < cv.c.length; i += 4) { cv.c[i - 3] = cv.c[i - 2] = cv.c[i - 1] = 235; cv.c[i] = 255; }
  }
  return cv.done();
}

/** Tileable value noise. */
function tile(seed: number, period: number, oct: number, gain = 0.5): Float32Array {
  const out = new Float32Array(TEX * TEX);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const p = period << o;
    if (p > TEX / 2) break;
    const g = new Float32Array(p * p), r = rng(hash(seed, o, p));
    for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
    const st = TEX / p;
    for (let y = 0; y < TEX; y++) {
      const fy = y / st, j = fy | 0, ty = fy - j, sy = ty * ty * (3 - 2 * ty), a = (j % p) * p, b = ((j + 1) % p) * p;
      for (let x = 0; x < TEX; x++) {
        const fx = x / st, i = fx | 0, tx = fx - i, sx = tx * tx * (3 - 2 * tx), i1 = (i + 1) % p;
        out[y * TEX + x] += amp * lerp(lerp(g[a + i], g[a + i1], sx), lerp(g[b + i], g[b + i1], sx), sy);
      }
    }
    tot += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot * 0.6;
  return out;
}
/** Tileable cell noise: distance to the nearest and second nearest point. */
function cells(seed: number, p: number, sx = 1): { d: Float32Array; e: Float32Array; id: Float32Array } {
  const d = new Float32Array(TEX * TEX), e = new Float32Array(TEX * TEX), id = new Float32Array(TEX * TEX), r = rng(seed), px: number[] = [], py: number[] = [], q = p * sx;
  for (let j = 0; j < p; j++) for (let i = 0; i < q; i++) { px.push(i + r()); py.push(j + r()); }
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const u = (x / TEX) * q, v = (y / TEX) * p, ci = u | 0, cj = v | 0;
    let a = 9, b = 9, k = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const ii = (ci + i + q) % q, jj = (cj + j + p) % p, n = jj * q + ii;
      const dx = px[n] - ii + ci + i - u, dy = py[n] - jj + cj + j - v, l = Math.sqrt(dx * dx + dy * dy);
      if (l < a) { b = a; a = l; k = n; } else if (l < b) b = l;
    }
    const o = y * TEX + x; d[o] = a; e[o] = b - a; id[o] = hash(k, p) / 4294967296;
  }
  return { d, e, id };
}

/** Ground and bark: colour with height in alpha; normal xy, roughness, occlusion. */
export const MAT = { litter: 0, soil: 1, moss: 2, rock: 3, gravel: 4, barkSmooth: 5, barkRough: 6, barkPalm: 7, barkMossy: 8, cane: 9 } as const;
export function paintMat(layer: number): Painted {
  const r = rng(hash(777, layer)), N = TEX * TEX, H = new Float32Array(N), C = new Float32Array(N * 3), R = new Float32Array(N).fill(0.9);
  const big = tile(hash(layer, 1), 4, 5), fine = tile(hash(layer, 2), 32, 5, 0.7);
  const set = (i: number, c: RGB, f: number) => { C[i * 3] = c[0] * f; C[i * 3 + 1] = c[1] * f; C[i * 3 + 2] = c[2] * f; };
  let cv: Canvas | null = null, bump = 1;
  const soil: RGB = [0.105, 0.07, 0.043];
  if (layer === MAT.litter) {
    for (let i = 0; i < N; i++) { H[i] = 0.12 * big[i] + 0.06 * fine[i]; set(i, soil, 0.65 + 0.3 * fine[i]); }
    cv = new Canvas(r, [0, 0, 0], true);
    const cols: RGB[] = [[0.17, 0.1, 0.055], [0.22, 0.14, 0.075], [0.12, 0.072, 0.043], [0.135, 0.09, 0.055], [0.18, 0.082, 0.045], [0.15, 0.12, 0.07], [0.27, 0.2, 0.12], [0.095, 0.062, 0.042]], fresh: RGB = [0.13, 0.155, 0.05], M = 3600;
    for (let k = 0; k < M; k++) {
      const x = r() * TEX, y = r() * TEX, a = r() * 6.283, l = 22 + 46 * r() * r() + 14 * r(), w = l * (0.15 + 0.17 * r()), c = r() < 0.03 ? fresh : cols[Math.floor(r() * cols.length)], z = k / M, curl = r() * 0.8, sh = (r() - 0.5) * 0.7, rot = r() * 0.9, cut = r() < 0.3 ? 0.45 + 0.45 * r() : 1, nv = 7 + Math.floor(r() * 5), edge = r() * 9;
      // Leaves are stamped straight into height and colour so they overlap like real litter.
      const ca = Math.cos(a), sa = Math.sin(a), m = Math.ceil(l * 0.62), prof = r() < 0.5 ? ELL : LANCE, f0 = 0.65 + 0.6 * r();
      for (let dy = -m; dy <= m; dy++) for (let dx = -m; dx <= m; dx++) {
        const s = (dx * ca + dy * sa) / l + 0.5, t0 = -dx * sa + dy * ca - sh * l * (s - 0.5) * (s - 0.5);
        if (s <= 0 || s >= cut) continue;
        const hw = prof(s) * w * (1 - 0.13 * Math.abs(Math.sin(s * 17 + edge) * Math.sin(s * 41 + edge * 2))), t = Math.abs(t0) / hw;
        if (t > 1) { if (t < 1 + 1.5 / hw) { const i = ((y + dy + TEX) & 1023) * TEX + ((x + dx + TEX) & 1023); C[i * 3] *= 0.8; C[i * 3 + 1] *= 0.8; C[i * 3 + 2] *= 0.8; } continue; }
        const i = ((y + dy + TEX) & 1023) * TEX + ((x + dx + TEX) & 1023), vp = Math.abs(((s * nv - t * 0.8) % 1 + 1) % 1 - 0.5) * 2, mid = Math.abs(t0) < 0.8 ? 1 : 0, bad = smooth(0.5, 0.68, fine[i] * 0.55 + big[i] * 0.5) * rot; if (bad > 0.72) continue; // eaten away
        H[i] = z * 0.55 + 0.25 + curl * t * t * 0.4 + 0.04 * mid;
        set(i, c, f0 * (0.74 + 0.2 * vp + 0.22 * mid + 0.2 * fine[i]) * (1 - 0.6 * bad));
        R[i] = 0.72;
      }
    }
    for (let k = 0; k < 130; k++) { // twigs
      let x = r() * TEX, y = r() * TEX, a = r() * 6.28; const l = 20 + 130 * r() * r(), w = 0.8 + 2.2 * r() * r();
      for (let s = 0; s < l; s++) { a += (r() - 0.5) * 0.09; x += Math.cos(a); y += Math.sin(a); for (let q = -w; q <= w; q++) { const i = ((y + Math.cos(a) * q + TEX * 4) & 1023) * TEX + ((x - Math.sin(a) * q + TEX * 4) & 1023); H[i] = 1 - (q * q) / (w * w) * 0.3; set(i, [0.13, 0.095, 0.065], 1 - 0.4 * (q / w) ** 2); } }
    }
    bump = 5;
  } else if (layer === MAT.soil) {
    const c = cells(3, 40);
    for (let i = 0; i < N; i++) { const peb = c.id[i] > 0.86 ? smooth(0.42, 0.2, c.d[i]) : 0; H[i] = 0.5 + 0.28 * big[i] + 0.16 * fine[i] + peb * 0.3; set(i, [lerp(0.115, 0.17, peb), lerp(0.076, 0.14, peb), lerp(0.046, 0.11, peb)], 0.85 + 0.3 * big[i] + 0.3 * fine[i]); R[i] = 0.88; }
    bump = 5;
  } else if (layer === MAT.moss) {
    // Cushions of three sizes, each a dome of small tufts; dark between them, dry yellow tips here and there.
    const c = cells(5, 120), c2 = cells(6, 38), c3 = cells(8, 13), dry = tile(17, 5, 4, 0.6);
    for (let i = 0; i < N; i++) { const t = 1 - c.d[i], dome = (d: number) => Math.sqrt(Math.max(0, 1 - d * d)), q = dome(Math.min(1, c2.d[i] * 1.25)), p = dome(Math.min(1, c3.d[i] * 1.15 + 0.12 * fine[i])); H[i] = 0.14 * big[i] + 0.4 * p + 0.2 * q + 0.06 * t + 0.12 * fine[i]; const y = smooth(0.05, 0.4, dry[i]) * t, f = (0.32 + 0.4 * p + 0.3 * q) * (0.72 + 0.3 * t + 0.3 * fine[i]); set(i, [lerp(0.078, 0.15, y), lerp(0.122, 0.155, y), 0.033], f * 1.15); R[i] = 0.95; }
    bump = 13;
  } else if (layer === MAT.rock) {
    // Broken limestone: tilted fracture faces in three sizes, steps where they meet, solution pits, thin calcite veins, lichen spots with an edge.
    const s = tile(9, 5, 7, 0.62), wx = tile(13, 5, 5, 0.5), wy = tile(14, 5, 5, 0.5), li = tile(12, 6, 5, 0.65), rough = tile(15, 3, 4, 0.5), r2 = rng(77);
    const F = [[6, 0.34, 26], [17, 0.17, 13], [47, 0.075, 6]].map(([p, amp, w]) => { const n = p * p, P = Array.from({ length: n }, () => [r2(), r2(), r2() - 0.5, r2() - 0.5, r2(), r2()]); return { p, amp, w, P }; });
    const pit = cells(16, 58), spot = cells(18, 21), dots = cells(19, 90);
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
      const i = y * TEX + x; let h = 0, tone = 0, gap = 0; const worn = smooth(-0.25, 0.3, rough[i]);
      for (let f = 0; f < 3; f++) {
        const { p, amp, w, P } = F[f], u = ((x + wx[i] * w) / TEX) * p, v = ((y + wy[i] * w) / TEX) * p * 1.0, cu = Math.floor(u), cv0 = Math.floor(v); let a = 9, b = 9, ka = 0, du = 0, dv = 0, kb = 0, eu = 0, ev = 0, up = -9, ku = 0;
        for (let q = -1; q < 2; q++) for (let o = -1; o < 2; o++) { const ii = (cu + o + p * 2) % p, jj = (cv0 + q + p * 2) % p, c = P[jj * p + ii], ex = cu + o + c[0] - u, ey = (cv0 + q + c[1] - v) * 1.7, l = Math.abs(ex) + Math.abs(ey) * 0.55 + Math.max(Math.abs(ex), Math.abs(ey)); if (l < a) { b = a; kb = ka; eu = du; ev = dv; a = l; ka = jj * p + ii; du = ex; dv = ey; } else if (l < b) { b = l; kb = jj * p + ii; eu = ex; ev = ey; } if (f) { const z = 0.4 * c[4] + c[2] * ex * 1.1 + c[3] * ey * 0.8 - 0.62 * l; if (z > up) { up = z; ku = jj * p + ii; } } }
        const c = P[ka], k = f ? 1 - 0.6 * worn : 1; const o = P[kb], h0 = 0.5 * c[4] + c[2] * du * 1.9 + c[3] * dv * 1.3; h += amp * k * (f ? 1.7 * up + 0.5 : lerp(h0, 0.5 * o[4] + o[2] * eu * 1.9 + o[3] * ev * 1.3, 0.5 * smooth(0.1, 0, b - a))); tone += (P[f ? ku : ka][5] - 0.5) * [0.16, 0.2, 0.12][f] * k; const e = b - a; if (!f && c[4] > 0.7) gap = smooth(0.05, 0, e) * smooth(-0.35, 0.15, s[i]);
      }
      const pt = pit.id[i] > 0.6 ? smooth(0.5, 0.05, pit.d[i] + 0.25 * fine[i] + 0.5 * (pit.id[i] - 0.6)) * worn * smooth(0, 0.35, li[i]) : 0, ld = spot.d[i] + 0.22 * fine[i] + 0.25 * s[i] + 0.5 * (1 - spot.id[i]), l0 = smooth(0.42, 0.36, ld) * smooth(-0.1, 0.1, big[i]), ring = l0 * smooth(0.2, 0.36, ld), dk = dots.id[i] > 0.8 ? smooth(0.4, 0.3, dots.d[i] + 0.2 * fine[i]) * smooth(0.05, 0.3, li[i]) : 0, vein = smooth(0.012, 0.003, Math.abs(wx[i] - 0.12 + 0.02 * fine[i])) * smooth(0.0, 0.2, big[i]);
      H[i] = 0.25 + h + 0.09 * s[i] + 0.02 * fine[i] - 0.1 * gap - 0.05 * pt + 0.006 * l0;
      const f = (0.86 + tone + 0.2 * s[i] + 0.13 * fine[i]) * (1 - 0.6 * gap) * (1 - 0.35 * pt) * (1 - 0.55 * dk) * (1 + 0.5 * vein), w = 0.6 * l0;
      set(i, [lerp(0.225, 0.3, w), lerp(0.212, 0.31, w), lerp(0.182, 0.25, w)], f * (1 + 0.2 * ring)); R[i] = 0.72 + 0.16 * l0 + 0.08 * worn;
    }
    bump = 34;
  } else if (layer === MAT.gravel) {
    const c = cells(21, 17), c2 = cells(22, 46);
    for (let i = 0; i < N; i++) { const a = smooth(0.66, 0.3, c.d[i] - 0.12 * (fine[i] - 0.5)) * smooth(0, 0.1, c.e[i]), b = smooth(0.62, 0.28, c2.d[i]) * smooth(0, 0.12, c2.e[i]), big1 = c.id[i] > 0.35; H[i] = big1 ? 0.3 + a * 0.6 : 0.25 * b; const id = big1 ? c.id[i] : c2.id[i], f = (big1 ? 0.35 + 0.65 * a : 0.3 + 0.55 * b) * (0.75 + 0.45 * ((id * 7) % 1) + 0.15 * fine[i]); set(i, [0.25, 0.215 + 0.03 * id, 0.165 + 0.04 * ((id * 3) % 1)], f); R[i] = 0.6; }
    bump = 9;
  } else if (layer === MAT.barkSmooth) {
    const li = tile(31, 5, 5, 0.6), l2 = tile(32, 9, 5, 0.6);
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) { const i = y * TEX + x, ring = 0.022 * Math.sin((y / TEX) * 6.28318 * 11 + big[i] * 9 + li[i] * 5), l = smooth(0.2, 0.42, li[i]), g = smooth(0.2, 0.5, l2[i]); H[i] = 0.5 + 0.1 * fine[i] + ring + 0.12 * l; const f = 0.88 + 0.15 * fine[i] + ring; set(i, [lerp(lerp(0.215, 0.36, l), 0.15, g * 0.7), lerp(lerp(0.185, 0.355, l), 0.2, g * 0.7), lerp(lerp(0.145, 0.31, l), 0.08, g * 0.7)], f); R[i] = 0.85; }
    bump = 4;
  } else if (layer === MAT.barkRough) {
    // Fissured bark: long ridges that split and join, broken by short cross cracks; grey where the sun and lichens work.
    const a = tile(41, 4, 5, 0.55), b = tile(42, 4, 5, 0.55), li = tile(43, 5, 5, 0.6);
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
      const i = y * TEX + x, u = (x / TEX) * 13 + a[i] * 0.85 + 0.16 * Math.sin((y / TEX) * 6.28318 * 3 + b[i] * 5), id = Math.floor(u), f0 = u - id, k = ((id % 13) + 13) % 13, h0 = hash(43, k) / 4294967296, v = (y / TEX) * (4 + Math.floor(h0 * 4)) + h0 * 7 + b[i] * 0.55, w0 = v - Math.floor(v), piece = hash(k, ((Math.floor(v) % 9) + 9) % 9, 5) / 4294967296;
      const side = Math.min(f0, 1 - f0) * 2, ridge = smooth(0.0, 0.62, side + 0.16 * fine[i]), cross = smooth(0.0, 0.1, Math.min(w0, 1 - w0) + 0.03 * fine[i]), top = ridge * (0.75 + 0.25 * cross), l = smooth(0.18, 0.42, li[i]) * top; H[i] = top * (0.7 + 0.25 * piece) + 0.17 * fine[i] + 0.1 * big[i];
      const f = (0.58 + 0.42 * top) * (0.85 + 0.22 * fine[i] + 0.26 * (piece - 0.5) + 0.12 * big[i]); set(i, [lerp(0.165, 0.235, l), lerp(0.125, 0.225, l), lerp(0.092, 0.185, l)], f); R[i] = 0.92;
    }
    bump = 8;
  } else if (layer === MAT.cane) {
    // One joint of a bamboo stem: smooth green tube, pale bloom under the node, a double ring.
    const st = tile(45, 24, 4, 0.6);
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) { const i = y * TEX + x, v = y / TEX, e = Math.min(v, 1 - v), ring = smooth(0.016, 0.008, e) + 0.7 * smooth(0.01, 0.0, Math.abs(e - 0.03)), bloom = smooth(0.8, 0.97, v), fib = st[(y >> 4) * TEX + x], brown = smooth(0.25, 0.5, big[i]); H[i] = 0.4 + 0.5 * ring + 0.05 * fib; const f = (0.82 + 0.16 * fib + 0.15 * big[i]) * (1 - 0.4 * smooth(0.012, 0.0, Math.abs(e - 0.018))); set(i, [lerp(lerp(0.135, 0.22, bloom * 0.6), 0.23, brown * 0.6), lerp(lerp(0.185, 0.25, bloom * 0.6), 0.2, brown * 0.6), lerp(lerp(0.05, 0.16, bloom * 0.6), 0.09, brown * 0.6)], f); R[i] = 0.45; }
    bump = 5;
  } else if (layer === MAT.barkPalm) {
    // Old leaf scars at uneven distances, fine cracks along the stem, grey lichen patches.
    const pa = tile(47, 5, 4, 0.55), fi = tile(48, 40, 3, 0.6);
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) { const i = y * TEX + x, v = y / 113.8 + 0.09 * big[i] + 0.3 * Math.sin((y / TEX) * 6.28318 * 2) + 0.17 * Math.sin((y / TEX) * 6.28318 * 5 + 1), u = v - Math.floor(v), ring = smooth(0, 0.07 + 0.05 * fine[i], u) * smooth(1, 0.9, u), age = smooth(-0.2, 0.45, pa[i]), crack = smooth(0.42, 0.7, fi[(((y >> 3) & 1023) * TEX) + x]); H[i] = ring * 0.35 + u * 0.2 + 0.16 * fine[i] - 0.25 * crack; const f = (0.74 + 0.26 * ring) * (0.86 + 0.26 * fine[i] + 0.18 * big[i]) * (1 - 0.3 * crack); set(i, [lerp(0.2, 0.225, age), lerp(0.168, 0.215, age), lerp(0.125, 0.17, age)], f); }
    bump = 3;
  } else {
    const c = cells(51, 90), m = tile(52, 5, 5, 0.6);
    for (let i = 0; i < N; i++) { const g = smooth(-0.25, 0.2, m[i]), t = 1 - c.d[i]; H[i] = 0.3 * fine[i] + g * (0.35 + 0.35 * t); const f = 0.7 + 0.3 * fine[i]; set(i, [lerp(0.15, 0.115 * (0.5 + t * 0.7), g), lerp(0.11, 0.175 * (0.5 + t * 0.7), g), lerp(0.075, 0.035, g)], f); }
    bump = 5;
  }
  cv ??= new Canvas(r, [0, 0, 0], true);
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < N; i++) { if (H[i] < lo) lo = H[i]; if (H[i] > hi) hi = H[i]; }
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const i = y * TEX + x, k = i * 4, xl = y * TEX + ((x + 1023) & 1023), xr = y * TEX + ((x + 1) & 1023), yu = ((y + 1023) & 1023) * TEX + x, yd = ((y + 1) & 1023) * TEX + x;
    const dx = (H[xl] - H[xr]) * bump, dy = (H[yu] - H[yd]) * bump, l = 1 / Math.hypot(dx, dy, 1), h = (H[i] - lo) / (hi - lo);
    for (let c = 0; c < 3; c++) cv.c[k + c] = 255 * sat(Math.max(0.004, C[i * 3 + c]));
    cv.c[k + 3] = 255 * h;
    cv.n[k] = 127.5 + 127.5 * dx * l; cv.n[k + 1] = 127.5 + 127.5 * dy * l; cv.n[k + 2] = 255 * sat(R[i]); cv.n[k + 3] = 255 * sat(0.45 + 0.75 * h);
  }
  return cv.done();
}
