import { angDiff, clamp, damp, smooth } from './rng';
import { KINDS, type Solid } from './flora';
import { dome } from './player';
import { newGround } from './world';
import type { Animal, Fauna } from './fauna';

const G = newGround(), turn = (a: number, b: number, m: number) => a + clamp(angDiff(a, b), -m, m);
const reset = (a: Animal) => { const A = a.act; A.headDown = A.lie = A.sit = A.sleep = A.groom = A.crouch = A.eat = A.rear = A.shake = A.jaw = 0; A.look = null; };
const leadOf = (a: Animal) => a.g.act?.find((o) => o.lead && o.state !== 'dead' && o.state !== 'dying') ?? a;

/** One step through open water: turns away from the bank, stays between the bed and the surface. need = least depth, top = how near the origin may come to the surface. */
export function glide(F: Fauna, a: Animal, tx: number, ty: number, tz: number, speed: number, dt: number, need: number, top: number) {
  const w = F.c.w, s = a.sp; let ux = tx - a.x, uz = tz - a.z; const q = Math.hypot(ux, uz); if (q > 0.35) { ux /= q; uz /= q; } else { ux = Math.sin(a.yaw); uz = Math.cos(a.yaw); if (speed > 0 && speed < s.walk * 1.3) speed *= 0.4; }
  const look = 0.8 + a.r + a.v * 0.7, X = a.x + Math.sin(a.yaw) * look, Z = a.z + Math.cos(a.yaw) * look, wl = w.waterHeight(a.x, a.z); let urgent = 1;
  if (w.waterHeight(X, Z) - w.bed(X, Z) < need || w.sample(X, Z, G).shore > -0.5) { const gx = w.sample(a.x + 2, a.z, G).shore - w.sample(a.x - 2, a.z, G).shore, gz = w.sample(a.x, a.z + 2, G).shore - w.sample(a.x, a.z - 2, G).shore, l = Math.hypot(gx, gz) || 1, nx = gx / l, nz = gz / l, out = ux * nx + uz * nz; if (out > 0) { ux -= nx * out; uz -= nz * out; } ux -= nx * 0.8; uz -= nz * 0.8; urgent = 2.2; speed = Math.max(speed * 0.7, 0.3); }
  for (const o of a.g.act ?? []) if (o !== a && o.swim) { const ox = a.x - o.x, oz = a.z - o.z, m = Math.hypot(ox, oz), k = (a.r + o.r) * 1.3; if (m < k && m > 0.01) { ux += (ox / m) * (1 - m / k) * 1.4; uz += (oz / m) * (1 - m / k) * 1.4; } }
  const e = angDiff(a.yaw, Math.atan2(ux, uz)), rate = (0.9 + 0.55 / Math.max(0.15, a.r)) * urgent * (a.v > s.run * 0.5 ? 1.5 : 1); a.yaw += clamp(e, -rate * dt, rate * dt); speed *= Math.max(0.3, Math.cos(clamp(e, -1.5, 1.5))); a.v += clamp(speed - a.v, -1.6 * dt, (1 + s.run * 0.9) * dt);
  const x = a.x + Math.sin(a.yaw) * a.v * dt, z = a.z + Math.cos(a.yaw) * a.v * dt, was = wl - w.bed(a.x, a.z), gy = w.bed(x, z), dep = w.waterHeight(x, z) - gy; if (dep > need * 0.5 || dep > was) { a.x = x; a.z = z; } else { a.v *= 0.8; a.yaw += (a.seed > 0.5 ? 1 : -1) * 2 * dt; }
  a.vy = damp(a.vy, clamp((ty - a.y) * 1.3, -0.2 - a.v * 0.7, 0.2 + a.v * 0.7), 3.5, dt); const lo = w.bed(a.x, a.z) + Math.min(a.r * 0.45, 0.3), hi = Math.max(lo, w.waterHeight(a.x, a.z) - top); a.y = clamp(a.y + a.vy * dt, lo, hi); a.swim = true; a.air = false; a.act.swim = 1; a.wet = 1; a.ground = a.y;
  if (a.v > 1.2 && a.y > hi - 0.25 && F.rnd() < dt * 5) F.c.emit({ t: 'splash', x: a.x, y: hi + top, z: a.z, k: a.v * 0.07 * (0.5 + a.r) });
}
/** A point of open water near the group's home. */
function pool(F: Fauna, a: Animal, r: number, need: number) { const w = F.c.w; let best = -1e9; for (let i = 0; i < 9; i++) { const q = F.rnd(6.283), m = F.rnd(r), x = a.g.hx + Math.cos(q) * m, z = a.g.hz + Math.sin(q) * m, g = w.sample(x, z, G), dep = g.water - g.h; if (g.shore > -0.8 || dep < need) continue; const v = F.rnd() + Math.min(12, Math.hypot(x - a.x, z - a.z)) * 0.05; if (v > best) { best = v; a.tx = x; a.tz = z; a.ty = g.h + 0.35 + (dep - 0.8) * F.rnd(0.15, 0.85); } } }
/** Chase a shoal: slow approach, then a burst into it. Returns true while the hunt goes on. */
function fishing(F: Fauna, a: Animal, dt: number, need: number, top: number): boolean {
  const s = a.sp, sh = a.shoal; if (!sh || sh.n < 1 || !F.shoals.live.has(sh.id)) { a.shoal = null; a.cool = 12; return false; } const q = Math.hypot(sh.x - a.x, sh.z - a.z);
  if (a.state === 'stalk') { if (q < 4.5 + a.r * 3) { F.set(a, 'sprint', 4); F.stats.hunts++; } else if (a.t > 40 || q > 48) { a.shoal = null; a.cool = 25; return false; } glide(F, a, sh.x, sh.y, sh.z, s.walk * 1.7, dt, need, top); return true; }
  let k = 0, b = 1e9; for (let i = 0; i < sh.n; i++) { const d = Math.hypot(sh.pos[i * 3] - a.x, sh.pos[i * 3 + 1] - a.y, sh.pos[i * 3 + 2] - a.z); if (d < b) { b = d; k = i; } } a.act.jaw = b < 1.4 ? 1 : 0; const m = a.r * 1.6, mx = a.x + Math.sin(a.yaw) * m, mz = a.z + Math.cos(a.yaw) * m;
  if (F.shoals.take(sh, mx, a.y, mz, 0.32 + a.r * 0.4)) { F.stats.kills++; a.caught++; a.hold = 7; a.holdS = sh.size; a.hunger = Math.max(0, a.hunger - 0.4); a.shoal = null; F.set(a, 'feed', 7); const wl = F.c.w.waterHeight(a.x, a.z); if (wl - a.y < 1.4) F.c.emit({ t: 'splash', x: mx, y: wl, z: mz, k: 0.5 + a.r }); return true; }
  if (a.t > 4.5) { F.stats.fails++; a.shoal = null; a.cool = 14; F.set(a, 'travel', 6); return false; } glide(F, a, sh.pos[k * 3], sh.pos[k * 3 + 1], sh.pos[k * 3 + 2], s.run, dt, need, top); return true;
}

