# PROGRESS

Current stage: **build 2 (`JUNGLE_PROMPT_2.md`) is done** (2026-12-29); what is weak or open is in `TODO.md`. The first build (nine stages, 2026-12-26) is complete; its notes start at "Design".

## Low power mode and phones (2026-12-29)

- What it changes: `src/render/quality.ts`. Phones (main pointer is a finger) get it by themselves; computers start full and get one offer when the first 10 s are slower than 25 ms per frame; a chip that cannot hold the hair buffer gets it at once. Menu: Picture.
- **Measured on a real phone** (Galaxy S23+, Snapdragon 8 Gen 2, Android 17, Chrome 159, over USB): `phone.mjs http://localhost:5180/ 10 usb touch`: 10 minutes, all three regions, no error. Mean frame 33.8 ms, 1.6 % above 40 ms, longest 359 ms (once); GPU mean 23.5 ms, p95 28.6; main thread mean 15.2, p95 19.5, of that the world 4.4. Loading 36 s. Touch: 23 of 23. Battery 69 -> 67 % while charging, 37 to 38 degrees.
- The inner picture goes from 410 to 307 lines within the first minutes and stays there. After about 15 s the phone lowers its graphics clock from 580-720 to 220-350 MHz, long before it is hot: only the later numbers count.
- Memory on the phone: page 0.5 to 1.1 GB, graphics process about 1.0 to 1.1 GB. Script 550 MB, own buffers and textures 530 MB.
- What it was before tuning, at the right size: mean 43.9 ms, 34 % late. What helped, in this order: far birds (every feather kept all its triangles at any distance: 65,000 per bird, now 22,000), simple bodies sooner, one shadow map with two reads instead of three with twelve, fewer far trees, fewer hairs, 640 instead of 720 lines.
- Full mode after all changes: GPU p95 2.75 ms, main thread p95 5.2 ms (old build in the same test 5.4 to 5.7, so the budget of 5 was already missed on this 100 s route), script memory 190 MB less.
- Not tested: laptops with a built-in graphics chip, other Android phones.

**iPhone (2026-12-30), not confirmed yet.** Two friends tried it:
- One could not get past "Turn your phone sideways, or tap here". An iPhone gives a page neither full screen nor a screen lock, so the tap did nothing, and rotation lock was the end. Now the tap turns the picture itself (class `turned`, CSS in `ui.ts`, fingers through `toPicture` in `touch.ts`).
- The other saw only haze, rain and mist. The report of an iPhone with Safari 26.6.2 showed why: `terrain`, `bark` and `leaf` had an invalid fragment shader. An iPhone's chip has no `float32-filterable`; three.js then leaves the comparing sampler of our 32-bit shadow maps out of the shader, but still uses its name. All 24 shaders with a shadow failed. Now `Q.texel` (single texels, made for Android) is also on without that feature. `phone.mjs iphone` hides the features an iPhone lacks, so Chrome shows the same fault.
- Safari allows a shader 8,192 bytes of private variables; the one of the animals had about 10,000, 4,400 of them results of `n3`. So `n3` is a function of its own. Pictures of tiger, crocodile and gorilla and the speed are unchanged.
- Safari's own shader checker runs on Linux: `wgslc` from WebKit (tag `WebKit-7624.5.3.10.4`, port JSCOnly with `ENABLE_WEBGPU`, without JavaScriptCore; clang, about 700 files). All 83 shaders of low power pass it. It does not check what Metal makes of them.
- `Q.bundles` is off in Safari's engine as well, because of WebKit 323684 (fixed in iOS 27.3) and 320490 (27.2). Not proven to matter here. If a picture is still missing something: WebKit 321876, many indirect draws with vertex buffers in one pass (fixed in 27.3; at worst the chip hangs until a restart, seen on newer Macs).
- Chrome here with bundles off looks the same; low power main thread p95 9.0 instead of 8.4 ms.
- Safari reports the crash of its graphics process as a loss with the reason `destroyed`; the game used to ignore that and stayed black. A failed chunk during loading used to wait for ever. Both now end with a message.

