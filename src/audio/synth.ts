import { rng, clamp, lerp, sat, smooth, type Rng } from '../sim/rng';
/** Every sound is computed here, sample by sample. Mono, 32 kHz. */
export const SR = 32000;
type F = (t: number) => number;
interface Voice { dur: number; f: F; env: F; /** Resonances of throat and mouth: Hz, width, gain. */ form: [number, number, number][]; noise?: number | F; rasp?: [number, number]; sub?: number; jit?: number; bright?: number; drive?: number; open?: F }

export function voice(v: Voice, r: Rng): Float32Array {
  const n = Math.floor(v.dur * SR), o = new Float32Array(n), bank = v.form.map(([f, bw, g]) => ({ f, bw, g, a: 0, b: 0 })); let ph = r(), ph2 = r(), j = 0, lp = 0, rp = r();
  for (let i = 0; i < n; i++) {
    const t = i / SR; j = j * 0.995 + (r() - 0.5) * 0.14; const f = Math.max(5, v.f(t) * (1 + j * (v.jit ?? 0.05))); ph = (ph + f / SR) % 1; ph2 = (ph2 + (f * 0.5) / SR) % 1;
    const duty = 0.62, g = ph < duty ? Math.sin((Math.PI * ph) / duty) ** 2 : 0, saw = (g - 0.31) * 2.2; lp += (saw - lp) * (v.bright ?? 0.45); let s = lp * (1 + (v.sub ?? 0) * (ph2 < 0.5 ? 0.6 : -0.6)); const nz = typeof v.noise === 'function' ? v.noise(t) : (v.noise ?? 0.1); s += (r() * 2 - 1) * nz;
    if (v.rasp) { rp = (rp + (v.rasp[0] * (1 + j * 0.9)) / SR) % 1; s *= 1 - v.rasp[1] * (0.5 - 0.5 * Math.cos(rp * 6.28318)); }
    let y = s * 0.08; const op = v.open ? v.open(t) : 1; for (const b of bank) { const w = (6.28318 * Math.min(b.f * op, SR * 0.45)) / SR, R = Math.exp((-3.14159 * b.bw) / SR), q = (1 - R) * s + 2 * R * Math.cos(w) * b.a - R * R * b.b; b.b = b.a; b.a = q; y += q * b.g * Math.max(0.2, Math.sin(w)) * 4; }
    o[i] = Math.tanh(y * v.env(t) * (v.drive ?? 1.5));
  }
  return finish(o);
}
/** Remove offset, scale to a safe peak, fade the ends. */
export function finish(o: Float32Array, peak = 0.89, loop = false): Float32Array { let m = 0, a = 0; for (const x of o) a += x; a /= o.length; for (let i = 0; i < o.length; i++) { o[i] -= a; m = Math.max(m, Math.abs(o[i])); } const k = m > 1e-6 ? peak / m : 0, f = loop ? 0 : Math.min(260, o.length >> 2); for (let i = 0; i < o.length; i++) o[i] *= k * (f ? Math.min(1, i / f, (o.length - 1 - i) / f) : 1); return o; }
const hump = (d: number, a = 0.1, r = 0.4): F => (t) => smooth(0, a, t) * smooth(d, d - r, t);
const cat = (...p: (Float32Array | number)[]) => { const n = p.reduce<number>((s, q) => s + (typeof q === 'number' ? Math.floor(q * SR) : q.length), 0), o = new Float32Array(n); let i = 0; for (const q of p) { if (typeof q === 'number') i += Math.floor(q * SR); else { o.set(q, i); i += q.length; } } return o; };
const mixIn = (o: Float32Array, q: Float32Array, at: number, g = 1) => { const s = Math.floor(at * SR); for (let i = 0; i < q.length && s + i < o.length; i++) if (s + i >= 0) o[s + i] += q[i] * g; return o; };
const scale = (o: Float32Array, k: number) => o.map((x) => x * k);
/** Pure whistle or chirp with a little breath. */
function whistle(d: number, f: F, r: Rng, env: F = hump(d, 0.02, 0.05), harm = 0.15, breath = 0.03): Float32Array { const n = Math.floor(d * SR), o = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += (6.28318 * f(t)) / SR; o[i] = (Math.sin(p) + harm * Math.sin(2 * p) + harm * 0.4 * Math.sin(3 * p) + (r() - 0.5) * breath) * env(t); } return finish(o); }
/** Filtered noise burst. */
function burst(d: number, f0: number, f1: number, env: F, r: Rng, q = 0.35): Float32Array { const n = Math.floor(d * SR), o = new Float32Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = i / SR, f = 2 * Math.sin((3.14159 * Math.min(lerp(f0, f1, t / d), SR * 0.16)) / SR), x = r() * 2 - 1; a += f * b; const h = x - a - q * b; b += f * h; o[i] = b * env(t); } return finish(o); }

