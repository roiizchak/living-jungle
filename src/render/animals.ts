import type { Animal } from '../sim/fauna';
import type { Sim } from '../sim/sim';
import { DEFS } from '../bodies/species';
import type { BodyMesh } from '../bodies/sdf';
import { makeAnim, type Anim } from '../anim/make';
import { newAct } from '../anim/rig';
import type { Pool } from '../workers/pool';
import { SPECIES } from '../sim/species';
import { angDiff, clamp, lerp, smooth } from '../sim/rng';
import { CreatureGfx } from './creatures';
import { U } from './core';
import { Q } from './quality';
import type { Engine } from './engine';

const SWIM = { ...newAct(), swim: 1 };
/** Fewer, wider strands with distance; none beyond 30 body sizes. */
export const strandShare = (d: number, size: number) => clamp(Math.pow((2.4 * size) / Math.max(d, 0.01), 1.5), 0, 1) * smooth(30 * size, 22 * size, d);
/** Ribs and belly move with every breath, faster after a run. */
export const breathOf = (home: string, sh: number, t: number, seed: number, v: number) => (home === 'snake' ? 0 : sh * 0.011 * (1 + Math.min(1, v / 6)) * Math.sin(t * (1.9 / Math.sqrt(Math.max(0.15, sh))) * (1 + Math.min(1.5, v / 5)) + seed * 20));
/** Does something with this share in [Amazon, Congo, Asia] live where these regions are near? */
const lives = (reg: number[], near: number[]) => reg.some((k, i) => k > 0 && near[i] > 0);
interface Puppet { an: Anim; acc: number; skip: number; last: number; out: Float32Array | null; body: { x: number; y: number; z: number; yaw: number; speed: number } }
export const bodyKey = (b: string, young: boolean, lod: number) => b + (young ? '~' : '') + lod;