Findings:
- On Android (and without `float32-filterable`) three.js cannot compare depths in the sampler (`hasCompatibility('depthTextureCompare')`), and `.level(0).compare()` then gives WGSL that does not compile: a black picture. `litAt` in `core.ts` loads the texel there.
- `backend.compatibilityMode` is also true in browsers that only do not know the feature `core-features-and-limits`. Ask `maxStorageBuffersInVertexStage` instead.
- Hair: a smaller share of the strands is drawn wider by itself, so low power stores only the first part. Feathers have no such widening and stay whole.
- Bodies give their arrays back after the first drawing (`CreatureGfx.free`). three.js reads only type and count later, but its bounding sphere needs the points, so it gets an empty sphere.
- Smaller shadow maps need larger offsets, in proportion to the texel.
- A smaller picture does not help when the processor is slow, so the sharpness only drops when the game's own work is below 26 ms.
- Roi saw noisy light on the phone (2026-12-30): two shadow reads turned by random numbers in each frame. At 307 lines and 30 fps the temporal filter does not average that away. Now four neighbours are blended without anything random (`litSmooth`), and the haze is averaged over 4 x 4 texels. Flicker of a still picture (mean deviation over 24 frames, 0 to 255): 1.5 to 2.0 before, 0.85 to 1.1 now, full mode 1.3 to 1.4.
- The graphics driver of the phone crashed (VK_ERROR_DEVICE_LOST) in a test that skipped the passes of `post.ts`. The game never does that, and 46 s at the river with and without size changes were fine.
- To compare costs on a phone, multiply GPU time by the clock (`/sys/class/kgsl/kgsl-3d0/devfreq/cur_freq`); time alone follows the clock.
- A phone is often upright when loading starts: check the size again before the first picture (`fit` in `main.ts`).
- No sound on the Galaxy (2026-12-30): with `latencyHint: 'interactive'` Chrome opens Android's fast line (AAudio MMAP). In one of eight starts the driver refused it (logcat: `mHalStream->start() = -22`), Chrome suspended the sound after 2 s, and nobody asked again. `balanced` and small numbers take the same line; only `playback` takes the ordinary one (0.17 s later). So low power uses `playback`, and `Audio.update` asks a stopped sound to go on every 2 s. `phone.mjs` without `usb` allows sound without a tap and cannot see such faults.
- The Android emulator offers no WebGPU (driver "ranchu"), also with Chrome's switches. It only shows the "needs WebGPU" message.

## Build 2: more real, more alive

**Real photos:** `node tools/refs.mjs name="search words"` gets them from Wikimedia Commons into `refs/photos` (Roi allowed this on 2026-12-27; git-ignored, with credits). The four chosen photos per species are listed in `tools/judge.json`; `refs/sheets/<name>.jpg` shows them side by side.

**Scores** (median of three fresh judges, 1-10). Before = the state of 2026-12-26:

| Body | Before | Now | | Body | Before | Now |
|---|---|---|---|---|---|---|
| jaguar | 4 | 5 | | dartfrog | 3 | 6 |
| spider | 4 | 6 | | dartfrog2 | 3 | 5 |
| capybara | 5 | 6 | | greenfrog | 3 | 6 |
| tapir | 5 | 6 | | brownfrog | 3 | 6 |
| macaw | 3 | 5 | | jaguar~ | 4 | 5 |
| gorilla | 5 | 7 | | spider~ | 5 | 6 |
| elephant | 3 | 6 | | capybara~ | 4 | 6 |
| croc | 4 | 6 | | tapirYoung~ | 4 | 6 |
| leopard | 4 | 5 | | gorilla~ | 5 | 6 |
| hog | 3 | 6 | | elephant~ | 3 | 5 |
| parrot | 3 | 6 | | leopard~ | 3 | 5 |
| viper | 3 | 5 | | hogYoung~ | 2 | 5 |
| tiger | 4 | 5 | | tiger~ | 3 | 4 |
| macaque | 4 | 6 | | macaque~ | 3 | 6 |
| deer | 5 | 6 | | deer~ | 4 | 5 |
| bear | 4 | 6 | | bear~ | 5 | 5 |
| hornbill | 3 | 6 | | waterfall | 5 | 4 |
| cobra | 4 | 5 | |  |  | |

