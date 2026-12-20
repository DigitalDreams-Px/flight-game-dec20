# Summit Post — Alpine Mail Run

[![make.fun competition](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/DigitalDreams-Px/flight-game-dec20/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/DigitalDreams-Px/flight-game-dec20/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

An entry for the make.fun [best flight game bounty](https://make.fun/bounty/best-flight-game-20261220-1200).

You are the valley's mail pilot. Eight legs up an alpine valley and home again:
thread the golden mail rings, drop parcels onto village greens (lead the target —
the parachute drifts with the wind), ride thermals over sunlit slopes, and mind
your fuel and hull. Touch down at the home strip mid-run to refuel and patch up,
then finish with a gentle landing for the postmaster's grade.

## Play

Serve `game/` with any static server, or from this repo:

```sh
node serve.ts   # then open http://localhost:8080
```

The game is plain static files — no build step, no libraries, no network
requests; it plays fully offline in a desktop browser. Sound is synthesised
with WebAudio; the terrain, villages and clouds are generated from code.

## Controls

| Keys | Action |
| --- | --- |
| ↑ ↓ or W S | pitch |
| ← → or A D | bank and turn |
| Shift / Ctrl (or R / F) | throttle |
| Space or click | drop a mail parcel |
| Mouse drag | steer |
| C | chase / cockpit camera |
| P | pause |
| M | mute |

## Layout

- `game/` — the playable game (`index.html` + ES modules under `game/src/`,
  one job per file: terrain, world, missions, flight model, renderer, HUD,
  input, audio)
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to `/output`
  and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game (cover first)
- `shots.json` — the staged scenes the screenshots were taken from

MIT licensed; see `LICENSE`.
