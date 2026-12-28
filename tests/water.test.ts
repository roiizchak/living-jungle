import { describe, expect, it } from 'vitest';
// @ts-ignore no Node types in this project
import { readFileSync, readdirSync } from 'node:fs';
import { World, newGround } from '../src/sim/world';
import { Sim } from '../src/sim/sim';
import { noInput } from '../src/sim/player';
import { spOf } from '../src/sim/species';
import type { Animal } from '../src/sim/fauna';

/** Middle of a wide, deep river near the start of seed 1. */
const RIVER = (() => { const w = new World(1), g = newGround(), s = w.start; let b = { d: 1e9, x: 0, z: 0 }; for (let x = -200; x <= 200; x += 4) for (let z = -200; z <= 200; z += 4) { w.sample(s.x + x, s.z + z, g); const d = Math.hypot(x, z); if (g.shore < -10 && g.water - g.h > 3.4 && d < b.d) b = { d, x: s.x + x, z: s.z + z }; } return b; })();
const make = (dx = 0, dz = 0, hour = 10) => { const w = new World(1), s = new Sim(w); s.sync = true; s.fauna.density = 0; s.player.place(RIVER.x + dx, RIVER.z + dz, 0); s.sky.auto = false; s.sky.hour = hour; return s; };
const run = (s: Sim, t: number, f?: (i: ReturnType<typeof noInput>, n: number) => void) => { for (let n = 0; n < t * 60; n++) { const i = noInput(); i.yaw = s.player.yaw; f?.(i, n); s.tick(i); if (!f) s.events.length = 0; } };
const depth = (s: Sim, a: { x: number; z: number }) => s.world.waterHeight(a.x, a.z) - s.world.groundHeight(a.x, a.z);