New bodies (no "before"): dolphin 5, piranha 6, arapaima 7, tigerfish 6, carp 6, podocnemis 5, softshell 6, terrapin 5, giant otter 5, smooth-coated otter 6, hippo 5, okapi 5, buffalo 5, chimp 7, orang 5, sloth 5, toucan 6, heron 5, lizard 6. Scenes in the fixed test, judged again on 2026-12-29 with the clearer water: waterfall 4 (was 5 with the smaller old fall), cliff 4 (was 4), river 6 (did not exist before). From a walker's place (`shots/f-1.jpg`, `f-2.jpg`) judges gave the waterfall 5 and the cliff 5; after that the spray and the wet rock were added and not judged again. **No body and no scene reached the target of 8.** Faults named most: smooth torso and peg legs, ears that look stuck on, mask-like faces; water in see-through stripes, stretched rock texture close up. The calf `deer~` was judged by its helper's judges.

(`~` = young.) Cliffs are scored as soon as their photos are here. Faults that nearly every judge named: eyes stuck on the head, cracked-tile skin, flat polygon ears, sausage torso on stick legs, felt instead of hair, wings and feathers as cards.

**The fixed test** (cameras, light, judge text: `tools/judge.json`; do not change them any more):
- `node tools/judge.mjs all` (or `hog,cobra,tiger~`; `~` = young): per body `shots/judge/<body>-1.jpg` (side, front, three-quarter, moving) and `-2.jpg` (face at real pixel size). The clock runs in fixed steps (`?stage&fixed`, `J.fix = n`), so a picture repeats. Trees cast no shadow there (`open`), so light does not depend on the map.
- `node tools/scenes.mjs`: `waterfall.jpg`, `cliff.jpg`. The place follows a rule (highest fall of seed 1 within 1500 m), not coordinates, because Part 2 changes the map. Wide rivers do not exist yet, so they have no "before".
- Pictures of the old state are kept in `shots/before` (git-ignored). To make them again: check out this commit and run both tools.

**How often I see animals.** All values before 2026-12-28 evening were wrong: `seen.mjs` counted animals by the pose of the last time they were drawn, somewhere else. Roi saw it ("I don't see anywhere animals"). The tool now drops old poses; "clear" = in front of everything else in the depth picture and at least 3 % of the picture high. Seconds per clear meeting with a bigger animal (`node tools/seen.mjs <region> 6 <url> [run]`; old = commit c9da030, same tool; 6 minutes each, so 360 = one or none):

| Region | Walking: old | now | Running: old | now |
|---|---|---|---|---|
| Amazon | 360 | 18 | 360 | 40 |
| Congo | 360 | 40 | 360 | 51 |
| Asia | 360 | 36 | 180 | 33 |

How (`sim/fauna.ts`): `pass` lets the calm group with the shortest way go by when nothing bigger was in front for some seconds (on foot, through trees, birds low between the trunks); `bring` moves far groups that are only records to places along the way, outside the picture; `World.glade` opens half of the forest floor; `room` sends unseen far groups to sleep (`CROWD` 112 awake). Hunters are never sent. Runs differ by a factor of about 1.5.

**In the water** (`node tools/swim.mjs <region> <minutes> <url> [pics]`; old = 29881c6). Seconds per clear water animal; "-" = none in the whole part (150 to 180 s):

| Region | Wide, surface: old | now | Wide, under: old | now | Small, surface: old | now | Small, under: old | now |
|---|---|---|---|---|---|---|---|---|
| Amazon | 180 | 20 | - | 14 | - | - | - | 25 |
| Congo | - | 45 to 70 | - | 38 | - | 28 to 90 | - | 150 |
| Asia | 180 | 23 | 75 | 11 | - | - | 150 | - |

Small fish in 30 s windows under water: Amazon 60 -> 80 %, Congo 100 -> 100 %, Asia 100 -> 100 % (wide); 20 to 60 % in small rivers. `swimBy` (visits), `along` (records placed along the river), `visit`/`come` in `sim/swim.ts`, `invite` in `sim/shoals.ts`. Limits: short flat pieces between falls leave little room in small rivers; the small Asian river of the test is so shallow that the swimmer mostly walks (24 % swimming), so it says little; dark turtles count as clear at 8 m but the eye hardly finds them; crocodile and hippo are rare: in the last runs the crocodile was clear once (7.7 m), the hippo once in 7 minutes (14.5 m). Both go aside for a swimmer. In the test without pictures the crocodile stayed 6.4 m away; hippos were often 4 to 6 m away, and one stood at 3.4 m with open jaws (a threat only, nothing can harm the player).

