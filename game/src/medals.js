// Medals: nine per-race feats the player can earn, kept in a case
// across races and visits. Each medal rewards a behaviour the racing
// already asks for — braking cleanly, taking the pads, holding a
// draft, drifting, chasing the ghost's lap — so the finish screen
// shows goals beyond the single result, beside the championship
// points. Pure bookkeeping on the race's recorded feats (world.js
// counts them without touching physics or randomness): no drawing,
// no physics, so a seed still fixes every race and every medal.
import { MEDALS } from './config.js';

/** The nine medals, in case order: id for storage, name for screens. */
export const MEDAL_DEFS = [
  { id: 'podium', name: 'Podium Finish' },
  { id: 'winner', name: 'Race Winner' },
  { id: 'clean', name: 'Clean Hands' },
  { id: 'pads', name: 'Pad Runner' },
  { id: 'wake', name: 'Wake Rider' },
  { id: 'drift', name: 'Tail Out' },
  { id: 'fastlap', name: 'Fastest Lap' },
  { id: 'comeback', name: 'Comeback' },
  { id: 'photo', name: 'Photo Finish' },
];

/** A fresh medal case: nothing earned, no race scored yet. */
export function createMedalCase() {
  return { earned: {}, lastRace: [] };
}

/** The display name of a medal id ('wake' → 'Wake Rider'). */
export function medalName(id) {
  const def = MEDAL_DEFS.find((m) => m.id === id);
  return def ? def.name : id;
}

/** How many of the nine medals the case holds. */
export function medalsCollected(medalCase) {
  return MEDAL_DEFS.filter((m) => medalCase.earned[m.id]).length;
}

/**
 * The medals one finished race earns, from its recorded feats:
 * `feats` is world.js's per-race count for the player (pad hits,
 * draft steps, drift steps, scrapes, worst place held), `results`
 * the classified order (winner first) and `player` the player's car.
 * Returns medal ids in case order; earning one twice in a race is
 * still one medal — the case deduplicates.
 */
export function evaluateRaceMedals(feats, results, player) {
  const earned = [];
  const place = results.indexOf(player) + 1;
  if (place >= 1 && place <= 3) earned.push('podium');
  if (place === 1) earned.push('winner');
  if (feats.scrapes === 0) earned.push('clean');
  if (feats.padHits >= MEDALS.padHits) earned.push('pads');
  if (feats.slipSteps >= MEDALS.slipSeconds * 60) earned.push('wake');
  if (feats.driftSteps >= MEDALS.driftSeconds * 60) earned.push('drift');
  const fieldBest = Math.min(...results.map((c) => c.bestLap || Infinity));
  if (player.bestLap > 0 && player.bestLap <= fieldBest) earned.push('fastlap');
  if (feats.worstPlace - place >= MEDALS.comebackPlaces) earned.push('comeback');
  const rivalTimes = results
    .filter((c) => c !== player && c.finished)
    .map((c) => Math.abs(c.finishTime - player.finishTime));
  if (player.finished && rivalTimes.length > 0 && Math.min(...rivalTimes) <= MEDALS.photoFinishSeconds) {
    earned.push('photo');
  }
  return earned;
}

/**
 * Bank one race's medals into the case: returns the ids earned for
 * the first time, and remembers the race's full list for the finish
 * screen (a medal re-earned still shows as earned this race).
 */
export function awardMedals(medalCase, earnedIds) {
  const fresh = [];
  for (const id of earnedIds) {
    if (!medalCase.earned[id]) {
      medalCase.earned[id] = true;
      fresh.push(id);
    }
  }
  medalCase.lastRace = earnedIds.slice();
  return fresh;
}
