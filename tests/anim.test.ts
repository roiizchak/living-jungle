import { describe, expect, it } from 'vitest';
import { DEFS } from '../src/bodies/species';
import { newAct } from '../src/anim/rig';
import { makeAnim } from '../src/anim/make';

const ground = (x: number, z: number) => Math.sin(x * 0.31) * 0.5 + Math.cos(z * 0.23) * 0.6 + 0.06 * Math.sin(x * 2 + z);
describe('animal movement', () => {
  for (const name of Object.keys(DEFS).filter((n) => n !== 'hands')) it(name + ': no NaN, no sliding, no popping, feet on the ground', () => {
    const m = DEFS[name].build(false).mesh(4), L = m.meta.size ?? 0.7;
    for (const act of [{}, { headDown: 1 }, { lie: 1 }, { lie: 1, sleep: 1 }, { sit: 1 }, { rear: 1 }, { dead: 1 }, { crouch: 1, look: [3, 1, 4] }, { groom: 1 }, { eat: 1 }, { swim: 1 }, { jaw: 1, call: 1 }, { fly: 1 }, { hang: 1 }, { chest: 1 }, { hood: 1 }]) for (const speed of Object.keys(act).length ? [0, 0.4] : [0, 0.5, 1.4, 3, 6, 10]) {
      const an = makeAnim(name, m, 1), a: any = Object.assign(newAct(), act), b = { x: 3, y: 0, z: -2, yaw: 0.4, speed: 0 }, dt = 1 / 120; let prev: Float32Array | null = null, slide = 0, pop = 0, pj = '', low = 0, high = 0, n = 0;
      for (let i = 0; i < 700; i++) {
        b.speed += (Math.min(speed, i > 500 ? 0 : speed) * Math.min(1.6, L) - b.speed) * 0.04; b.yaw += 0.5 * Math.sin(i / 90) * dt; b.x += Math.sin(b.yaw) * b.speed * dt; b.z += Math.cos(b.yaw) * b.speed * dt; b.y = ground(b.x, b.z) + (a.fly || a.hang ? 6 : 0);
        an.update(b, a, dt, ground); const o = an.rig.finish(b.x, b.y, b.z);
        if (o.some(Number.isNaN)) throw new Error('NaN in ' + JSON.stringify(act) + ' v=' + speed + ' frame ' + i);
        if (i > 60) { slide = Math.max(slide, (an as any).slide ?? 0); if (prev) for (let k = 0; k < an.rig.n; k++) if (!/^(lid|eye|ear|w|f|fin)/.test(an.rig.joints[k].name)) { const r = an.rig.rest, q = (d: Float32Array, c: number) => d[k * 12 + c * 4] * r[k * 3] + d[k * 12 + c * 4 + 1] * r[k * 3 + 1] + d[k * 12 + c * 4 + 2] * r[k * 3 + 2] + d[k * 12 + c * 4 + 3]; const e = Math.hypot(q(o, 0) - q(prev, 0), q(o, 1) - q(prev, 1), q(o, 2) - q(prev, 2)); if (e > pop) { pop = e; pj = an.rig.joints[k].name + ' @' + i; } } }
        prev = o.slice();
        const legs = (an as any).legs; if (legs && !Object.keys(act).length && i > 60) for (const l of legs) if (l.stance) { n++; const e = l.foot[1] - ground(l.foot[0], l.foot[2]); low = Math.min(low, e); high = Math.max(high, e); }
      }
      expect(slide, 'slide ' + JSON.stringify(act) + speed).toBeLessThan(0.002);
      expect(pop, 'pop ' + pj + JSON.stringify(act) + speed).toBeLessThan((0.055 + speed * 0.035) * Math.max(1, L) + 0.022);
      expect(low).toBeGreaterThan(-0.02); expect(high).toBeLessThan(0.02);
    }
  });
});

describe('water animals', () => {
  const FISH = ['piranha', 'arapaima', 'tigerfish', 'carp'], ALL: [string, boolean][] = [...FISH.map((n) => [n, false] as [string, boolean]), ...['dolphin', 'podocnemis', 'softshell', 'terrapin'].flatMap((n) => [[n, false], [n, true]] as [string, boolean][])];
  for (const [name, young] of ALL) it(name + (young ? ' (young)' : '') + ': own animator, every joint moves smoothly in the water', () => {
    const m = DEFS[name].build(young).mesh(4), L = m.meta.fishL ?? m.meta.shellL;
    for (let i = 0; i < m.weights.length; i += 4) expect(m.weights[i] + m.weights[i + 1] + m.weights[i + 2] + m.weights[i + 3]).toBe(255); // else skin drifts away from the bones far from the origin
    for (const act of [{}, { jaw: 1, eat: 1 }, { shake: 1 }, { dead: 1 }, { crouch: 1 }, { look: [9, 2, 9] }]) {
      const an = makeAnim(name, m, 1), a: any = Object.assign(newAct(), { swim: 1 }, act), b = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 }, dt = 1 / 60; expect(an.constructor.name).toBe(FISH.includes(name) ? 'FishAnim' : name === 'dolphin' ? 'DolphinAnim' : 'TurtleAnim'); let prev: Float32Array | null = null, tail = 0, nose = 0;
      for (let i = 0; i < 600; i++) {
        // cruise, sudden burst, climb and dive, hard turn, glide to rest
        const want = i < 120 ? 0.6 : i < 260 ? 3 : i < 420 ? 1.2 : 0; b.speed += (want * L - b.speed) * 0.12; b.yaw += (i > 260 && i < 400 ? 1.8 : 0) * dt; b.y += Math.sin(i / 40) * 0.5 * L * dt; b.x += Math.sin(b.yaw) * b.speed * dt; b.z += Math.cos(b.yaw) * b.speed * dt; an.update(b, a, dt, () => -9);
        const o = an.rig.finish(b.x, b.y, b.z); if (o.some(Number.isNaN)) throw new Error('NaN ' + JSON.stringify(act) + ' ' + i);
        if (prev && i > 30) for (let k = 0; k < an.rig.n; k++) { const r = an.rig.rest, q = (d: Float32Array, c: number) => d[k * 12 + c * 4] * r[k * 3] + d[k * 12 + c * 4 + 1] * r[k * 3 + 1] + d[k * 12 + c * 4 + 2] * r[k * 3 + 2] + d[k * 12 + c * 4 + 3], e = Math.hypot(q(o, 0) - q(prev, 0), q(o, 1) - q(prev, 1), q(o, 2) - q(prev, 2)); expect(e, 'pop ' + an.rig.joints[k].name + ' @' + i + JSON.stringify(act)).toBeLessThan(0.09 * L); }
        prev = o.slice(); if (i > 40 && i < 120 && an.rig.has('tail5')) { const p = (n: string) => { const q = an.rig.pos(n); return name === 'dolphin' ? q[1] - b.y : q[0] - b.x; }; tail = Math.max(tail, Math.abs(p('tail5') - an.rig.restOf('tail5')[name === 'dolphin' ? 1 : 0])); nose = Math.max(nose, Math.abs(p('head') - an.rig.restOf('head')[name === 'dolphin' ? 1 : 0])); }
      }
      if (!Object.keys(act).length && tail) expect(tail, 'the wave grows towards the tail').toBeGreaterThan(nose);
    }
  }, 30000);
});
