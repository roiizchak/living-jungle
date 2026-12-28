import type { BodyMesh } from '../bodies/sdf';
import { DEFS } from '../bodies/species';
import { QuadAnim, Rig, type Act, type Body3, type GroundFn } from './rig';
import { DolphinAnim, FishAnim, TurtleAnim } from './swim';
import { OtterAnim } from './otter';
import { BirdAnim, CrocAnim, ElephantAnim, FrogAnim, HeronAnim, LizardAnim, PrimateAnim, SnakeAnim } from './others';
import { SlothAnim } from './sloth';

export interface Anim { rig: Rig; slide: number; mouth: [number, number, number]; update(b: Body3, a: Act, dt: number, g: GroundFn, air?: boolean): void }
/** The right animator for a species, chosen by what its skeleton has. */
export function makeAnim(name: string, m: Pick<BodyMesh, 'joints' | 'meta'>, scale: number, seed = 0): Anim {
  const r = new Rig(m.joints, scale), g = DEFS[name].gait;
  if (r.has('gillR')) return new FishAnim(r, seed, m.meta, m.meta.stiff ?? 1); if (r.has('blow')) return new DolphinAnim(r, seed, m.meta); if (r.has('shell')) return new TurtleAnim(r, seed, m.meta);
  if (r.has('hookR')) return new SlothAnim(r, seed); if (r.has('wAR')) return new (r.has('neck4') ? HeronAnim : BirdAnim)(r, m.meta.wing, seed, m.meta.pitch, m.meta.rise); if (r.has('s1')) return new SnakeAnim(r, m.meta.len, seed, m.meta); if (!r.has('scapR')) return new FrogAnim(r, seed, m.meta);
  if (r.has('trunk1')) return new ElephantAnim(r, g, seed, m.meta.trunkSeg); if (r.has('finR')) return new PrimateAnim(r, { ...g, hands: true }, seed); if (name === 'croc') return new CrocAnim(r, g, seed); if (name.startsWith('lizard')) return new LizardAnim(r, g, seed);
  if (m.meta.otter) return new OtterAnim(r, g, seed);
  return new QuadAnim(r, g, seed);
}