/** On a visit to a swimmer: where to go now, and how fast. First to a place some metres in front of the eyes, then slowly across from one side to the other for seven seconds, then away. */
export function visit(F: Fauna, a: Animal, d: number, near: number): [number, number, number] | null {
  const g = a.g, p = F.c.p; if (near > 6 && d < 7.5 && p.swimming) { const [f, l] = F.ahead(a), q = F.at(f + 3, l + (l < 0 ? -9 : 9)); return [q[0], q[1], a.sp.run * 0.5]; } // hippo and crocodile always give way to a swimmer, to the side
  if (!((g.cue ?? 0) > F.time) || a.scare > 0.6) return null; const i = Math.max(0, g.act?.indexOf(a) ?? 0), sd = g.side ?? 1;
  if (a === leadOf(a)) { if (g.met === undefined && d < near + 3.5 && F.ahead(a)[0] > 2) g.met = F.time; if (!p.swimming || d > 110 || (g.met !== undefined && F.time - g.met > 7)) { g.cue = F.time; g.met = undefined; const q = F.at(16, -sd * 14); a.tx = q[0]; a.tz = q[1]; return null; } }
  const age = g.met === undefined ? 0 : F.time - g.met, [x, z] = F.at(near + p.speed * 0.6 + (i % 3) * 0.6, sd * (3.2 - age * 1.05) + (i ? (i % 2 ? 0.9 : -0.9) * Math.ceil(i / 2) : 0)); return [x, z, clamp(Math.hypot(x - a.x, z - a.z) * 0.8, a.sp.walk, a.sp.run * 0.65)];
}
/** Deep water here and where a jump ends, at the same level. */
const clear = (F: Fauna, a: Animal) => { const w = F.c.w, wl = w.waterHeight(a.x, a.z); return [0, 2, 4, 6].every((q) => { const x = a.x + Math.sin(a.yaw) * q, z = a.z + Math.cos(a.yaw) * q, l = w.waterHeight(x, z); return Math.abs(l - wl) < 0.4 && l - w.bed(x, z) > 1.6; }); };
/** A visit of a swimming animal at the height of the eyes, or with its back out of the water when the player looks from above. */
function come(F: Fauna, a: Animal, dt: number, d: number, need: number, top: number): boolean {
  if (['flee', 'breathe', 'sprint', 'bask'].includes(a.state)) return false; const v = visit(F, a, d, 2.6 + a.r * 2.4); if (!v) return false; const p = F.c.p, w = F.c.w, wl = w.waterHeight(a.x, a.z), under = p.y + 1.5 < wl, i = Math.max(0, a.g.act?.indexOf(a) ?? 0);
  if (!under && a.g.met !== undefined && (a.sp.id === 'dolphin' || a.sp.id === 'tigerfish') && F.time - a.g.met > 1.5 && a.seed > 0.35 && clear(F, a) && F.rnd() < dt * 0.6) { a.v = Math.max(a.v, 3.6); a.air = true; a.vy = 2.6 + a.seed; F.c.emit({ t: 'splash', x: a.x, y: wl, z: a.z, k: 0.8 }); return true; }
  const lift = under ? top : -a.r * 0.22; glide(F, a, v[0], under ? clamp(p.y + 1.3 + ((i % 3) - 1) * 0.35, w.bed(a.x, a.z) + 0.35, wl - 0.35) : wl - lift, v[1], v[2], dt, need, lift); if (a.state !== 'travel') F.set(a, 'travel', 9); return true;
}