The table was made with three games open at once. The last version alone at 2560x1440, 2 min per part: Amazon wide 13 / 11 s, small - / 30; Congo wide 60 / 24, small 40 / 60; Asia wide 17 / 13, small - / - (surface / under). Main thread p95 while swimming 3.3 to 4.9 ms, GPU 2.5 to 5.0 ms.

**Small life** (`src/sim/small.ts` where, when and how it moves; `src/render/small.ts` drawing; `J.small`, `J.smallGfx`, `&nosmall` in the address switches it off to compare):
- Places are pure functions of (seed, cell): 16 m cells hold dragonfly waters, butterflies, drinking places and gnats; each 64 m chunk has at most one ant trail; each 64 m cell with an opening has one way for a bat flock. Movement is seeded state, run once per frame.
- `J.small.near(x, z, r, hour, rain)` counts what can be seen, `census` the same by kind. Within 12 m at 10:00 (120 points per region): median 13 to 14, never 0. A trail within 40 m of 72 % (Amazon), 90 % (Congo), 88 % (Asia) of places.
- No popping: size only falls to 0 with distance, in a hole or inside a crown (`tests/small.test.ts` checks every frame through dusk and rain).
- Ant trails are found in the workers (2 to 20 ms, too long for a frame). `buildUnder` keeps plants off trails and drinking places with `clearTrail`. Feet stand still because the step depends on the way walked, not on time.
- The butterflies in `extras.ts` are retired with `extras.zoom = 0` (delete `butterflyMat` and `wingGeo` when nobody else works there).
- Found: a small moving speck that is blended has no motion of its own and disappears in the temporal upscale; draw it solid with motion. `Math.hypot` is slow in hot loops.
- Cost (production build, 2560x1440, **busy machine**, so only the comparison counts): main thread 0.21 ms standing, 0.28 ms running, 0.36 ms at dusk with 440 bats (goal was 0.25); GPU difference below the noise. `perf.mjs clear 75`, twice each, with / without: main thread p95 5.4 and 3.9 / 3.9 and 4.6 ms, GPU p95 5.1 and 5.5 / 4.9 and 10.2 ms, frames over 25 ms 4 and 0 / 13 and 5, loading 31.6 and 31.2 / 29.3 and 36.2 s. Measure again on a quiet machine.
- Weak points: insects on trunks were only looked at in dark shade; nobody but the builder has judged the pictures; fewer trails near water.

**Known before the start:** 25 of the 30 falls within 1500 m are exactly 21 m high. What makes the bodies look like toys (own view): torso and head are blended balls without a real outline; eyes are balls with a ring; fur is a blurry shell with square noise; bare skin has a net of cracks; feathers are cells, not rows; hog tail and ear tufts float free.

