import type { Body, RGB, V3 } from './sdf';
import { SPECIAL } from './special';
import { CATS } from './cats';
import { COLD } from './cold';
import { HOOFED } from './hoofed';
import { FURRY } from './furry';
import { GIANT } from './giant';
import { BIRDS } from './birds';
import { PRIMATES } from './primates';
import { SWIM } from './swim';
import { OTTERS } from './otters';
import { HEAVY } from './heavy';
import { SLOTH } from './sloth';
import type { GaitCfg } from '../anim/rig';

export interface Def { build(young: boolean): Body; gait: GaitCfg; /** Coat pattern drawn by the shader. */ pattern: number; /** Pattern colour. */ dark: RGB; rough?: number }
export const DEFS: Record<string, Def> = {};
Object.assign(DEFS, SPECIAL, CATS, HOOFED, COLD, FURRY, GIANT, BIRDS, PRIMATES, SWIM, OTTERS, HEAVY, SLOTH);