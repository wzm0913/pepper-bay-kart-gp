# pepper-bay-kart-gp

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/wzm0913/pepper-bay-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/wzm0913/pepper-bay-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Pepper Bay Kart GP** is a six-kart, three-lap harbour racer in plain static
files — no libraries, no build step, no network requests. Drift the quay
bends to charge a boost, grab item boxes for a Chili Rocket, Bubble Shield,
Pepper Pot bomb or Coconut Oil slick, collect golden peppercorns for a
whisper of extra top speed, and beat five named rivals with rubber-band AI
to the chequered line. Three difficulties, synthesized WebAudio engine and
effects, a live minimap and standings, touch controls on coarse pointers,
and screenshot poses (`?shot=grid|action|items|finish`) staged from the
game's own code.

Controls: **WASD / arrows** drive, **Shift** drifts (release for boost),
**Space / E** uses your item, **P** pauses, **M** mutes, **R** restarts.

## Run it

```sh
# any static server works; ES modules need http(s), not file://
python3 -m http.server 8080 --directory game
# then open http://localhost:8080

# hand-in build (Node 22): copies game/ + screenshots/ and writes dossier.json
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Layout: `game/` is the playable game (`index.html`, `style.css`, and one
self-contained `main.js` module — track spline, karts, AI, items,
rendering and synthesized audio),
`screenshots/` holds real renders of it, `main.ts` is the entry point, and
`vendor/makefun-game.ts` is the make.fun kit library, copied unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
