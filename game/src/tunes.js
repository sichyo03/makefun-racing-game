// Tunes: the refit maths for the player's car. config.js holds the
// four setups (TUNES); this module turns a chosen tune into an
// adjusted spec — top speed, acceleration and grip scaled by the
// tune's trade-off — so world.js only asks for the spec to grid.
// Balanced (index 0) returns the spec untouched, so the stock car
// races exactly as it always did; rivals are never tuned.
import { TUNES } from './config.js';

/** A tune index clamped to the list: anything outside it is Balanced. */
export function clampTuneIndex(index) {
  return Number.isInteger(index) && index >= 0 && index < TUNES.length ? index : 0;
}

/** The tune at `index` (Balanced for anything outside the list). */
export function tuneByIndex(index) {
  return TUNES[clampTuneIndex(index)];
}

/** The tune's name, for the HUD readout and announcements. */
export function tuneName(index) {
  return tuneByIndex(index).name;
}

/**
 * The spec with tune `index` applied: a copy with top speed,
 * acceleration and grip scaled, name and silhouette kept. Balanced
 * returns the spec itself — no copy, no change — so a seeded race
 * with the stock setup is byte-for-byte the race it always was.
 */
export function applyTune(spec, index) {
  const tune = tuneByIndex(index);
  if (tune.topScale === 1 && tune.accelScale === 1 && tune.gripScale === 1) return spec;
  return {
    ...spec,
    topSpeed: spec.topSpeed * tune.topScale,
    accel: spec.accel * tune.accelScale,
    grip: spec.grip * tune.gripScale,
  };
}
