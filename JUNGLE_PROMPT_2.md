# Build prompt 2: more real, more alive

Paste everything below the line into a new Claude Code session opened in `C:\Claude\Interactive jungle`.

---

Make the Living Jungle look, sound and feel much more real, and fill it with more life, above all in the water. The game exists and runs. You improve it; you do not start over.

Today the animals look like toys up close, the waterfall looks like a thin striped curtain, big cliffs look like boxes, the water is almost empty, and the calls sound artificial. When you are done, I want to stand one metre from an animal and believe it.

Do it in one long run. Do not stop to ask me for approval between parts. Stop only if you are truly blocked, or if finishing would mean dropping something I asked for.

## What stays fixed

Read `JUNGLE_PROMPT.md` (the spec), `PROGRESS.md` (design, numbers, findings) and `TODO.md` first. The spec still rules. This file changes only: the list of animals, how many you meet, the river map, and the quality bar.

- **100% code.** Every mesh, texture, animation and sound is made by code in this project. No model, image or sound files, no AI-generated assets, no new runtime dependency, no network requests at runtime. I looked at buying models and using recordings, and I decided against both.
- **Real photos and recordings are allowed as examples while you build.** Look at them, measure them, compare with them. Keep them in one git-ignored folder. Nothing in `src` or `dist` may contain them or load them. Use free sources that need no account.
- **Animals never harm me.** This includes the hippo, the buffalo and the piranhas. Large ones may bluff-charge and stop short.
- Animals never appear or vanish in view.
- **120 fps stays:** at 2560x1440, GPU p95 at most 7.0 ms, main thread p95 at most 5.0 ms, no frame above 25 ms after loading, loading under 30 s, no steady memory growth. Today it uses 2.49 ms GPU, 2.0 ms main thread and 9 s of loading, so there is room. Use it for looks.

## The quality bar

The old realism scores (3 to 6 of 10) came from a loose question. Make a fixed test before you change any body, then use the same test to the end.

- **Pictures:** for each body, a fixed set from the game's own renderer: whole body from the side, front and three-quarter, the face from 1 to 2 m, and one while moving. Same camera, light and time of day for every round. View small animals (frogs) from the distance at which they fill the picture like the others.
- **Judges:** three fresh subagents per round that did not build anything and do not know which round it is. Each sees the game pictures beside real photos of the same species. Each gives a score and names the worst faults. The median counts. To save work, one judge may score several species in one go, and only bodies that changed need a new score.
- **Scale, given to every judge:** 5 = the right species, but clearly a game animal. 8 = at first look it could be a frame from a nature film; you must search for the faults. 10 = you cannot tell it from the photo.
- **Baseline:** score all of today's bodies with this test first and write the results in `PROGRESS.md`. After that, do not change the cameras, the light or the text for the judges.
- **Target: 8 of 10 for every animal**, old and new, and for the waterfall, the cliffs and the wide rivers, which get the same test with their own fixed pictures.
- **Stop rule:** at most 6 rounds per animal or scene. If it is still below 8, keep the best version, write down its real score and its worst faults, and go on. Never raise a score by changing the test.
- Fish shoals, ants, dragonflies, bats and other swarms are judged as a scene at normal viewing distance, not as single bodies.

The movement tests in `tests/anim.test.ts` must pass for every body: a beautiful animal that slides or pops is not done.

## Part 1: animal looks

**First prove the method on four bodies: a frog, the king cobra, the red river hog and one big cat.** Find out what makes them look like toys, and change the method, not only the numbers. When these four are as good as you can get them, use the method for all others. New animals come later, so that nothing is built twice.

- Rebuild the shape where it is weak: frogs, cobra, red river hog, the birds (also in flight), and the faces of the monkeys and the sun bear. Known faults: the hog has no neck and a drum for a body, the macaque face is a mask, the raised cobra is a vase with stripes. Good shapes, such as the gorilla's body, stay.
- Every animal gets better skin, fur, scales or feathers, and better eyes: wet, set in real lids, with the right pupil. Look at nostrils, lips, ears, claws and wet noses. At 1 m there must be fine detail, not blur.
- Fur has direction, length and clumps that differ by body part. Frogs and other wet skin let light in and shine. Scales overlap and follow the body. Feathers lie in rows and have edges.
- Muscles, belly and skin move when the animal moves. It breathes, blinks and looks around.
- Young animals and all detail distances must hold up too. No visible switch between them.

## Part 2: water, waterfall and cliffs

**Wide rivers.** Add rivers 20 to 40 m wide, like a small Amazon, deep enough for dolphins and hippos, with at least one in each region that I can reach from the start without a long search. Today most rivers are only a few metres wide; the lakes are up to about 120 m wide and 6 m deep. What must stay true:

- Any chunk can still be computed alone, from any direction. Water flows downhill and joins correctly.
- All three regions stay reachable within about 10 minutes of running, and no wide river locks me or the animals in. Swimming across counts.
- The start is still a beautiful, dry spot with water in view.
- **My old save still works:** same seed, settings and animal trust. If my old place is now under water or inside rock, put me on the nearest safe dry spot. Add a test for this.
- The measuring route in `tools/perf.mjs` crosses the new map. Check that it still visits all three regions, and measure the budget again.

**Waterfall.** The big falls must be strong and white: thick water that breaks into clumps, strings and drops while it falls, hits rocks and ledges, throws up a large cloud of spray, and makes the pool boil with foam that drifts away and fades. Wet rock and moving plants beside it. It must look right from the pool, from the side, from the top edge and from behind or below. Small falls stay thin. About half of today's falls have exactly the same height (21 m); give them natural variety.

