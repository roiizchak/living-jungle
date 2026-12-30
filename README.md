# Living Jungle

A first-person walk through a near-endless jungle, in the browser. You walk, run, climb, swim and swing on vines, and you watch animals live their own lives. There is no score and no quest, and no animal ever harms you.

**[Play it here](https://living-jungle.vercel.app)** (loading takes about half a minute)

![Morning light over a river in the Amazon, two capybaras on the bank](docs/amazon.jpg)

| Congo: elephants at the river | Southeast Asia: a tiger between the ferns |
| --- | --- |
| ![Elephants beside a wide river](docs/congo.jpg) | ![A tiger walks behind a fallen log](docs/asia.jpg) |

## What is in it

- Three regions that blend into each other: Amazon, Congo and Southeast Asia.
- 37 animal species, from dart frogs and piranhas to gorillas, tigers and elephants, and small life such as butterflies, ants and bats.
- Day and night, rain, mist and thunderstorms. Both change what the animals do.
- Everything is made by code: every plant, animal, texture, movement and sound. There are no model, picture or audio files in the game, and it loads nothing from the network after the start.
- The world comes from one number, the seed. The same seed always gives the same jungle.

## What you need

| Device | State |
| --- | --- |
| Computer with a graphics card, current Chrome | Main target (built on an RTX 4080 at 2560x1440) |
| Phone with Android 12 or newer, current Chrome | Works in low power mode (tested on a Galaxy S23+) |
| iPhone with iOS 26 or newer | Being tested, may not work yet |

The game needs WebGPU. There is no WebGL version.

## Controls

| Keyboard and mouse | Touch | What it does |
| --- | --- | --- |
| W A S D | left thumb | walk |
| Shift | push the left thumb far | run |
| Mouse | right thumb | look |
| Space | jump | jump, swim up |
| C | crouch | crouch, dive |
| E | the button with a word on it | use, pick, climb, drink |
| Hold and let go of the left mouse button | throw | throw what you hold |
| Esc | ≡ | menu: time of day, weather, picture, sound |

## Run it yourself

You need [Node.js](https://nodejs.org) and Chrome.

```
npm install
npm start          # build, serve on http://localhost:5180 and open the browser
npm run dev        # development server
npm test           # all tests, some minutes
```

If something goes wrong on a device, open the game with `?report` at the end of the address. A small box then shows the browser, the graphics chip and the first errors.

## How it is built

TypeScript, Vite and [three.js](https://threejs.org) with its WebGPU renderer. three.js is the only runtime dependency.

- `src/sim`: the whole world without graphics: ground, rivers, plants, weather, animals. Fixed 60 steps per second.
- `src/bodies`, `src/anim`: shapes and movement of the animals.
- `src/render`: ground, plants, water, light and air.
- `src/audio`: calls and all other sounds.
- `src/workers`: builds the world piece by piece in the background.
- `tools`: scripts that play the game, take pictures and measure speed.

[JUNGLE_PROMPT.md](JUNGLE_PROMPT.md) is the specification. [PROGRESS.md](PROGRESS.md) has the design, the measurements and what was learned.
