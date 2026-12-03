// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. Screens: title, play (countdown, race,
// finish), paused, results.
//
// ?seed=N fixes the grid and the rivals. ?shot=cover|start|race|finish
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, CAR_KEY, CHAMP_KEY, GAME_TITLE, GARAGE, MEDAL_KEY, RACE_LAPS, STEP, TUNE_KEY, TUNES } from './config.js';
import { awardRace, createChampionship } from './championship.js';
import { awardMedals, createMedalCase, evaluateRaceMedals, medalName } from './medals.js';
import { createRandom } from './random.js';
import { TRACKS, createTrack } from './track.js';
import { createWorld, EVENT_COUNT_TICK, EVENT_FINISH, EVENT_GO, EVENT_SCRAPE, formatTime } from './world.js';
import { ACTION_CAR, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_TRACK, ACTION_TUNE, createInput } from './input.js';
import { tuneName } from './tunes.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
// Four circuits: T on the title or results screen rebuilds the world on
// the next one. The screenshots spread across all four — start on Rustfall
// Mesa, race on Lantern Pass, finish on Dune Ridge, cover on Coral Bay —
// so the sheet shows every track's shape and theme.
let trackIndex = shot === 'race' ? 2 : shot === 'finish' ? 1 : shot === 'start' ? 3 : 0;
// Three garage cars: C on the title or results screen rebuilds the world
// with the next one in the player's slot (world.js swaps the specs, so
// the grid always fields all eight cars). The start screenshot stages
// the Longtail — the countdown holds every car still, so the frame shows
// the chosen car on the grid with no physics change — and every other
// shot keeps the default Kestrel, exactly as before.
let garageIndex = shot === 'start' ? GARAGE.length - 1 : shot ? 0 : readCarChoice();
// Four tunes: V on the title or results screen rebuilds the world with
// the next refit on the player's car (tunes.js scales its spec alone;
// Balanced is stock). The start screenshot stages Top-End beside the
// Longtail — the countdown holds every car still, so the frame shows
// the chosen setup on the grid with no physics change — and every
// other shot keeps Balanced, exactly as before.
let tuneIndex = shot === 'start' ? 1 : shot ? 0 : readTuneChoice();
let track = createTrack(trackIndex);
let world = createWorld(createRandom(seed), track, GARAGE[garageIndex], tuneIndex);
let renderer = createRenderer(canvas, track);

function switchTrack() {
  trackIndex = (trackIndex + 1) % TRACKS.length;
  track = createTrack(trackIndex);
  world = createWorld(createRandom(seed), track, GARAGE[garageIndex], tuneIndex);
  renderer = createRenderer(canvas, track);
}

function switchCar() {
  garageIndex = (garageIndex + 1) % GARAGE.length;
  saveCarChoice(garageIndex);
  world = createWorld(createRandom(seed), track, GARAGE[garageIndex], tuneIndex);
}

function switchTune() {
  tuneIndex = (tuneIndex + 1) % TUNES.length;
  saveTuneChoice(tuneIndex);
  world = createWorld(createRandom(seed), track, GARAGE[garageIndex], tuneIndex);
}

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

// The garage choice outlives any one world (track switches rebuild it),
// so it lives here and is kept between visits like the best time. A
// stored index outside the garage falls back to the default car.
function readCarChoice() {
  try {
    const stored = Number.parseInt(window.localStorage.getItem(CAR_KEY) ?? '', 10);
    if (Number.isInteger(stored) && stored >= 0 && stored < GARAGE.length) return stored;
  } catch {
    // Fall through to the default car.
  }
  return 0;
}

function saveCarChoice(index) {
  try {
    window.localStorage.setItem(CAR_KEY, String(index));
  } catch {
    // Storage can be off: the choice then lasts this visit only.
  }
}

// The tune choice outlives any one world like the garage choice does,
// and is kept between visits the same way. A stored index outside the
// tune list falls back to Balanced.
function readTuneChoice() {
  try {
    const stored = Number.parseInt(window.localStorage.getItem(TUNE_KEY) ?? '', 10);
    if (Number.isInteger(stored) && stored >= 0 && stored < TUNES.length) return stored;
  } catch {
    // Fall through to Balanced.
  }
  return 0;
}

function saveTuneChoice(index) {
  try {
    window.localStorage.setItem(TUNE_KEY, String(index));
  } catch {
    // Storage can be off: the choice then lasts this visit only.
  }
}

