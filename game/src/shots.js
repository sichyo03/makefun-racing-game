// The screenshot scenes behind ?shot=cover|start|race|finish. Each one plays
// the real rules forward from a fresh world, the player's car driven by the
// same controller the rivals use, so the frame is what a real race looks
// like and the same seed always gives the same frame. The cover scene ends
// mid-drift at the hairpin: handbrake on, smoke up, skid marks down. The
// race scene ends in a slipstream with the pack in frame (rivalsInFrame)
// past the first sector gate, so the sheet shows the field staying close
// and the sector splits live, not one car alone. The
// finish scene plays three full races into the championship and the
// medal case, so its frame carries round, points, standings and medals.
import { CAMERA_WIDTH, FIELD, STEP } from './config.js';
import { awardRace, createChampionship } from './championship.js';
import { awardMedals, createMedalCase, evaluateRaceMedals } from './medals.js';
import { createAutopilot, driveInput } from './ai.js';
import { PHASE_FINISHED } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const MAX_STEPS = 60 * 300;

// The camera box in world units, shrunk a little for the follow lag: a
// rival inside this box around the player's car is in the frame.
const FRAME_HALF_W = CAMERA_WIDTH / 2 - 30;
const FRAME_HALF_H = (CAMERA_WIDTH * FIELD.height) / FIELD.width / 2 - 16;

/** How many rival cars sit inside the camera box around the player. */
function rivalsInFrame(state) {
  const player = state.player;
  let count = 0;
  for (const car of state.cars) {
    if (car === player) continue;
    if (Math.abs(car.x - player.x) < FRAME_HALF_W && Math.abs(car.y - player.y) < FRAME_HALF_H) count += 1;
  }
  return count;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Drive the player's car with the autopilot for `steps` fixed steps. */
function runAutopilot(world, track, steps, stopWhen) {
  const pilot = createAutopilot();
  for (let i = 0; i < steps; i += 1) {
    const player = world.state.player;
    const input = driveInput(player, pilot, track, player.progress, world.state.time, world.state.cars);
    world.step(STEP, input);
    if (stopWhen && stopWhen(world.state)) return true;
  }
  return false;
}

/** A deliberate drift: full lock toward the corner, handbrake held, throttle on. */
function runDrift(world, track, steps) {
  for (let i = 0; i < steps; i += 1) {
    const player = world.state.player;
    const ahead = track.atArc(player.arc + 170);
    const desired = Math.atan2(ahead.y - player.y, ahead.x - player.x);
    const err = wrapAngle(desired - player.heading);
    world.step(STEP, {
      // Full lock into the corner: the heading yaws faster than the velocity
      // can follow, which is exactly what throws the tail out into a slide.
      steer: err >= 0 ? 1 : -1,
      throttle: 0.8,
      brake: 0,
      handbrake: true,
    });
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best race time to show.
 */
export function stageShot(name, world, track) {
  world.reset();
  const player = world.state.player;

  if (name === 'start') {
    // The grid under the lights, one beat into the countdown.
    runAutopilot(world, track, Math.floor(1.15 / STEP), null);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  if (name === 'race') {
    // Lap two or later, tucked into a rival's slipstream WITH the pack
    // in frame, so the shot shows the field staying close for a whole
    // race — wake cone, wind streaks and the SLIPSTREAM! readout among
    // three or more rivals, not one car alone on an empty straight.
    // Scan forward for the first such draft moment; if none forms by
    // late lap three, fall back to any draft, then to ending just past
    // a boost pad so the burst (flame, sparks, BOOST! readout) is in
    // the frame instead.
    const scanCap = track.length * 2.6;
    const packed = runAutopilot(world, track, MAX_STEPS, (s) => s.phase === PHASE_FINISHED
      || s.player.progress >= scanCap
      || (s.player.lap >= 2 && s.player.slipping && rivalsInFrame(s) >= 3
        && s.sectorView && s.sectorView.times[0] !== null));
    const inPack = packed && world.state.phase !== PHASE_FINISHED
      && world.state.player.progress < scanCap;
    if (!inPack) {
      const drafted = runAutopilot(world, track, Math.floor(6 / STEP), (s) => s.player.slipping || s.phase === PHASE_FINISHED);
      if (!drafted) {
        runAutopilot(world, track, Math.floor(4 / STEP), (s) => s.player.boosting || s.phase === PHASE_FINISHED);
      }
    }
    // A beat more so the draft (or burst) has built speed before the
    // frame — shorter in the pack, where a longer beat breaks the
    // draft and scatters the field out of the camera box.
    runAutopilot(world, track, Math.floor((inPack ? 0.2 : 0.4) / STEP), (s) => s.phase === PHASE_FINISHED);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  if (name === 'finish') {
    // Three full races under the real rules, each scored into the
    // championship and judged for medals, so the finish frame shows a
    // completed season — round 3 of 3, points earned beside every
    // time, the final standings and the medals this race earned below
    // — not a one-off result. The reset between races re-rolls the
    // rivals from the same seed stream, so each round differs from
    // the last exactly as real repeat races would.
    const championship = createChampionship();
    const medalCase = createMedalCase();
    runAutopilot(world, track, MAX_STEPS, (s) => s.phase === PHASE_FINISHED);
    awardRace(championship, world.state.results);
    awardMedals(medalCase, evaluateRaceMedals(world.state.feats, world.state.results, world.state.player));
    world.reset();
    runAutopilot(world, track, MAX_STEPS, (s) => s.phase === PHASE_FINISHED);
    awardRace(championship, world.state.results);
    awardMedals(medalCase, evaluateRaceMedals(world.state.feats, world.state.results, world.state.player));
    world.reset();
    runAutopilot(world, track, MAX_STEPS, (s) => s.phase === PHASE_FINISHED);
    awardRace(championship, world.state.results);
    awardMedals(medalCase, evaluateRaceMedals(world.state.feats, world.state.results, world.state.player));
    return { screen: SCREEN_OVER, best: world.state.player.finishTime, championship, medals: medalCase };
  }

  // cover (default): first-lap run to the Lighthouse Hairpin, then a drift.
  const target = track.length * 0.455;
  runAutopilot(world, track, MAX_STEPS, (s) => s.player.progress >= target || s.phase === PHASE_FINISHED);
  runDrift(world, track, 40);
  return { screen: SCREEN_PLAY, best: 0 };
}
