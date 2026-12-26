# PROGRESS

Current stage: **9 - tuned and checked** (2026-12-26). All nine stages are built.

Start: `npm start` (builds, serves on http://localhost:5180 and opens the browser).

## Design

- `src/sim`: the whole world without graphics (60 Hz tick, seeded). `src/anim`: gaits and poses. `src/bodies`: animal shapes (distance fields -> mesh). `src/render`: three.js 0.188 WebGPU + TSL. `src/workers`: chunks, plants, textures, bodies, sounds. `src/audio`, `src/ui`.
- Regions: hex lattice, 1.5 km cells, warped by noise. Rivers: triangular lattice, each node flows to its lowest neighbour, so every chunk can be computed alone. Big drops are waterfalls; the cliff beside them goes down in ledges.
- Chunks are 64 m, loaded in a 512 m ring. The render origin moves in 256 m steps.
- Plants: one pool on the GPU, culled by compute, drawn by indirect draws. Far forest is a bumpy canopy surface.
- Frame: cull -> 3 shadow cascades -> scene (colour, motion, normal) at 0.85 scale -> ambient occlusion, haze and light beams -> water -> falls, rain, mist (blended) -> own temporal upscale -> glow -> output.
- Waterfalls (`src/render/falls.ts`): sheets that follow the real lip and fall freely; the streak pattern depends on when a drop left the lip, so it stretches by itself.
- All passes of a frame go into one encoder and one submit (`src/render/batch.ts`).

## Findings that cost time (do not repeat)

- three.js makes one encoder and submit per pass. Chrome frees those objects in big lots; that stalled its GPU process for 20-30 ms. One submit per frame fixed it and also cut GPU time from 3.8 to 2.2 ms (p95). `tools/writes.mjs` proves that no buffer is written twice with different content in one frame.
- The first faded HTML layer makes Chrome compile a draw program (60 ms). `Ui.prime()` does this during loading.
- `groundHeight` outside the loaded chunks built a whole chunk on the main thread (~30 ms). `World.points` computes single points there.
- TSL: an expression that is not `.toVar()` is read where it is used, not where it is written. This made the haze step length zero: no mist or light beams until 2026-12-26.
- `pow` of a negative number is NaN. `outputStruct` must be the fragment node itself.

## Numbers (2026-12-26, commit 39a9c04, production build, Chrome, RTX 4080, 2560x1440, scale 0.85, sound on)

Route: `tools/perf.mjs`, seed 1, Amazon -> Congo -> Asia, running.

| Run | GPU p95 | Main thread p95 | Longest frame | Frames > 25 ms |
|---|---|---|---|---|
| Clear, 345 s | 2.49 ms | 2.0 ms | 46 ms | 1 (0.1 s after the measurement began) |
| Storm, 345 s | 2.42 ms | 2.0 ms | 12.6 ms | 0 |
| Clear, 20 min | 2.42 ms | 2.2 ms | 29 ms | 1 (after 19 min) |

- Loading: 9 s.
- Script memory, lowest value per minute over 20 min: 394 -> 416 MB, flat (414-416) for the last 8 minutes. The walker went 3.3 km out, then circled near one place.
- Budgets: GPU 7.0 ms, main thread 5.0 ms. Nothing had to be reduced.

## Checks

- `npm test`: 51 of 51.
- `tools/play.mjs` (10 min, real click, keys, mouse, sound): 27 of 27, console clean, no WebGPU errors. Sound: never silent, highest peak 0.66 (1.0 would clip).
- Fresh helpers without species names: round 1 named 17 of 20. Reworked cobra, viper and macaque. Round 2: 19 of 20, viper only as "boa, possibly a viper". Round 3: king cobra, gaboon viper, butterflies, fish. Brown frog and the second dart frog colour were not shown to a helper. Butterflies were shown enlarged.
- Pictures: each region at dawn, noon, evening, night, rain, storm; mist; under water; tree top; vine; hunt and feeding; bluff charge; elephant taking fruit.
- `tools/walk.ts`: all places where the simple walker stops have a way out.

## What looked fake and was fixed

Waterfall (folded curtain), cliffs (cloth), wet leaves (white), night (black), missing mist, flat fur, featherless birds, small cat heads, smooth elephant skin, cobra neck twist.

## Known weak points

- Animals up close: birds and frogs look most like toys (helpers gave 3 of 10); mask-like faces of monkeys and the sun bear.
- Cliffs are made of 1 m steps, so big rock faces look angular close by.
- Water looks slightly grainy when zoomed or in low light.
- Sound was only measured, never heard by the builder. Cat, monkey and parrot calls are probably the most artificial.

## Tools

`tools/perf.mjs` speed route, `trace.mjs` finds stutters, `play.mjs` play session, `sound.mjs` sound check, `shot.mjs` pictures, `gpucount.mjs`/`writes.mjs` GPU objects and writes, `walk.ts`, `falls.ts`, `flat.ts` world checks.

Debug address: `?debug&seed=1&x=..&z=..&yaw=..&time=9&weather=storm&spawn=jaguar:12:1&hunt`; animal stage: `?stage=tiger&act=..&speed=..`. Debug addresses never touch the real save.
