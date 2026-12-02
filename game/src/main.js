// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. Screens: title, play (countdown, race,
// finish), paused, results.
//
// ?seed=N fixes the grid and the rivals. ?shot=cover|start|race|finish
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, GAME_TITLE, RACE_LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { TRACKS, createTrack } from './track.js';
import { createWorld, EVENT_COUNT_TICK, EVENT_FINISH, EVENT_GO, EVENT_SCRAPE, formatTime } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_TRACK, createInput } from './input.js';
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
// Two circuits: T on the title or results screen rebuilds the world on the
// other one. The race screenshot stages Dune Ridge so the sheet shows both.
let trackIndex = shot === 'race' ? 1 : 0;
let track = createTrack(trackIndex);
let world = createWorld(createRandom(seed), track);
let renderer = createRenderer(canvas, track);

function switchTrack() {
  trackIndex = (trackIndex + 1) % TRACKS.length;
  track = createTrack(trackIndex);
  world = createWorld(createRandom(seed), track);
  renderer = createRenderer(canvas, track);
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

function runShot(name) {
  const scene = stageShot(name, world, track);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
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
    sound.finish();
    sound.engine(0, false);
    announce(`Finished ${world.state.player.place} of ${world.state.cars.length} in ${formatTime(t)}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_TRACK && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      switchTrack();
      announce(`${track.name}. Press Space to race, T for the other track.`);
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
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      sound.engine(0, false);
      announce('Paused.');
    }
  });

  announce(`${GAME_TITLE} at ${track.name}. Press Space or click to race, T to switch track.`);
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
