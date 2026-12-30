# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Living Jungle: a first-person, seeded, near-endless jungle in Chrome, on three.js WebGPU. Main target: one machine (Windows 11, RTX 4080, 2560x1440). Low power mode covers phones and weak laptops.

- `JUNGLE_PROMPT.md` is the spec: fixed decisions, species list, budgets. Read the relevant section before you change behaviour.
- `PROGRESS.md` holds the design, measured numbers, known weak points and "Findings that cost time". Read the findings before you touch rendering. Update it when a design decision or a measured number changes.
- `TODO.md` holds open work.

## Commands

```
npm start                 # build, serve on http://localhost:5180, open the browser
npm run dev               # Vite dev server, also port 5180 (strictPort: only one at a time)
npm run build             # tsc --noEmit, then vite build
npm run typecheck         # covers src and tests, not tools
npm test                  # all Vitest tests, about 70 s
npx vitest run tests/sim.test.ts -t "swings on a vine"   # one test
npx vitest run tests/anim.test.ts -t tiger               # movement check of one species
```

There is no linter.

**Browser tools** (`node tools/<name>.mjs`) drive installed Chrome in a visible window through Playwright. They need a server that is already running. For performance numbers use the production build (`npm run build`, then `npm run preview`). `play.mjs` and `trace.mjs` default to port 5190, the others to 5180, so pass the URL.

- `perf.mjs [weather] [seconds] [res] [url]`: fixed route through all three regions; GPU and main-thread percentiles.
- `play.mjs [url] [minutes]`: scripted session with real keys and mouse, PASS/FAIL per check.
- `shot.mjs '{"shots":[{"name":"a","q":"debug&time=9"}]}'`: screenshots to `shots/` (git-ignored). Quoting is for Git Bash; for long configs use `"$(cat shots/cfg.json)"`. Look at the pictures after a visual change.
- `judge.mjs [bodies|all]`, `scenes.mjs`: the fixed realism pictures (`shots/judge/`). Cameras, light and judge text are frozen in `tools/judge.json`.
- `seen.mjs <region 0-2> <minutes> [url] [run] [pics]`: how often a walker or runner really sees animals; `swim.mjs <region> <minutes> [url] [pics]` the same for a swimmer. With `pics` they save a picture per meeting: look at them, the number alone has lied before.
- `calls.mjs [name]` compares the animal calls with real recordings in `refs/calls`; the page `/?calls` plays every call on a click.
- `phone.mjs [url] [minutes] [touch] [slow=4] [usb] [iphone]`: the game as an Android phone sees it (Android name, basic WebGPU limits, memory count); `touch` plays every action with fingers (`fingers.mjs`); `iphone` tests the turned picture of an upright iPhone (the browser is still Chrome); `usb` runs on the phone that adb shows. For `usb` serve with `npm run preview -- --host 127.0.0.1`, or adb gets no answer.
- `trace.mjs` finds stutters, `writes.mjs` checks the one-submit rule (below), `sound.mjs` measures the mix.

**World tools** (`tools/*.ts`) run without a browser: `npx vite-node tools/walk.ts 1 0 600` (seed, angle, seconds). `vite-node` is not a project dependency; npx fetches it.

**Debug addresses** never touch the real save (unless `usesave` is added):
- `?debug&seed=1&x=..&z=..&yaw=..&time=9&weather=storm&spawn=jaguar:12:1&hunt` (spawn is `species:distance:count:young`). More: `res=2560x1440`, `scale`, `mute`, `menu`, `quality=low|full`.
- `?report` (works with the real save) shows browser, chip, state and the first errors on the screen, for a photo from a device we do not have. `bundles=0|1`, `batch=0`, `texel` switch what Safari is suspected of.
- `?stage=tiger&speed=1&act=headDown:1` shows one animal (`src/stage.ts`).
- `window.J` exposes the running game (`J.sim`, `J.e` engine, `J.place(x, z)`, `J.ready`, `J.errors`, `J.cpu`). The tools depend on it.

## Hard rules from the spec

- `three` is pinned to 0.188.0 and is the only runtime dependency. WebGPU only, no WebGL fallback. Online three.js docs can be ahead of this version: check names in `node_modules/three`.
- Every mesh, texture, animation and sound is made by code here. No asset files, no network requests at runtime.
- Animals never harm the player. Animals never appear or vanish in view.
- Budget at 2560x1440: GPU p95 at most 7 ms, main thread p95 at most 5 ms, no frame above 25 ms after loading. Never remove a species, region or interaction to reach it.

## Architecture

**`src/sim` is the whole world without graphics.** No three.js or DOM imports, seeded random only (`rng.ts`, never `Math.random`), fixed 60 Hz tick. The tests run it directly. `main.ts` runs `Sim.tick` at the fixed rate and interpolates between ticks for drawing, so anything new that moves needs its previous state too. The sim tells sound and effects what happened through `sim.events`, which `main.ts` empties each tick.