**The body method** (proved on the cats, hog, cobra and frogs; `src/bodies/`):
- `Body.loft(angle, sections, cap0, cap1)` in `sdf.ts`: one smooth body through cross-sections [bone, place, top, bottom, half width, squareness]. Trunk, neck, head and lower jaw are lofts; muscles are ellipsoids on top. `headSpace(origin, headLength, pitch)` in `beast.ts` gives head coordinates (x right, v up, z forward, in head lengths) with `H` (point), `R` (size), `T` (turn), `D` (direction), `sec` (loft section), `rel` (world -> head).
- `beast()` builds joints and flesh of four-legged animals from sections in shoulder heights; `paw`, `hoof` make feet; `sight()` sinks the eyeball under the real skin and builds almond lids. Joint names choose the animator: never rename them.
- Coat: `paint` = colour at a point (as in a photo; the shader darkens all by `LIGHT`), `coat` = hair length factor, `comb` = lay of the hair, `thick` = density, `mark` = [pattern kind, pattern strength, breathing, detail scale], `hair = {n, w, lift, curl}` = strands (up to 130000 per body), `strand()` = single long hairs (manes, tufts, whiskers), `plume` = feather length (then the coat is feathers). Patterns, scales, frog skin, eyes: `render/creatures.ts`.
- Mouths: let jaw and head overlap and paint the lip line. A real gap thinner than two voxels tears the mesh. Details need `fine` grid ranges.
- Primates (`primates.ts`): `frame()` builds trunk, limbs, `hand` / `foot` (`digit` = finger with nail), `face()` stacks horizontal cuts and sets eyes with skin folds (`lidFolds`), `pinna` = ear, `cover()` = coat, bare skin and hair lay. Chimpanzee and orangutan use the same parts; `wisps` = loose upright hair on young heads, `hand.knuckle` = fist, `hand.hook` = arched fingers, gait `drum` (`act.chest` beats a root in front) and `climb` (hangs on straight arms, grips with the feet). Options in `sdf.ts`, all off by default: `surf` (bare skin that can grow hair), `tint` (hair colour apart from the skin), `aoK` below 1 (small bodies with fine creases, faster build), `hair.clump` (locks), `b.slim` (thinner hair per place). Skin with pattern strength `E.y` below -1 gets creases, below -2 also pores, whisker bumps and mottling (`cover` option `rugged`); `Face.pad` = cheek pads (above 1 is the bird skin, a clash of the merge that made all apes smooth); eye slit -1.2 is an ape eye (it shares a number with the material, so nothing below -1.25 works: -2 turned the eyes into blank balls); `rough` below 1 dulls the hair.
- Cost: a 120000-strand animal filling the screen costs 0.15 ms GPU more than a bald one. Load time 14 s (before 9 s).
- Work order for one body: compare the outline with `tools/compare.mjs` first (length, head size, leg thickness, posture), then the face, then the coat. The judges name outline and posture first.

**Judge rounds** (three fresh judges; wrapper text in `tools/judge.json`):

| Body | Before | R1 | R2 | R3 | R4 | R5 | R6 |
|---|---|---|---|---|---|---|---|
| jaguar / young | 4 / 4 | 4 | 5 | 5 / 4 | 5 / 4 | | |
| leopard / young | 4 / 3 | 5 / 4 | 5 / 4 | | | | |
| tiger / young | 4 / 3 | 5 / 4 | 5 / 4 | | | | |
| deer / young | 5 / 4 | 6 / 4 | | | | | |
| tapir / young | 5 / 4 | 6 / 6 | | | | | |
| gorilla / young | 5 / 5 | 6 / 5 | | | | | |
| spider monkey / young | 4 / 5 | 5 / 4 | | | | | |
| macaque / young | 4 / 3 | 6 / 5 | | | | | |
| macaw | 3 | 5 | 6 | | | | |
| parrot | 3 | 5 | 6 | | | | |
| hornbill | 3 | 4 | 6 | | | | |
| hog / young | 3 / 2 | 4 | 4 | 6 / 5 | | | |
| cobra | 4 | 5 | 5 | 6 | 6 | | |
| greenfrog | 3 | 4 | 4 | 5 | 5 | | |
| brownfrog | 3 | 5 | 6 | | | | |
| dartfrog | 3 | 5 | 6 | | | | |
| dartfrog2 | 3 | 5 | 5 | | | | |
| viper | 3 | 6 | 6 | | | | |
| croc | 4 | 6 | 6 | | | | |
| bear / young | 4 / 5 | 5 / 4 | | | | | |
| capybara / young | 5 / 4 | 6 / 5 | | | | | |
| elephant / young | 3 / 3 | 5 / 5 | | | | | |
| giant otter / young | new | 5 / 4 | | | | | |
| smooth-coated otter / young | new | 5 / 4 | | | | | |
| toucan | new | 6 | | | | | |
| heron | new | 5 | | | | | |
| dolphin / young | new | 5 / 5 | | | | | |
| piranha | new | 6 | | | | | |
| arapaima | new | 6 | | | | | |
| tigerfish | new | 5 | | | | | |
| carp | new | 6 | | | | | |
| podocnemis | new | 5 | | | | | |
| softshell | new | 6 | | | | | |
| terrapin / young | new | 5 / 4 | | | | | |
| lizard (Congo) | new | 5 | | | | | |
| waterfall (new, bigger fall) | 5 | 3 | | | | | |
| cliff | 4 | | | | | | |
| wide river | (none) | 5 | 5 | | | | |

