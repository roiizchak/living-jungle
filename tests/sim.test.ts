import { describe, expect, it } from 'vitest';
import { World, newGround } from '../src/sim/world';
import { KINDS } from '../src/sim/flora';
import { Sim } from '../src/sim/sim';
import { noInput } from '../src/sim/player';
import { SPECIES } from '../src/sim/species';
import { readSave, DEFAULTS, type Save } from '../src/sim/save';

const make = (seed = 1, x?: number, z?: number) => { const w = new World(seed), s = new Sim(w); s.sync = true; s.player.place(x ?? w.start.x, z ?? w.start.z, w.start.yaw); s.sky.auto = false; s.sky.hour = 9; return s; };
const run = (s: Sim, t: number, f?: (i: ReturnType<typeof noInput>, n: number) => void) => { for (let n = 0; n < t * 60; n++) { const i = noInput(); i.yaw = s.player.yaw; f?.(i, n); s.tick(i); s.events.length = 0; } };

describe('player', () => {
  it('walks, runs, jumps and stays above the ground', () => {
    const s = make(), p = s.player, x0 = p.x, z0 = p.z; let up = 0; run(s, 40, (i, n) => { i.f = 1; i.run = n % 600 > 200; i.jump = n % 97 === 0; i.yaw = n / 900; up = Math.max(up, p.y - s.world.groundHeight(p.x, p.z)); expect(p.y).toBeGreaterThan(s.world.groundHeight(p.x, p.z) - 0.05); });
    expect(Math.hypot(p.x - x0, p.z - z0)).toBeGreaterThan(8); expect(up).toBeGreaterThan(0.5);
  });
  it('comes back from below the ground, bad numbers and the inside of a trunk', () => {
    const s = make(), p = s.player; run(s, 2); p.y -= 30; run(s, 0.1); expect(p.y).toBeGreaterThan(s.world.groundHeight(p.x, p.z) - 0.05); p.x = NaN; run(s, 0.1); expect(Number.isFinite(p.x)).toBe(true);
    let t: any = null; s.solids(p.x, p.z, 60, (o) => { if (o.r > 0.5 && !o.len && o.top - o.y > 10) t = o; }); p.x = t.x; p.z = t.z; p.y = t.y; run(s, 3); expect(Math.hypot(p.x - t.x, p.z - t.z)).toBeGreaterThan(t.r);
  });
  it('climbs a marked tree to the lookout and gets down again', () => {
    const s = make(), p = s.player; let c: any = null; s.spots(p.x, p.z, 250, (o) => { if (o.type === 'climb' && (!c || Math.hypot(o.x - p.x, o.z - p.z) < Math.hypot(c.x - p.x, c.z - p.z))) c = o; }); expect(c).toBeTruthy(); let so: any; s.solids(c.x, c.z, 1, (o) => { if (o.id === c.id) so = o; }); p.place(c.x + so.r + 0.7, c.z, Math.PI / 2); s.tick({ ...noInput(), yaw: Math.PI / 2, use: true }); expect(p.mode).toBe('climb'); run(s, 45, (i) => { i.f = 1; }); expect(p.mode).toBe('perch'); expect(p.y - s.world.groundHeight(p.x, p.z)).toBeGreaterThan(8); run(s, 0.2, (i) => { i.jump = true; }); run(s, 9); expect(p.mode === 'walk' || p.mode === 'swim').toBe(true); expect(p.y - s.world.groundHeight(p.x, p.z)).toBeLessThan(3);
  });
  it('swings on a vine and flies off', () => {
    const s = make(), p = s.player; let v: any = null; s.spots(p.x, p.z, 260, (o) => { if (o.type === 'vine' && o.h > 7 && (!v || o.h > v.h)) v = o; }); expect(v).toBeTruthy(); p.place(v.x + 0.8, v.z, Math.PI / 2); s.tick({ ...noInput(), yaw: Math.PI / 2, use: true }); expect(p.mode).toBe('swing'); let far = 0; run(s, 14, (i, n) => { i.yaw = Math.PI / 2; i.f = p.vx < 0 ? 1 : -1; if (n < 10) i.f = 1; far = Math.max(far, Math.abs(p.x - v.x)); }); expect(far).toBeGreaterThan(1); s.tick({ ...noInput(), jump: true }); expect(p.mode).toBe('walk');
  });
  it('swims, dives and comes out', () => {
    const s = make(), w = s.world, p = s.player; let b = 0, bx = 0, bz = 0; for (let i = 0; i < 6000; i++) { const x = w.start.x + ((i * 37) % 1200) - 600, z = w.start.z + ((i * 91) % 1200) - 600, d = w.waterHeight(x, z) - w.groundHeight(x, z), g = w.sample(x, z); if (d > b && d < 5 && Math.hypot(g.fx, g.fz) < 1.1) { b = d; bx = x; bz = z; } } expect(b).toBeGreaterThan(1.5); p.place(bx, bz); run(s, 1); expect(p.mode).toBe('swim'); run(s, 2, (i) => { i.crouch = true; }); expect(p.submerged).toBe(true); run(s, 4, (i) => { i.jump = true; }); expect(p.submerged).toBe(false);
  });
});

