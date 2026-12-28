# PROGRESS

Current stage: **build 2 (`JUNGLE_PROMPT_2.md`), before Part 1** (2026-12-27). The fixed test and the "before" values and scores are done. The first build (nine stages, 2026-12-26) is complete; its notes start at "Design".

## Build 2: more real, more alive

**Real photos:** `node tools/refs.mjs name="search words"` gets them from Wikimedia Commons into `refs/photos` (Roi allowed this on 2026-12-27; git-ignored, with credits). The four chosen photos per species are listed in `tools/judge.json`; `refs/sheets/<name>.jpg` shows them side by side.

**Scores** (median of three fresh judges, 1-10). Before = the state of 2026-12-26:

| Body | Before | Now | | Body | Before | Now |
|---|---|---|---|---|---|---|
| jaguar | 4 | | | dartfrog | 3 | |
| spider | 4 | | | dartfrog2 | 3 | |
| capybara | 5 | | | greenfrog | 3 | |
| tapir | 5 | | | brownfrog | 3 | |
| macaw | 3 | | | jaguar~ | 4 | |
| gorilla | 5 | | | spider~ | 5 | |
| elephant | 3 | | | capybara~ | 4 | |
| croc | 4 | | | tapirYoung~ | 4 | |
| leopard | 4 | | | gorilla~ | 5 | |
| hog | 3 | | | elephant~ | 3 | |
| parrot | 3 | | | leopard~ | 3 | |
| viper | 3 | | | hogYoung~ | 2 | |
| tiger | 4 | | | tiger~ | 3 | |
| macaque | 4 | | | macaque~ | 3 | |
| deer | 5 | | | deer~ | 4 | |
| bear | 4 | | | bear~ | 5 | |
| hornbill | 3 | | | waterfall | 5 | |
| cobra | 4 | | |  |  | |

(`~` = young.) Cliffs are scored as soon as their photos are here. Faults that nearly every judge named: eyes stuck on the head, cracked-tile skin, flat polygon ears, sausage torso on stick legs, felt instead of hair, wings and feathers as cards.

**The fixed test** (cameras, light, judge text: `tools/judge.json`; do not change them any more):
- `node tools/judge.mjs all` (or `hog,cobra,tiger~`; `~` = young): per body `shots/judge/<body>-1.jpg` (side, front, three-quarter, moving) and `-2.jpg` (face at real pixel size). The clock runs in fixed steps (`?stage&fixed`, `J.fix = n`), so a picture repeats. Trees cast no shadow there (`open`), so light does not depend on the map.
- `node tools/scenes.mjs`: `waterfall.jpg`, `cliff.jpg`. The place follows a rule (highest fall of seed 1 within 1500 m), not coordinates, because Part 2 changes the map. Wide rivers do not exist yet, so they have no "before".
- Pictures of the old state are kept in `shots/before` (git-ignored). To make them again: check out this commit and run both tools.

**How often I see animals** (`node tools/seen.mjs <region> 10`; walking a 200 m circle at 10:00, clear; "seen" is checked against the depth picture; big = monkey size or larger, or a large bird; a new meeting = a group not seen for 60 s). Before:

| Region | Meetings in 10 min | Seconds per meeting | 30 s windows with a big animal | 10 s windows with a small sim animal | Awake near me |
|---|---|---|---|---|---|
| Amazon | 7 | 86 | 25 % | 0 % | 7.6 |
| Congo | 5 | 120 | 30 % | 0 % | 10.8 |
| Asia | 5 | 120 | 20 % | 2 % | 10.2 |

Butterflies and fish are only decoration today and are not counted.

**Known before the start:** 25 of the 30 falls within 1500 m are exactly 21 m high. What makes the bodies look like toys (own view): torso and head are blended balls without a real outline; eyes are balls with a ring; fur is a blurry shell with square noise; bare skin has a net of cracks; feathers are cells, not rows; hog tail and ear tufts float free.

**The body method** (proved on the cats, hog, cobra and frogs; `src/bodies/`):
- `Body.loft(angle, sections, cap0, cap1)` in `sdf.ts`: one smooth body through cross-sections [bone, place, top, bottom, half width, squareness]. Trunk, neck, head and lower jaw are lofts; muscles are ellipsoids on top. `headSpace(origin, headLength, pitch)` in `beast.ts` gives head coordinates (x right, v up, z forward, in head lengths) with `H` (point), `R` (size), `T` (turn), `D` (direction), `sec` (loft section), `rel` (world -> head).
- `beast()` builds joints and flesh of four-legged animals from sections in shoulder heights; `paw`, `hoof` make feet; `sight()` sinks the eyeball under the real skin and builds almond lids. Joint names choose the animator: never rename them.
- Coat: `paint` = colour at a point (as in a photo; the shader darkens all by `LIGHT`), `coat` = hair length factor, `comb` = lay of the hair, `thick` = density, `mark` = [pattern kind, pattern strength, breathing, detail scale], `hair = {n, w, lift, curl}` = strands (up to 130000 per body), `strand()` = single long hairs (manes, tufts, whiskers), `plume` = feather length (then the coat is feathers). Patterns, scales, frog skin, eyes: `render/creatures.ts`.
- Mouths: let jaw and head overlap and paint the lip line. A real gap thinner than two voxels tears the mesh. Details need `fine` grid ranges.
- Cost: a 120000-strand animal filling the screen costs 0.15 ms GPU more than a bald one. Load time 14 s (before 9 s).
- Work order for one body: compare the outline with `tools/compare.mjs` first (length, head size, leg thickness, posture), then the face, then the coat. The judges name outline and posture first.