(R1 = before commit 56a05b1, R2 = commit 56a05b1.)

## Water (build 2, 2026-12-28)

- **Falls** (`render/falls.ts`, geometry in `workers/chunk.ts`, lip in `sim/lip.ts`): `lipOf` follows the real lip from bank to bank and splits it into jets with dry ribs, most held by a boulder (also boulders before the lip and in the pool; `flora.ts` plants them). `sheet` holds two grids: `fallSheet` = columns that fall freely, `hugSheet` = columns that run down the real rock (`World.solid`), drop from ledge to ledge and carry the foam of each hit; its first rows are the boiling water between foot and wall. Only the chunk that owns the fall makes the second grid; it borrows the rock of its neighbours and forgets it (`World.forgetRocks`). Drawn as layer 0 (rock, with a wet film) and 1, 2 (free), from `dropTex` (drops, threads, plumes) in two phases that take turns. 1500 loose pieces and 46 mist puffs per fall, all stateless on the GPU. The spray cloud is density in the haze pass (`cloudAt` in `post.ts`).
- **Chunk data:** `flow` has two words per vertex. Second word: closeness of a lip (the river surface stops there and the sheet takes over), pool foam, wide river (mud).
- **Surface** (`ground.ts`): ripples from `waveTex` (real sine waves, slope in rg), screen reflections with exact hits, else `forestRef` (canopy map, then sky). Colours per region: `WATER_ALB`, `WATER_ABS` in `engine.ts`. Under water the view is clearer than the real rivers on purpose.
- **`U.rings` / `U.nRings`** (`core.ts`): up to 24 rings from swimmers, each (x, z relative to the render origin, strength 0..1, age in s). Rings spread at 0.9 m/s and are gone after 4 s; one every 0.2 s draws a wake. Nothing fills them yet. On an origin move, correct x and z by `engine.shift`.
- **`U.falls`, `sprayAt(p)`** (`core.ts`): the two nearest falls and how wet a place is, for rock and plants.
- Findings: random step lengths in screen reflections show as grain. Reflections need the same haze as the scene, or their edge shows. Blended things over the sky need their coverage in alpha (clear alpha is 1). The canopy map wraps after 16 chunks, so `stream.ts` holds only -8..7. A judged picture can get worse while other views get better: look at the four fixed cameras.
- **Temporal filter:** water that covers more than 40 % writes a normal of zero; `post.ts` then trusts the past less (0.24 instead of 0.04-0.13), because falling water changes shape.
- **Haze:** half as thick under open sky (`mVol`), and its base jumps with the player after a teleport (it used to need seconds, so fixed pictures showed too much or too little).
- **River banks** (`flora.ts`): bare mud with stones, driftwood and stick heaps, young trees behind it. The straight far edge in the Asia picture is a real lip of a fall, not missing water.
- More findings: texture coordinates along the fall must follow the path length, also before the lip, or lines stretch there. Averaging two texture phases gives grey mush; take the larger one. Discard steep river surface by its true slope, not by a smoothed normal.
- **Judges** (three fresh per round): waterfall 5 -> 4/3/3 -> 3/3/3, with the new rock 4, then 4/4/4 -> 3/4/3; river 5 -> 5/4/5 -> 5/5/5, 6 after the merge, then 5/5/5 -> 5/5/5. Views from 10 to 30 m look much better than the four fixed cameras, which stand 3 to 15 m from a 48 m wide fall. Still named: water as thin see-through sheets with streaks, smooth dark rock, thin banks of repeated trees, foam that looks stamped on, the bare edge at the lip. The straight lines at the lip were fixed after the last round and not judged.
- Cost at 2560x1440, median GPU in ms on a shared machine, before build 2 -> build 2 -> with jets and rock water: pool of the big fall 1.8 -> 2.4 -> 2.7, below it 2.2-2.6 -> 2.4-2.6, lip 1.3-1.5 -> 2.0 -> 2.2, 26 m away 1.4-1.8 -> 2.6-2.8 -> 2.7, middle of the wide river 1.9 -> 2.4-2.9 -> 2.4-2.6. Loading: no difference in four pairs of runs. Worker time for a chunk with a fall, single runs: 0.3-0.8 s -> 0.5-1.3 s.

