// The screenshot scenes behind ?shot=cover|start|race|finish. Each one plays
// the real rules forward from a fresh world, the player's car driven by the
// same controller the rivals use, so the frame is what a real race looks
// like and the same seed always gives the same frame. The cover scene ends
// mid-drift at the hairpin: handbrake on, smoke up, skid marks down.
import { STEP } from './config.js';
import { createAutopilot, driveInput } from './ai.js';
import { PHASE_FINISHED } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const MAX_STEPS = 60 * 300;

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
    const input = driveInput(player, pilot, track, player.progress, world.state.time);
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
    // Lap two with the field around the player, ending tucked into a
    // rival's slipstream on a straight so the draft (wake cone, wind
    // streaks, SLIPSTREAM! readout) is in the frame. If no draft forms
    // in time, fall back to ending just past a boost pad so the burst
    // (flame, sparks, BOOST! readout) is in the frame instead.
    const target = track.length * 1.7;
    runAutopilot(world, track, MAX_STEPS, (s) => s.player.progress >= target || s.phase === PHASE_FINISHED);
    const drafted = runAutopilot(world, track, Math.floor(6 / STEP), (s) => s.player.slipping || s.phase === PHASE_FINISHED);
    if (!drafted) {
      runAutopilot(world, track, Math.floor(4 / STEP), (s) => s.player.boosting || s.phase === PHASE_FINISHED);
    }
    // A beat more so the draft (or burst) has built speed before the frame.
    runAutopilot(world, track, Math.floor(0.4 / STEP), (s) => s.phase === PHASE_FINISHED);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  if (name === 'finish') {
    runAutopilot(world, track, MAX_STEPS, (s) => s.phase === PHASE_FINISHED);
    return { screen: SCREEN_OVER, best: player.finishTime };
  }

  // cover (default): first-lap run to the Lighthouse Hairpin, then a drift.
  const target = track.length * 0.455;
  runAutopilot(world, track, MAX_STEPS, (s) => s.player.progress >= target || s.phase === PHASE_FINISHED);
  runDrift(world, track, 40);
  return { screen: SCREEN_PLAY, best: 0 };
}
