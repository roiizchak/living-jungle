import { describe, expect, it } from 'vitest';
import { noInput } from '../src/sim/player';
import { Fingers, toPicture, touchHint } from '../src/ui/touch';
import { DEFAULTS, readSave } from '../src/sim/save';
import { halve } from '../src/workers/paint';
import { DEFS } from '../src/bodies/species';

const read = (f: Fingers) => { const i = noInput(); f.read(i); return i; };
describe('fingers', () => {
  it('stick: small way walks slowly, far runs, never faster than 1', () => {
    const f = new Fingers(() => {}); f.down(1, 'stick', 100, 300); expect(read(f).f).toBe(0); f.move(1, 100, 274); const a = read(f); expect(a.f).toBeGreaterThan(0.2); expect(a.f).toBeLessThan(0.7); expect(a.run).toBe(false);
    f.move(1, 160, 200); const b = read(f); expect(Math.hypot(b.f, b.r)).toBeCloseTo(1); expect(b.r).toBeGreaterThan(0); expect(b.run).toBe(true); f.up(1); expect(read(f)).toEqual(noInput());
  });
  it('a tap between two ticks counts for exactly one tick', () => { const f = new Fingers(() => {}); f.down(1, 'use', 0, 0); f.up(1); expect(read(f).use).toBe(true); expect(read(f).use).toBe(false); });
  it('in the turned picture the finger walks where it points', () => { /* down the upright screen is to the right in the picture, to the right is up */ const f = new Fingers(() => {}), go = (x: number, y: number) => { f.down(1, 'stick', ...toPicture(200, 100, 390)); f.move(1, ...toPicture(200 + x, 100 + y, 390)); const i = read(f); f.up(1); return [Math.round(i.r) + 0, Math.round(i.f) + 0]; }; expect(go(0, 52)).toEqual([1, 0]); expect(go(52, 0)).toEqual([0, 1]); expect(toPicture(390, 0, 390)).toEqual([0, 0]); });
  it('three fingers at once; a button turns the view too', () => {
    let turn = 0; const f = new Fingers((dx) => (turn += dx)); f.down(1, 'stick', 0, 0); f.move(1, 0, -52); f.down(2, 'throw', 500, 0); f.move(2, 530, 0); f.down(3, 'jump', 700, 0); const i = read(f); expect([i.f, i.hold, i.jump, turn]).toEqual([1, true, true, 30]); f.up(2); expect(read(f).hold).toBe(false);
  });
  it('crouch switches on and off, and a jump ends it', () => { const f = new Fingers(() => {}); const tap = (z: any) => { f.down(9, z, 0, 0); f.up(9); }; tap('crouch'); expect(read(f).crouch).toBe(true); expect(read(f).crouch).toBe(true); tap('crouch'); expect(read(f).crouch).toBe(false); tap('crouch'); tap('jump'); expect(read(f).crouch).toBe(false); });
  it('hints name no key', () => { for (const h of [{ key: 'E', text: 'put down · hold left mouse to throw' }, { key: 'W S', text: 'climb · Space to jump off' }, { key: 'Space', text: 'let go' }, { key: 'C + S', text: 'climb down · Space to jump' }]) { const t = touchHint(h); expect(t.button || t.text).toBeTruthy(); expect(t.button + t.text).not.toMatch(/Space|mouse|W S|C \+/); } });
});
describe('low power', () => {
  it('a far bird loses most triangles, but no feather and no point', () => { const n = (low: boolean) => DEFS.macaw.build(false).mesh(5, false, low), a = n(false), b = n(true); expect(b.data.length).toBe(a.data.length); expect(b.index.length).toBeLessThan(a.index.length * 0.4); expect(Math.max(...b.index)).toBeLessThan(b.data.length / 19); const box = (m: typeof a) => { let hi = -9, lo = 9; for (const i of m.index) { hi = Math.max(hi, m.data[i * 19 + 2]); lo = Math.min(lo, m.data[i * 19 + 2]); } return hi - lo; }; expect(box(b)).toBeCloseTo(box(a), 2); });
  it('a damaged choice becomes auto, a good one stays', () => { for (const [v, w] of [['low', 'low'], ['full', 'full'], ['ultra', 'auto'], [5, 'auto'], [undefined, 'auto']]) expect(readSave(JSON.stringify({ settings: { quality: v } }), () => 1).settings.quality).toBe(w); expect(DEFAULTS.quality).toBe('auto'); });
  it('half pictures are the mean of four', () => { const a = new Uint8Array(4 * 4 * 4).fill(100); a.set([0, 0, 0, 0], 0); const o = halve(a); expect(o.length).toBe(16); expect([...o.slice(0, 8)]).toEqual([75, 75, 75, 75, 100, 100, 100, 100]); });
});