## Real rock (2026-12-28)

- `src/sim/rock.ts` builds rock where the 1 m ground is steep (`steepOf`: over 1.4 m per metre and 1.8 m high; two thirds of these places are neither falls nor crags). Rock only **takes away**: a wall is cut back up to 1.75 m, measured horizontally along the way down, in beds, blocks, joints and overhangs. So `World.groundHeight` stays as it was and falling water, animals and trees are never inside rock. One exception: a sill under the lip of a fall reaches up to 0.35 m below the water.
- The result is a field of signed distances on a world-aligned grid (3 per metre, one run per column). Each node also keeps what made its distance (face of which block, bedding plane, joint: `Beds.code`); the fine mesh is dual contouring on these planes, so edges and corners are sharp on a 33 cm grid, and some corners are worn at random. The half as fine mesh is plain surface nets. Mesh and touch use the same numbers: `World.solid` (distance), `floorAt` (floor below a height, NaN inside rock), `stand` (seen from above). The player, stones and camera use them; animals get a world whose `groundHeight` is `stand` (`sim.ts`). Without a loaded chunk they fall back to the plain ground.
- It is built inside the chunk job, so ground and rock arrive together. Under rock the drawn ground is pulled down (`Rock.low`).
- Beds, joints and blocks are cells with hashed borders. `render/rock.ts` repeats `h2`, `line`, `cell`, `root` exactly, so the fine cracks lie on the real joints. **Change them in both files.**
- Plants on rock come with the rock (`plants` go into the undergrowth slot, `trees` = vines, small trees, rubble into the tree slot); `flora.ts` leaves rock free (`ROCKY`). They root in crevices (low AO), in clusters; the 8th byte of `info` marks their feet, where the shader puts moss and humus. Within reach of the spray they stay small.
- Tops of rock near an edge lie in steps on the bedding (`Beds.tread`), at most 0.7 m below the land shape.
- Close up: `MAT.rock` in `workers/paint.ts` is tilted fracture faces, not grain (ground and boulders use it too); every block shows another part of it; within 9 m the eye's ray is followed 6 steps into its height. Slow colour masks are sampled on one skewed plane, not per projection axis, or colours change at facets.

Findings: a field that jumps at block borders gives melted shapes; give each block its real distance to the border (`Beds.face`). Take `dFdx(P)` into a variable before choosing a projection axis per pixel, else the gradients explode and the texture turns flat. three.js `dFdy` points up, so the face normal is `dFdx(P) x dFdy(P)`. Set `geometry.boundingSphere`, else three.js walks through every point. Below the lip of a fall `sample().water` is still the upper river: rock there was shaded as if under water (dark olive) and had no plants; `buildRock` takes the pool instead. Choose the projection axis from the smooth normal, or single triangles stand out. Keep no second reference to mesh arrays, or freeing them after the upload does nothing.

Cost (production build, 2560x1440, old and new in turn, other programs running): GPU p50 1.4 -> 1.7 to 1.9 ms at a wall filling the screen, 1.6 -> 2.1 at a crag, no change at the start; main thread p50 +0 to 0.5 ms; 5 frames over 25 ms in 100 s of running with both builds; loading +1 s; script memory +35 to 80 MB. Worker: 60 to 70 ms per chunk with rock on average (median about 50, 27 m fall about 300), 70 of 197 chunks have rock; every chunk pays about 9 ms to look for steep ground.