**Cliffs.** Rock comes from a 1 m height grid, so big faces show straight edges and flat boxes, also at the top edge of the falls. Give them real rock form up close: cracks, ledges, overhangs, broken blocks, moss and water stains, plants that grow in the cracks. What I see must match what I touch and stand on.

**Water surface.** It looks slightly grainy in low light and when zoomed. Fix this. The view under water must be clear enough to watch the animals there.

## Part 3: life in the water

Each region gets its own animals. Share body systems between relatives (otters, turtles, big fish), but each species must be recognisable.

| Region | New water animals |
|---|---|
| Amazon | pink river dolphin, giant otter, red-bellied piranha, arapaima, yellow-spotted river turtle |
| Congo | hippo, goliath tigerfish, African softshell turtle |
| Southeast Asia | smooth-coated otter, giant carp, river terrapin |

- They are real animals in `src/sim`: they have needs, they notice me, they flee, they hunt and are hunted. Keep the small fish, and make them real too: today they are only decoration placed with `Math.random` in `src/main.ts`, but the sim allows only seeded random.
- Fish swim in shoals that split and join again. Piranhas gather at a dead animal in the water.
- Turtles sit in the sun on logs and rocks, and slide into the water when I come near.
- Otters live in loud families: they swim, play, roll, groom on the bank and eat fish.
- Dolphins live in the wide rivers and lakes of the Amazon. They come up to breathe with a sound and a small cloud, and are curious about a calm swimmer.
- Hippos rest in the water with only eyes, ears and nostrils above it, yawn, snort, and walk out at dusk to graze.
- Otters, dolphins and herons catch fish, and I can see it happen. The crocodile hunts at the wide rivers.
- Swimming animals move the water: waves, rings, splashes, wet fur that dries.

## Part 4: life on land and in the trees

| Region | New animals |
|---|---|
| Amazon | sloth, toucan |
| Congo | okapi, chimpanzee |
| Southeast Asia | orangutan, water buffalo |
| All regions | small life: lizards, bats at dusk, dragonflies, ant trails, herons at the water |

- Each new kind has its own behaviour, not that of another animal with a new skin. The sloth is slow and hangs. The chimpanzees are a noisy group that uses ground and trees. The orangutan is mostly alone and climbs with all four hands. The buffalo lie in mud. The okapi is very shy.
- New animals join what exists: hunger, sleep, weather, groups, young, fear, hunting, trust, feeding from my hand, and reactions to stones.

**How full the world must feel:** lively, like the best day in a real jungle, not a safari park. When I walk in daytime, I see a bigger animal (monkey size or larger, or a large bird) about every 30 seconds, and small life almost always. Big cats stay as rare as they are today, so they stay special. Measure this with a repeatable walk of at least 10 minutes in each region, where "seen" means really visible and not hidden behind plants. Write down the value before and after. Today at most about 74 animals are awake near me; change that limit if you need to.

## Part 5: calls

Cats, monkeys and parrots sound the least real. Rebuild those first, then check all other old calls, then make the calls of the new animals.

- You cannot hear, so measure. For each call, take a real recording of the same species and the same kind of call. Compare length, rhythm, pitch curve, resonances, roughness and noise between the two, and look at both spectrograms side by side. Set the tolerance before you start tuning and write it down.
- A real call is never the same twice. Vary it by animal, age and mood. Let distance, trees and water change the sound.
- The strong waterfall and the wide rivers need new sound too. Nothing may clip.
- Make a simple page or debug address where I can click each call and hear it, so that I can test them with my ears afterwards.

## Part 6: the five worst things

Now look at plants, ground and light with fresh eyes: each region at dawn, noon, evening, night and in rain, next to real photos. Write down what looks fake, and fix the worst five. One is known: the fallen leaves are far too big, as wide as a cobra's body or wider.

## How to work

- Keep the order of the parts. Finish and check one before you start the next.
- Work on branch `more-real`. Make a local commit when each part passes, and more often if it helps. Do not push.
- Keep `PROGRESS.md` current: part, decisions, scores per animal, measured numbers, known faults. A context reset must cost nothing. Update `CLAUDE.md`, the species list and the river text in `JUNGLE_PROMPT.md` where they are no longer true.
- Watch the budgets from the first part on, not only at the end. More species also means more loading time and memory.
- If you go over budget, first use the order of savings in the spec. Never remove an animal, a region or an interaction to reach a number.
- The old numbers include one storm frame of 38 ms with unknown cause (see `TODO.md`). Find it if it comes back.

## Final checks

- `npm test` and `npm run build` pass. New behaviour has tests: dry spot for old saves, new hunts, water animals stay in water deep enough for them, nothing appears in view, nothing harms the player.
- `tools/perf.mjs` on the production build, clear and storm, plus a 20-minute trip for memory.
- `tools/play.mjs` for 10 minutes: no console errors, no WebGPU errors, no network requests. Add a swim with the new animals and a visit to a wide river and a big waterfall.
- `tools/walk.ts` over the new map, and `tools/writes.mjs` for the one-submit rule.
- Look at the pictures yourself. Do not trust a score that your own eyes do not support.

## When you finish

Tell me, short and in simple words:

1. The command to start the game, and the address of the call test page.
2. A table: every animal with its score before and after. Mark each one below 8.
3. Scores of the waterfall, cliffs and wide rivers, the speed numbers, and how often I meet animals, before and after.
4. Which checks passed and which failed.
5. The three weakest things that are left, and which calls I should listen to first.

Do not claim anything you did not run.