// ------------------------------------------------------------ dolphins and big fish
export function swimmer(F: Fauna, a: Animal, dt: number, d: number) {
  const w = F.c.w, s = a.sp, A = a.act, p = F.c.p, need = s.deep!, wl = w.waterHeight(a.x, a.z), gy = w.bed(a.x, a.z), dolphin = s.id === 'dolphin', L = leadOf(a), top = dolphin ? 0.02 : 0.16; reset(a); A.swim = 1; a.swim = true;
  if (a.air) { a.vy -= 9.81 * dt; a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt; a.y += a.vy * dt; if (a.vy < 0 && a.y < Math.max(wl - 0.1, w.bed(a.x, a.z) + 0.2)) { a.y = Math.max(a.y, w.bed(a.x, a.z) + 0.2); a.air = false; F.c.emit({ t: 'splash', x: a.x, y: wl, z: a.z, k: 1.6 }); a.vy *= 0.5; F.set(a, 'travel', 8); } return; }
  if (!(wl > gy + 0.3)) { a.y = gy; a.v = 0; A.shake = 1; a.x += clamp(a.g.hx - a.x, -0.5 * dt, 0.5 * dt); a.z += clamp(a.g.hz - a.z, -0.5 * dt, 0.5 * dt); return; }
  if (s.breath) { a.dive -= dt; if (a.dive < 0 && a.state !== 'breathe' && a.state !== 'sprint') { a.dive = 0; F.set(a, 'breathe', 12); } }
  if (a.scare > 0.8 && a.state !== 'flee' && a.state !== 'breathe') { F.set(a, 'flee', F.rnd(3, 6)); a.shoal = null; F.c.emit({ t: 'splash', x: a.x, y: wl, z: a.z, k: 0.3 + a.r }); }
  if (come(F, a, dt, d, need, top)) return; let tx = a.tx, tz = a.tz, ty = a.ty, speed = 0;
  switch (a.state) {
    case 'flee': { const q = Math.atan2(a.x - p.x, a.z - p.z); tx = a.x + Math.sin(q) * 12; tz = a.z + Math.cos(q) * 12; ty = gy + 0.6; speed = s.run * (a.breath > 0.3 ? 1 : 0.5); if (a.think < 0 && a.scare < 0.5) F.set(a, 'travel', 3); break; }
    case 'breathe': tx = a.x + Math.sin(a.yaw) * 8; tz = a.z + Math.cos(a.yaw) * 8; ty = wl; speed = s.walk * 1.15; if (a.y > wl - (dolphin ? 0.16 : 0.24) || a.think < 0) { a.dive = s.breath! * F.rnd(0.7, 1.4); F.c.emit({ t: dolphin ? 'blow' : 'gulp', x: a.x + Math.sin(a.yaw) * a.r * 1.4, y: wl, z: a.z + Math.cos(a.yaw) * a.r * 1.4, k: a.r, sp: s.id, id: a.id }); if (!dolphin) A.jaw = 1; F.set(a, 'travel', F.rnd(4, 9)); pool(F, a, 40, need); } break;
    case 'stalk': case 'sprint': if (fishing(F, a, dt, need, top)) return; F.set(a, 'travel', 5); break;
    case 'feed': A.eat = 1; A.jaw = 0.25; tx = a.x + Math.sin(a.yaw) * 6; tz = a.z + Math.cos(a.yaw) * 6; ty = dolphin ? wl - 0.1 : a.y; speed = s.walk * 0.6; if (a.think < 0) F.set(a, 'travel', 6); break;
    case 'graze': ty = gy + 0.1; A.headDown = 1; A.eat = 1; speed = s.walk * 0.22; tx = a.x + Math.sin(a.yaw + 0.3 * Math.sin(F.time * 0.5 + a.seed * 9)) * 4; tz = a.z + Math.cos(a.yaw + 0.3 * Math.sin(F.time * 0.5 + a.seed * 9)) * 4; a.hunger = Math.max(0, a.hunger - dt / 40); if (a.think < 0) { F.set(a, 'travel', F.rnd(6, 14)); pool(F, a, 24, need); } break;
    case 'come': { const q = F.time * 0.45 + a.seed * 6.28, R = 2.6 + a.seed * 1.6 - 0.8 * Math.max(0, F.trustOf(a)); if (p.speed > 3.6 || d > 26 || a.think < 0) { a.cool = F.rnd(40, 90); F.set(a, 'travel', 8); pool(F, a, 40, need); break; } tx = p.x + Math.cos(q) * R; tz = p.z + Math.sin(q) * R; ty = clamp(p.y + 0.9 + 0.5 * Math.sin(F.time * 0.7 + a.seed * 5), gy + 0.5, wl - 0.2); speed = clamp(Math.hypot(tx - a.x, tz - a.z) * 0.7, 0.5, s.walk * 1.5); A.look = [p.x, p.y + 1.3, p.z]; if (d < 5) F.addTrust(s.id, dt * 0.002); break; }
    case 'play': { tx = a.x + Math.sin(a.yaw) * 9; tz = a.z + Math.cos(a.yaw) * 9; speed = s.run; if (a.t < 1.3) ty = wl - 1.8; else { ty = wl + 1; if (a.y > wl - 0.3 && a.v > 3.4 && clear(F, a)) { a.air = true; a.vy = 2.6 + a.seed; F.c.emit({ t: 'splash', x: a.x, y: wl, z: a.z, k: 0.8 }); return; } } if (a.think < 0) F.set(a, 'travel', 9); break; }
    default: {
      if (a.state !== 'travel' && a.state !== 'idle') F.set(a, 'travel', 4);
      if (a !== L) { const an = a.seed * 6.283, m = 1 + a.r * 2 + a.seed * 2.4; tx = L.x + Math.sin(an) * m; tz = L.z + Math.cos(an) * m; ty = clamp(L.y + (a.seed - 0.5) * 1.2, gy + 0.35, wl - 0.35); if (a.young && a.mother) { tx = a.mother.x + Math.cos(a.mother.yaw) * 0.7; tz = a.mother.z - Math.sin(a.mother.yaw) * 0.7; ty = a.mother.y; } speed = clamp(L.v * 0.8 + (Math.hypot(tx - a.x, tz - a.z) - 1) * 0.5, 0.15, s.run * 0.5); }
      else { speed = a.state === 'idle' ? 0.12 : s.walk * (0.7 + 0.5 * a.seed); if (Math.hypot(tx - a.x, tz - a.z) < 2 || a.think < 0) { pool(F, a, 40, need); F.set(a, F.rnd() < 0.25 ? 'idle' : 'travel', F.rnd(8, 20)); } }
      if (a.cool <= 0 && !a.young) { if (s.fisher && a.hunger > 0.4) { const f = F.shoals.nearest(a.x, a.z, 34); if (f) { a.shoal = f; F.set(a, 'stalk', 40); break; } }
        if (dolphin && d < 22 && p.swimming && p.speed < 2.6 && F.trustOf(a) > -0.3 && a.scare < 0.4) { F.set(a, 'come', F.rnd(16, 34)); break; }
        if (dolphin && d < 60 && a.think < 0.5 && F.rnd() < dt * 0.02) { F.set(a, 'play', 5); break; } if (s.graze && a.hunger > 0.3 && F.rnd() < dt * 0.12) { F.set(a, 'graze', F.rnd(9, 24)); break; } } } }
  glide(F, a, tx, ty, tz, speed, dt, need, top);
}