**The world is a pure function of (seed, x, z)** (`sim/world.ts`, `sim/flora.ts`), so any chunk can be computed alone, from any direction. `World.groundHeight` is the ground lattice; steep ground is cut into real rock (`sim/rock.ts`), so feet, stones and camera use `World.stand` (seen from above) or `floorAt` (below a height), and swimmers use `bed`. On the main thread `world.points = true` makes queries outside loaded chunks compute single points; building a whole chunk there costs about 30 ms.

**Chunk flow:** `render/stream.ts` asks the worker pool (`workers/pool.ts`, jobs dispatched in `workers/gen.worker.ts`) for 64 m chunks. It uploads them to ground and plant GPU slots, then hands solids and spots to the sim (`onAdd` → `sim.addChunk`). Anything stored per chunk must be released in `Stream.drop`. In tests, `sim.sync = true` replaces streaming.

**Workers also build** plants, textures, animal bodies and sounds during loading. Each worker has its own `World` from the seed.

**Animals pass through four layers:**
1. `sim/species.ts` (`SPECIES`): numbers for behaviour, and `home`, which picks the behaviour code in `sim/fauna.ts`, `sim/swim.ts` (swimmers, otters, hippo, turtles) or `sim/more.ts` (apes, sloth, heron, lizard). Far groups are records; near animals think as individuals.
2. `bodies/` (`DEFS`, one file per family, merged in `bodies/species.ts`): distance-field shapes and lofts → skinned mesh with strands, gait and coat pattern. Pattern numbers live in `render/creatures.ts`; a new one must be free (16-18 lizards, 19 otters, 20 hippo, 21 buffalo, 40-44 swimmers). The coats of all bodies share `roots` strands (`render/quality.ts`): watch for "no room for strands" in the console.
3. `anim/make.ts`: picks the animator from joint names in the skeleton (`wAR` → bird, `s1` → snake, `trunk1` → elephant, `shell` → turtle, `blow` → dolphin, `hookR` → sloth).
4. `render/animals.ts` poses and draws them; `audio/calls.ts` (`CALLS`, made by the voice model in `audio/voice.ts`) and `LOUD` in `audio/audio.ts` give the voice; `audio/synth.ts` makes all other sounds.

A new species needs an entry in each. `tests/anim.test.ts` covers every `DEFS` entry by itself. Small life is not a species: butterflies, dragonflies, ants, bats and gnats are functions of place and time in `sim/small.ts` (drawn by `render/small.ts`); shoals of small fish and piranhas are simulated in `sim/shoals.ts` (drawn by `render/fish.ts`).

**Animals come to the player** (`sim/fauna.ts`): `pass` (land) and `swimBy` (water) let a calm group go by when the player has seen none for some seconds; `bring` and `along` move groups that are only records, never inside the picture; `room` keeps at most about `CROWD` animals awake. Land hunters are never sent; crocodile and hippo pass at a distance and go aside for a swimmer.

**Rendering** (`render/engine.ts` draws the frame, `render/post.ts` the effects):
- World coordinates stay absolute in the sim. The GPU gets positions relative to a render origin (`e.ox`, `e.oz`) that moves in 256 m steps. On a move, `engine.shift` is non-zero and code that keeps origin-relative positions must correct them.
- Opaque things go in `scene`, water and blended effects in `wet`, shadow casters in `shScene[0..2]`.
- Per-frame movers register in `engine.pre`.
- All passes go into one encoder and one submit (`render/batch.ts`). So never write the same buffer twice with different content in one frame; check with `tools/writes.mjs`. Plants are render bundles, except in Safari's engine (`Q.bundles`).
- Pipelines are built during loading (`Engine.warm`). New materials must be visible to it, or the first sight stutters.
- Import TSL from `render/tsl.ts` (untyped on purpose). A TSL expression without `.toVar()` is evaluated where it is used, not where it is written.

**Quality** (`render/quality.ts`): `Q` holds every number that low power mode changes. `main.ts` sets it once, before `new Engine`; nothing may read it while a module loads. `src/sim` never sees it: same seed, same world. New costly effects need a low value there.

**Touch** (`ui/touch.ts`): `Fingers` (no DOM, tested) fills the same `Input` as the keys; `touchHint` translates the key names of hints. An upright iPhone gets the whole picture turned by CSS (`.turned`): use `turned()` and `toPicture` for places on the screen, `%` instead of `vw`/`vh`, `var(--sl)` and so on instead of `env(safe-area-…)`. Keep the texts in `sim.ts` as they are: tools compare them.

**Saving:** `sim/save.ts` `readSave` must accept any damaged text and keep the readable settings.

## Reading the code

Source lines are dense and long (up to about 1,460 characters). Pipe `grep` and `cat` through `cut -c1-300`, or the output floods.
