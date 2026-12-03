// Sector timing: each lap is split into three equal parts by arc
// length, timed as the player's car crosses each gate, and compared
// sector by sector against the best lap the ghost recorded — so a
// lap is three races to win, not one, and the HUD can say where the
// time went. Pure bookkeeping on recorded progress and times: no
// physics, no randomness, and the gates never slow, block or draft,
// so a seed still fixes the race exactly as before.
import { SECTORS } from './config.js';

/** A fresh tracker: no lap started, no sector timed yet. */
export function createSectorTracker() {
  return {
    lapIndex: -1,
    lapStartTime: 0,
    sectorStartTime: 0,
    sectorTimes: [null, null, null],
    currentSector: 0,
  };
}

/**
 * Forget the lap being timed (a race reset). Sector bests live in
 * the ghost's banked lap, which survives a reset on the same
 * circuit, so a restarted race still splits against it.
 */
export function resetSectorTracker(tracker) {
  tracker.lapIndex = -1;
  tracker.lapStartTime = 0;
  tracker.sectorStartTime = 0;
  tracker.sectorTimes = [null, null, null];
  tracker.currentSector = 0;
}

/** The lap's sector gates as progress inside the lap, line last. */
function sectorGates(trackLength) {
  const gates = [];
  for (let s = 1; s <= SECTORS.count; s += 1) gates.push((trackLength * s) / SECTORS.count);
  return gates;
}

/**
 * Time one step of the player's car. Sectors run line to line like
 * the ghost laps: the grid run behind the line times nothing, and
 * crossing a gate (a third, two-thirds, the line) closes the
 * sector being driven and opens the next. Crossing the line closes
 * sector three and starts the next lap's sector one.
 */
export function recordSectorStep(tracker, car, time, trackLength) {
  if (car.progress < 0) return; // still on the grid run behind the line
  const lapIndex = Math.floor(car.progress / trackLength);
  const prog = car.progress - lapIndex * trackLength;
  if (lapIndex !== tracker.lapIndex) {
    if (tracker.lapIndex >= 0 && tracker.currentSector === SECTORS.count - 1) {
      tracker.sectorTimes[SECTORS.count - 1] = time - tracker.sectorStartTime;
    }
    tracker.lapIndex = lapIndex;
    tracker.lapStartTime = time;
    tracker.sectorStartTime = time;
    tracker.sectorTimes = [null, null, null];
    tracker.currentSector = 0;
    return;
  }
  const gates = sectorGates(trackLength);
  while (tracker.currentSector < SECTORS.count - 1 && prog >= gates[tracker.currentSector]) {
    tracker.sectorTimes[tracker.currentSector] = time - tracker.sectorStartTime;
    tracker.sectorStartTime = time;
    tracker.currentSector += 1;
  }
}

/** The best lap's elapsed time at `prog` inside the lap, interpolated. */
function bestTimeAtProg(samples, prog) {
  if (prog <= samples[0].prog) return samples[0].t;
  const last = samples[samples.length - 1];
  if (prog >= last.prog) return last.t;
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].prog <= prog) lo = mid;
    else hi = mid;
  }
  const span = samples[hi].prog - samples[lo].prog;
  const f = span > 0 ? (prog - samples[lo].prog) / span : 0;
  return samples[lo].t + (samples[hi].t - samples[lo].t) * f;
}

/**
 * The best lap's three sector times, read off the ghost's recorded
 * samples at the same gates the tracker times. Null until a first
 * lap is in the book — lap one splits against nothing but itself.
 */
export function sectorBestTimes(best, trackLength) {
  if (!best || !best.samples || best.samples.length < 2) return null;
  const gates = sectorGates(trackLength);
  const marks = gates.map((g) => bestTimeAtProg(best.samples, g));
  const start = bestTimeAtProg(best.samples, 0);
  return [marks[0] - start, marks[1] - marks[0], best.lapTime - marks[1]];
}

/**
 * This lap's sector deltas against the best lap, sector by sector:
 * seconds, negative while ahead of best-lap pace in that sector,
 * positive while behind it, null while the sector is still being
 * driven or no best lap exists yet.
 */
export function sectorDeltas(tracker, best, trackLength) {
  const bestTimes = sectorBestTimes(best, trackLength);
  if (!bestTimes) return [null, null, null];
  return tracker.sectorTimes.map((t, i) => (t === null ? null : t - bestTimes[i]));
}

/**
 * Everything the HUD needs for one frame: this lap's sector times,
 * their deltas against the best lap, the best lap's own sector
 * times, and the live clock of the sector being driven now. Null
 * before the line is first crossed, so the grid shows no sectors.
 */
export function sectorViewAt(tracker, best, time, trackLength) {
  if (tracker.lapIndex < 0) return null;
  return {
    times: tracker.sectorTimes.slice(),
    deltas: sectorDeltas(tracker, best, trackLength),
    bestTimes: sectorBestTimes(best, trackLength),
    currentSector: tracker.currentSector,
    currentElapsed: time - tracker.sectorStartTime,
  };
}