// ------------------------------------------------------------ otters
/** Loud families that live on both sides of the water's edge. */
export function otter(F: Fauna, a: Animal, dt: number, d: number) {
  const w = F.c.w, s = a.sp, A = a.act, p = F.c.p, g = a.g, wl = w.waterHeight(a.x, a.z), gy = w.groundHeight(a.x, a.z), inW = wl - gy > 0.42, L = leadOf(a), bank = g.water ?? { x: g.hx, z: g.hz }, top = 0.09, busy = a.state === 'sprint' || a.state === 'stalk' || a.state === 'feed'; reset(a);
  let foe: Animal | null = null; for (const o of F.live) if (s.fears!.includes(o.sp.id) && o.state !== 'dead' && o.state !== 'sleep') { const q = Math.hypot(o.x - a.x, o.z - a.z); if (q < 15) foe = o; }
  if ((a.scare > 0.75 || (foe && !a.young && a.seed < 0.3)) && a.state !== 'flee') { F.set(a, 'flee', F.rnd(3, 7)); a.shoal = null; if (g.alarm < 0.5) F.warn(a, foe ? foe.x : p.x, foe ? foe.z : p.z, 0.9); }
  if (inW && come(F, a, dt, d, 0.42, top)) return; const act = F.hourAct(s); let tx = a.tx, tz = a.tz, ty = wl - 0.12, speed = 0;
  const near = () => { const an = a.seed * 6.283; tx = bank.x + Math.sin(an) * (0.6 + a.seed * 1.6); tz = bank.z + Math.cos(an) * (0.6 + a.seed * 1.6); if (w.waterHeight(tx, tz) > w.groundHeight(tx, tz) + 0.25) { tx = bank.x * 2 - tx; tz = bank.z * 2 - tz; } return Math.hypot(tx - a.x, tz - a.z) < 0.9 || (!inW && a.t > 14 && Math.hypot(bank.x - a.x, bank.z - a.z) < 4); };
  switch (a.state) {
    case 'flee': if (inW) { const q = Math.atan2(a.x - p.x, a.z - p.z); tx = a.x + Math.sin(q) * 9; tz = a.z + Math.cos(q) * 9; ty = gy + 0.3; } else { tx = g.hx; tz = g.hz; } speed = s.run; if (a.think < 0 && a.scare < 0.5) F.set(a, inW ? 'watch' : 'travel', 4); break;
    case 'watch': A.rear = inW ? 1 : 0.8; A.look = [p.x, p.y + 1.3, p.z]; ty = wl - 0.02; a.yaw = turn(a.yaw, Math.atan2(p.x - a.x, p.z - a.z), 3 * dt); if (a.t < 0.1 && a.seed > 0.4) F.call(a, 1); if (a.think < 0) F.set(a, 'travel', 5); break;
    case 'stalk': case 'sprint': if (fishing(F, a, dt, 0.4, top)) return; F.set(a, 'travel', 4); break;
    case 'feed': A.eat = 1; A.headDown = inW ? 0 : 0.6; A.sit = inW ? 0 : 1; if (a.seed > 0.55 && Math.hypot(bank.x - a.x, bank.z - a.z) < 14 && inW) { near(); speed = s.walk * 1.4; } if (a.think < 0) F.set(a, a.hunger > 0.5 ? 'travel' : 'groom', F.rnd(8, 18)); break;
    case 'groom': if (near()) { A.groom = 1; const k = Math.sin(a.t * 0.9 + a.seed * 6); if (k > 0.55) { A.lie = 1; A.shake = 0.5; } else A.sit = 1; } else speed = s.walk * 1.5; if (a.think < 0) F.set(a, act < 0.3 || a.tired > 0.7 ? 'sleep' : 'travel', F.rnd(10, 40)); break;
    case 'sleep': if (near()) { A.lie = 1; A.sleep = 1; } else speed = s.walk * 1.3; if (a.think < 0 && act > 0.4 && a.tired < 0.3) F.set(a, 'groom', 6); break;
    case 'play': { const o = a.foe; if (!o || o.state === 'dead' || o.state === 'flee' || a.think < 0) { a.foe = null; F.set(a, 'travel', 5); break; } const q = Math.hypot(o.x - a.x, o.z - a.z); tx = o.x + Math.sin(F.time * 2 + a.seed * 6) * 0.6; tz = o.z + Math.cos(F.time * 2 + a.seed * 6) * 0.6; ty = wl - 0.15 - 0.6 * Math.max(0, Math.sin(F.time * 1.7 + a.seed * 9)); speed = s.run * 0.55; if (q < 0.8) { A.jaw = 0.7; A.shake = 0.6; A.rear = Math.sin(F.time * 3 + a.seed * 7) > 0.3 ? 1 : 0; } break; }
    default: {
      if (a.state !== 'travel') F.set(a, 'travel', 5); if (a === L) { speed = s.walk * 1.25; if (a.think < 0 || Math.hypot(tx - a.x, tz - a.z) < 1.5) { pool(F, a, 34, 0.55); a.think = F.rnd(8, 18); } tx = a.tx; tz = a.tz; } else { const m = a.mother && a.young ? a.mother : L, an = a.seed * 6.283; tx = m.x + Math.sin(an) * 1.6; tz = m.z + Math.cos(an) * 1.6; speed = clamp(m.v + (Math.hypot(tx - a.x, tz - a.z) - 1) * 0.6, 0.3, s.run * 0.7); }
      ty = wl - 0.1 - Math.max(0, Math.sin(F.time * 0.8 + a.seed * 3)) * Math.min(1.3, wl - gy - 0.4); // they travel in waves: dive, come up, dive
      if (d < 16 && a.gaze > 0.5 && a.scare > 0.12 && a.t > 2 && F.rnd() < dt * 0.5) { F.set(a, 'watch', F.rnd(2, 5)); break; }
      if (!a.young && a.hunger > 0.3 && a.cool <= 0) { const f = F.shoals.nearest(a.x, a.z, 30); if (f) { a.shoal = f; F.set(a, 'stalk', 40); break; } }
      if (F.rnd() < dt * (a.young ? 0.12 : 0.04)) { const o = g.act?.find((q) => q !== a && q.state === 'travel' && Math.hypot(q.x - a.x, q.z - a.z) < 6); if (o) { a.foe = o; o.foe = a; F.set(a, 'play', F.rnd(5, 11)); F.set(o, 'play', F.rnd(5, 11)); break; } }
      if (a.t > 12 && (act < 0.3 || a.tired > 0.75 || F.rnd() < dt * 0.035)) F.set(a, 'groom', F.rnd(14, 30)); } }
  if (busy) a.foe = null; const wetT = w.waterHeight(tx, tz) > w.groundHeight(tx, tz) + 0.42; if (inW && (wetT || Math.hypot(tx - a.x, tz - a.z) > 3)) glide(F, a, tx, ty, tz, speed, dt, 0.42, top); else F.move(a, tx, tz, speed, 0.5, dt);
}