/** Turns simulated animals into posed, drawn bodies. */
export class AnimalView {
  readonly gfx: CreatureGfx; /** Caught fish to draw: x, y, z, length, direction x, z. */ mouths: number[][] = []; /** Piranhas nearer than this have full bodies. */ nearPiranha = 0; private pup = new Map<number, Puppet>(); private frame = 0; drawn = 0; private done = new Map<string, number>(); private joints = new Map<string, Pick<BodyMesh, 'joints' | 'meta'>>();
  private rest: [string, boolean, number[]][] = []; private build!: (q: [string, boolean, number[]], i: number, pri: number) => Promise<void>;
  constructor(private e: Engine) { this.gfx = new CreatureGfx(e.renderer); e.scene.add(this.gfx.group); e.shScene[0].add(this.gfx.shadow[0]); e.shScene[1].add(this.gfx.shadow[1]); }
  /** Builds the bodies in the workers. The result waits only for the animals that can live near the start; the others follow while the game runs (see more). near = weight of each region. */
  async load(pool: Pool, progress: (f: number) => void, near: number[]) {
    const list = new Map<string, [string, boolean, number[]]>(), all3 = [1, 1, 1]; for (const s of SPECIES) if (s.id !== 'frog' && DEFS[s.body]) { list.set(bodyKey(s.body, false, 9), [s.body, false, s.reg]); if (s.kids) list.set(bodyKey(s.young, true, 9), [s.young, true, s.reg]); } for (const f of ['dartfrog', 'dartfrog2', 'greenfrog', 'brownfrog', 'hands', 'piranha', 'lizardA', 'lizardB']) if (DEFS[f]) list.set(f + '9', [f, false, all3]);
    let n = 0; const all = [...list.values()], first = all.filter((q) => lives(q[2], near)), total = first.length * 3, build = (this.build = ([b, y], i, pri) => pool.run<BodyMesh>('body', [b, y, b === 'hands' ? [1, 1.9, 3.6][i] : Q.lod[i], Q.hair[0], i === 0, Q.low], pri).then((m) => { this.gfx.add(bodyKey(b, y, i), m); this.joints.set(b + (y ? '~' : ''), { joints: m.joints, meta: m.meta }); this.done.set(b + (y ? '~' : ''), (this.done.get(b + (y ? '~' : '')) ?? 0) + 1); })); this.rest = all.filter((q) => !lives(q[2], near));
    await Promise.all(first.flatMap((q) => Q.lod.map((_l, i) => build(q, i, i === 0 ? 40 : 30).then(() => progress(++n / total)))));
    if (!Q.low) this.more(all3);
  }
  /** Builds the bodies still missing for these regions, a few at a time, so chunks always find a free worker. */
  more(near: number[]) {
    const now = this.rest.filter((q) => lives(q[2], near)); if (!now.length) return; this.rest = this.rest.filter((q) => !now.includes(q));
    const jobs = now.flatMap((q) => Q.lod.map((_l, i) => [q, i] as const)); let at = 0; const next = (): Promise<void> => { const q = jobs[at++]; return q ? this.build(q[0], q[1], 5000).then(next) : Promise.resolve(); }; void Promise.all(Array.from({ length: Q.bodies }, next)).catch((e) => console.error('body', e));
  }
  /** All detail levels of this body are on the graphics card. */
  ready(b: string, young: boolean) { return this.done.get(b + (young ? '~' : '')) === 3; }
  update(sim: Sim, alpha: number, dt: number, px: number, py: number, pz: number, shift: [number, number]) {
    this.frame++; const e = this.e, g = this.gfx, F = sim.fauna; g.begin(shift[0], shift[1]); this.drawn = 0; this.mouths = []; const now = F.time + alpha, bend: [number, number, number, number, number][] = [];
    for (const a of F.live) {
      const sp = a.sp, dx = a.x - px, dz = a.z - pz, d = Math.hypot(dx, dz, a.y - py); if (d > sp.view) continue; const k = a.t1 > a.t0 ? clamp((now - a.t0) / Math.max(a.t1 - a.t0, 1e-3), 0, 1) : 1, q = a.p.length ? a.p : [a.x, a.y, a.z, a.yaw];
      const x = lerp(q[0], a.x, k), y = lerp(q[1], a.y, k), z = lerp(q[2], a.z, k), yaw = q[3] + angDiff(q[3], a.yaw) * k; if (d < 26 && !a.air && !a.tree && sp.home !== 'bird') bend.push([d, x, y, z, a.r * 0.95 + 0.3]);
      const size = Math.max(0.4, sp.sh / 0.7), R = Math.max(sp.sh * 1.6, a.r * 2.4) + 0.6, vis = e.inView(x, y + sp.sh * 0.5, z, R); if (!vis && d > 22) continue;
      const base = a.body + (a.young ? '~' : ''), J = this.joints.get(base); if (!J) continue; let p = this.pup.get(a.id); if (!p || this.frame - p.last > 90) { p = { an: makeAnim(a.body, J, a.scale, a.seed), acc: 0, skip: 0, last: this.frame, out: null, body: { x, y, z, yaw, speed: a.v } }; this.pup.set(a.id, p); }
      p.last = this.frame; p.acc += dt; /* Seconds between two poses: at 240 frames per second a far animal needs no new pose in every frame. */ const every = Q.poses * (!vis ? 0.03 : d < 9 * size ? 0 : d < 26 * size ? 0.0075 : d < 60 * size ? 0.013 : 0.022); if (p.out === null || p.acc >= every || shift[0] || shift[1]) { Object.assign(p.body, { x, y, z, yaw, speed: a.v }); const perch = a.tree && !a.air ? a.y : null, gf = perch !== null ? () => perch : (u: number, w: number) => sim.world.stand(u, w); p.an.update(p.body, a.act, Math.min(p.acc, 0.1), gf, a.air); p.acc = 0; p.out = p.an.rig.finish(e.ox, 0, e.oz); }
      if (a.hold > 0 && d < 40) { const j = J.joints.findIndex((q) => q.name === 'jaw'), k = (j < 0 ? J.joints.findIndex((q) => q.name === 'head') : j) * 12, o = p.out, c = Math.cos(yaw), n = Math.sin(yaw); if (k >= 0) this.mouths.push([o[k + 3] + e.ox + n * a.r * 0.35, o[k + 7], o[k + 11] + e.oz + c * a.r * 0.35, Math.max(0.12, a.holdS * 1.4), c, -n]); }
      const L = d < Q.body[0] * size ? 0 : d < Q.body[1] * size ? 1 : 2, key = bodyKey(a.body, a.young, L), D = DEFS[a.body], share = d > 30 * size ? 0 : strandShare(d, size); if (!g.has(key)) continue;
      g.draw(key, a.id, p.out, { pattern: D.pattern, dark: D.dark, seed: a.seed, scale: (a.young ? 0.5 : 1) * 1, wet: a.wet, blood: a.blood, furK: D.rough ?? 1, tint: 0.9 + 0.2 * a.seed, breath: breathOf(a.sp.home, sp.sh * a.scale, now, a.seed, a.v) }, vis ? share : 0, d < Q.shade[0] ? 2 : d < Q.shade[1] ? 1 : 0); this.drawn++;
    }
    this.nearPiranha = g.has('piranha0') ? 9 : 0; const PJ = this.joints.get('piranha'); if (PJ) for (const s of F.shoals.live.values()) if (s.piranha && Math.hypot(s.x - px, s.z - pz) < 16) for (let i = 0; i < s.n; i++) { const j = i * 3, k = alpha * 60, x = lerp(s.old[j], s.pos[j], k), y = lerp(s.old[j + 1], s.pos[j + 1], k), z = lerp(s.old[j + 2], s.pos[j + 2], k), d = Math.hypot(x - px, z - pz); if (d > this.nearPiranha || !e.inView(x, y, z, 0.4)) continue; const id = -100 - ((s.id % 9973) * 64 + i); let q = this.pup.get(id); if (!q) { q = { an: makeAnim('piranha', PJ, s.size / 0.28, (i * 0.37) % 1), acc: 0, skip: 0, last: this.frame, out: null, body: { x, y, z, yaw: 0, speed: 0 } }; this.pup.set(id, q); } q.last = this.frame; const v = Math.hypot(s.vel[j], s.vel[j + 2]); Object.assign(q.body, { x, y, z, yaw: v > 0.03 ? q.body.yaw + angDiff(q.body.yaw, Math.atan2(s.vel[j], s.vel[j + 2])) * Math.min(1, dt * 8) : q.body.yaw, speed: v }); q.an.update(q.body, { ...SWIM, jaw: s.food ? 0.5 + 0.5 * Math.sin(now * 14 + i) : 0 }, Math.min(dt, 0.1), () => -1e9, false); q.out = q.an.rig.finish(e.ox, 0, e.oz); g.draw('piranha' + (d < 2.5 ? 0 : d < 5 ? 1 : 2), id, q.out, { pattern: DEFS.piranha.pattern, dark: DEFS.piranha.dark, seed: (i * 0.37) % 1, scale: 1, wet: 1, blood: 0, furK: DEFS.piranha.rough ?? 1, tint: 1 }, 0, 0); }
    bend.sort((a, b) => a[0] - b[0]); const B = U.bend.array as any[]; B[0].set(px - e.ox, sim.player.y, pz - e.oz, sim.player.mode === 'walk' ? 0.85 : 0.01); const nb = Math.min(11, bend.length); for (let i = 0; i < nb; i++) B[i + 1].set(bend[i][1] - e.ox, bend[i][2], bend[i][3] - e.oz, bend[i][4]); U.nBend.value = nb + 1;
    if (this.frame % 400 === 0) for (const [k, p] of this.pup) if (this.frame - p.last > 1200) this.pup.delete(k);
  }
  /** After extra bodies (the player's hands) were queued. */
  end() { this.gfx.end(); }
  rig(b: string) { return this.joints.get(b); }
}
