# makefun-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/sichyo03/makefun-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/sichyo03/makefun-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Sunset Apex GP** — an original top-down circuit racer on three circuits
that play differently: Coral Bay Circuit (shore straight, Shore Sweeper,
Lighthouse Hairpin, Coral Esses, Palm Descent), Dune Ridge Circuit
(Ridge Kink, Switchback Chicane, Carousel, Dune Descent) and Lantern Pass
Circuit (Lantern Kink, Switchback, Summit Hairpin, Night Descent) — press
T on the title screen to switch. Three laps against seven rivals, each with its own
silhouette and handling trade-off. Press C on the title screen to pick your
car from the three-car garage — the balanced Kestrel GT, the grippy Dune Bug
or the flat-out Longtail — each drawn with its speed, acceleration and grip
bars; the rival who had it takes the Kestrel, so the grid always fields all
eight cars. Brake early for the hairpin — 100/50
brake boards stand before every corner slow enough to need it — hold the
handbrake to drift, stay off the grass and off the barrier. Three glowing
boost pads sit on each circuit's straights — drive over one for a burst of
speed, and tuck in behind a rival to slipstream past them. Cars jostle for
real — a nudge trades speed and throws sparks, so passes are earned, not
ghosted through. From lap two you also race your own best lap: a pale
ghost car replays it beside you with a live delta on the HUD, green
while you are ahead of best-lap pace. Every finish scores points in a
three-round championship across the circuits — the finish screen shows
the round, the points each driver earned and the season standings.
Countdown start
lights, lap counter, position, race clock,
speedometer and minimap.
Keyboard (arrows / WASD + Space) or mouse (steer + hold). Plain canvas, no
libraries, no network — the whole game is the static files under `game/`.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand in / rebuild the dossier the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=p3gwn12d&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
