import { angDiff, clamp, damp, lerp, smooth } from './rng';
import { KINDS, PERCHES, perchAt } from './flora';
import { newGround } from './world';
import { seatUnder } from './swim';
import type { Animal, Fauna } from './fauna';

const G = newGround(), turn = (a: number, b: number, m: number) => a + clamp(angDiff(a, b), -m, m);

// ------------------------------------------------------------ chimpanzees and orangutans
/** At home on the ground and in the trees. A chimpanzee group moves between them together and with much noise; the orangutan stays mostly up. */
export function ape(F: Fauna, a: Animal, dt: number, d: number) {
  const g = a.g, s = a.sp, chimp = s.id === 'chimp', day = F.hourAct(s) > 0.4; if (a.lead && (g.modeT -= dt) < 0) { g.mode = day && F.c.sky.rain < 0.4 && F.rnd() < (chimp ? 0.62 : 0.22) ? 'travel' : 'perch'; g.modeT = F.rnd(60, 150) * (!chimp && g.mode === 'travel' ? 0.35 : 1); /* an orangutan comes down only for short trips */ if (chimp && day && F.rnd() < 0.5) uproar(F, a); } if (!day) g.mode = 'perch';
  const down = g.mode === 'travel', air = a.state === 'leap' || a.state === 'swing', afraid = a.scare > 0.45 && F.trustOf(a) < 0.5;
  if (a.tree && !air && down && !afraid && a.state !== 'sleep' && d > 9 && a.think < 0) { const q = a.tree, w = F.c.w; for (let i = 0; i < 6; i++) { const an = a.yaw + i * 1.05, x = q.x + Math.sin(an) * (q.r + 1), z = q.z + Math.cos(an) * (q.r + 1); if (w.sample(x, z, G).shore > 0.8 && w.groundNormal(x, z)[1] > 0.8) { a.tree = null; F.jump(a, { x, y: w.groundHeight(x, z), z, yaw: an }, 4, true); return; } } }
  if (chimp && a.state === 'bluff') { drum(F, a, dt); return; }
  if (a.tree || air || afraid || (!down && a.state !== 'come')) { F.monkey(a, dt, d); return; } F.beast(a, dt, d);
}
/** Pant-hoots that run through the whole group, and a male that runs and beats a root. */
function uproar(F: Fauna, a: Animal) { F.call(a, 2); let i = 0; for (const o of a.g.act ?? []) if (o !== a && !o.young && o.state !== 'dead' && o.state !== 'dying') o.callT = 0.6 + i++ * 0.5 + F.rnd(0.6); if (!a.tree && a.state !== 'leap' && a.state !== 'swing') { const t = F.treeNear(a.x, a.z, 16, null, (q) => q.r * 4 - Math.hypot(q.x - a.x, q.z - a.z) * 0.1); if (t) { a.tx = t.x; a.tz = t.z; a.limb = 0; a.dur = t.r; F.set(a, 'bluff', 8); } } }
function drum(F: Fauna, a: Animal, dt: number) { const A = a.act, q = Math.hypot(a.tx - a.x, a.tz - a.z), at = a.dur + a.r + 0.25; A.headDown = A.sit = A.lie = A.eat = A.groom = 0; A.jaw = 0.8; if (q > at && a.t < 7) F.move(a, a.tx, a.tz, a.sp.run * 0.7, at * 0.95, dt); else { F.move(a, a.x, a.z, 0, 1, dt); a.yaw = turn(a.yaw, Math.atan2(a.tx - a.x, a.tz - a.z), 6 * dt); A.rear = 1; A.chest = 1; if ((a.gaze -= dt) < 0) { a.gaze = F.rnd(0.12, 0.3); F.c.emit({ t: 'drum', x: a.x, y: a.y + 0.6, z: a.z, k: 0.8, sp: a.sp.id }); } if (a.t > 8.5) { A.chest = A.rear = 0; F.set(a, 'idle', 5); } } }