**Judge rounds** (three fresh judges; wrapper text in `tools/judge.json`):

| Body | Before | R1 | R2 | R3 | R4 | R5 | R6 |
|---|---|---|---|---|---|---|---|
| jaguar | 4 | 4 | 5 | | | | |
| hog | 3 | 4 | 4 | | | | |
| cobra | 4 | 5 | 5 | | | | |
| greenfrog | 3 | 4 | 4 | | | | |

(R1 = before commit 56a05b1, R2 = commit 56a05b1.)

**Calls (Part 5).** `node tools/calls.mjs get` fetches the recordings (`refs/calls`, git-ignored, with credits), `node tools/calls.mjs [name]` compares: picture `shots/calls/<name>.jpg` (recording above, ours below) and numbers. Allowed difference per measure, written down before tuning (2026-12-28); each is about the upper quarter of the difference between two takes of the same real animal (16 pairs: deer, macaw, elephant, bear, jaguar, hornbill, chimpanzee):

| Measure | Allowed | Two real takes, median / upper quarter |
|---|---|---|
| length, length of a note, time from note to note | 0.35, 0.6, 0.35 octaves (1 = twice as long) | 0.20 / 0.31, 0.27 / 0.68 |
| number of notes | 0.6 octaves | 0 / 1 |
| pitch (middle) and pitch range | 3 and 5 semitones | 2.0 / 5.2 and 2.1 / 5.2 |
| tone (1 = pure, 0 = noise) | 0.2 | 0.09 / 0.23 |
| roughness (loudness beating 20-160 times a second) | 0.08 | 0.02 / 0.03 |
| spectrum (mean over third octaves) | 6 dB | 4.1 / 5.9 dB |

"fits" = all inside (middle of three of our animals), "partly" = one or two outside, "NO" = more. The old calls: 0 of 20 fit, 1 partly (macaque). Main fault of the old cats and bears: their energy sat at 120-220 Hz, in the recordings it is at 700-1100 Hz.

Changed after the first tuning round, because field recordings also hold wind and insects: macaw0, macaw1, chimp4, orang4, hornbill0 and hornbill4 are now cut to the band where the animal stands out (`band` in `tools/calls.list.mjs`), recording and own call alike. Their spectrum difference was 16.5, 7.8, 8.7, 15.4, 6.0 and 5.4 dB before the cut. The limits did not change. The tiger recording was also moved to a clearer roar in the same file.

Result (number at the end of a name = mood: 0 calm, 1 alarm, 2 anger, 3 pain, 4 contact). **Nobody has heard these calls yet; everything below is numbers and pictures.**

| | Calls |
|---|---|
| fits (6 of 19) | tiger2 (caged tiger with long echo), chimp0 pant-hoot, macaque0 (Japanese macaque), macaw1 squawk, hornbill4 "kok", elephant1 trumpet |
| partly (10) | jaguar0 saw, chimp1 bark, chimp4 hoo, orang4 uuh, macaque1 (stump-tailed macaque), macaw0, elephant2 roar, hog0 (farm pig), bear1 and bear2 (cub, species not named) |
| does not fit (3) | chimp2 (knocks in the recording count as notes; spectrum 11 dB off), hornbill0 (rhythm and pitch), elephant0 rumble (ours is too clear a tone) |
| inside published values, no recording compared (12) | tiger0 moan, spider0, deer1, croc0, cobra0, greenfrog0, dartfrog0, piranha0, hippo0, buffalo0, heron0, lizard0 (sources in `tools/calls.list.mjs` and `src/audio/calls.ts`). Only one to three numbers each, so weaker proof than a recording |
| built with published numbers, but the result was not measured against them | gorilla2 (chest beat 13.7 a second, 640 Hz), orang0 long call |
| description only | leopard, parrot, tapir, capybara, viper, dartfrog2, brownfrog, dolphin, both otters, arapaima, tigerfish, carp, the three turtles, sloth, toucan, okapi, bat, and every mood not named above |

