// Best-lap ghost: records the player's car once per fixed step, lap by
// lap (line to line), keeps the fastest lap, and replays it as a
// translucent car on later laps with a live delta — race your best lap,
// not just the field. Pure bookkeeping on recorded states: no physics,
// no randomness, and the ghost never collides, drafts or blocks, so a
// seed still fixes the race exactly as before.

/** A fresh recorder: no samples, no lap started, no best lap yet. */
export function createGhostRecorder() {
  return { samples: [], lapIndex: -1, lapStartTime: 0, best: null };
}

/**
 * Forget the lap being recorded (a race reset). The best lap survives:
 * it belongs to this circuit, so a restarted race still races the ghost
 * of your fastest lap here. A track switch builds a new world, and with
 * it a new recorder.
 */
export function resetGhostRecorder(rec) {
  rec.samples = [];
  rec.lapIndex = -1;
  rec.lapStartTime = 0;
}

/**
 * Record one step of the player's car. Samples are keyed by progress
 * inside the lap (line to line), so lap 1's run from the grid behind
 * the line is not part of any ghost lap. Crossing the line finishes
 * the lap being recorded: if it is the fastest so far it becomes the
 * ghost. Laps under five seconds or with too few samples (a reset
 * mid-lap) never count.
 */
export function recordGhostStep(rec, car, time, trackLength) {
  if (car.progress < 0) return; // still on the grid run behind the line
  const lapIndex = Math.floor(car.progress / trackLength);
  if (lapIndex !== rec.lapIndex) {
    if (rec.lapIndex >= 0 && rec.samples.length > 120) {
      const duration = time - rec.lapStartTime;
      if (duration > 5 && (!rec.best || duration < rec.best.lapTime)) {
        rec.best = { lapTime: duration, samples: rec.samples };
      }
    }
    rec.samples = [];
    rec.lapIndex = lapIndex;
    rec.lapStartTime = time;
  }
  rec.samples.push({
    prog: car.progress - lapIndex * trackLength,
    t: time - rec.lapStartTime,
    x: car.x,
    y: car.y,
    heading: car.heading,
  });
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** The sample pair bracketing `value` on `key`, with the blend between them. */
function bracket(samples, key, value) {
  let lo = 0;
  let hi = samples.length - 1;
  if (value <= samples[0][key]) return { a: samples[0], b: samples[0], f: 0 };
  if (value >= samples[hi][key]) return { a: samples[hi], b: samples[hi], f: 0 };
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][key] <= value) lo = mid;
    else hi = mid;
  }
  const span = samples[hi][key] - samples[lo][key];
  return { a: samples[lo], b: samples[hi], f: span > 0 ? (value - samples[lo][key]) / span : 0 };
}

/**
 * Where the ghost car is right now: the best lap replayed at the
 * current lap's elapsed time, interpolated between recorded steps.
 * Null until a first lap is in the book.
 */
export function ghostPoseAt(rec, time) {
  if (!rec.best || rec.lapIndex < 0) return null;
  const { a, b, f } = bracket(rec.best.samples, 't', time - rec.lapStartTime);
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    heading: a.heading + wrapAngle(b.heading - a.heading) * f,
  };
}

/**
 * Live delta against the best lap at the player's current point of
 * the lap: seconds, negative while ahead of best-lap pace (the ghost
 * is behind you), positive while behind it. Null with no ghost.
 */
export function ghostDeltaAt(rec, car, time, trackLength) {
  if (!rec.best || rec.lapIndex < 0 || car.progress < 0) return null;
  const prog = car.progress - Math.floor(car.progress / trackLength) * trackLength;
  const { a, b, f } = bracket(rec.best.samples, 'prog', prog);
  const ghostTime = a.t + (b.t - a.t) * f;
  return (time - rec.lapStartTime) - ghostTime;
}
