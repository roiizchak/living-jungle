import { rng, smooth } from '../sim/rng';
import { burst, finish, hump, join as cat, mixIn, SR, whistle } from './voice';
import { call } from './calls';
/** Every sound is computed here, sample by sample. Mono, 32 kHz. Animal voices: voice.ts (model) and calls.ts (species). */
export { SR, call }; export { CALL_IDS } from './calls';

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
  const D = id === 'cricket' || id === 'frogs' || id === 'fall' || id === 'lap' ? 9 : 7, n = SR * D, x = Math.floor(SR * 0.5), o = new Float32Array(n + x), r = rng(id.length * 997 + id.charCodeAt(0)); let a = 0, b = 0, c = 0, d = 0, brown = 0, a2 = 0, b2 = 0, deep = 0;
  const svf = (s: number, f: number, q: number) => { const w = 2 * Math.sin((3.14159 * Math.min(f, SR / 6.5)) / SR); a += w * b; b += w * (s - a - q * b); return b; }, svf2 = (s: number, f: number, q: number) => { const w = 2 * Math.sin((3.14159 * Math.min(f, SR / 6.5)) / SR); a2 += w * b2; b2 += w * (s - a2 - q * b2); return b2; };
  // Cicadas: each one clicks its drum 90-190 times a second at its own pitch, and swells on its own. Crickets: chirps of 3-5 pulses, and katydids that rasp higher up.
  const ev: { t: number; f: number; k: number; g: number; m: number }[] = []; if (id === 'cicada') for (let i = 0; i < 7; i++) ev.push({ t: r(), f: 3600 + 3400 * r(), k: 90 + 100 * r(), g: 0.12 + 0.2 * r(), m: 1 + Math.floor(r() * 3) }); if (id === 'cricket') for (let i = 0; i < 9; i++) ev.push({ t: r(), f: i < 6 ? 3600 + 1500 * r() : 7200 + 2600 * r(), k: i < 6 ? 0.34 + 0.5 * r() : 0.9 + 0.8 * r(), g: i < 6 ? 0.07 + 0.15 * r() : 0.04 + 0.05 * r(), m: i < 6 ? 3 + Math.floor(r() * 3) : 14 });
  // The night choir: some callers near, many far; each keeps its own beat.
  if (id === 'frogs') for (let i = 0; i < 17; i++) { const sp = ['greenfrog', 'greenfrog', 'dartfrog2', 'brownfrog', 'brownfrog', 'greenfrog'][i % 6], g = 0.05 + 0.4 * r() ** 3, gap = 0.8 + 1.7 * r(); let t = r() * gap; for (let j = 0; t < D + 0.4; j++) { mixIn(o, call(sp, 0, i + 3, j % 3), t, g); t += gap * (0.85 + 0.3 * r()); } }
  const laps = id === 'lap' ? Array.from({ length: 11 }, () => [r() * D, 0.35 + 0.65 * r(), 0.25 + 0.4 * r()]) : []; for (const [t, g, w] of laps) { const s = burst(w + 0.3, 330 + 300 * r(), 700, (q) => smooth(0, w * 0.4, q) * smooth(w + 0.3, w * 0.4, q), r, 0.7); mixIn(o, s, t, g * 0.5); for (let i = 0; i < 4; i++) mixIn(o, whistle(0.06, ((f) => (q: number) => f + 2600 * q)(300 + 500 * r()), r, (q) => Math.exp(-q * 55)), t + w * (0.3 + 0.8 * r()), 0.1 * g * r()); }
  for (let i = 0; i < o.length; i++) {
    const t = i / SR, w = r() * 2 - 1; switch (id) {
      case 'cicada': { let s = 0; for (const e of ev) { const p = (t * e.k + e.t) % 1, swell = 0.12 + 0.88 * (0.5 + 0.5 * Math.sin(t * 0.8976 * e.m + e.t * 6.28)) ** 2; s += Math.sin(t * 6.28318 * e.f + e.t * 9) * Math.exp(-p * 3.6) * e.g * swell; } o[i] = s + svf(w, 5200, 0.5) * 0.05; break; }
      case 'cricket': { let s = 0; for (const e of ev) { const p = (t / e.k + e.t) % 1, on = e.m > 9 ? 0.45 : 0.5, q = (p / on) * e.m; if (p < on) s += Math.sin(t * 6.28318 * e.f) * Math.sin((q % 1) * 3.1416) ** 2 * e.g * (0.6 + 0.4 * Math.sin((p / on) * 3.14)); } o[i] = s; break; }
      case 'wind': { brown = brown * 0.996 + w * 0.05; c += (brown - c) * 0.2; const hiss = svf(w, 1500 + 600 * Math.sin(t * 1.795), 0.9); o[i] = c * 0.6 + hiss * 0.16 * (0.7 + 0.3 * Math.sin(t * 0.898 * 3)); break; }
      case 'rain': { const h = svf(w, 3100, 1.1); if (r() < 0.004) d = 1; d *= 0.985; o[i] = h * 0.3 + d * w * 0.55; break; }
      case 'river': { brown = brown * 0.99 + w * 0.09; const g = svf(w, 620 + 260 * Math.sin(t * 4.488) + 180 * Math.sin(t * 11.67), 0.5); c = c * 0.999 + (r() - 0.5) * 0.03; o[i] = brown * 0.35 + g * (0.3 + c); break; }
      // A wide calm river: a low slow breath without babble.
      case 'wide': { brown = brown * 0.994 + w * 0.05; c += (brown - c) * 0.05; const g = svf(w, 300 + 90 * Math.sin(t * 0.8976), 0.8); o[i] = c * 1.1 + g * 0.1 * (0.7 + 0.3 * Math.sin(t * 1.795 + 1)); break; }
      case 'lap': break;
      // A fall: thumping water masses that come in lumps, over an even roar.
      case 'fall': { brown = brown * 0.985 + w * 0.12; if (r() < 0.0009) c = Math.min(1.6, c + 0.35 + 0.5 * r()); c *= 0.99985; o[i] = brown * (0.42 + 0.2 * c) + svf(w, 900, 1.1) * 0.24 + svf2(w, 2600, 1.3) * 0.08; break; }
      // The part you feel: only the big falls have it.
      case 'roar': { brown = brown * 0.9965 + w * 0.05; deep += (brown - deep) * 0.035; if (r() < 0.0005) c = Math.min(1.5, c + 0.6 * r()); c *= 0.9999; o[i] = deep * (0.8 + 0.5 * c) + svf(w, 120, 0.6) * 0.14; break; }
      // Spray and drops, heard close by.
      case 'spray': { if (r() < 0.01) d = 0.6 + 0.4 * r(); d *= 0.97; const h = svf(w, 4800, 1.2); o[i] = (w - b2) * 0.05 + h * (0.24 + 0.05 * Math.sin(t * 2.693)) + d * w * 0.12; svf2(w, 2200, 1); break; }
      case 'under': { brown = brown * 0.997 + w * 0.04; if (r() < 0.00022) { d = 1; c = 300 + 700 * r(); } d *= 0.9993; o[i] = brown * 0.5 + Math.sin(t * 6.283 * c * (1 + (1 - d) * 0.8)) * d * 0.13; break; }
      case 'flies': o[i] = Math.sin(t * 6.283 * (190 + 14 * Math.sin(t * 5.4))) * 0.3 + Math.sin(t * 6.283 * (236 + 20 * Math.sin(t * 7.2))) * 0.25; break;
    }
  }
  const out = o.slice(0, n); for (let i = 0; i < x; i++) { const k = i / x; out[i] = o[i] * Math.sqrt(k) + o[n + i] * Math.sqrt(1 - k); } return finish(out, 0.7, true);
}
export const LAYERS = ['cicada', 'cricket', 'frogs', 'wind', 'rain', 'river', 'wide', 'lap', 'fall', 'roar', 'spray', 'under', 'flies'];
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
    // Short dense answer of trunks and leaves, duller as it fades.
    case 'echo': { const n = Math.floor(SR * 1.5), o = new Float32Array(n); let a = 0; for (let i = Math.floor(SR * 0.012); i < n; i++) { const t = i / SR, w = (r() * 2 - 1) * (t < 0.12 ? (r() < 0.05 ? 3.5 : 0.25) : 1); a += (w - a) * (0.08 + 0.5 * Math.exp(-t * 3.5)); o[i] = a * Math.exp(-t * 4.4) * smooth(0.012, 0.05, t); } return finish(o, 0.25); }
    case 'jump': return finish(mixIn(burst(0.7, 2100, 500, (t) => Math.exp(-t * 7) * smooth(0, 0.004, t), r, 0.9), burst(0.16, 260, 90, (t) => Math.exp(-t * 22), r, 0.35), 0, 1.1));
    case 'thunder': { const n = SR * 6, o = new Float32Array(n); let a = 0, b = 0, e = 1; for (let i = 0; i < n; i++) { const t = i / SR; if (r() < 0.00025) e = Math.min(1.5, e + 0.7 * r()); e *= 0.99994; a += (r() * 2 - 1 - a) * 0.05; b += (a - b) * 0.05; o[i] = (b * 3 + (t < 0.35 ? (r() - 0.5) * 0.3 * Math.exp(-t * 9) : 0)) * e * Math.exp(-t * 0.55) * smooth(0, 0.03, t); } return finish(o); }
  } return new Float32Array(SR * 0.05);
}