describe('water animals', () => {
  it('stay in water that is deep enough, between bed and surface', () => {
    const s = make(40, 0), all = ['dolphin', 'arapaima', 'tigerfish', 'carp'].flatMap((id) => s.fauna.spawn(id, RIVER.x, RIVER.z, 3)); let least = 9;
    run(s, 300, (_i, n) => { s.events.length = 0; if (n % 20) return; for (const a of all) { if (a.air) continue; const d = depth(s, a); least = Math.min(least, d); expect(a.y, a.sp.id).toBeGreaterThan(s.world.groundHeight(a.x, a.z)); expect(a.y, a.sp.id).toBeLessThan(s.world.waterHeight(a.x, a.z) + 0.05); } });
    expect(least).toBeGreaterThan(0.55); expect(new Set(all.map((a) => Math.round(a.x))).size).toBeGreaterThan(5);
  });
  it('catch fish: dolphin, giant otter, tigerfish, heron', () => {
    for (const id of ['dolphin', 'otter', 'tigerfish', 'heron']) {
      let caught = 0; for (let k = 0; k < 6 && !caught; k++) { const s = make(30, 0), sh = s.fauna.shoreNear(RIVER.x, RIVER.z)!; let l: Animal[] = []; run(s, 1); l = id === 'heron' ? s.fauna.spawn(id, sh.x, sh.z, 2) : s.fauna.spawn(id, RIVER.x, RIVER.z, 3); for (const a of l) { a.hunger = 1; a.seed = (a.seed + k * 0.17) % 1; } run(s, id === 'heron' ? 240 : 90, (_i, n) => { s.events.length = 0; if (id === 'heron' && n % 600 === 0) for (const q of s.fauna.shoals.live.values()) { q.hx = sh.x; q.hz = sh.z; q.x = q.tx = lerpTo(sh.x, RIVER.x); q.z = q.tz = lerpTo(sh.z, RIVER.z); q.t = 12; } for (const a of l) a.hunger = Math.max(a.hunger, 0.6); }); caught = l.reduce((n, a) => n + a.caught, 0); }
      expect(caught, id).toBeGreaterThan(0);
    }
  });
  it('dolphins come up to breathe and visit a calm swimmer', () => {
    const s = make(), l = s.fauna.spawn('dolphin', RIVER.x + 9, RIVER.z, 2); let blows = 0, near = 99, came = false; run(s, 150, () => { blows += s.events.filter((e) => e.t === 'blow').length; s.events.length = 0; for (const a of l) { if (a.state === 'come') came = true; near = Math.min(near, Math.hypot(a.x - s.player.x, a.z - s.player.z)); } });
    expect(blows).toBeGreaterThan(4); expect(came).toBe(true); expect(near).toBeLessThan(4.5);
  });
  it('a shoal parts round a swimmer and joins again', () => {
    const s = make(60, 0); run(s, 1); const q = [...s.fauna.shoals.live.values()].filter((o) => depth(s, o) > 1.5).sort((a, b) => b.n - a.n)[0]; expect(q).toBeTruthy(); s.player.place(q.x, q.z, 0); s.player.y = q.y - 0.8; let min = 99; run(s, 4, () => { s.events.length = 0; q.t = 5; q.tx = s.player.x; q.tz = s.player.z; for (let i = 0; i < q.n; i++) min = Math.min(min, Math.hypot(q.pos[i * 3] - s.player.x, q.pos[i * 3 + 2] - s.player.z)); });
    let close = 0; for (let i = 0; i < q.n; i++) if (Math.hypot(q.pos[i * 3] - s.player.x, q.pos[i * 3 + 1] - s.player.y - 0.8, q.pos[i * 3 + 2] - s.player.z) < 1) close++; expect(close).toBeLessThan(q.n * 0.2);
    s.player.place(q.x + 30, q.z, 0); run(s, 14); const mx = q.pos.slice(0, q.n * 3).filter((_, i) => i % 3 === 0), spread = Math.max(...mx) - Math.min(...mx); expect(spread).toBeLessThan(9);
  });
  it('piranhas gather at a dead animal and eat it, and leave a swimmer alone', () => {
    const s = make(12, 0); run(s, 1); const q = [...s.fauna.shoals.live.values()][0]; (q as any).piranha = true; q.x = q.hx = RIVER.x; q.z = q.hz = RIVER.z; q.n = q.full; const [c] = s.fauna.spawn('capybara', RIVER.x + 6, RIVER.z, 1); c.x = RIVER.x + 5; c.z = RIVER.z; c.hp = 0.1; s.fauna.hurt(c, 1); run(s, 40, () => { q.piranha = true; s.events.length = 0; }); expect(c.state).toBe('dead'); expect(Math.hypot(q.x - c.x, q.z - c.z)).toBeLessThan(3); expect(c.meat).toBeLessThan(0.9);
    const p = s.player, at = [p.x, p.z]; run(s, 20); expect(Math.hypot(p.x - at[0], p.z - at[1])).toBeLessThan(3);
  });
  it('turtles bask on land and slide into the water when somebody comes', () => {
    const s = make(45, 30), sh = s.fauna.shoreNear(RIVER.x, RIVER.z)!, l = s.fauna.spawn('podocnemis', sh.x, sh.z, 3); run(s, 40); const dry = l.filter((a) => a.state === 'bask' && !a.swim); expect(dry.length).toBeGreaterThan(0);
    const a = dry[0], k = Math.hypot(a.x - RIVER.x, a.z - RIVER.z); s.player.place(a.x + ((a.x - RIVER.x) / k) * 9, a.z + ((a.z - RIVER.z) / k) * 9, 0); let wet = false; run(s, 25, (i) => { s.events.length = 0; i.yaw = Math.atan2(s.player.x - a.x, s.player.z - a.z); i.f = wet ? 0 : 1; if (a.swim) wet = true; }); expect(wet).toBe(true);
  });
  it('hippos rest in the water by day with the head out, and walk out at dusk', () => {
    const s = make(45, 0, 11), l = s.fauna.spawn('hippo', RIVER.x, RIVER.z, 3); let yawn = false, wet = 0, n = 0; run(s, 200, (_i, k) => { s.events.length = 0; if (k % 60) return; for (const a of l) { n++; if (depth(s, a) > 0.6) wet++; if (a.state === 'yawn') yawn = true; if (a.state === 'lurk' && a.t > 4) expect(a.y + spOf('hippo').eyes! * a.scale).toBeGreaterThan(s.world.waterHeight(a.x, a.z) - 0.25); } }); expect(wet / n).toBeGreaterThan(0.95); expect(yawn).toBe(true);
    s.sky.hour = 18.6; let out = 0; run(s, 150, () => { s.events.length = 0; s.sky.hour = 18.6; out = Math.max(out, l.filter((a) => depth(s, a) < 0.2).length); }); expect(out).toBeGreaterThan(0);
  });
  it('a hippo and a buffalo threaten but always stop short of the player', () => {
    for (const id of ['hippo', 'buffalo']) { const wet = id === 'hippo', s = make(), sh = s.fauna.shoreNear(RIVER.x, RIVER.z)!, bx = wet ? RIVER.x : sh.x + (sh.x - RIVER.x) * 1.2, bz = wet ? RIVER.z : sh.z + (sh.z - RIVER.z) * 1.2, p = s.player; p.place(bx, bz, 0); const [a] = s.fauna.spawn(id, bx + 8, bz, 1); let min = 99, moved = 0, bluff = false; run(s, 30, () => { s.events.length = 0; a.provoked = Math.max(a.provoked, a.t > 6 ? 0.9 : 0); if (a.state === 'bluff') bluff = true; min = Math.min(min, Math.hypot(a.x - p.x, a.z - p.z) - a.r); if (!wet) moved = Math.max(moved, Math.hypot(p.x - bx, p.z - bz)); }); expect(bluff, id).toBe(true); expect(min, id).toBeGreaterThan(0.4); expect(moved).toBeLessThan(0.5); }
  });
});

