import type { BodyMesh } from '../bodies/sdf';
import { DEFS } from '../bodies/species';
import { QuadAnim, Rig } from './rig';
/** The right animator for a species. */
export function makeAnim(name: string, m: BodyMesh, scale: number, seed = 0) { return new QuadAnim(new Rig(m.joints, scale), DEFS[name].gait, seed); }
