import { hash01, lerp, sat, smooth } from './rng';

export type WeatherId = 'clear' | 'cloudy' | 'mist' | 'rain' | 'storm';
export const WEATHERS: WeatherId[] = ['clear', 'cloudy', 'mist', 'rain', 'storm'];
interface Mix { cloud: number; rain: number; mist: number; wind: number }
const W: Record<WeatherId, Mix> = {
  clear: { cloud: 0.12, rain: 0, mist: 0, wind: 0.4 }, cloudy: { cloud: 0.75, rain: 0, mist: 0.1, wind: 0.65 }, mist: { cloud: 0.5, rain: 0, mist: 1, wind: 0.12 },
  rain: { cloud: 0.92, rain: 0.65, mist: 0.3, wind: 0.7 }, storm: { cloud: 1, rain: 1, mist: 0.2, wind: 1.25 },
};
/** What tends to follow what. */
const NEXT: Record<WeatherId, [WeatherId, number][]> = {
  clear: [['clear', 3], ['cloudy', 3], ['mist', 1]], cloudy: [['clear', 3], ['rain', 3], ['cloudy', 1]], mist: [['clear', 3], ['cloudy', 2]],
  rain: [['cloudy', 3], ['storm', 2], ['mist', 1]], storm: [['rain', 3], ['cloudy', 1]],
};
export const DAY_SECONDS = 24 * 60;

/** Time of day and weather. Plain numbers only, so tests can run it. */
export class Sky {
  hour = 7.2; day = 0; paused = false;
  weather: WeatherId = 'clear'; auto = true;
  cloud = 0.12; rain = 0; mist = 0; wind = 0.4; wet = 0;
  /** Seconds since the last lightning flash and its distance in metres. */
  flashAge = 99; flashDist = 1000; flashes = 0;
  private left = 200; private n = 0; private nextFlash = 8;
  constructor(public seed: number) {}
  set(w: WeatherId, now = false) { this.weather = w; this.left = 240; if (now) { Object.assign(this, W[w]); this.wet = W[w].rain > 0 ? 1 : 0; } }
  tick(dt: number) {
    if (!this.paused) { this.hour += (dt / DAY_SECONDS) * 24; if (this.hour >= 24) { this.hour -= 24; this.day++; } }
    if (this.auto && !this.paused) {
      this.left -= dt;
      if (this.left <= 0) {
        const o = NEXT[this.weather], tot = o.reduce((a, b) => a + b[1], 0);
        let r = hash01(this.seed, ++this.n, 5) * tot;
        for (const [w, p] of o) { r -= p; if (r <= 0) { this.weather = w; break; } }
        if (this.hour > 4.5 && this.hour < 7 && hash01(this.seed, this.n, 6) < 0.5 && W[this.weather].rain === 0) this.weather = 'mist';
        this.left = 110 + 190 * hash01(this.seed, this.n, 7);
      }
    }
    const t = W[this.weather], k = 1 - Math.exp(-dt / 14);
    this.cloud = lerp(this.cloud, t.cloud, k); this.mist = lerp(this.mist, t.mist, k); this.wind = lerp(this.wind, t.wind, k);
    this.rain = lerp(this.rain, t.rain * smooth(0.45, 0.8, this.cloud), k);
    // Wets in half a minute, dries over several.
    this.wet = this.rain > 0.05 ? Math.min(1, this.wet + dt * this.rain * 0.05) : Math.max(0, this.wet - dt / (this.isDay ? 200 : 420));
    this.flashAge += dt;
    if (this.weather === 'storm' && this.cloud > 0.85) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) { this.flashes++; this.flashAge = 0; this.flashDist = 300 + 3200 * hash01(this.seed, this.flashes, 9); this.nextFlash = 5 + 16 * hash01(this.seed, this.flashes, 8); }
    }
  }
  /** Sun height as sin(elevation). */
  get sunUp() { return Math.sin(((this.hour - 6) / 12) * Math.PI) * 0.97; }
  get isDay() { return this.sunUp > 0.02; }
  /** 0 at night, 1 in full day. */
  get light() { return smooth(-0.08, 0.25, this.sunUp) * (1 - 0.55 * this.cloud); }
  sunDir(): [number, number, number] { const a = ((this.hour - 6) / 12) * Math.PI, y = Math.sin(a) * 0.97, x = Math.cos(a), z = 0.32, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }
}