describe('animals', () => {
  it('calm animals pass in front of a walker, and none wakes in the picture', () => {
    const s = make(1), p = s.player, F = s.fauna as any, w = s.world; let front = 0, bad = 0, known = new Set(F.live.map((a: any) => a.id)), last = -99;
    for (let i = 0; i < 60 * 240; i++) {
      const inp = noInput(); inp.f = 1; inp.yaw = p.yaw + (w.groundHeight(p.x - Math.sin(p.yaw) * 3, p.z - Math.cos(p.yaw) * 3) - p.y > 1.5 || w.sample(p.x - Math.sin(p.yaw) * 6, p.z - Math.cos(p.yaw) * 6).shore < 1 || p.speed < 0.5 ? 0.04 : 0); s.tick(inp); s.events.length = 0;
      for (const a of F.live) if (!known.has(a.id)) { known.add(a.id); if (i > 60 && F.seen(a.x, a.z, a.sp)) bad++; }
      if (i % 30 === 0 && F.time - last > 15 && F.live.some((a: any) => { const [f, l] = F.ahead(a); return (a.g.cue ?? 0) > F.time - 6 && f > 3 && Math.abs(l) < f * 0.7 && Math.hypot(f, l) < 16; })) { front++; last = F.time; }
    }
    expect(bad).toBe(0); expect(front).toBeGreaterThan(2);
  });
  it('water animals visit a swimmer, stay in the water, and none wakes in the picture', () => {
    const s = make(1), p = s.player, F = s.fauna as any, w = s.world, st = w.start; let at: number[] | null = null;
    for (let r = 0; r < 1500 && !at; r += 20) for (let q = 0; q < 6.28 && !at; q += r ? 20 / r : 7) { const x = st.x + Math.cos(q) * r, z = st.z + Math.sin(q) * r, g = w.sample(x, z); if (g.shore < -10 && g.water - g.h > 2.5) at = [x, z]; }
    p.place(at![0], at![1], 0); let visits = 0, bad = 0, buried = 0, yaw = 0; const known = new Set(F.live.map((a: any) => a.id)), last = new Map<number, number>();
    for (let i = 0; i < 60 * 240; i++) {
      if (i % 6 === 0) { let b = 1e9, dir = yaw; for (let o = -1.8; o <= 1.8; o += 0.3) { let c = Math.abs(o); for (const q of [5, 10, 18]) c += Math.max(0, w.sample(p.x - Math.sin(yaw + o) * q, p.z - Math.cos(yaw + o) * q).shore + 5); if (c < b) { b = c; dir = yaw + o; } } yaw += Math.max(-0.12, Math.min(0.12, dir - yaw)); }
      const inp = noInput(); inp.f = 1; inp.yaw = yaw; inp.crouch = i % 3600 > 1800 && p.y + p.eye > w.waterHeight(p.x, p.z) - 1.2; s.tick(inp); s.events.length = 0;
      for (const a of F.live) { if (!known.has(a.id)) { known.add(a.id); const dx = a.x - p.x, dz = a.z - p.z, off = Math.abs(((Math.atan2(-dx, -dz) - p.yaw + 9.42478) % 6.28319) - 3.14159); if (i > 60 && Math.hypot(dx, dz) < a.sp.view && off < F.c.p.fov) bad++; } if ((a.g.cue ?? 0) > F.time && a.swim && a.y < w.groundHeight(a.x, a.z) - 0.3) buried++; const [f, l] = F.ahead(a); if (a.swim && !a.sp.prey && a.sp.home !== 'ground' && (a.g.cue ?? 0) > F.time - 8 && f > 0.5 && Math.abs(l) < f && Math.hypot(f, l) < 9 && F.time - (last.get(a.g.id) ?? -99) > 40) { last.set(a.g.id, F.time); visits++; } }
    }
    expect(bad).toBe(0); expect(buried).toBe(0); expect(visits).toBeGreaterThan(3);
  });
  it('live for ten minutes in every region: above ground, no NaN, busy with many things', () => {
    for (const [x, z] of [[-400, -100], [-600, 650], [150, 350]]) { const s = make(1, x, z), seen = new Set<string>(), sp = new Set<string>(); let n = 0; run(s, 600, (_i, k) => { if (k % 30) return; for (const a of s.fauna.live) { n++; seen.add(a.state); sp.add(a.sp.id); expect(Number.isFinite(a.x + a.y + a.z + a.yaw)).toBe(true); expect(a.y, a.sp.id + ' ' + a.state).toBeGreaterThan(s.world.stand(a.x, a.z) - 0.35); } }); console.log(x, z, 'mean live', (n / 1200).toFixed(1), [...sp].join(','), '|', [...seen].join(','), JSON.stringify(s.fauna.stats)); expect(sp.size).toBeGreaterThan(4); expect(seen.size).toBeGreaterThan(9); }
  });
  it('hunts can succeed and can fail', () => {
    let won = 0, lost = 0; const by: Record<string, number[]> = {}; for (const [pred, prey, x, z] of [['jaguar', 'capybara', -400, -100], ['leopard', 'hog', -600, 650], ['tiger', 'deer', 150, 350], ['jaguar', 'tapir', -400, -100]] as [string, string, number, number][]) for (let k = 0; k < 9; k++) { const s = make(1, x, z); s.fauna.density = 0; s.player.place(x + 90, z + 90); const f = s.fauna; f.spawn(prey, x, z, 2, 1); const [a] = f.spawn(pred, x + 26, z + k, 1); a.seed = k / 9; f.time = k * 7.7; for (let q = 0; q < k * 3; q++) (f as any).rnd(); f.startHunt(a); run(s, 90); const b = (by[pred + '>' + prey] ??= [0, 0]); if (f.stats.kills) { won++; b[0]++; } else { lost++; b[1]++; } } console.log('hunts', won, lost, JSON.stringify(by)); expect(won).toBeGreaterThan(5); expect(lost).toBeGreaterThan(5);
  });
  it('crocodile, viper and cobra can catch too', () => {
    let v = 0, c = 0; for (let k = 0; k < 8; k++) for (const id of ['viper', 'cobra']) { const s = make(1, -400, -100); s.fauna.density = 0; s.player.place(-340, -100); s.fauna.spawn('frog', -400, -100, 3); const [a] = s.fauna.spawn(id, -402, -100 + k * 0.2, 1); for (let q = 0; q < k * 5; q++) (s.fauna as any).rnd(); s.fauna.startHunt(a); run(s, 90); v += s.fauna.stats.kills; }
    for (let k = 0; k < 12; k++) { const s = make(1, -600, 650), w = s.world; s.fauna.density = 0; let best = 0, bx = 0, bz = 0; for (let i = 0; i < 5000; i++) { const x = -600 + ((i * 37) % 900) - 450, z = 650 + ((i * 91) % 900) - 450, q = -w.sample(x, z).shore; if (q > best) { best = q; bx = x; bz = z; } } s.player.place(bx + 70, bz); const [a] = s.fauna.spawn('croc', bx, bz, 1), sh = s.fauna.shoreNear(bx + best * 0.8, bz)!, [h] = s.fauna.spawn('hog', sh.x, sh.z, 1); h.x = sh.x; h.z = sh.z; a.x = sh.x + (bx - sh.x) * 0.4; a.z = sh.z + (bz - sh.z) * 0.4; a.hunger = 1; h.state = 'drink'; h.thirst = 1; h.think = 99; h.g.water = sh; for (let q = 0; q < k * 5; q++) (s.fauna as any).rnd(); run(s, 60, () => { h.thirst = Math.max(h.thirst, 0.5); }); c += s.fauna.stats.kills; } console.log('snake kills', v, 'croc kills', c); expect(v).toBeGreaterThan(1); expect(c).toBeGreaterThan(0);
  });
  it('never harm or move the player, even when provoked', () => {
    let bluffs = 0; for (const id of ['tiger', 'jaguar', 'gorilla', 'elephant', 'croc', 'cobra', 'leopard', 'buffalo', 'chimp']) { const s = make(1, 150, 350); s.fauna.density = 0; const p = s.player, [a] = s.fauna.spawn(id, p.x + 9, p.z + 3, 1); let near = 99; for (let k = 0; k < 6; k++) { s.fauna.hurt(a, 0.8); a.hp = 9; a.provoked = 1; const x = p.x, z = p.z; run(s, 14, () => { if (a.state !== 'dead') near = Math.min(near, Math.hypot(a.x - p.x, a.z - p.z) - a.r); }); expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(0.05); } bluffs += s.fauna.stats.bluffs; expect(near, id).toBeGreaterThan(0.5); expect('health' in p || 'hp' in p).toBe(false); } expect(bluffs).toBeGreaterThan(8);
  });
  it('stones hurt, small animals can die, giants only get angry, trust follows', () => {
    const s = make(1, -600, 650), f = s.fauna; f.density = 0; const [b] = f.spawn('parrot', s.player.x + 8, s.player.z, 1), [e] = f.spawn('elephant', s.player.x - 14, s.player.z, 1), [h] = f.spawn('hog', s.player.x, s.player.z + 9, 1); f.hurt(b, 1); expect(b.state).toBe('dying'); for (let i = 0; i < 20; i++) f.hurt(e, 1); expect(e.state).not.toBe('dying'); expect(e.provoked).toBe(1); f.hurt(h, 1); expect(h.state).not.toBe('dying'); f.hurt(h, 1); f.hurt(h, 1); expect(h.state).toBe('dying'); expect(f.trust.hog).toBeLessThan(-0.5); f.fedBy(e); expect(f.trust.elephant).toBeGreaterThan(-1);
  });
  it('eats fruit put down near a still player, stays calm after it, and never flees for ever', () => {
    const s = make(1, -400, -100), f = s.fauna, p = s.player; f.density = 0; const g = f.spawn('capybara', p.x + 7, p.z, 2); for (const a of g) a.hunger = 0.6; p.pitch = -0.3; p.yaw = -Math.PI / 2; s.items.length = 0; s.giveHand({ type: 'fruit', tint: 0.2, size: 0.05 }); const u = s.use(); expect(u!.hint.text).toMatch(/put down/); u!.run();
    run(s, 60, (i) => { i.crouch = true; i.yaw = -Math.PI / 2; }); expect(f.trust.capybara).toBeGreaterThan(0.1); for (const a of g) a.scare = 1; run(s, 40, (i) => { i.crouch = true; }); for (const a of g) expect(a.state).not.toBe('flee');
  });
  it('takes fruit from the hand and trusts more', () => {
    const s = make(1, -400, -100), f = s.fauna, p = s.player; f.density = 0; const g = f.spawn('capybara', p.x + 7, p.z, 2); for (const a of g) a.hunger = 0.9; f.trust.capybara = 0.2; s.giveHand({ type: 'fruit', tint: 0.2, size: 0.05 }); run(s, 60, (i) => { i.crouch = true; }); expect(s.hand).toBeNull(); expect(f.stats.fed).toBe(1); expect(f.trust.capybara).toBeGreaterThan(0.2);
  });
  it('populations recover while the player is away', () => {
    const s = make(1, -400, -100), f = s.fauna; run(s, 3); const g = [...f.groups.values()].filter((q) => q.act && q.full > 2 && q.sp.home === 'ground')[0] ?? [...f.groups.values()].filter((q) => q.act && q.full > 2)[0]; for (const a of [...g.act!]) { a.hp = 0.1; f.hurt(a, 1); } run(s, 3); expect(g.n + g.kids).toBe(0); s.player.place(g.x + 700, g.z); run(s, 1500); expect(g.n + g.kids).toBeGreaterThanOrEqual(Math.min(3, g.full)); expect(SPECIES.length).toBe(37);
  });
  it('nothing appears or vanishes in view', () => {
    const s = make(1, -400, -100), p = s.player, f = s.fauna; run(s, 5); let was = new Map(f.live.map((a) => [a.id, a])), bad = 0; run(s, 240, (i, n) => { i.f = 1; i.run = true; i.yaw = Math.sin(n / 700) * 1.3; const now = new Map(f.live.map((a) => [a.id, a])); const vis = (a: any) => { const d = Math.hypot(a.x - p.x, a.z - p.z), q = Math.atan2(-(a.x - p.x), -(a.z - p.z)) - p.yaw; return d < a.sp.view && Math.cos(q) > Math.cos(0.92); }; for (const [k, a] of now) if (!was.has(k) && vis(a)) bad++; for (const [k, a] of was) if (!now.has(k) && vis(a)) bad++; was = now; }); expect(bad).toBe(0);
  });
});