// ------------------------------------------------------------ sloths
/** Hangs under a branch, turns its head, eats, and moves so slowly that you must wait to see it. */
export function sloth(F: Fauna, a: Animal, dt: number, d: number) {
  const A = a.act, p = F.c.p, w = F.c.w; A.headDown = A.lie = A.sit = A.groom = A.eat = A.sleep = A.jaw = 0; A.look = null; A.hang = 1; a.air = false; if (a.young && a.mother && a.mother.state !== 'dead' && a.mother.state !== 'dying') { const m = a.mother; a.tree = m.tree; a.x = m.x; a.z = m.z; a.y = m.y - 0.215 * m.scale; A.hang = 0; a.yaw = m.yaw; a.v = m.v; A.sleep = m.act.sleep; return; }
  if (!a.tree) { const t = F.treeNear(a.x, a.z, 9, null, (q) => -Math.hypot(q.x - a.x, q.z - a.z)); A.hang = 0; if (!t) { a.y = w.groundHeight(a.x, a.z); a.v = 0; return; } const m = Math.hypot(t.x - a.x, t.z - a.z); if (m > t.r + 0.5) { F.move(a, t.x, t.z, 0.12, t.r + 0.4, dt); return; } a.tree = t; a.limb = Math.floor(F.rnd(PERCHES)); a.want = 0.1; }
  const act = F.hourAct(a.sp), q = perchAt(a.tree, a.limb, a.want); let sp = 0;
  switch (a.state) {
    case 'travel': { const goal = a.ty, k = clamp(goal - a.want, -1, 1); sp = a.scare > 0.5 ? 0.16 : 0.07; a.want += Math.sign(k) * Math.min(Math.abs(k), (sp * dt) / Math.max(1, a.dur)); a.yaw = turn(a.yaw, q.yaw + (k < 0 ? Math.PI : 0), 0.5 * dt); if (Math.abs(k) < 0.02 || a.think < 0) { if (goal < 0.2 && F.rnd() < 0.7) { a.limb = (a.limb + (F.rnd() < 0.5 ? 1 : PERCHES - 1)) % PERCHES; a.ty = 0.5 + F.rnd(0.35); F.set(a, 'travel', 90); a.t = 0.01; } else F.set(a, 'fruit', F.rnd(20, 60)); } break; }
    case 'fruit': A.eat = 1; a.hunger = Math.max(0, a.hunger - dt / 80); if (a.think < 0) F.set(a, 'sleep', F.rnd(60, 200)); break;
    case 'sleep': A.sleep = 1; if (a.scare > 0.5 || a.think < 0) F.set(a, 'perch', F.rnd(10, 30)); break;
    default: if (d < 30 && a.gaze > 0.2) A.look = [p.x, p.y + 1.5, p.z]; if (a.think < 0) { const e = perchAt(a.tree, a.limb, 0.9); a.dur = Math.hypot(e.x - a.tree.x, e.z - a.tree.z); a.ty = a.want < 0.4 ? 0.8 : F.rnd() < 0.4 ? 0.12 : 0.35 + F.rnd(0.5); F.set(a, act > 0.2 ? 'travel' : 'sleep', 90); } }
  a.v = sp; const k = 1 - Math.exp(-0.5 * dt), step = 0.12 * dt, dx = q.x - a.x, dy = q.y - a.y, dz = q.z - a.z, m = Math.hypot(dx, dy, dz); if (m > 1e-4) { const c = Math.min(Math.max(m * k, 0), Math.max(step, sp * dt * 1.5)) / m; a.x += dx * c; a.y += dy * c; a.z += dz * c; } a.ground = a.y;
}

