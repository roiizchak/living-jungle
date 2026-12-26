# PROGRESS

Current stage: **2 - world** (stage 1 passed 2026-12-26)

## Design (decided 2026-12-26)

**Split.** `src/sim` = pure TypeScript (no three, no DOM), 30 Hz tick, seeded. `src/render` = three.js/TSL. `src/workers` = chunk + body builders. `src/audio`, `src/ui`.

**World.**
- Regions: hex lattice (1.5 km cells), colour (q-r) mod 3, noise-warped. Every lattice corner touches all three regions. Start is ~500 m from a corner.
- Rivers: triangular lattice of nodes (~420 m). Each node flows to its lowest neighbour, so water always goes down and every chunk can compute it alone (needs only nearby nodes). Triangular lattice => channels never cross. Local minima = lakes. Big drops = waterfalls. Domain warp gives meanders. Terrain near water = water level + bank, blended into hills.
- `terrainHeight` is analytic; `groundHeight` interpolates it on a 1 m lattice. Physics, feet and mesh all use the same lattice.
- Chunks 64 m. Everything on GPU is chunk-local + a per-chunk offset relative to the render origin, so origin rebasing only updates a small table.

**Vegetation.** One global instance pool in storage buffers, fixed slots per chunk. Compute pass culls (frustum, distance LOD) into a visible-index list and writes indirect args. One mesh per material with an ARRAY of indirect offsets (three 0.188 supports `geometry.setIndirect(attr, [offsets])`), so few render objects. Far trees = baked impostors, beyond that a canopy shell heightfield.

**Lighting.** Own shading function in TSL (sun + shadow cascades + translucency + sky ambient * canopy occlusion + fog), not three lights. Own cascades rendered by explicit `renderer.render` with per-cascade culled lists.

**Frame.** compute cull -> shadow cascades -> opaque MRT (colour, velocity, normal) at 0.67 -> AO + volumetric at low res -> water (refraction copy) -> own TAAU -> bloom + tonemap. Own velocity (knows wind, skinning, rebase).

**Animals.** SDF muscles on a skeleton -> surface nets in worker -> skinning weights from the primitives -> bones in one storage buffer -> instanced draw per species/LOD with fur shells. CPU gait + two-bone IK.

## Numbers
- 2026-12-26 stage 1, 2560x1440 at 0.67, start clearing with jaguar (14 fur shells): GPU p50 ~4.5 ms, p95 ~5.5 ms; CPU p50 ~2.4 ms.

## Known problems
(none yet)
