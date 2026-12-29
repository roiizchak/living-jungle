import { SPECIES } from './species';
import { WEATHERS, type WeatherId } from './sky';

export const QUALITIES = ['auto', 'low', 'full'] as const;
export interface Settings { volume: number; sens: number; fov: number; bob: boolean; calm: boolean; perf: boolean; /** Picture: by itself, low power, or full. */ quality: (typeof QUALITIES)[number] }
export const DEFAULTS: Settings = { volume: 0.8, sens: 1, fov: 72, bob: true, calm: false, perf: false, quality: 'auto' };
export interface Save { v: 1; seed: number; x: number; y: number; z: number; yaw: number; pitch: number; hour: number; day: number; weather: WeatherId; wet: number; paused: boolean; hand: { type: 'fruit' | 'stone'; tint: number; size: number } | null; trust: Record<string, number>; settings: Settings }
export const SAVE_KEY = 'living-jungle';
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Reads any text and always returns something usable. world = false when the place itself could not be read. */
export function readSave(raw: string | null, newSeed: () => number): { save: Save | null; settings: Settings; seed: number } {
  let o: any = null; try { o = raw ? JSON.parse(raw) : null; } catch { /* Broken text: try to rescue single settings below. */ const m = raw?.match(/"settings"\s*:\s*(\{[^{}]*\})/); if (m) try { o = { settings: JSON.parse(m[1]) }; } catch { o = null; } }
  if (typeof o !== 'object' || Array.isArray(o)) o = null; const s = o && typeof o.settings === 'object' && o.settings ? o.settings : {};
  const settings: Settings = { volume: num(s.volume, 0, 1, DEFAULTS.volume), sens: num(s.sens, 0.1, 4, DEFAULTS.sens), fov: num(s.fov, 50, 100, DEFAULTS.fov), bob: typeof s.bob === 'boolean' ? s.bob : DEFAULTS.bob, calm: typeof s.calm === 'boolean' ? s.calm : DEFAULTS.calm, perf: typeof s.perf === 'boolean' ? s.perf : DEFAULTS.perf, quality: QUALITIES.includes(s.quality) ? s.quality : DEFAULTS.quality };
  const ok = o && o.v === 1 && Number.isInteger(o.seed) && o.seed >= 0 && o.seed < 4294967296 && [o.x, o.z].every((q) => typeof q === 'number' && Number.isFinite(q) && Math.abs(q) < 1e6); if (!ok) return { save: null, settings, seed: Number.isInteger(o?.seed) && o.seed >= 0 && o.seed < 4294967296 ? o.seed : newSeed() };
  const trust: Record<string, number> = {}; if (o.trust && typeof o.trust === 'object') for (const p of SPECIES) if (typeof o.trust[p.id] === 'number') trust[p.id] = num(o.trust[p.id], -1, 1, 0);
  const h = o.hand, hand = h && (h.type === 'fruit' || h.type === 'stone') ? { type: h.type, tint: num(h.tint, 0, 1, 0.5), size: num(h.size, 0.02, 0.2, 0.055) } : null;
  return { settings, seed: o.seed, save: { v: 1, seed: o.seed, x: o.x, y: num(o.y, -1e4, 1e4, 0), z: o.z, yaw: num(o.yaw, -1e6, 1e6, 0), pitch: num(o.pitch, -1.55, 1.55, 0), hour: num(o.hour, 0, 23.999, 7), day: num(o.day, 0, 1e9, 0), weather: WEATHERS.includes(o.weather) ? o.weather : 'clear', wet: num(o.wet, 0, 1, 0), paused: o.paused === true, hand, trust, settings } };
}