- Searched on Commons without a usable recording: leopard, gorilla, spider monkey, grey parrot, tapir, capybara, sambar, sun bear, red river hog, orangutan long call. **Never searched** (the second search was blocked by the permission check, 2026-12-28): crocodile, snakes, frogs, insects, water and all new animals. Free recordings may exist for them.
- The model is `src/audio/voice.ts`: pulses (jitter, shimmer, period doubling, chaos) and noise that follows them, through a moving throat given as resonances or as measured third octaves (24 levels per call, typed into `calls.ts`; so where a recording exists, a small spectrum difference is partly by construction). The species are in `src/audio/calls.ts`.
- Calls are not baked any more: a worker makes each one when the animal calls (10-70 ms, long pant-hoot 350 ms), from the animal's seed and size (its own voice; `id` changes each time a group wakes), mood, age and a running take. Loading makes only water, steps and birdsong: 1.9 s of worker time, 22 MB. Loading on a machine that other work kept 60-100 % busy: 21.4, 26.1 and 33.1 s, the old state 20.9 and 20.8 s; measure again on a quiet machine, the budget is 30 s. Main thread p95 3.1-4.7 ms against 3.2-3.3 ms in the same runs (1280x720, not the route of `perf.mjs`); `Audio.update` costs 0.08 ms instead of 0.05 ms.
- Far calls lose high notes and gain an echo of the trees (one shared convolver; its buffer must have the sample rate of the device). Water animals under water are heard clearly only when I am under water too.
- Falls: `fall`, `roar` (big falls only) and `spray` come from the nearest point of the curtain. `Waterfall.width` is half the width. Wide rivers: `wide` and `lap`.
- Mix: the last step bends the signal so that it stays below 1. Highest peak: 0.38-0.44 at the start place, 0.55 at 20 m from a big fall, 0.96 with ten angry animals beside it (there the last step really works, so such a crowd sounds squashed), 0.97 with all 215 buttons of the listening page clicked in a row.
- Listening page: `/?calls` (every call and mood, near/far, day/night, young, other animal, water). It starts no world.

## First build (2026-12-26)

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
- The store of ground heights grew with every chunk ever visited; `Stream.drop` now clears it.

## Numbers (2026-12-26, commit a53e567, production build, Chrome, RTX 4080, 2560x1440, scale 0.85, sound on)

Route: `tools/perf.mjs`, seed 1, Amazon -> Congo -> Asia, running.

| Run | GPU p95 | Main thread p95 | Longest frame | Frames > 25 ms |
|---|---|---|---|---|
| Clear, 345 s | 2.49 ms | 2.0 ms | 25.0 ms | 0 |
| Storm, 345 s | 2.49 ms | 2.0 ms | 37.6 ms | 1 (at 60 s; the game's own work in that frame was 2 ms, cause unknown) |
| Clear, 20 min trip, 4.7 km out | 2.49 ms | 2.0 ms | 16.8 ms | 0 |

- An earlier storm run of 250 s and one of 345 s had none, so the limit "no frame above 25 ms" is met in most runs, not in every run.
- Loading: 9 s. Script memory over the 20 min trip: 393 -> 401 MB (lowest value of each minute). Stored height tiles stay at about 240.
- Budgets: GPU 7.0 ms, main thread 5.0 ms. Nothing had to be reduced.

## Checks

- `npm test`: 52 of 52.
- `tools/play.mjs` (10 min, real click, keys, mouse, sound): 27 of 27, console clean, no WebGPU errors, no network requests. Afterwards the reload check was made stricter (it now really compares trust) and run again for 3.4 min: 28 of 28. Highest sound peak 0.49 (1.0 would clip).
- `npm start`: tried, reaches the game, sound runs.
- Animals, fresh helpers without species names, final bodies: 26 of 26 sheets named correctly or as a close relative (sambar deer as red deer, macaque as "macaque-like, species unclear"). Included: young tapir, hog, elephant, tiger, gorilla; four frogs; swimming crocodile. Realism scores 3 to 6 of 10. Butterflies (shown enlarged) and fish were named in an earlier round.
- After that round the only change was that young animals use their own pattern size in the photo stage.
- Pictures: each region at dawn, noon, evening, night, rain, storm; mist; under water; tree top; vine; hunt and feeding; bluff charge; elephant taking fruit.
- `tools/walk.ts`: where the simple walker stops, a way out over the terrain exists. This check ignores trees and boulders.

## What looked fake and was fixed

Waterfall (folded curtain), cliffs (cloth), wet leaves (white), night (black), missing mist, flat fur, featherless birds, small cat heads, smooth elephant skin, cobra neck twist.

## Known weak points

- Animals up close: birds and frogs look most like toys (helpers gave 3 of 10); red river hog (3 of 10); mask-like faces of monkeys and the sun bear; flying birds look disjointed from some sides.
- Cliffs are made of 1 m steps, so big rock faces look angular close by.
- Water looks slightly grainy when zoomed or in low light.
- Sound was only measured, never heard by the builder. See "Calls" above for what was compared with recordings.

## Tools

`tools/perf.mjs` speed route, `trace.mjs` finds stutters, `play.mjs` play session, `sound.mjs` sound check, `calls.mjs` calls against recordings, `shot.mjs` pictures, `gpucount.mjs`/`writes.mjs` GPU objects and writes, `walk.ts`, `falls.ts`, `flat.ts` world checks.

Debug address: `?debug&seed=1&x=..&z=..&yaw=..&time=9&weather=storm&spawn=jaguar:12:1&hunt`; animal stage: `?stage=tiger&act=..&speed=..`. Debug addresses never touch the real save.