Round two (sharp edges, new texture, more plants), against the state before it, builds in turn, other programs running: GPU p50 +0.1 to 0.4 ms at walls (near 2.2 -> 2.2, side of the big fall 1.7 -> 2.1, 16 m fall 2.6 -> 2.9), start equal. Worker, best of 8 runs over 75 chunks with rock: mean 60 -> 55 ms, median 37, but 27 chunks are above 60 and the 27 m fall takes 234. Bare part of the walls (steep points outside every plant's reach): 55 to 58 %, chunk of the 27 m fall 77 % (behind the water nothing grows).

Scores (three fresh judges per round, the last round one): `cliff.jpg` 4, 4, 4; own views 5, 5.5, 5. Two of the four fixed cameras now stand on the edge or 1 m from the wall, because the map changed after they were frozen. Worst faults: soft clay look within 2 m, regular blocks in the middle distance, crack lines too even.

Round two: the coordinator's judges gave the state before it 3, 3, 3; then `cliff.jpg` 4, 4, 4 and again 4, 4, 4; own views 5.5, 5.5, 5, then 5.5, 6, 5. Faults left: smeared texture and hard facets on the edge from above, dark wall in the shade beside the fall, repeated courses, identical plant tufts. After the last judges the colour masks and the relief depth changed (against smear and facets); that was not judged.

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
- Waterfalls and water: see "Water" above.
- All passes of a frame go into one encoder and one submit (`src/render/batch.ts`).

## Findings that cost time (do not repeat)

- three.js makes one encoder and submit per pass. Chrome frees those objects in big lots; that stalled its GPU process for 20-30 ms. One submit per frame fixed it and also cut GPU time from 3.8 to 2.2 ms (p95). `tools/writes.mjs` proves that no buffer is written twice with different content in one frame.
- The first faded HTML layer makes Chrome compile a draw program (60 ms). `Ui.prime()` does this during loading.
- `groundHeight` outside the loaded chunks built a whole chunk on the main thread (~30 ms). `World.points` computes single points there.
- TSL: an expression that is not `.toVar()` is read where it is used, not where it is written. This made the haze step length zero: no mist or light beams until 2026-12-26.
- `pow` of a negative number is NaN. `outputStruct` must be the fragment node itself.
- The store of ground heights grew with every chunk ever visited; `Stream.drop` now clears it.

## Numbers (build 2, 2026-12-29, production build, Chrome, RTX 4080, 2560x1440, scale 0.85, sound on)

| Run | GPU p95 | Main thread p95 | Longest frame | Frames > 25 ms |
|---|---|---|---|---|
| Clear, 345 s | 2.75 ms | 3.9 ms | 16.7 ms | 0 |
| Storm, 345 s | 2.75 ms | 3.8 ms | 20.8 ms | 0 |
| Clear, 20 min trip, 7.4 km | 2.82 ms | 3.8 ms | 29.2 ms | 1, so the limit of 25 ms was missed once (at 375 s, while a plant slot was filled; own work of the game never above 12 ms in the whole run) |

- Loading: 25 s (limit 30). Script memory in the trip: 1,331 -> 1,350 MB (lowest value of each minute). The first build needed 393 MB and 9 s; the many new bodies cost the rest.
- Found on the way: a 112 ms frame (first animal loaded late built its shader again, because three.js turns small whole-number attributes into Uint32 on upload; bone numbers are Uint32 from the start now). An 84 ms gap came from the screen turning off; `perf.mjs` keeps it on now.
- Storm, trip, play test, `writes`, `walk.ts` and the land meetings ran on 014acd7; tests, build, the clear run and the last swims on the version after it, which changed only how hippo and crocodile go aside.
- `npm test`: 122 of 122. `play.mjs` 11 min: 31 of 31. `writes.mjs`: clean. `walk.ts`: 23 walks in 7 seeds, never trapped. The limit of one test (`vite.config.ts`) went from 120 to 300 s, because the ten-minute population test has more animals.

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
- Rock edges seen from above show facets and smear; see "Real rock".
- Sound was only measured, never heard by the builder. See "Calls" above for what was compared with recordings.

## Tools

`tools/perf.mjs` speed route, `trace.mjs` finds stutters, `play.mjs` play session, `sound.mjs` sound check, `calls.mjs` calls against recordings, `shot.mjs` pictures, `gpucount.mjs`/`writes.mjs` GPU objects and writes, `walk.ts`, `falls.ts`, `flat.ts` world checks.

Debug address: `?debug&seed=1&x=..&z=..&yaw=..&time=9&weather=storm&spawn=jaguar:12:1&hunt`; animal stage: `?stage=tiger&act=..&speed=..`. Debug addresses never touch the real save.