describe('new land animals', () => {
  const at = (id: string, n: number, kids = 0, hour = 10) => { const w = new World(1), s = new Sim(w); s.sync = true; s.fauna.density = 0; const x = w.start.x - 60, z = w.start.z + 40; s.player.place(x + 60, z, 0); s.sky.auto = false; s.sky.hour = hour; const t = s.fauna.treeNear(x, z, 60, null, (q) => q.h - Math.hypot(q.x - x, q.z - z))!; return { s, l: s.fauna.spawn(id, t.x, t.z, n, kids) }; };
  it('chimpanzees use ground and trees, orangutans mostly trees', () => {
    const share: Record<string, number> = {}; for (const [id, n] of [['chimp', 5], ['orang', 1]] as [string, number][]) { const { s, l } = at(id, n, 1); let up = 0, all = 0; run(s, 600, (_i, k) => { s.events.length = 0; if (k % 60) return; for (const a of l) { all++; if (a.tree || a.air) up++; } }); share[id] = up / all; } expect(share.chimp).toBeGreaterThan(0.15); expect(share.chimp).toBeLessThan(0.85); expect(share.orang).toBeGreaterThan(share.chimp);
  });
  it('the sloth hangs and is very slow', () => { const { s, l } = at('sloth', 1); const [a] = l; let far = 0, vm = 0, q = [a.x, a.y, a.z]; run(s, 1); q = [a.x, a.y, a.z]; run(s, 300, () => { s.events.length = 0; vm = Math.max(vm, Math.hypot(a.x - q[0], a.y - q[1], a.z - q[2]) * 60); q = [a.x, a.y, a.z]; far = Math.max(far, a.y - s.world.groundHeight(a.x, a.z)); expect(a.act.hang).toBe(1); }); expect(vm).toBeLessThan(0.3); expect(far).toBeGreaterThan(2); });
  it('the okapi flees earlier than the capybara', () => { const run1 = (id: string) => { const { s, l } = at(id, 1); const [a] = l; s.player.place(a.x + 30, a.z, Math.PI / 2); let d = 0; run(s, 40, (i) => { s.events.length = 0; i.yaw = Math.atan2(s.player.x - a.x, s.player.z - a.z); i.f = 1; if (!d && a.state === 'flee') d = Math.hypot(a.x - s.player.x, a.z - s.player.z); }); return d; }; expect(run1('okapi')).toBeGreaterThan(run1('capybara') + 4); });
  it('a buffalo herd turns on the tiger and drives it off', () => { const { s, l } = at('buffalo', 5, 1), [t] = s.fauna.spawn('tiger', l[0].x + 12, l[0].z, 1); let guard = false, away = false; run(s, 60, () => { s.events.length = 0; if (l.some((a) => a.state === 'guard')) guard = true; if (guard && t.state === 'flee') away = true; }); expect(guard).toBe(true); expect(away).toBe(true); });
});

it('the simulation uses only seeded random', () => { for (const f of readdirSync('src/sim')) expect(readFileSync('src/sim/' + f, 'utf8').includes('Math.random('), f).toBe(false); });
const lerpTo = (a: number, b: number) => a + (b - a) * 0.12;