// ------------------------------------------------------------ hippos
/** By day in the water with eyes, ears and nostrils above it; at dusk out on the bank to graze. */
export function hippo(F: Fauna, a: Animal, dt: number, d: number) {
  const w = F.c.w, s = a.sp, A = a.act, p = F.c.p, g = a.g, wl = w.waterHeight(a.x, a.z), gy = w.groundHeight(a.x, a.z), size = a.scale * (a.young ? 0.5 : 1), inW = wl - gy > 0.5 * size, h = F.c.sky.hour, out = (h > 18 || h < 5.2) && F.c.sky.rain < 0.9, calm = !['bluff', 'standoff', 'leave', 'flee'].includes(a.state);
  if (!inW && (out || !calm)) { if (calm && Math.hypot(a.x - bankX(a), a.z - bankZ(a)) > 45) { F.move(a, bankX(a), bankZ(a), s.walk, 2, dt); return; } F.beast(a, dt, d); return; }
  reset(a); const fl = wl - s.eyes! * size, sink = () => Math.max(gy, fl); let tx = a.tx, tz = a.tz, speed = 0, y = sink(), rate = 1.4; const by = inW && calm && !out ? visit(F, a, d, 10.5) : null;
  if (inW && calm && a.provoked > 0.7 && d < 16 && !a.young) { a.provoked = 0; F.set(a, 'bluff', 6); F.stats.bluffs++; F.call(a, 2); } if (!calm && !inW) F.set(a, 'travel', 5);
  if (!inW) { tx = g.hx; tz = g.hz; F.move(a, tx, tz, s.walk, 0.5, dt); if (a.state !== 'travel') F.set(a, 'travel', 8); return; }
  if (out && a.state !== 'bluff') { tx = bankX(a); tz = bankZ(a); speed = s.walk * 0.8; const q = Math.hypot(tx - a.x, tz - a.z); if (q < 3) { tx += (tx - a.x) * 2; tz += (tz - a.z) * 2; } }
  else if (by) { tx = by[0]; tz = by[1]; speed = Math.min(2.3, by[2]); }
  else switch (a.state) {
    case 'bluff': { const stop = a.r + 3.4, pd = Math.atan2(p.x - a.x, p.z - a.z); A.jaw = 1; A.look = [p.x, p.y + 1.2, p.z]; a.yaw = turn(a.yaw, pd, 2 * dt); if (d > stop && a.t > 0.8 && a.t < 3.5) { tx = p.x; tz = p.z; speed = Math.min(s.run * 0.6, (d - stop) * 1.2); if (F.rnd() < dt * 9) F.c.emit({ t: 'splash', x: a.x + Math.sin(a.yaw) * a.r, y: wl, z: a.z + Math.cos(a.yaw) * a.r, k: 1.3 }); } if (a.think < 0) { F.set(a, 'lurk', 12); a.scare = 0; } break; }
    case 'yawn': A.jaw = smooth(0, 1, a.t) * smooth(4.4, 3.2, a.t); A.rear = 0.4 * A.jaw; y = Math.max(gy, wl - s.eyes! * size + 0.14); if (a.t > 4.4) F.set(a, 'lurk', F.rnd(12, 40)); break;
    case 'dive': y = Math.max(gy, wl - (s.eyes! + 0.55) * size); rate = 0.8; speed = 0.35; if (a.think < 0) { F.c.emit({ t: 'blow', x: a.x + Math.sin(a.yaw) * a.r * 1.5, y: wl, z: a.z + Math.cos(a.yaw) * a.r * 1.5, k: 0.8, sp: s.id, id: a.id }); F.set(a, 'lurk', F.rnd(12, 40)); } break;
    case 'travel': speed = s.walk * 0.6; if (Math.hypot(tx - a.x, tz - a.z) < 1.4 || a.think < 0) F.set(a, 'lurk', F.rnd(20, 60)); break;
    default: if (a.state !== 'lurk') F.set(a, 'lurk', 6); A.sleep = a.tired > 0.5 && d > 20 ? 0.6 : 0; if (d < 26 && a.gaze > 0.5) { A.look = [p.x, p.y + 1.2, p.z]; A.sleep = 0; } if (a.scare > 0.8 && !a.lead) { a.scare = 0.3; F.set(a, 'dive', F.rnd(8, 16)); break; }
      if (a.think < 0) { const r = F.rnd(); if (r < 0.3) { F.set(a, 'yawn'); F.call(a, 0); } else if (r < 0.55) F.set(a, 'dive', F.rnd(9, 24)); else { let best = 1e9; for (let i = 0; i < 9; i++) { const q = F.rnd(6.283), m = F.rnd(8), x = g.hx + Math.cos(q) * m, z = g.hz + Math.sin(q) * m, e = w.sample(x, z, G), v = Math.abs(e.water - e.h - s.eyes! * size) + F.rnd(0.4); if (e.shore < -0.5 && v < best) { best = v; a.tx = x; a.tz = z; } } F.set(a, 'travel', 14); } } }
  // heavy walkers on the bed: slow turns, no floating away
  const dx = tx - a.x, dz = tz - a.z, q = Math.hypot(dx, dz); if (speed > 0 && q > 0.4) { const e = angDiff(a.yaw, Math.atan2(dx, dz)); a.yaw += clamp(e, -1.1 * dt, 1.1 * dt); speed *= Math.max(0.15, Math.cos(clamp(e, -1.5, 1.5))); } else speed = 0; a.v += clamp(speed - a.v, -2 * dt, 2.2 * dt); a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt;
  for (const o of g.act ?? []) if (o !== a) { const ox = a.x - o.x, oz = a.z - o.z, m = Math.hypot(ox, oz), k = (a.r + o.r) * 0.95; if (m < k && m > 0.01) { a.x += (ox / m) * (k - m) * 0.5; a.z += (oz / m) * (k - m) * 0.5; } }
  a.y = damp(a.y, Math.max(w.groundHeight(a.x, a.z), y), rate, dt); a.wet = 1; a.air = false; a.swim = a.y > w.groundHeight(a.x, a.z) + 0.15; A.swim = a.swim ? 1 : 0;
}
const bankX = (a: Animal) => a.g.water?.x ?? a.g.hx, bankZ = (a: Animal) => a.g.water?.z ?? a.g.hz;

