import type { Engine, View } from './render/engine';
import { CreatureGfx } from './render/creatures';
import { DEFS } from './bodies/species';
import { newAct } from './anim/rig';
import { breathOf, strandShare } from './render/animals';
import { makeAnim } from './anim/make';
import { U } from './render/core';

/** Animal viewing stage for checks: ?stage=jaguar&view=side&speed=1&act=headDown:1 */
export async function stage(e: Engine, v: View, J: any, q: URLSearchParams) {
  const g = new CreatureGfx(); let clock = 0; e.scene.add(g.group); e.shScene[0].add(g.shadow[0]); e.shScene[1].add(g.shadow[1]);
  const n = q.get('stage')!, young = q.has('young'), D = DEFS[n], m = await e.pool.run('body', [n, young, +(q.get('lod') ?? 1)]); g.add(n, m);
  const an = makeAnim(n, m, 1), act = newAct(), b = { x: +(q.get('ax') ?? v.x), y: 0, z: +(q.get('az') ?? v.z), yaw: +(q.get('yaw') ?? 0), speed: +(q.get('speed') ?? 0) }; let turn = +(q.get('turn') ?? 0);
  e.veg.density.value = +(q.get('grass') ?? 0); if (q.has('open')) for (const s of e.veg.shadow) s.visible = false; /* the same sun for every picture */ if (q.has('bare')) { e.veg.group.visible = false; for (const s of e.veg.shadow) s.visible = false; }
  const setAct = (s: string) => { for (const p of s.split(',').filter(Boolean)) { const [k, x] = p.split(':'); (act as any)[k] = k === 'look' ? x.split('/').map(Number) : +x; } }; setAct(q.get('act') ?? '');
  const S = m.meta.size, view = { a: 90, d: 2.6 * Math.max(0.02, m.meta.sh ?? S * 0.7) / 0.7 * 1.0, h: 0.75, at: 0.62, ...JSON.parse(q.get('cam') ?? '{}') };
  const gr = (x: number, z: number) => e.world.groundHeight(x, z); /* water=1.2: the body hangs that far below the surface and is seen from under water */ const deep = q.has('water') ? +q.get('water')! : null; if (deep !== null) act.swim = 1; b.y = deep !== null ? e.world.waterHeight(b.x, b.z) - deep : gr(b.x, b.z) + +(q.get('up') ?? 0);
  Object.assign(J, { e, D0: view.d, an, act, body: b, view, setAct, setTurn: (t: number) => (turn = t), maxSlide: 0 });
  J.step = (dt: number) => { clock += dt;
    b.yaw += turn * dt; b.x += Math.sin(b.yaw) * b.speed * dt; b.z += Math.cos(b.yaw) * b.speed * dt; if (deep === null && act.fly < 0.1 && act.swim < 0.1) b.y = gr(b.x, b.z);
    an.update(b, act, dt, gr, J.air); J.maxSlide = Math.max(J.maxSlide, an.slide ?? 0);
    /* swimmers have their middle line at y = 0, walkers the ground */ const base = b.y - (deep === null ? 0 : 0.55 * (m.meta.sh ?? 0.7)); const hp = an.rig.pos('head'); if (J.headCam) { view.at = (hp[1] - base) / (m.meta.sh ?? 0.7) + 0.05; view.h = view.at + 0.05; }
    const sh = m.meta.sh ?? 0.7, ox = J.headCam ? hp[0] - b.x : 0, oz = J.headCam ? hp[2] - b.z : 0, a = b.yaw + (view.a * Math.PI) / 180, tx = b.x + ox, ty = base + sh * view.at, tz = b.z + oz; v.x = tx + Math.sin(a) * view.d; v.z = tz + Math.cos(a) * view.d; v.y = Math.max(ty + (view.h - view.at) * sh, gr(v.x, v.z) + 0.12); v.yaw = Math.atan2(v.x - tx, v.z - tz); v.pitch = Math.atan2(ty - v.y, view.d); v.fov = view.fov ?? 40; if (deep !== null) U.under.value = v.y < b.y + deep ? 1 : 0;
  };
  e.pre.push((en) => { g.begin(); g.draw(n, 1, an.rig.finish(en.ox, 0, en.oz), { pattern: D.pattern, dark: D.dark, seed: +(q.get('sd') ?? 0.3), scale: young ? 0.5 : 1, wet: deep === null ? +(q.get('wet') ?? 0) : 1, blood: 0, furK: D.rough ?? 1, tint: 1, breath: breathOf(m.meta.len ? 'snake' : 'ground', m.meta.sh ?? S * 0.7, clock, 0.3, b.speed) }, q.has('bald') ? 0 : strandShare(view.d, Math.max(0.4, (m.meta.sh ?? 0.5) / 0.7)), 2); g.end(); });
}
