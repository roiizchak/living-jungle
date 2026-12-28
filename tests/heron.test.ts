import { describe, expect, it } from 'vitest';
import { DEFS } from '../src/bodies/species';
import { newAct } from '../src/anim/rig';
import { makeAnim } from '../src/anim/make';

const ground = (x: number, z: number) => Math.sin(x * 0.31) * 0.5 + Math.cos(z * 0.23) * 0.6, m = DEFS.heron.build(false).mesh(4), toe = m.joints.find((j) => j.name === 'toeR')!.pos[1];
describe('heron', () => {
  for (const v of [0.15, 0.4]) it('walks at ' + v + ' m/s: planted toes stay in place on the ground, one foot always down', () => {
    const an: any = makeAnim('heron', m, 1), a = newAct(), b = { x: 3, y: 0, z: -2, yaw: 0.4, speed: v }; let slide = 0, off = 0, steps = 0, was = [true, true];
    for (let i = 0; i < 1500; i++) {
      b.yaw += 0.2 * Math.sin(i / 200) / 120; b.x += (Math.sin(b.yaw) * v) / 120; b.z += (Math.cos(b.yaw) * v) / 120; b.y = ground(b.x, b.z); an.update(b, a, 1 / 120, ground); if (i < 120) continue;
      slide = Math.max(slide, an.slide); expect(an.legs.some((l: any) => l.stance)).toBe(true);
      an.legs.forEach((l: any, k: number) => { if (l.stance) { const p = an.rig.pos(k ? 'toeL' : 'toeR'); off = Math.max(off, Math.abs(p[1] - toe - ground(p[0], p[2]))); if (!was[k]) steps++; } was[k] = l.stance; });
    }
    expect(slide).toBeLessThan(0.002); expect(off).toBeLessThan(0.008); expect(steps).toBeGreaterThan(5);
  });
  it('strikes within a quarter of a second and reaches the water in front of it', () => {
    const an = makeAnim('heron', m, 1), a = newAct(), b = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 }, flat = () => 0, mouth = () => an.rig.point('head', an.mouth); for (let i = 0; i < 240; i++) an.update(b, a, 1 / 120, flat);
    const y0 = mouth()[1]; a.look = [0, 0.1, 0.7]; a.headDown = 1; for (let i = 0; i < 30; i++) an.update(b, a, 1 / 120, flat); const q = mouth(); expect(y0).toBeGreaterThan(0.6); expect(q[1]).toBeLessThan(0.3); expect(q[2]).toBeGreaterThan(0.4);
  });
});