const roar = (r: Rng, base: number, d: number, forms: [number, number, number][], rasp: number) => voice({ dur: d, f: (t) => base * (1 + 0.5 * Math.sin(sat(t / d) * 3.14)) * (1 - 0.18 * (t / d)), env: hump(d, 0.14, d * 0.45), form: forms, noise: 0.34, rasp: [rasp, 0.65], sub: 0.8, jit: 0.3, open: (t) => 0.8 + 0.45 * Math.sin(sat(t / d) * 3.14), drive: 2.4 }, r);
/** kind 0 = everyday call, 1 = alarm, 2 = threat, 3 = pain. */
const CALLS: Record<string, (r: Rng, k: number) => Float32Array> = {
  jaguar: (r, k) => (k >= 2 ? roar(r, 88, 1.5, [[420, 160, 1], [980, 240, 0.7], [2300, 500, 0.25]], 27) : cat(...Array.from({ length: 6 }, (_, i) => [scale(voice({ dur: 0.33, f: (t) => 74 + 24 * Math.sin(t * 9), env: hump(0.33, 0.05, 0.17), form: [[330, 140, 1], [760, 220, 0.6]], noise: 0.5, rasp: [31, 0.8], sub: 0.7, jit: 0.4 }, r), 0.55 + 0.45 * Math.sin((i + 1) * 0.5)), 0.17]).flat())),
  leopard: (r, k) => (k >= 2 ? roar(r, 112, 1.1, [[520, 180, 1], [1250, 300, 0.7], [2700, 600, 0.3]], 34) : cat(...Array.from({ length: 7 }, (_, i) => [scale(voice({ dur: 0.24, f: () => (i % 2 ? 84 : 102), env: hump(0.24, 0.03, 0.12), form: [[430, 160, 1], [1050, 260, 0.55]], noise: 0.75, rasp: [44, 0.85], jit: 0.4 }, r), i % 2 ? 0.55 : 0.95), 0.1]).flat())),
  tiger: (r, k) => (k >= 2 ? roar(r, 72, 1.9, [[360, 130, 1], [830, 220, 0.8], [1900, 420, 0.3]], 22) : roar(r, 92, 1.35, [[390, 100, 1.2], [720, 190, 0.5]], 14)),
  gorilla: (r, k) => { if (k === 2) { const o = new Float32Array(SR * 2.6); mixIn(o, roar(r, 125, 1.0, [[520, 150, 1], [1100, 260, 0.6]], 24), 0, 0.8); for (let i = 0; i < 13; i++) mixIn(o, scale(burst(0.11, 420, 210, (t) => Math.exp(-t * 34), r, 0.12), 1), 1.0 + i * 0.105, 0.85 - 0.03 * i); return finish(o); } return k ? voice({ dur: 0.45, f: (t) => 190 + 120 * Math.sin(t * 7), env: hump(0.45, 0.02, 0.2), form: [[560, 160, 1], [1300, 260, 0.6]], noise: 0.3, rasp: [36, 0.4], jit: 0.2 }, r) : cat(voice({ dur: 0.62, f: (t) => 82 + 8 * Math.sin(t * 9), env: hump(0.62, 0.12, 0.3), form: [[260, 90, 1.2], [620, 170, 0.35]], noise: 0.22, rasp: [24, 0.4], jit: 0.15 }, r), 0.18, voice({ dur: 0.4, f: () => 74, env: hump(0.4, 0.1, 0.2), form: [[240, 90, 1.2]], noise: 0.22, rasp: [24, 0.4] }, r)); },
  elephant: (r, k) => (k ? voice({ dur: 1.5, f: (t) => 330 + 260 * smooth(0, 0.25, t) - 130 * smooth(0.8, 1.5, t) + 18 * Math.sin(t * 44), env: hump(1.5, 0.06, 0.5), form: [[720, 160, 1], [1500, 260, 0.9], [2900, 500, 0.5]], noise: 0.35, rasp: [58, 0.35], jit: 0.18, bright: 0.85, drive: 2.6 }, r) : voice({ dur: 2.8, f: (t) => 26 + 7 * Math.sin(t * 1.4), env: hump(2.8, 0.5, 1.1), form: [[62, 26, 2.2], [130, 50, 1], [260, 90, 0.3]], noise: 0.05, jit: 0.08, bright: 0.6 }, r)),
  capybara: (r, k) => (k ? cat(voice({ dur: 0.2, f: (t) => 340 - 500 * t, env: hump(0.2, 0.01, 0.13), form: [[820, 200, 1], [1700, 300, 0.5]], noise: 0.45, rasp: [60, 0.4] }, r), 0.1) : cat(...Array.from({ length: 5 }, () => [voice({ dur: 0.09, f: (t) => 640 + 1500 * t, env: hump(0.09, 0.01, 0.05), form: [[1100, 220, 1], [2200, 300, 0.4]], noise: 0.08 }, r), 0.05 + r() * 0.05]).flat())),
  tapir: (r) => cat(whistle(0.62, (t) => 1750 + 950 * smooth(0, 0.3, t) - 500 * smooth(0.36, 0.62, t), r, undefined, 0.1, 0.1), 0.06, whistle(0.25, (t) => 2300 - 1800 * t, r, undefined, 0.1, 0.1)),
  hog: (r, k) => (k ? voice({ dur: k === 3 ? 0.8 : 0.42, f: (t) => 620 + 500 * Math.sin(t * 6), env: hump(k === 3 ? 0.8 : 0.42, 0.02, 0.18), form: [[1050, 200, 1], [2300, 350, 0.8]], noise: 0.35, rasp: [80, 0.55], jit: 0.25, bright: 0.8 }, r) : cat(...Array.from({ length: 3 }, () => [voice({ dur: 0.13, f: () => 92 + 25 * r(), env: hump(0.13, 0.015, 0.08), form: [[340, 110, 1], [840, 200, 0.6]], noise: 0.45, rasp: [38, 0.7], jit: 0.2 }, r), 0.07 + 0.09 * r()]).flat())),
  deer: (r, k) => voice({ dur: k ? 0.3 : 0.7, f: (t) => (k ? 620 + 380 * smooth(0, 0.06, t) - 420 * smooth(0.1, 0.3, t) : 210 + 120 * Math.sin(t * 4.4)), env: hump(k ? 0.3 : 0.7, 0.012, k ? 0.16 : 0.35), form: [[900, 180, 1], [1900, 300, 0.6]], noise: 0.18, rasp: [46, 0.25], bright: 0.75, jit: 0.12 }, r),
  bear: (r, k) => (k ? roar(r, 135, 0.85, [[480, 160, 1], [1150, 260, 0.6]], 30) : cat(...Array.from({ length: 3 }, () => [burst(0.2, 900, 420, hump(0.2, 0.03, 0.12), r, 0.9), 0.12]).flat())),
  croc: (r, k) => (k ? burst(1.2, 2600, 1500, hump(1.2, 0.1, 0.6), r, 0.9) : voice({ dur: 1.9, f: (t) => 48 + 14 * Math.sin(t * 2), env: (t) => hump(1.9, 0.25, 0.7)(t) * (0.55 + 0.45 * Math.sin(t * 52)), form: [[115, 45, 1.6], [300, 100, 0.8], [640, 170, 0.3]], noise: 0.25, rasp: [22, 0.5], jit: 0.2 }, r)),
  spider: (r, k) => (k ? cat(...Array.from({ length: 6 }, () => [voice({ dur: 0.07, f: () => 720 + 200 * r(), env: hump(0.07, 0.006, 0.045), form: [[1300, 220, 1], [2700, 350, 0.6]], noise: 0.25, bright: 0.85 }, r), 0.05]).flat()) : voice({ dur: 1.25, f: (t) => 1050 + 260 * Math.sin(t * 58) * smooth(0, 0.2, t) - 340 * (t / 1.25), env: hump(1.25, 0.06, 0.5), form: [[1500, 250, 1], [3000, 400, 0.5]], noise: 0.08, bright: 0.7 }, r)),
  macaque: (r, k) => (k ? cat(...Array.from({ length: 4 }, () => [voice({ dur: 0.1, f: (t) => 520 + 700 * t, env: hump(0.1, 0.006, 0.06), form: [[1250, 200, 1], [2600, 400, 0.7]], noise: 0.5, rasp: [95, 0.5], bright: 0.9 }, r), 0.07]).flat()) : voice({ dur: 0.42, f: (t) => 520 + 330 * Math.sin(t * 7.2), env: hump(0.42, 0.05, 0.16), form: [[820, 170, 1], [1750, 260, 0.5]], noise: 0.06, bright: 0.55 }, r)),
  macaw: (r, k) => cat(...Array.from({ length: k ? 4 : 2 }, () => [voice({ dur: 0.36, f: (t) => 620 + 240 * Math.sin(t * 8.5) + 60 * Math.sin(t * 190), env: hump(0.36, 0.02, 0.14), form: [[1650, 260, 1], [3100, 420, 0.9], [4700, 700, 0.4]], noise: 0.5, rasp: [105, 0.75], jit: 0.35, bright: 0.95, drive: 2.6 }, r), 0.1 + 0.12 * r()]).flat()),
  parrot: (r, k) => (k ? cat(...Array.from({ length: 3 }, () => [voice({ dur: 0.2, f: (t) => 1250 + 900 * Math.sin(t * 15), env: hump(0.2, 0.01, 0.1), form: [[2300, 350, 1], [4100, 600, 0.7]], noise: 0.35, rasp: [130, 0.5], bright: 0.9 }, r), 0.07]).flat()) : cat(whistle(0.2, (t) => 1700 + 3800 * t, r), 0.05, whistle(0.3, (t) => 2700 - 2700 * t + 130 * Math.sin(t * 80), r), 0.09, whistle(0.13, () => 3100, r))),
  hornbill: (r) => cat(...Array.from({ length: 3 }, (_, i) => [voice({ dur: 0.33, f: (t) => 260 + 90 * smooth(0, 0.08, t) - 60 * smooth(0.2, 0.33, t) + i * 12, env: hump(0.33, 0.015, 0.15), form: [[720, 150, 1.1], [1500, 240, 0.8], [2700, 400, 0.4]], noise: 0.22, rasp: [66, 0.5], bright: 0.8 }, r), 0.24]).flat()),
  viper: (r) => burst(1.9, 2300, 2900, (t) => hump(1.9, 0.25, 0.6)(t) * (0.7 + 0.3 * Math.sin(t * 9)), r, 1), cobra: (r) => burst(1.4, 900, 1200, (t) => hump(1.4, 0.18, 0.5)(t) * (0.75 + 0.25 * Math.sin(t * 60)), r, 0.7),
  frog: (r) => { const f = 1500 + 1900 * r(), n = 3 + Math.floor(r() * 6), low = r() < 0.4; return low ? cat(...Array.from({ length: 2 }, () => [voice({ dur: 0.24, f: () => 130, env: hump(0.24, 0.03, 0.1), form: [[540, 110, 1], [1400, 220, 0.5]], noise: 0.1, rasp: [52, 0.8] }, r), 0.16]).flat()) : cat(...Array.from({ length: n }, () => [whistle(0.055, (t) => f * (1 + 0.8 * t), r, hump(0.055, 0.006, 0.03), 0.2), 0.05]).flat()); },
};
export const CALL_IDS = Object.keys(CALLS);
export function call(id: string, kind: number, variant: number): Float32Array { const y = kind >= 10; return finish((CALLS[id] ?? CALLS.frog)(rng(variant * 977 + id.length * 31 + kind), y ? kind - 10 : kind)); }