// ------------------------------------------------------------ herons
/** Stands and creeps in the shallows, strikes at fish, flies to another bank when it feels unsafe. */
export function wader(F: Fauna, a: Animal, dt: number, d: number) {
  const A = a.act, p = F.c.p, w = F.c.w, g = a.g; if (a.state === 'fly') { a.tree = null; F.bird(a, dt, d); return; } A.fly = A.headDown = A.eat = A.sleep = A.groom = A.jaw = 0; A.look = null; A.reach = null; const gy = w.groundHeight(a.x, a.z), wl = w.waterHeight(a.x, a.z), act = F.hourAct(a.sp); a.air = false; let speed = 0;
  if (a.scare > 0.7 || wl - gy > 0.5 || (a.lead && a.think < 0 && F.rnd() < 0.08 * act)) { const s = spot(F, a, a.scare > 0.4); if (s) { a.from = [a.x, a.y, a.z]; a.to = s; a.dur = Math.max(1.8, (Math.hypot(s[0] - a.x, s[2] - a.z) * 1.15) / a.sp.run); F.set(a, 'fly'); A.fly = 1; if (a.scare > 0.5) F.call(a, 1); a.scare *= 0.4; F.c.emit({ t: 'wing', x: a.x, y: a.y, z: a.z, k: 1, sp: a.sp.id }); return; } a.think = 3; }
  switch (a.state) {
    case 'stalk': { const s = a.shoal; if (!s || !F.shoals.live.has(s.id) || s.n < 1 || a.t > 30) { a.shoal = null; F.set(a, 'idle', 5); break; } let k = 0, b = 1e9; for (let i = 0; i < s.n; i++) { const q = Math.hypot(s.pos[i * 3] - a.x, s.pos[i * 3 + 2] - a.z); if (q < b) { b = q; k = i; } } const fx = s.pos[k * 3], fz = s.pos[k * 3 + 2]; a.yaw = turn(a.yaw, Math.atan2(fx - a.x, fz - a.z), 1.6 * dt); A.look = [fx, s.pos[k * 3 + 1], fz]; if (b < 1.05) { a.tx = fx; a.tz = fz; F.set(a, 'strike'); } else if (b < 9) speed = a.sp.walk * 0.4; break; }
    case 'strike': { A.look = [a.tx, wl - 0.1, a.tz]; A.headDown = a.t < 0.5 ? 1 : 0.2; A.jaw = a.t < 0.3 ? 1 : 0; if (a.t >= 0.22 && a.dur !== -1) { a.dur = -1; F.stats.hunts++; F.c.emit({ t: 'plop', x: a.tx, y: wl, z: a.tz, k: 0.4 }); if (a.shoal && F.shoals.take(a.shoal, a.tx, wl - 0.25, a.tz, 0.5)) { a.hold = 5; a.holdS = a.shoal.size; a.caught++; F.stats.kills++; a.hunger = Math.max(0, a.hunger - 0.45); } else F.stats.fails++; } if (a.t > 1) { a.dur = 0; F.set(a, a.hold > 0 ? 'feed' : 'idle', 5); a.shoal = null; } break; }
    case 'feed': A.eat = 1; A.jaw = 0.3; if (a.think < 0) F.set(a, 'idle', F.rnd(8, 20)); break;
    case 'travel': speed = a.sp.walk; if (Math.hypot(a.tx - a.x, a.tz - a.z) < 0.4 || a.think < 0) F.set(a, 'idle', F.rnd(6, 20)); else a.yaw = turn(a.yaw, Math.atan2(a.tx - a.x, a.tz - a.z), 1.5 * dt); break;
    case 'groom': A.groom = 1; if (a.think < 0) F.set(a, 'idle', 8); break;
    case 'sleep': A.sleep = 1; if (a.think < 0 && act > 0.3) F.set(a, 'idle', 5); break;
    default: if (a.state !== 'idle') F.set(a, 'idle', 6); if (d < 18 && a.gaze > 0.3) A.look = [p.x, p.y + 1.5, p.z]; if (a.hunger > 0.25 && a.cool <= 0) { const s = F.shoals.nearest(a.x, a.z, 7); if (s) { a.shoal = s; F.set(a, 'stalk', 20); a.cool = 6; break; } } if (a.think < 0) { if (act < 0.2) { F.set(a, 'sleep', 60); break; } if (F.rnd() < 0.3) { F.set(a, 'groom', F.rnd(5, 12)); break; } for (let i = 0; i < 8; i++) { const q = F.rnd(6.283), m = 1 + F.rnd(4), x = a.x + Math.sin(q) * m, z = a.z + Math.cos(q) * m, e = w.sample(x, z, G); if (e.shore < 1 && e.water - e.h < 0.34) { a.tx = x; a.tz = z; F.set(a, 'travel', 12); break; } } } }
  a.v = damp(a.v, speed, 5, dt); const nx = a.x + Math.sin(a.yaw) * a.v * dt, nz = a.z + Math.cos(a.yaw) * a.v * dt; if (w.waterHeight(nx, nz) - w.groundHeight(nx, nz) < 0.36 || wl - gy > 0.36) { a.x = nx; a.z = nz; } else a.v = 0; a.y = damp(a.y, w.groundHeight(a.x, a.z), 14, dt);
}
/** A shallow, quiet place at the water. */
function spot(F: Fauna, a: Animal, far: boolean): number[] | null { const w = F.c.w, p = F.c.p; for (let i = 0; i < 12; i++) { const q = far ? Math.atan2(a.x - p.x, a.z - p.z) + F.rnd(-1.2, 1.2) : F.rnd(6.283), m = far ? 30 + F.rnd(45) : 14 + F.rnd(40), s = F.shoreNear(a.x + Math.sin(q) * m, a.z + Math.cos(q) * m); if (!s || Math.hypot(s.x - a.x, s.z - a.z) < 9 || Math.hypot(s.x - p.x, s.z - p.z) < 16) continue; let free = true; F.c.near.solids(s.x, s.z, 0.5, () => (free = false)); if (free) return [s.x, w.groundHeight(s.x, s.z), s.z]; } return null; }