// ------------------------------------------------------------ turtles
/** Sun on a log or stone, a slide into the water when somebody comes, a swim, and back again. */
export function turtle(F: Fauna, a: Animal, dt: number, d: number) {
  const w = F.c.w, s = a.sp, A = a.act, p = F.c.p, g = a.g, wl = w.waterHeight(a.x, a.z), gy = w.groundHeight(a.x, a.z), seat = seatUnder(F, a.x, a.z, a.y), inW = wl - Math.max(gy, seat) > 0.18; reset(a); const hour = F.c.sky.hour, sun = F.c.sky.rain < 0.1 && hour > 7.5 && hour < 17.5; let speed = 0, tx = a.tx, tz = a.tz, ty = wl - 0.5; a.dive -= dt;
  if (!inW && a.scare > 0.4 && a.state !== 'flee') { F.set(a, 'flee', 9); for (const o of g.act ?? []) if (o !== a && !o.swim && Math.hypot(o.x - a.x, o.z - a.z) < 6) o.scare = Math.max(o.scare, 0.32 + F.rnd(0.25)); }
  if (inW) {
    if (a.state === 'flee' && a.t > 0 && !a.swim) { F.c.emit({ t: 'plop', x: a.x, y: wl, z: a.z, k: 0.6 + a.r }); a.v = Math.max(a.v, 1); }
    if (a.swim && come(F, a, dt, d, 0.3, 0.05)) return;
    if (a.state === 'flee') { const gx = w.sample(a.x + 1, a.z, G).shore - w.sample(a.x - 1, a.z, G).shore, gz = w.sample(a.x, a.z + 1, G).shore - w.sample(a.x, a.z - 1, G).shore; tx = a.x - gx * 6; tz = a.z - gz * 6; ty = gy + 0.25; speed = s.run; if (a.think < 0) { F.set(a, 'travel', F.rnd(25, 60)); pool(F, a, 16, 0.6); } }
    else if (a.state === 'bask' || a.state === 'idle') { const q = a.perch ?? g.water; if (!q) { F.set(a, 'travel', 30); } else { tx = q.x; tz = q.z; ty = wl - 0.06; speed = s.walk * 2.4; if (a.t > 70) { a.perch = null; F.set(a, 'travel', 30); } } }
    else { if (a.state !== 'travel' && a.state !== 'graze') F.set(a, 'travel', 20); speed = s.walk * 2; ty = a.dive < 0 ? wl - 0.04 : a.ty; if (a.dive < 0 && a.y > wl - 0.16) { a.dive = F.rnd(30, 70); F.c.emit({ t: 'gulp', x: a.x, y: wl, z: a.z, k: 0.12, sp: s.id, id: a.id }); } if (a.state === 'graze') { speed = 0.05; A.headDown = 1; A.eat = 1; ty = gy + 0.08; a.hunger = Math.max(0, a.hunger - dt / 60); } if (Math.hypot(tx - a.x, tz - a.z) < 1) pool(F, a, 16, 0.6); if (a.think < 0) { if (a.hunger > 0.5 && F.rnd() < 0.6) F.set(a, 'graze', F.rnd(10, 25)); else if (sun && d > s.flee * 1.5) { a.perch = seatNear(F, a); F.set(a, 'bask', 1); } else F.set(a, 'travel', F.rnd(20, 40)); } }
    const dx = tx - a.x, dz = tz - a.z, q = Math.hypot(dx, dz); if ((a.state === 'bask' || a.state === 'idle') && q < 2.2) { // climb out
      a.yaw = turn(a.yaw, Math.atan2(dx, dz), 2 * dt); a.v = damp(a.v, 0.3, 4, dt); a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt; const t = Math.max(w.groundHeight(a.x, a.z), seatUnder(F, a.x, a.z, 1e9)); a.y = damp(a.y, Math.max(t, wl - 0.12), 5, dt); a.swim = wl > t + 0.18; A.swim = a.swim ? 1 : 0; a.wet = 1; return; }
    glide(F, a, tx, ty, tz, speed, dt, 0.3, 0.05); return;
  }
  // on land, a log or a stone
  if (a.state === 'flee') { speed = s.run * 0.55; if (a.t < 0.35) { A.crouch = 1; speed = 0; } tx = a.x - (w.sample(a.x + 1, a.z, G).shore - w.sample(a.x - 1, a.z, G).shore) * 9; tz = a.z - (w.sample(a.x, a.z + 1, G).shore - w.sample(a.x, a.z - 1, G).shore) * 9; if (a.think < 0) a.think = 4; }
  else { const q = a.perch, m = q ? Math.hypot(q.x - a.x, q.z - a.z) : 0; if (q && m > 0.3 && a.t < 40) { tx = q.x; tz = q.z; speed = s.walk; } else { if (a.state !== 'bask') F.set(a, 'bask', F.rnd(60, 160)); A.lie = 1; if (d < 14 && a.gaze > 0.3) A.look = [p.x, p.y + 1.4, p.z]; } if (d < 1.2) A.crouch = 1; if (!sun && a.t > 20 && F.rnd() < dt * 0.05) F.set(a, 'flee', 9); if (a.state === 'bask' && a.think < 0 && a.t > 40) { F.set(a, 'flee', 9); a.scare = 0; } }
  if (speed > 0) a.yaw = turn(a.yaw, Math.atan2(tx - a.x, tz - a.z), 1.8 * dt); a.v = damp(a.v, speed, 5, dt); a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt; const t = Math.max(w.groundHeight(a.x, a.z), seatUnder(F, a.x, a.z, a.y + 0.25)); a.y = t < a.y - 0.02 ? Math.max(t, a.y - 1.8 * dt) : damp(a.y, t, 10, dt); a.swim = false; A.swim = 0; a.air = false; a.wet = Math.max(0, a.wet - dt / 70);
}
/** Top of the log or stone under a point, if the feet are near it. */
export function seatUnder(F: Fauna, x: number, z: number, feet: number) { let t = -Infinity; F.c.near.solids(x, z, 0.1, (s) => { const q = dome(s, x, z); if (q > t && q < feet + 0.3) t = q; }); return t; }
/** A dry place above the water: a log or stone at the edge, or else the bank. */
function seatNear(F: Fauna, a: Animal): { x: number; z: number } | null { const w = F.c.w, b = a.g.water; let best: Solid | null = null, v = -1e9; F.c.near.solids(b?.x ?? a.x, b?.z ?? a.z, 16, (s) => { const f = KINDS[s.kind].form; if ((f !== 'log' && f !== 'rock') || s.r < 0.22) return; const e = w.sample(s.x, s.z, G); if (e.shore > 0.8 + s.r || e.shore < -4 || s.top < e.water + 0.08 || s.top > e.water + 1.1) return; const q = (f === 'log' ? 2 : 1) - Math.abs(e.shore) * 0.2 + F.rnd(); if (q > v) { v = q; best = s; } }); const k = best as Solid | null; if (k) { const t = k.len ? F.rnd(-0.3, 0.3) * k.len : 0; return { x: k.x + Math.cos(k.yaw) * t, z: k.z - Math.sin(k.yaw) * t }; } return b ? { x: b.x + F.rnd(-1.5, 1.5), z: b.z + F.rnd(-1.5, 1.5) } : null; }
