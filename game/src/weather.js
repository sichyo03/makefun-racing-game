// Wet weather: one circuit (Lantern Pass, the night mountain lap) is
// raced in the rain. Wet asphalt gives every car less grip — car.js
// scales its lateral grip by wetGripScale, so slides run longer and
// braking early matters more — and rival drivers ease their corner
// targets on the wet lap (ai.js), braking earlier instead of sliding
// wide. The same scale applies to the whole field, so the race stays
// close while the wet lap plays differently from the three dry ones.
// render.js draws the rain itself (streaks from rainStreaksAt, spray
// behind moving cars) and the WET readout, so the weather reads in a
// still frame, not just in the physics. No randomness of its own:
// streaks are a pure function of race time, so a seed still fixes
// every race and every screenshot exactly.
import { FIELD, WEATHER } from './config.js';

/** True when this circuit is the wet one (track.js marks the layout). */
export function isWetTrack(track) {
  return Boolean(track && track.wet);
}

/** The grip a wet road keeps: WEATHER.wetGripScale wet, 1 dry. */
export function wetGripScale(track) {
  return isWetTrack(track) ? WEATHER.wetGripScale : 1;
}

/** The corner-target ease rivals use on the wet lap: 1 dry, less wet. */
export function wetCornerScale(track) {
  return isWetTrack(track) ? 1 - WEATHER.aiBrakeScale : 1;
}

/**
 * Rain streaks for one frame, in screen space: each streak falls
 * diagonally at WEATHER.rainFallSpeed, wrapping around the frame, at
 * a fixed length and slant so the rain reads as weather in a still
 * frame. Positions come from a small integer hash of the streak's
 * index — no generator state — so the same race time always gives
 * the same streaks and screenshots stay byte-identical run to run.
 */
export function rainStreaksAt(time) {
  const streaks = [];
  const fall = time * WEATHER.rainFallSpeed;
  for (let i = 0; i < WEATHER.rainCount; i += 1) {
    // Two hashed lanes per streak: where it starts across the frame,
    // and how far down its fall it is at time zero.
    const laneX = ((i * 2654435761) % 10000) / 10000;
    const laneY = ((i * 2246822519 + 3266489917) % 10000) / 10000;
    const y = ((laneY * FIELD.height + fall) % (FIELD.height + 40)) - 20;
    const x = laneX * (FIELD.width + 120) - 60 - y * WEATHER.rainSlant;
    streaks.push({ x, y, length: WEATHER.rainLength });
  }
  return streaks;
}