/** Unseen songbirds by region: 0 Amazon, 1 Congo, 2 Asia. */
export function song(region: number, v: number): Float32Array {
  const r = rng(v * 131 + region * 7919), k = Math.floor(r() * 5), b = 1500 + 2300 * r();
  if (region === 0 && k === 0) return finish(cat(whistle(0.16, (t) => 1200 + 2500 * t, r), 0.03, whistle(0.52, (t) => 2900 - 900 * smooth(0, 0.3, t), r, undefined, 0.3))); // piha-like
  if (region === 1 && k === 0) return finish(cat(...Array.from({ length: 5 }, (_, i) => [whistle(0.17, () => 640 - i * 26, r, undefined, 0.05), 0.13]).flat())); // dove
  if (region === 2 && k === 0) return finish(cat(...Array.from({ length: 9 }, (_, i) => [whistle(0.11, (t) => 900 + i * 85 + 500 * t, r, undefined, 0.1), 0.05]).flat())); // barbet and gibbon-like rise
  if (k === 1) return finish(cat(...Array.from({ length: 4 + Math.floor(r() * 8) }, () => [whistle(0.05 + 0.05 * r(), (t) => b * (1 + (r() < 0.5 ? 2 : -2) * t), r), 0.03 + 0.05 * r()]).flat()));
  if (k === 2) return finish(whistle(0.9, (t) => b + 420 * Math.sin(t * 75) * smooth(0, 0.3, t), r)); if (k === 3) return finish(cat(whistle(0.28, (t) => b * (1 - 0.45 * t), r), 0.11, whistle(0.38, (t) => b * 0.72 * (1 + 0.3 * t), r)));
  return finish(cat(...Array.from({ length: 3 }, (_, i) => [whistle(0.13, () => b * (1 + i * 0.13), r), 0.05]).flat()));
}
/** Endless layers, made to loop without a click. */
export function layer(id: string): Float32Array {
  const D = id === 'cricket' || id === 'frogs' ? 9 : 7, n = SR * D, x = Math.floor(SR * 0.5), o = new Float32Array(n + x), r = rng(id.length * 997 + id.charCodeAt(0)); let a = 0, b = 0, c = 0, d = 0, brown = 0;
  const svf = (s: number, f: number, q: number) => { const w = 2 * Math.sin((3.14159 * Math.min(f, SR / 6.5)) / SR); a += w * b; b += w * (s - a - q * b); return b; }; const ev: { t: number; f: number; k: number }[] = [];
  if (id === 'cricket') for (let i = 0; i < 6; i++) ev.push({ t: r(), f: 3900 + 900 * r(), k: 0.32 + 0.35 * r() }); if (id === 'frogs') for (let i = 0; i < 46; i++) mixIn(o, call('frog', 0, i + 1), r() * (D - 1), 0.1 + 0.25 * r() * r());
  for (let i = 0; i < o.length; i++) {
    const t = i / SR, w = r() * 2 - 1; switch (id) {
      case 'cicada': { const s = svf(w, 4700, 0.22), am = 0.5 + 0.5 * Math.sin(t * 6.283 * 118), sw = 0.55 + 0.45 * Math.sin(t * 0.898 * 2); o[i] = s * am * sw + 0.25 * Math.sin(t * 6.283 * 5300) * am * (0.5 + 0.5 * Math.sin(t * 1.795)); break; }
      case 'cricket': { let s = 0; for (const e of ev) { const p = (t / e.k + e.t) % 1, q = (p * 5.2) % 1; if (p < 0.58) s += Math.sin(t * 6.283 * e.f) * Math.sin(q * 3.1416) ** 2 * 0.2; } o[i] = s; break; }
      case 'wind': { brown = brown * 0.996 + w * 0.05; c += (brown - c) * 0.2; const hiss = svf(w, 1500 + 600 * Math.sin(t * 1.795), 0.9); o[i] = c * 0.6 + hiss * 0.16 * (0.7 + 0.3 * Math.sin(t * 0.898 * 3)); break; }
      case 'rain': { const h = svf(w, 3100, 1.1); if (r() < 0.004) d = 1; d *= 0.985; o[i] = h * 0.3 + d * w * 0.55; break; }
      case 'river': { brown = brown * 0.99 + w * 0.09; const g = svf(w, 620 + 260 * Math.sin(t * 4.488) + 180 * Math.sin(t * 11.67), 0.5); c = c * 0.999 + (r() - 0.5) * 0.03; o[i] = brown * 0.35 + g * (0.3 + c); break; }
      case 'fall': { brown = brown * 0.985 + w * 0.12; o[i] = brown * 0.6 + svf(w, 1300, 1.2) * 0.3; break; }
      case 'under': { brown = brown * 0.997 + w * 0.04; if (r() < 0.00022) { d = 1; c = 300 + 700 * r(); } d *= 0.9993; o[i] = brown * 0.5 + Math.sin(t * 6.283 * c * (1 + (1 - d) * 0.8)) * d * 0.13; break; }
      case 'flies': o[i] = Math.sin(t * 6.283 * (190 + 14 * Math.sin(t * 5.4))) * 0.3 + Math.sin(t * 6.283 * (236 + 20 * Math.sin(t * 7.2))) * 0.25; break;
    }
  }
  const out = o.slice(0, n); for (let i = 0; i < x; i++) { const k = i / x; out[i] = o[i] * Math.sqrt(k) + o[n + i] * Math.sqrt(1 - k); } return finish(out, 0.7, true);
}
export const LAYERS = ['cicada', 'cricket', 'frogs', 'wind', 'rain', 'river', 'fall', 'under', 'flies'];
/** Short effects. v picks a variation. */
export function fx(id: string, v: number): Float32Array {
  const r = rng(v * 53 + id.length * 101 + id.charCodeAt(1)); switch (id) {
    case 'leaf': { const o = new Float32Array(SR * 0.26); for (let i = 0; i < 9; i++) mixIn(o, burst(0.035, 2400 + 2600 * r(), 1800, (t) => Math.exp(-t * 110), r, 0.7), r() * 0.17, 0.3 + 0.7 * r()); mixIn(o, burst(0.09, 190, 90, (t) => Math.exp(-t * 45), r, 0.5), 0, 0.8); return finish(o); }
    case 'mud': return finish(mixIn(burst(0.24, 700, 260, (t) => Math.exp(-t * 20), r, 0.4), burst(0.08, 1700, 900, (t) => Math.exp(-t * 60), r, 0.5), 0.09, 0.5)); case 'grass': return burst(0.2, 3400, 2200, hump(0.2, 0.05, 0.12), r, 1.1); case 'rock': return finish(mixIn(burst(0.09, 1500, 700, (t) => Math.exp(-t * 80), r, 0.4), burst(0.06, 230, 120, (t) => Math.exp(-t * 60), r, 0.4), 0, 0.9));
    case 'splash': { const o = burst(0.75, 1900, 600, (t) => Math.exp(-t * 6) * smooth(0, 0.02, t), r, 0.8), b = new Float32Array(o.length); for (let i = 0; i < 8; i++) mixIn(b, whistle(0.07, (t) => 420 + 500 * r() + 3500 * t, r, (t) => Math.exp(-t * 45)), 0.1 + r() * 0.5, 0.16); return finish(mixIn(o, b, 0)); }
    case 'plop': return finish(mixIn(whistle(0.16, (t) => 330 + 2600 * t, r, (t) => Math.exp(-t * 26)), burst(0.12, 1800, 900, (t) => Math.exp(-t * 40), r), 0, 0.3)); case 'wade': return burst(0.42, 900, 500, hump(0.42, 0.07, 0.26), r, 0.6);
    case 'thud': return burst(0.2, 170, 70, (t) => Math.exp(-t * 26), r, 0.35); case 'knock': return finish(mixIn(whistle(0.12, () => 340 + 160 * r(), r, (t) => Math.exp(-t * 48), 0.5), burst(0.03, 1700, 900, (t) => Math.exp(-t * 130), r), 0, 0.6));
    case 'rustle': { const o = new Float32Array(SR * 0.9); for (let i = 0; i < 34; i++) mixIn(o, burst(0.05, 2200 + 3400 * r(), 2400, (t) => Math.exp(-t * 70), r, 0.8), r() * 0.75, r()); return finish(o); }
    case 'wing': { const o = new Float32Array(SR * 0.8); for (let i = 0; i < 6; i++) mixIn(o, burst(0.085, 850, 380, hump(0.085, 0.02, 0.05), r, 0.6), i * 0.115, 1 - i * 0.12); return finish(o); } case 'throw': return burst(0.24, 700, 1700, hump(0.24, 0.09, 0.1), r, 0.6); case 'eat': { const o = new Float32Array(SR * 0.7); for (let i = 0; i < 4; i++) mixIn(o, burst(0.09, 1500, 800, (t) => Math.exp(-t * 38), r, 0.4), i * 0.17, 0.6 + 0.4 * r()); return finish(o); }
    case 'sip': { const o = new Float32Array(SR * 0.8); for (let i = 0; i < 4; i++) mixIn(o, whistle(0.08, (t) => 480 + 220 * r() + 1500 * t, r, (t) => Math.exp(-t * 32)), i * 0.18, 0.7); return finish(o); }
    case 'thunder': { const n = SR * 6, o = new Float32Array(n); let a = 0, b = 0, e = 1; for (let i = 0; i < n; i++) { const t = i / SR; if (r() < 0.00025) e = Math.min(1.5, e + 0.7 * r()); e *= 0.99994; a += (r() * 2 - 1 - a) * 0.05; b += (a - b) * 0.05; o[i] = (b * 3 + (t < 0.35 ? (r() - 0.5) * 0.3 * Math.exp(-t * 9) : 0)) * e * Math.exp(-t * 0.55) * smooth(0, 0.03, t); } return finish(o); }
  } return new Float32Array(SR * 0.05);
}
void clamp;
