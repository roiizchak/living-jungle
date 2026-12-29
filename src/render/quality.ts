/** How much the picture may cost. Set once, before the engine is built; the world itself (src/sim) does not know it. */
const FULL = {
  low: false, /** Most lines of the picture; the screen may have more. */ lines: Infinity, /** Inner picture against the screen, and the smaller steps for a device that gets hot. */ scale: 0.85, steps: [] as number[], /** Most pictures per second, 0 = as many as the screen shows. */ fps: 0,
  haze: 16, ao: 9, shadow: [2048, 2048, 1536], /** Distance of plant detail; share of the undergrowth. */ reach: 1, density: 1, /** Leaf and ground textures at half size. */ half: false, /** Share of the hairs, which then are wider. Feathers stay. */ hair: 1, roots: 5_300_000, /** Grid coarseness of the three detail levels of a body; the first one carries the hair. */ lod: [1, 1.9, 3.6], /** Time between two poses of a far animal. */ poses: 1,
  workers: 10, /** Bodies built at the same time while playing. */ bodies: 3, /** Sound direction. */ panning: 'HRTF' as PanningModelType,
  /** three.js cannot let the graphics chip compare depths on Android, so shadows read single texels. */ texel: false,
};
export const Q = { ...FULL };
/** hair = 0.3 is the second of the three hair draws in creatures.ts; keep them equal. */
export const goLow = () => Object.assign(Q, { low: true, lines: 720, scale: 0.67, steps: [0.58, 0.5], fps: 30, haze: 8, ao: 6, shadow: [1024, 1024, 768], reach: 0.6, density: 0.5, half: true, hair: 0.3, roots: 1_400_000 /* all 68 bodies need 1.33 million */, lod: [1.5, 2.4, 4], poses: 2, workers: 4, bodies: 1, panning: 'equalpower' });
/** Bytes of one hair root in the buffer (RW words), so main.ts can ask if the chip can hold the full number. */
export const ROOT = 40;
