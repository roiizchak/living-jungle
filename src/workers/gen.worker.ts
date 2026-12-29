import { World } from '../sim/world';
import { buildChunk, buildFar, buildUnder } from './chunk';
import { halve, paintLeaf, paintMat } from './paint';
import { RW } from '../bodies/sdf';
import { buildPlant } from './plants';
import { call, fx, layer, song } from '../audio/synth';
import { DEFS } from '../bodies/species';
import { trailOf } from '../sim/small';
import { treesOf } from '../sim/flora';

let world: World;
const post = (result: any, tr: Transferable[]) => (self as any).postMessage({ result }, tr);
self.onmessage = (e: MessageEvent) => {
  const { type, args } = e.data;
  try {
    switch (type) {
      case 'seed': world = new World(args); return;
      case 'chunk': { const c = buildChunk(world, args[0], args[1]); return post(c, [c.ground.buffer, c.flow.buffer, c.trees.buffer, c.heights.buffer, c.canopy.buffer, ...(c.rock ? [c.rock.y0, c.rock.at, c.rock.val, c.rock.low, c.rock.near, c.rock.plants, c.rock.mesh.pos, c.rock.mesh.joint, c.rock.mesh.info, c.rock.mesh.index].map((a) => a.buffer) : [])] as Transferable[]); }
      case 'under': { const u = buildUnder(world, args[0], args[1]).slice(); return post(u, [u.buffer]); }
      case 'trail': return post(trailOf(world, args[0], args[1], treesOf(world, args[0], args[1]).solids), []);
      case 'far': { const f = buildFar(world, args[0], args[1]); return post(f, [f.data.buffer]); }
      case 'leaf': case 'mat': { const [layer, half] = args, p0 = type === 'leaf' ? paintLeaf(layer) : paintMat(layer), p = half ? { color: halve(p0.color), normal: halve(p0.normal) } : p0; return post(p, [p.color.buffer, p.normal.buffer] as Transferable[]); }
      case 'sound': { const [t, a, b, who, take, size] = args, d = t === 'layer' ? layer(a) : t === 'call' ? call(a, b, who, take, size) : t === 'fx' ? fx(a, b) : song(a, b); return post(d, [d.buffer]); }
      case 'body': { const m = DEFS[args[0]].build(args[1]).mesh(args[2], args[4], args[5]); if (args[3] < 1 && !m.meta.feathers) m.roots = m.roots.slice(0, Math.ceil((m.roots.length / RW) * args[3]) * RW); return post(m, [m.data.buffer, m.bones.buffer, m.weights.buffer, m.index.buffer, m.roots.buffer] as Transferable[]); }
      case 'plant': { const p = buildPlant(args[0], args[1], args[2]); return post(p, [p.leafV.buffer, p.leafI.buffer, p.barkV.buffer, p.barkI.buffer] as Transferable[]); }
    }
    throw new Error('unknown job ' + type);
  } catch (err: any) { (self as any).postMessage({ error: String(err?.stack ?? err) }); }
};
