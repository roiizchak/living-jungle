import { lerp, smooth, type Rng } from '../sim/rng';
/** The voice model. A source (vocal folds or syrinx: pulses with jitter, shimmer, period doubling and chaos, plus turbulence that follows the pulses) goes through a throat (a spectrum that moves in time, minimum phase, scaled by body size). Mono, 32 kHz. */
export const SR = 32000;
/** A constant, or points [share of the note 0..1, value] joined by a soft curve that never overshoots. */
export type Curve = number | [number, number][];
const steep = (c: [number, number][], i: number) => (c[i][1] - c[i - 1][1]) / Math.max(1e-6, c[i][0] - c[i - 1][0]);
/** Slope at a point: flat at a top or a bottom, between its neighbours otherwise. */
const slope = (c: [number, number][], i: number) => { if (i === 0) return steep(c, 1); if (i === c.length - 1) return steep(c, i); const a = steep(c, i), b = steep(c, i + 1); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
export const at = (c: Curve, x: number): number => { if (typeof c === 'number') return c; const n = c.length; if (x <= c[0][0]) return c[0][1]; for (let i = 1; i < n; i++) if (x <= c[i][0]) { const h = Math.max(1e-6, c[i][0] - c[i - 1][0]), t = (x - c[i - 1][0]) / h, u = 1 - t; return c[i - 1][1] * u * u * (1 + 2 * t) + c[i][1] * t * t * (3 - 2 * t) + h * t * u * (u * slope(c, i - 1) - t * slope(c, i)); } return c[n - 1][1]; };
/** Loudness of a throat in dB at a frequency. */
export type Throat = (hz: number) => number;
/** From measured third octaves (24 values from 63 Hz up). f0 = pitch of the measured sound when it was a clear tone: then a band holds one harmonic, not a stretch of noise. */
export const bands = (b: number[], f0 = 0): Throat => (f) => { const x = 3 * Math.log2(Math.max(20, f) / 63), i = Math.max(0, Math.min(22, Math.floor(x))), v = x <= 0 ? b[0] + x * 5 : x >= 23 ? b[23] - (x - 23) * 6 : lerp(b[i], b[i + 1], x - i); return v - 10 * Math.log10(f0 ? Math.max(1, (0.23 * f) / f0) : Math.max(20, f) / 1000); };
/** From resonances [Hz, width, dB]; slope in dB per octave above 200 Hz; little comes out far below the lowest one. */
export const tract = (list: [number, number, number][], slope = -6): Throat => { const low = 0.55 * Math.min(...list.map((q) => q[0])); return (f) => { let p = 1e-5; for (const [c, w, g] of list) { const q = (f - c) / (w * 0.5); p += 10 ** (g / 10) / (1 + q * q); } return 10 * Math.log10(p) + slope * Math.max(-1, Math.log2(Math.max(20, f) / 200)) - 12 * Math.max(0, Math.log2(low / f)); }; };
/** Sharper resonances on top of a throat: [Hz, width, dB]. */
export const peaks = (t: Throat, list: [number, number, number][]): Throat => (f) => { let s = t(f); for (const [c, w, g] of list) { const q = (f - c) / (w * 0.5); s += g / (1 + q * q); } return s; };
/** Resonances of a tube of this length in metres, closed at one end; open 0..1 moves the lowest one up as the mouth opens. */
export const tube = (m: number, open = 0.5, slope = -7): Throat => tract([1, 3, 5, 7, 9].map((n) => { const f = ((n * 350) / (4 * m)) * (n === 1 ? 0.7 + 0.6 * open : 1); return [f, 60 + f * 0.09, 0] as [number, number, number]; }), slope);

/** What makes one animal's voice its own; the same in all its calls. body = its real size against the average, 0 = not known. */
export interface Person { size: number; pitch: number; rough: number; pace: number; c: [number, number, number, number] }
export const person = (r: Rng, young: boolean, body = 0): Person => { const g = () => r() + r() - 1, s = body ? body * (1 + 0.03 * g()) : 1 + 0.09 * g(); return { size: s * (young ? 0.62 : 1), pitch: (1 - 0.8 * (s - 1)) * (1 + 0.07 * g()) * (young ? 1.55 : 1), rough: (0.8 + 0.45 * r()) * (young ? 0.75 : 1), pace: (1 + 0.1 * g()) * (young ? 0.85 : 1), c: [r() * 6.28, r() * 6.28, 1 + r(), 0.6 + r()] }; };

export interface Note {
  /** Length in seconds. */ d: number; /** Pitch in Hz. */ f: Curve; /** Loudness. */ a?: Curve; /** Throat, or throats at moments 0..1. */ e: Throat | [number, Throat][];
  /** Share of breath noise 0..1. */ n?: Curve; /** How much the noise follows the pulses. */ gate?: number; jit?: number; shim?: number; /** Period doubling 0..1. */ sub?: Curve; /** Chaos 0..1. */ chaos?: Curve;
  /** Flutter of the loudness: [times per second, depth]. */ am?: [Curve, Curve]; /** Second source: [pitch ratio, share]. */ two?: [Curve, number]; /** Seconds to rise and to fade. */ on?: number; off?: number;
}
const W = 1024, N = W * 2, CO = Float64Array.from({ length: W }, (_, k) => Math.cos((2 * Math.PI * k) / N)), SI = Float64Array.from({ length: W }, (_, k) => -Math.sin((2 * Math.PI * k) / N)), HANN = Float64Array.from({ length: W }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W));
const REV = Uint16Array.from({ length: N }, (_, i) => { let q = 0; for (let b = 1; b < N; b <<= 1) q = (q << 1) | (i & b ? 1 : 0); return q; });
/** Fourier transform of N points in place; call with (im, re) for the way back (times N). */
function fft(re: Float64Array, im: Float64Array) { for (let i = 0; i < N; i++) { const j = REV[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let h = 1, st = N >> 1; h < N; h <<= 1, st >>= 1) for (let i = 0; i < N; i += h * 2) for (let k = 0, t = 0; k < h; k++, t += st) { const a = i + k, b = a + h, x = re[b] * CO[t] - im[b] * SI[t], y = re[b] * SI[t] + im[b] * CO[t]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
/** Log amplitude and phase of a throat with the shortest possible ringing. */
function shape(e: Throat, p: Person): [Float64Array, Float64Array] {
  const re = new Float64Array(N), im = new Float64Array(N); for (let k = 0; k <= N / 2; k++) { const f = Math.max(12, ((k * SR) / N) * p.size), l = Math.log2(f), v = (e(f) + p.c[2] * Math.sin(l * 2.3 + p.c[0]) + p.c[3] * Math.sin(l * 5.1 + p.c[1])) * 0.11513 - (k ? 0 : 5); re[k] = v; re[(N - k) % N] = v; }
  fft(re, im); for (let k = 0; k < N; k++) { const g = k === 0 || k === N / 2 ? 1 : k < N / 2 ? 2 : 0; re[k] *= g / N; im[k] = 0; } fft(re, im); return [re, im];
}
/** One note of a voice, with loudness 1 where a = 1. */
export function note(v: Note, p: Person, r: Rng): Float32Array {
  const d = Math.max(0.012, v.d * p.pace * (0.95 + 0.1 * r())), n = Math.floor(d * SR), src = new Float32Array(n + W), g = () => (r() + r() + r() - 1.5) * 1.6, ns = v.n ?? 0.1, jit = (v.jit ?? 0.012) * p.rough, shim = (v.shim ?? 0.08) * p.rough, gate = v.gate ?? 0.3, tune = p.pitch * (0.98 + 0.04 * r());
  let ph = r(), ph2 = r(), per = 1, per2 = 1, cyc = 0, f = 100, nz = 0, tone = 1, sub = 0, ch = 0, since = 1, slow = 0, slow2 = 0, am = 1, aph = r(), decay = 1;
  for (let i = 0; i < n; i++) {
    if ((i & 15) === 0) { const x = i / n; slow += (g() - slow) * 0.01; slow2 += (slow - slow2) * 0.02; f = Math.max(4, at(v.f, x) * tune * (1 + slow2 * 0.35)); const q = Math.min(1, at(ns, x)); nz = Math.sqrt(q); tone = Math.sqrt(1 - q); sub = at(v.sub ?? 0, x) * Math.min(1.3, p.rough); ch = Math.min(1, at(v.chaos ?? 0, x) * p.rough); decay = Math.exp((-3.2 * f) / SR); if (v.am) { aph = (aph + (at(v.am[0], x) * 16) / SR) % 1; am = 1 - at(v.am[1], x) * (0.5 - 0.5 * Math.cos(6.28318 * aph)); } }
    since *= decay; ph += (f * per) / SR;
    if (ph >= 1) { ph -= 1; cyc++; const odd = cyc & 1; per = Math.max(0.35, 1 + jit * g() + ch * 0.75 * (r() - 0.5) + sub * (odd ? 0.07 : -0.07)); const amp = Math.max(0, (1 + shim * g() + ch * 0.7 * (r() - 0.5)) * (odd ? 1 - 0.75 * sub : 1)), q = Math.min(1, ph / ((f * per) / SR)), A = Math.sqrt(SR / f) * amp * tone * am; src[i] += A * (1 - q); if (i) src[i - 1] += A * q; since = 1; }
    if (v.two) { const f2 = f * at(v.two[0], i / n); ph2 += (f2 * per2) / SR; if (ph2 >= 1) { ph2 -= 1; per2 = 1 + jit * g() + ch * 0.6 * (r() - 0.5); src[i] += Math.sqrt(SR / f2) * v.two[1] * tone * am; } }
    if (nz) src[i] += g() * 1.25 * nz * am * (1 - gate + gate * 1.8 * since);
  }
  const keys: [number, Throat][] = typeof v.e === 'function' ? [[0, v.e]] : v.e, H = keys.map(([x, e]) => [x, shape(e, p)] as const), y = new Float32Array(n + N * 2), re = new Float64Array(N), im = new Float64Array(N), hop = W / 2;
  // Two frames at a time: the throat is real in time, so one frame goes through as the real part and the next as the imaginary part.
  for (let s = -hop; s < n; s += W) {
    re.fill(0); im.fill(0); for (let i = 0; i < W; i++) { const a = s + i, b = a + hop; if (a >= 0 && a < n) re[i] = src[a] * HANN[i]; if (b >= 0 && b < n) im[i] = src[b] * HANN[i]; }
    fft(re, im); const x = (s + W * 0.75) / n; let j = 0; while (j < H.length - 1 && x > H[j + 1][0]) j++; const A = H[j][1], B = H[Math.min(H.length - 1, j + 1)][1], q = j < H.length - 1 ? Math.max(0, Math.min(1, (x - H[j][0]) / (H[j + 1][0] - H[j][0]))) : 0;
    for (let k = 0; k < N; k++) { const m = Math.exp(A[0][k] + (B[0][k] - A[0][k]) * q), t = A[1][k] + (B[1][k] - A[1][k]) * q, c = m * Math.cos(t), z = m * Math.sin(t), a = re[k], b = im[k]; re[k] = a * c - b * z; im[k] = a * z + b * c; }
    fft(im, re); for (let i = 0; i < N; i++) { const a = s + i; if (a >= 0) { y[a] += re[i]; y[a + hop] += im[i]; } }
  }
  let e = 0; for (let i = 0; i < n; i++) e += y[i] * y[i]; const k = 1 / Math.sqrt(e / n + 1e-20), o = y.slice(0, n), on = Math.max(8, (v.on ?? 0.012) * SR), off = Math.max(8, (v.off ?? 0.03) * SR); for (let i = 0; i < n; i++) o[i] *= k * at(v.a ?? 1, i / n) * Math.min(1, i / on) * Math.min(1, (n - 1 - i) / off); return o;
}

/** Remove offset, scale to a safe peak, fade the ends. */
export function finish(o: Float32Array, peak = 0.89, loop = false): Float32Array { let m = 0, a = 0; for (const x of o) a += x; a /= o.length; for (let i = 0; i < o.length; i++) { o[i] -= a; m = Math.max(m, Math.abs(o[i])); } const k = m > 1e-6 ? peak / m : 0, f = loop ? 0 : Math.min(260, o.length >> 2); for (let i = 0; i < o.length; i++) o[i] *= k * (f ? Math.min(1, i / f, (o.length - 1 - i) / f) : 1); return o; }
export const hump = (d: number, a = 0.1, r = 0.4) => (t: number) => smooth(0, a, t) * smooth(d, d - r, t);
/** Sounds and pauses in seconds, one after the other. */
export const join = (...p: (Float32Array | number)[]) => { const n = p.reduce<number>((s, q) => s + (typeof q === 'number' ? Math.floor(q * SR) : q.length), 0), o = new Float32Array(n); let i = 0; for (const q of p) { if (typeof q === 'number') i += Math.floor(q * SR); else { o.set(q, i); i += q.length; } } return o; };
export const mixIn = (o: Float32Array, q: Float32Array, at: number, g = 1) => { const s = Math.floor(at * SR); for (let i = 0; i < q.length && s + i < o.length; i++) if (s + i >= 0) o[s + i] += q[i] * g; return o; };
export const scale = (o: Float32Array, k: number) => o.map((x) => x * k);
type F = (t: number) => number;
/** Pure whistle or chirp with a little breath. */
export function whistle(d: number, f: F, r: Rng, env: F = hump(d, 0.02, 0.05), harm = 0.15, breath = 0.03): Float32Array { const n = Math.floor(d * SR), o = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += (6.28318 * f(t)) / SR; o[i] = (Math.sin(p) + harm * Math.sin(2 * p) + harm * 0.4 * Math.sin(3 * p) + (r() - 0.5) * breath) * env(t); } return finish(o); }
/** Filtered noise burst. */
export function burst(d: number, f0: number, f1: number, env: F, r: Rng, q = 0.35): Float32Array { const n = Math.floor(d * SR), o = new Float32Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = i / SR, f = 2 * Math.sin((3.14159 * Math.min(lerp(f0, f1, t / d), SR * 0.16)) / SR), x = r() * 2 - 1; a += f * b; const h = x - a - q * b; b += f * h; o[i] = b * env(t); } return finish(o); }