// The championship season outlives any one world (track switches rebuild
// the world), so it lives here and is kept between visits like the best
// time. A malformed stored table falls back to a fresh season.
function readChampionship() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(CHAMP_KEY) ?? 'null');
    if (stored && Number.isInteger(stored.round) && stored.points && typeof stored.points === 'object') {
      return { round: stored.round, points: stored.points, lastAward: stored.lastAward ?? {} };
    }
  } catch {
    // Fall through to a fresh season.
  }
  return createChampionship();
}

function saveChampionship(championship) {
  try {
    window.localStorage.setItem(CHAMP_KEY, JSON.stringify(championship));
  } catch {
    // Storage can be off: the season then lasts this visit only.
  }
}

// The medal case outlives any one world like the season does, and is
// kept between visits the same way. A malformed stored case falls
// back to a fresh one.
function readMedals() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(MEDAL_KEY) ?? 'null');
    if (stored && stored.earned && typeof stored.earned === 'object') {
      return { earned: stored.earned, lastRace: stored.lastRace ?? [] };
    }
  } catch {
    // Fall through to a fresh case.
  }
  return createMedalCase();
}

function saveMedals(medalCase) {
  try {
    window.localStorage.setItem(MEDAL_KEY, JSON.stringify(medalCase));
  } catch {
    // Storage can be off: the case then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, track);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, scene.championship, garageIndex, scene.medals, tuneIndex);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const sound = createSound();
  let screen = SCREEN_TITLE;
  let best = readBest();
  const championship = readChampionship();
  const medalCase = readMedals();
  let accumulator = 0;
  let last = performance.now();
  let lastLapSeen = 1;

  // Screen readers (and anyone watching the page's text) hear the race.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    world.reset();
    accumulator = 0;
    lastLapSeen = 1;
    screen = SCREEN_PLAY;
    sound.unlock();
    announce(`On the grid at ${track.name}. Watch the lights.`);
  }

  function endRace() {
    screen = SCREEN_OVER;
    const t = world.state.player.finishTime;
    if (t > 0 && (best === 0 || t < best)) {
      best = t;
      saveBest(best);
    }
    // This finish scores championship points and advances the season.
    awardRace(championship, world.state.results);
    saveChampionship(championship);
    // And it is judged for medals from the race's recorded feats.
    const earned = evaluateRaceMedals(world.state.feats, world.state.results, world.state.player);
    awardMedals(medalCase, earned);
    saveMedals(medalCase);
    sound.finish();
    sound.engine(0, false);
    const medalNote = earned.length > 0 ? ` Medals earned: ${earned.map(medalName).join(', ')}.` : '';
    announce(`Finished ${world.state.player.place} of ${world.state.cars.length} in ${formatTime(t)}. Championship round ${championship.round} scored.${medalNote}`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_TRACK && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      switchTrack();
      announce(`${track.name}. Press Space to race, T for the next track, C to change car, V to change tune.`);
      return;
    }
    if (actions & ACTION_CAR && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      switchCar();
      announce(`Your car: ${world.state.player.spec.name}. Press Space to race, C for the next car.`);
      return;
    }
    if (actions & ACTION_TUNE && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      switchTune();
      announce(`Your tune: ${tuneName(tuneIndex)}. Press Space to race, V for the next tune.`);
      return;
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      sound.engine(0, false);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    const drive = input.drive(renderer.playerClientPos(world.state));
    const events = world.step(STEP, drive);
    if (events & EVENT_COUNT_TICK) sound.countTick();
    if (events & EVENT_GO) {
      sound.go();
      announce('Go!');
    }
    if (events & EVENT_SCRAPE) sound.scrape();
    const lap = world.state.player.lap;
    if (lap > lastLapSeen && lap <= RACE_LAPS) {
      lastLapSeen = lap;
      world.state.message = lap === RACE_LAPS ? 'FINAL LAP' : `LAP ${lap}`;
      world.state.messageTime = 2.2;
      sound.lap();
      announce(world.state.message + '.');
    }
    if (events & EVENT_FINISH) endRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
      const p = world.state.player;
      sound.engine(Math.min(1, Math.abs(p.speed) / p.spec.topSpeed), true);
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, championship, garageIndex, medalCase, tuneIndex);
  }

  // Leaving the tab pauses a running race rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      sound.engine(0, false);
      announce('Paused.');
    }
  });

  announce(`${GAME_TITLE} at ${track.name}. Press Space or click to race, T to switch track, C to change car, V to change tune.`);
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
