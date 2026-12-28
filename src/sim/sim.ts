import { CHUNK, type World } from './world';
import { KINDS, treesOf, type Solid, type Spot } from './flora';
import { Fauna, type Animal, type Ctx, type Ev, type Food } from './fauna';
import { Player, dome, noInput, type Input, type Near } from './player';
import { Sky } from './sky';
import { hash, hash01, rng } from './rng';

export interface Item extends Food { type: 'fruit' | 'stone'; vx: number; vy: number; vz: number; size: number; tint: number; rest: boolean; age: number; own: boolean; px: number; py: number; pz: number; thrown: boolean; spot: number; hang: boolean }
export interface Hint { key: string; text: string }
export type Hand = { type: 'fruit' | 'stone'; tint: number; size: number } | null;
interface Patch { solids: Solid[]; spots: Spot[] }
export const TICK = 1 / 60;

/** The whole living world without any graphics: time, weather, player, animals, loose things. */
export class Sim implements Near {
  readonly sky: Sky; readonly player: Player; readonly fauna: Fauna; readonly items: Item[] = []; hand: Hand = null; readonly events: Ev[] = []; time = 0; private map = new Map<number, Patch>(); private taken = new Set<number>(); private left = new Map<number, { n: number; t: number }>(); private r; private nid = 1; private useHeld = false; charge = 0; drinking = 0; private lastStep = 0; private heldFood: Item | null = null; shaken: { x: number; y: number; z: number; h: number; t: number } | null = null; sync = false;
  private ctx: Ctx;
  constructor(readonly world: World) {
    this.r = rng(hash(world.seed, 31)); this.sky = new Sky(world.seed); this.player = new Player(world, this);
    const p = this.player, self = this; /* Animals see the rock as ground: their y is what is drawn, and its steps turn them away like any steep slope. */ /* No water in hollows cut under a bank or behind a fall. */ const land = Object.create(world, { groundHeight: { value: (x: number, z: number) => world.stand(x, z) }, waterHeight: { value: (x: number, z: number) => world.waterHeight(x, z) }, bed: { value: (x: number, z: number) => Math.max(world.groundHeight(x, z), world.stand(x, z)) } }) as World; this.ctx = { w: land, near: this, sky: this.sky, p: { get x() { return p.x; }, get y() { return p.y; }, get z() { return p.z; }, get yaw() { return p.yaw; }, get speed() { return p.speed; }, get crouched() { return p.crouched; }, get swimming() { return p.mode === 'swim'; }, get hand() { return self.hand?.type ?? null; }, fov: 0.95, get high() { return p.mode === 'climb' || p.mode === 'perch'; } } as any, foods: this.items, emit: (e) => this.emit(e), eat: (f, a) => this.eaten(f as Item, a), ready: (x, z) => this.sync || this.map.has(key(Math.floor(x / CHUNK), Math.floor(z / CHUNK))) };
    this.fauna = new Fauna(this.ctx);
  }
  /** Puts the player where a save says. The land can be different now: a place under water, in rock or on a steep face becomes the nearest safe dry one. */
  wake(x: number, y: number, z: number, yaw: number) {
    const w = this.world, p = this.player; let top = -Infinity; this.solids(x, z, 1.5, (s) => { const t = dome(s, x, z); if (Math.abs(t - y) < 0.5) top = t; });
    /** Rock around a place is level enough to stand still on. */
    const even = (a: number, b: number, h: number) => w.solid(a, h - 0.4, b) >= 1 || [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]].every(([u, v]) => Math.abs(w.floorAt(a + u, b + v, h + 0.5) - h) < 0.3);
    const dry = (a: number, b: number) => { const h = w.groundHeight(a, b); if (Math.abs(w.stand(a, b) - h) > 0.3 || !even(a, b, h) || w.waterHeight(a, b) > h + 0.4 || w.groundNormal(a, b)[1] < 0.78) return false; let free = true; this.solids(a, b, 0.6, (s) => { const f = KINDS[s.kind].form, soft = f === 'rock' || f === 'log'; if (soft ? dome(s, a, b) > h + 0.1 : Math.hypot(s.x - a, s.z - b) < s.r + 0.45) free = false; }); return free; };
    if (top > w.waterHeight(x, z)) { p.place(x, z, yaw); p.x = x; p.z = z; p.y = top; return; }
    const ledge = w.floorAt(x, z, y + 0.3); if (Math.abs(ledge - y) < 0.4 && w.solid(x, y - 0.4, z) < 1 && even(x, z, ledge) && w.solid(x, y + 1, z) > 0.35 && w.waterHeight(x, z) < y) { p.place(x, z, yaw); p.y = ledge; return; }
    let a = x, b = z; search: for (let r = 0; r < 400; r += 1.5) for (let t = 0; t < 6.283; t += r ? 1.5 / r : 7) if (dry(x + Math.cos(t) * r, z + Math.sin(t) * r)) { a = x + Math.cos(t) * r; b = z + Math.sin(t) * r; break search; }
    p.place(a, b, yaw);
  }
  setFov(half: number) { (this.ctx.p as any).fov = half; }
  emit(e: Ev) { if (this.events.length < 200) this.events.push(e); }
  // ---- chunk data ----
  addChunk(ci: number, cj: number, solids: Solid[], spots: Spot[]) { this.map.set(key(ci, cj), { solids, spots }); for (const s of spots) if (s.type === 'stone' && !this.taken.has(s.id)) this.items.push(this.item('stone', s.x, s.y + s.h * 0.5, s.z, s.h, s.id)); else if (s.type === 'fruit' && Math.hypot(s.x - this.player.x, s.z - this.player.z) < 1e9) { const n = Math.floor(hash01(s.id, 4) * 2.2), K = KINDS[s.kind], R = Math.min(3, K.crown ?? 2); for (let i = 0; i < n; i++) if (!this.taken.has(s.id + i + 1)) { const a = hash01(s.id, 10 + i) * 6.283, q = 0.7 + hash01(s.id, 20 + i) * R, x = s.x + Math.cos(a) * q, z = s.z + Math.sin(a) * q, w = this.world.sample(x, z); if (w.shore < 0.4) continue; const it = this.item('fruit', x, this.world.stand(x, z) + 0.05, z, 0.055, s.id + i + 1); it.tint = (s.id % 100) / 100; this.items.push(it); } if (K.h < 10) for (let i = 0; i < 2; i++) if (!this.taken.has(s.id + 50 + i)) { const a = hash01(s.id, 30 + i) * 6.283, it = this.item('fruit', s.x + Math.cos(a) * (K.r + 0.13), s.y + 1.15 + 0.5 * i, s.z + Math.sin(a) * (K.r + 0.13), 0.062, s.id + 50 + i); it.tint = (s.id % 100) / 100; it.hang = true; this.items.push(it); } } }
  dropChunk(ci: number, cj: number) { this.map.delete(key(ci, cj)); for (let i = this.items.length - 1; i >= 0; i--) { const t = this.items[i]; if (!t.held && Math.floor(t.x / CHUNK) === ci && Math.floor(t.z / CHUNK) === cj) this.items.splice(i, 1); } }
  private patch(ci: number, cj: number): Patch | undefined { let p = this.map.get(key(ci, cj)); if (!p && this.sync) { const f = treesOf(this.world, ci, cj); this.addChunk(ci, cj, f.solids, f.spots); p = this.map.get(key(ci, cj)); } return p; }
  solids(x: number, z: number, r: number, f: (s: Solid) => void) { const R = r + 4; for (let i = Math.floor((x - R) / CHUNK); i <= Math.floor((x + R) / CHUNK); i++) for (let j = Math.floor((z - R) / CHUNK); j <= Math.floor((z + R) / CHUNK); j++) { const p = this.patch(i, j); if (p) for (const s of p.solids) { const m = r + s.r + s.len / 2, dx = s.x - x, dz = s.z - z; if (dx * dx + dz * dz < m * m) f(s); } } }
  spots(x: number, z: number, r: number, f: (s: Spot) => void) { for (let i = Math.floor((x - r) / CHUNK); i <= Math.floor((x + r) / CHUNK); i++) for (let j = Math.floor((z - r) / CHUNK); j <= Math.floor((z + r) / CHUNK); j++) { const p = this.patch(i, j); if (p) for (const s of p.spots) if (Math.abs(s.x - x) < r && Math.abs(s.z - z) < r) f(s); } }

  // ---- loose things ----
  private item(type: 'fruit' | 'stone', x: number, y: number, z: number, size: number, spot = 0): Item { return { id: this.nid++, type, x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, size, tint: this.r(), rest: true, age: 0, own: false, thrown: false, spot, hang: false }; }
  private remove(it: Item) { it.gone = true; if (it.spot) this.taken.add(it.spot); const i = this.items.indexOf(it); if (i >= 0) this.items.splice(i, 1); }
  private eaten(it: Item, a: Animal) { this.emit({ t: 'eat', x: a.x, y: a.y, z: a.z, k: a.sp.sh, sp: a.sp.id }); if (it.held) { this.fauna.fedBy(a); this.hand = null; this.drop(); } else if (it.own) this.fauna.fedBy(a); this.remove(it); }
  private drop() { if (this.heldFood) { this.heldFood.gone = true; const i = this.items.indexOf(this.heldFood); if (i >= 0) this.items.splice(i, 1); this.heldFood = null; } }
  private hold(h: Hand) { this.drop(); this.hand = h; if (h?.type === 'fruit') { const it = this.item('fruit', this.player.x, this.player.y + 1.1, this.player.z, h.size); it.held = true; it.own = true; it.tint = h.tint; this.heldFood = it; this.items.push(it); } }
  giveHand(h: Hand) { this.hold(h); }
  /** The item the player looks at within reach. */
  private lookItem(): Item | null { const p = this.player, e = [p.x, p.y + p.eye, p.z], cp = Math.cos(p.pitch), d = [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp]; let best: Item | null = null, b = 0.55; for (const it of this.items) { if (it.held || it.gone) continue; const dx = it.x - e[0], dy = it.y - e[1], dz = it.z - e[2], q = Math.hypot(dx, dy, dz); if (q > 2.7) continue; const off = Math.acos(Math.min(1, (dx * d[0] + dy * d[1] + dz * d[2]) / q)), m = off + (Math.hypot(dx, dz) < 0.9 ? -0.35 : 0) + q * 0.03; if (m < b) { b = m; best = it; } } return best; }
  private fruitTree(): Spot | null { const p = this.player; let best: Spot | null = null, b = 9; this.spots(p.x, p.z, 4, (s) => { if (s.type !== 'fruit') return; const d = Math.hypot(s.x - p.x, s.z - p.z) - KINDS[s.kind].r, a = Math.atan2(-(s.x - p.x), -(s.z - p.z)); if (d < 1.7 && d < b && Math.cos(a - p.yaw) > 0.55) { b = d; best = s; } }); return best; }
  private water(): boolean { const p = this.player; if (p.mode !== 'walk' || p.pitch > -0.28) return false; const x = p.x - Math.sin(p.yaw) * 0.9, z = p.z - Math.cos(p.yaw) * 0.9, w = this.world.waterHeight(x, z); return w > p.y - 0.9 && w < p.y + 1; }
  /** What E does right now. */
  use(): { hint: Hint; run: () => void } | null {
    const p = this.player; if (p.mode === 'climb') return { hint: { key: 'W S', text: 'climb · Space to jump off' }, run: () => {} }; if (p.mode === 'swing') return { hint: { key: 'Space', text: 'let go' }, run: () => {} }; if (p.mode === 'perch') return { hint: { key: 'C + S', text: 'climb down · Space to jump' }, run: () => {} };
    const it = this.lookItem(); if (it && !this.hand) return { hint: { key: 'E', text: it.type === 'stone' ? 'pick up stone' : it.hang ? 'pick fruit' : 'pick up fruit' }, run: () => { this.remove(it); this.hold({ type: it.type, tint: it.tint, size: it.size }); this.emit({ t: 'pick', x: it.x, y: it.y, z: it.z }); } };
    const t = p.target(); if (t) return { hint: { key: 'E', text: t.kind === 'vine' ? 'grab the vine' : 'climb the tree' }, run: () => {} };
    const s = this.fruitTree(); if (s) { const q = this.left.get(s.id) ?? { n: 6, t: 0 }; if (q.n > 0) return { hint: { key: 'E', text: 'shake the branches' }, run: () => this.shake(s) }; }
    if (this.water()) return { hint: { key: 'E', text: 'drink' }, run: () => { this.drinking = 2.4; this.emit({ t: 'drink', x: p.x, y: p.y, z: p.z }); } };
    if (this.hand) return { hint: { key: 'E', text: 'put down · hold left mouse to throw' }, run: () => { const h = this.hand!; this.hold(null); const x = p.x - Math.sin(p.yaw) * 0.8, z = p.z - Math.cos(p.yaw) * 0.8, i = this.item(h.type, x, p.y + 0.9, z, h.size); i.tint = h.tint; i.rest = false; i.own = true; this.items.push(i); } };
    return null;
  }
  shake(s: Spot) { const q = this.left.get(s.id) ?? { n: 6, t: 0 }; this.left.set(s.id, q); q.t = this.time; const n = Math.min(q.n, 1 + Math.floor(this.r() * 3)), K = KINDS[s.kind], R = Math.min(2.6, (K.crown ?? 2) * 0.5); q.n -= n; for (let i = 0; i < n; i++) { const a = this.r() * 6.283, m = 0.6 + this.r() * R, it = this.item('fruit', s.x + Math.cos(a) * m, s.y + Math.min(9, s.h * 0.62) + this.r(), s.z + Math.sin(a) * m, 0.055); it.tint = (s.id % 100) / 100; it.rest = false; it.own = true; this.items.push(it); } this.shaken = { x: s.x, y: s.y, z: s.z, h: s.h, t: this.time }; this.emit({ t: 'rustle', x: s.x, y: s.y + Math.min(8, s.h * 0.6), z: s.z, k: 1.4 }); this.fauna.noise(s.x, s.z, 14, 0.5); }
  throwItem(power: number) { const h = this.hand, p = this.player; if (!h) return; this.hold(null); const v = 6 + 13 * power, cp = Math.cos(p.pitch + 0.09), it = this.item(h.type, p.x - Math.sin(p.yaw) * 0.45 + Math.cos(p.yaw) * 0.2, p.y + p.eye - 0.12, p.z - Math.cos(p.yaw) * 0.45 - Math.sin(p.yaw) * 0.2, h.size); it.tint = h.tint; it.own = true; it.thrown = true; it.rest = false; it.vx = -Math.sin(p.yaw) * cp * v + p.vx; it.vy = Math.sin(p.pitch + 0.09) * v; it.vz = -Math.cos(p.yaw) * cp * v + p.vz; this.items.push(it); this.emit({ t: 'throw', x: p.x, y: p.y + 1.5, z: p.z, k: power }); }
  private fly(it: Item, dt: number) {
    it.age += dt; it.px = it.x; it.py = it.y; it.pz = it.z; if (it.rest || it.held || it.hang) return; it.vy -= 9.81 * dt; const nx = it.x + it.vx * dt, ny = it.y + it.vy * dt, nz = it.z + it.vz * dt, sp = Math.hypot(it.vx, it.vy, it.vz);
    if (it.thrown) { const a = this.fauna.struck(it.x, it.y, it.z, nx, ny, nz, it.size); if (a) { it.thrown = false; if (it.type === 'stone' && sp > 5) { this.fauna.hurt(a, sp / 15); this.emit({ t: 'thud', x: nx, y: ny, z: nz, k: 1 }); } else if (it.type === 'fruit') a.scare = Math.min(1.2, a.scare + 0.35); it.vx *= -0.2; it.vz *= -0.2; it.vy *= 0.3; } }
    it.x = nx; it.y = ny; it.z = nz; this.solids(it.x, it.z, it.size, (s) => { const f = KINDS[s.kind].form, d = dome(s, it.x, it.z); if (f === 'rock' || f === 'log') { if (it.y < d + it.size) { it.y = d + it.size; it.vy = Math.abs(it.vy) * 0.3; it.vx *= 0.6; it.vz *= 0.6; } return; } if (it.y > s.top) return; const dx = it.x - s.x, dz = it.z - s.z, q = Math.hypot(dx, dz) || 1, m = s.r * 0.92 + it.size; if (q < m) { const vn = (it.vx * dx + it.vz * dz) / q; it.x = s.x + (dx / q) * m; it.z = s.z + (dz / q) * m; if (vn < 0) { it.vx -= (dx / q) * vn * 1.35; it.vz -= (dz / q) * vn * 1.35; if (-vn > 3) { this.emit({ t: 'knock', x: it.x, y: it.y, z: it.z, k: Math.min(1, -vn / 14) }); this.fauna.noise(it.x, it.z, 16, 0.7); it.thrown = false; } } } });
    const f0 = this.world.solid(it.x, it.y, it.z); let on: number[] | null = null;
    if (f0 < 1) { const e = 0.15, W = this.world, a = W.solid(it.x + e, it.y, it.z) - W.solid(it.x - e, it.y, it.z), b = W.solid(it.x, it.y + e, it.z) - W.solid(it.x, it.y - e, it.z), c = W.solid(it.x, it.y, it.z + e) - W.solid(it.x, it.y, it.z - e), l = Math.hypot(a, b, c) || 1; on = [a / l, b / l, c / l]; const m = it.size * 0.6 - f0; if (m > 0) { it.x += on[0] * m; it.y += on[1] * m; it.z += on[2] * m; const vn = it.vx * on[0] + it.vy * on[1] + it.vz * on[2]; if (vn < 0) { for (const [k, q] of [['vx', on[0]], ['vy', on[1]], ['vz', on[2]]] as ['vx', number][]) it[k] = (it[k] - q * vn * 1.3) * 0.75; if (vn < -3) { this.emit({ t: 'knock', x: it.x, y: it.y, z: it.z, k: Math.min(1, -vn / 14) }); this.fauna.noise(it.x, it.z, 16, 0.7); it.thrown = false; } } } }
    const fl = this.world.floorAt(it.x, it.z, it.y + 0.1), g = (fl === fl ? fl : it.y) + it.size * 0.6, wl = this.world.waterHeight(it.x, it.z); if (wl > g && it.y < wl && it.py >= wl) { this.emit({ t: 'plop', x: it.x, y: wl, z: it.z, k: Math.min(1.5, sp * 0.12) }); this.fauna.noise(it.x, it.z, 13, 0.6); it.vx *= 0.3; it.vz *= 0.3; it.vy *= 0.25; it.thrown = false; } if (wl > g && it.y < wl) { it.vx *= 1 - 2 * dt; it.vz *= 1 - 2 * dt; if (it.type === 'fruit') { it.vy += 14 * dt; it.vy *= 1 - 3 * dt; const f = this.world.sample(it.x, it.z); it.vx += f.fx * dt; it.vz += f.fz * dt; } else it.vy *= 1 - 2.5 * dt; }
    if (it.y < g) { it.y = g; if (it.vy < -1.6) { this.emit({ t: 'thud', x: it.x, y: g, z: it.z, k: Math.min(1, -it.vy / 12) * (it.type === 'stone' ? 1 : 0.6) }); if (it.thrown) this.fauna.noise(it.x, it.z, 12, 0.7); it.vy *= -0.26; } else it.vy = 0; it.vx *= 0.62; it.vz *= 0.62; it.thrown = false; const n = on ?? this.world.groundNormal(it.x, it.z); it.vx += n[0] * 1.2 * dt * 9; it.vz += n[2] * 1.2 * dt * 9; if (Math.hypot(it.vx, it.vy, it.vz) < 0.35) { it.rest = true; it.vx = it.vy = it.vz = 0; } }
    if (it.age > 200 && !it.spot) this.remove(it);
  }

  /** One fixed step of the world. */
  tick(i: Input = noInput(), dt = TICK) {
    this.time += dt; this.sky.tick(dt); const p = this.player, u = i.use && !this.useHeld; this.useHeld = i.use; let pass = i; if (u) { const a = this.use(); if (a && a.hint.key === 'E' && !/vine|climb/.test(a.hint.text)) { a.run(); pass = { ...i, use: false }; } }
    const wasIn = p.mode === 'swim'; p.tick(pass, dt); if (p.mode === 'swim' && !wasIn) this.emit({ t: 'splash', x: p.x, y: p.y + 1.3, z: p.z, k: Math.min(2, 0.5 + Math.abs(p.vy) * 0.2) }); if (this.heldFood) { this.heldFood.x = p.x; this.heldFood.y = p.y + 1.1; this.heldFood.z = p.z; }
    this.charge = i.hold && this.hand ? Math.min(1, this.charge + dt / 0.75) : this.charge; if (!i.hold && this.charge > 0) { if (this.hand) this.throwItem(this.charge); this.charge = 0; } this.drinking = Math.max(0, this.drinking - dt);
    const st = p.mode === 'swim' ? 1.5 : p.mode === 'climb' ? 0.55 : p.speed > 4 ? 1.55 : 0.82; if (p.stride - this.lastStep > st) { this.lastStep = p.stride; this.emit({ t: p.mode === 'swim' ? 'stroke' : p.mode === 'climb' ? 'climb' : 'step', x: p.x, y: p.y, z: p.z, k: p.speed > 4 ? 1 : p.crouched ? 0.25 : 0.55 }); } if (p.landed > 0.1) this.emit({ t: 'land', x: p.x, y: p.y, z: p.z, k: p.landed });
    if (p.speed > 4.5 && p.mode === 'walk' && this.r() < dt * 0.8) this.fauna.noise(p.x, p.z, 17, 0.35); for (const q of this.left.values()) if (q.n < 6 && this.time - q.t > 150) { q.n++; q.t = this.time; }
    for (let k = this.items.length - 1; k >= 0; k--) this.fly(this.items[k], dt); this.fauna.tick(dt);
  }
  /** Fruit knocked loose by birds and monkeys. */
  loose(x: number, y: number, z: number) { if (this.items.length > 900) return; const it = this.item('fruit', x, y - 0.3, z, 0.05); it.rest = false; this.items.push(it); }
}
const key = (i: number, j: number) => i * 1048583 + j;