describe('save', () => {
  const good: Save = { v: 1, seed: 12, x: 5, y: 6, z: -7, yaw: 1, pitch: 0.2, hour: 13.5, day: 3, weather: 'rain', wet: 0.4, paused: true, hand: { type: 'stone', tint: 0.3, size: 0.08 }, trust: { tiger: -0.4 }, settings: { ...DEFAULTS, volume: 0.3, calm: true } };
  it('round trip', () => { const r = readSave(JSON.stringify(good), () => 1); expect(r.save).toEqual(good); });
  it('an old place that is now under water, in rock or in a trunk becomes the nearest safe dry one', () => {
    const s = new Sim(new World(1)); s.sync = true; const w = s.world, g = newGround(), p = s.player, bad: number[][] = []; let rock: any = null, trunk: any = null;
    for (let i = 0; i < 4000 && bad.length < 6; i++) { const x = w.start.x + ((i * 37) % 700) - 350, z = w.start.z + ((i * 91) % 700) - 350; if (w.sample(x, z, g).shore < -6) bad.push([x, g.water - 3, z]); }
    s.solids(w.start.x, w.start.z, 90, (q) => { if (KINDS[q.kind].form === 'rock' && q.r > 1) rock ??= q; else if (!q.len && q.r > 0.3) trunk ??= q; }); bad.push([rock.x, rock.y, rock.z], [trunk.x, trunk.y, trunk.z]); expect(bad.length).toBe(8);
    for (const [x, y, z] of bad) { s.wake(x, y, z, 0.3); const at = [p.x, p.z]; expect(w.waterHeight(p.x, p.z)).toBeLessThan(p.y + 0.5); for (let t = 0; t < 120; t++) s.tick(noInput()); expect(p.mode).toBe('walk'); expect(Math.hypot(p.x - at[0], p.z - at[1])).toBeLessThan(0.6); expect(Math.hypot(at[0] - x, at[1] - z)).toBeLessThan(80); }
    s.wake(w.start.x, w.groundHeight(w.start.x, w.start.z), w.start.z, 0); expect(Math.hypot(p.x - w.start.x, p.z - w.start.z)).toBeLessThan(3);
  });
  it('survives damage and keeps readable settings', () => {
    for (const bad of [null, '', '{', '[]', 'null', '{"v":0}', '{"v":1,"seed":"x"}', JSON.stringify(good).slice(0, 60)]) { const r = readSave(bad, () => 99); expect(r.save).toBeNull(); expect(r.settings).toEqual(DEFAULTS); }
    const cut = JSON.stringify(good).replace('"x":5', '"x":@@'); expect(readSave(cut, () => 99).settings.volume).toBe(0.3); const odd = readSave(JSON.stringify({ ...good, pitch: 'up', weather: 'snow', trust: 5, hand: 7, settings: { volume: 9, fov: 'big' } }), () => 1); expect(odd.save!.pitch).toBe(0); expect(odd.save!.weather).toBe('clear'); expect(odd.settings.volume).toBe(1); expect(odd.settings.fov).toBe(72);
  });
});