export interface Light { dir: number[]; sun: number[]; ambTop: number[]; ambBot: number[]; fog: number[]; zen: number[]; hor: number[]; disk: number[]; night: number; flash: number; fogDens: number; haze: number }
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => lerp(v, b[i], t));
const mul = (a: number[], k: number) => a.map((v) => v * k);
/** Colours of the light, from sun height, cloud and region mood [amazon, congo, asia]. */
export function lightOf(s: Sky, reg: number[], calmFlash = false): Light {
  const sd = s.sunDir(), e = sd[1], day = smooth(-0.1, 0.12, e), low = smooth(0.45, 0.02, e), moon: number[] = [-sd[0], Math.max(0.3, -sd[1]), sd[2] + 0.25], ml = Math.hypot(...moon);
  const c = s.cloud, isSun = e > -0.03, dir = isSun ? [sd[0], Math.max(sd[1], 0.09), sd[2]] : moon.map((v) => v / ml);
  const l = Math.hypot(...dir); dir.forEach((_, i) => (dir[i] /= l));
  const warm = mix([1, 0.93, 0.8], [1, 0.52, 0.2], low), dim = lerp(1, 0.05, smooth(0.25, 0.95, c));
  const handover = isSun ? smooth(-0.03, 0.07, e) : smooth(-0.03, -0.12, e);
  const sun = isSun ? mul(warm, 7.2 * handover * lerp(1, 0.55, low) * dim) : mul([0.5, 0.65, 1], 0.11 * handover * lerp(1, 0.12, c));
  const mood = mix(mix([1.0, 1.04, 0.96], [1.07, 1.0, 0.88], reg[1]), [0.93, 1.02, 1.08], reg[2]);
  const top = mix([0.012, 0.018, 0.036], mix(mix([0.52, 0.72, 1.05], [0.62, 0.5, 0.55], low), [0.62, 0.68, 0.74], c), day).map((v, i) => v * mood[i] * lerp(1, 0.62, c * s.rain));
  const bot = mix([0.004, 0.006, 0.008], mix([0.2, 0.22, 0.1], [0.16, 0.12, 0.08], low), day).map((v, i) => v * mood[i] * lerp(1, 0.7, c));
  const hor = mix([0.014, 0.022, 0.042], mix(mix([0.6, 0.74, 0.9], [1.25, 0.62, 0.3], low), [0.62, 0.67, 0.71], c), day), zen = mix([0.0035, 0.006, 0.017], mix(mix([0.11, 0.26, 0.66], [0.17, 0.22, 0.42], low), [0.42, 0.48, 0.55], c), day);
  const flash = s.flashAge < 0.6 ? Math.max(0, Math.sin(s.flashAge * (calmFlash ? 5 : 38)) * 0.5 + 0.5) * Math.exp(-s.flashAge * 5) * (calmFlash ? 0.12 : 1) * lerp(5, 1, sat(s.flashDist / 3000)) : 0;
  const dawn = smooth(4.8, 6, s.hour) * smooth(9, 6.6, s.hour), haze = sat(0.16 + 0.5 * dawn + s.mist * 0.85 + s.rain * 0.3 + s.wet * 0.12);
  return { dir, sun, ambTop: top, ambBot: bot, fog: mix(hor, top, 0.5).map((v, i) => v * mood[i]), zen, hor, disk: isSun ? mul(warm, 1.4 * handover * (1 - c * 0.8)) : [0, 0, 0], night: 1 - day, flash, fogDens: lerp(0.0022, 0.03, haze * haze), haze };
}