// ------------------------------------------------------------ lizards
/** Sits in the sun on stones, logs and bare ground; short, very fast runs. */
export function lizard(F: Fauna, a: Animal, dt: number, d: number) {
  const A = a.act, p = F.c.p, w = F.c.w, day = F.hourAct(a.sp) > 0.4; A.headDown = A.lie = A.sleep = A.rear = 0; A.look = null; let speed = 0;
  if (a.scare > 0.45 && a.state !== 'flee') { F.set(a, 'flee', F.rnd(0.7, 1.6)); const q = Math.atan2(a.x - p.x, a.z - p.z) + F.rnd(-0.9, 0.9); a.tx = a.x + Math.sin(q) * 6; a.tz = a.z + Math.cos(q) * 6; F.c.emit({ t: 'rustle', x: a.x, y: a.y, z: a.z, k: 0.15 }); }
  if (a.state === 'flee' || a.state === 'travel') { speed = a.state === 'flee' ? a.sp.run : a.sp.walk; const q = Math.hypot(a.tx - a.x, a.tz - a.z); a.yaw = turn(a.yaw, Math.atan2(a.tx - a.x, a.tz - a.z), 9 * dt); if (q < 0.15 || a.think < 0) { a.scare *= 0.3; F.set(a, 'bask', F.rnd(3, 16)); } }
  else { A.lie = 1; if (!day) A.sleep = 1; else { if (d < 5) A.look = [p.x, p.y + 1, p.z]; A.rear = d > 2 && a.t % 9 > 7 ? 0.35 * Math.max(0, Math.sin(a.t * 9)) : 0; } if (a.think < 0 && day) { let best: number[] | null = null, v = -1; F.c.near.solids(a.x, a.z, 4, (s) => { const f = KINDS[s.kind].form; if ((f === 'rock' || f === 'log') && s.top - w.groundHeight(s.x, s.z) < 0.9 && F.rnd() > v) { v = F.rnd(); best = [s.x, s.z]; } }); const q = F.rnd(6.283), m = 0.4 + F.rnd(1.6); if (best && F.rnd() < 0.5) { a.tx = best[0]; a.tz = best[1]; } else { a.tx = lerp(a.x, a.g.hx, 0.2) + Math.sin(q) * m; a.tz = lerp(a.z, a.g.hz, 0.2) + Math.cos(q) * m; } if (w.sample(a.tx, a.tz, G).shore > 0.3) F.set(a, 'travel', 1.6); else a.think = 1; } }
  a.v = damp(a.v, speed, 16, dt); const nx = a.x + Math.sin(a.yaw) * a.v * dt, nz = a.z + Math.cos(a.yaw) * a.v * dt; let wall = false; F.c.near.solids(nx, nz, 0.2, (s) => { const f = KINDS[s.kind].form; if (f !== 'rock' && f !== 'log' && Math.hypot(s.x - nx, s.z - nz) < s.r + 0.1) wall = true; }); if (wall || w.sample(nx, nz, G).shore < 0.1) { a.v = 0; a.tx = a.g.hx; a.tz = a.g.hz; a.yaw += 3 * dt; } else { a.x = nx; a.z = nz; } const t = Math.max(w.groundHeight(a.x, a.z), seatUnder(F, a.x, a.z, a.y + 0.6)); a.y = damp(a.y, t, 22, dt); a.y = Math.max(a.y, w.groundHeight(a.x, a.z)); a.air = false; void smooth;
}
