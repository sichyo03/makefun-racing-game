// Rival drivers: each follows the centreline with its own lateral offset
// and lookahead, steers around a car close ahead instead of bumping
// through it, brakes for the curvature ahead (so corners reward braking
// early), and is rubber-banded toward the player's progress so the field
// stays close for the whole race.
import { PITS, ROAD_HALF_WIDTH, RUBBER_BAND, TYRES } from './config.js';
import { inPitBox, needsPit } from './pits.js';
import { wetCornerScale } from './weather.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Per-rival personality, rolled once from the seeded generator at reset. */
export function createDriver(random) {
  return {
    offset: (random() * 2 - 1) * (ROAD_HALF_WIDTH - 22),
    lookAhead: 150 + random() * 90,
    skill: 0.9 + random() * 0.14,
    aggression: 0.85 + random() * 0.3,
    wobblePhase: random() * Math.PI * 2,
  };
}

/** The speed a curvature allows: tight corners are slow, straights are flat out. */
export function cornerSpeed(curve, topSpeed) {
  if (curve <= 0.0006) return topSpeed;
  // v = sqrt(lateral grip / curvature): a hairpin of radius ~120 units
  // (curve ~0.008) allows ~180, a fast sweeper (curve ~0.002) allows ~360.
  const v = Math.sqrt(260 / curve);
  return Math.min(topSpeed, Math.max(80, v));
}

/**
 * One driver's input for this step. `playerProgress` drives the rubber band:
 * a rival far behind gets a little extra pace, one far ahead eases off.
 */
export function driveInput(car, driver, track, playerProgress, time, cars) {
  const spec = car.spec;
  // Running wide shortens the lookahead so the car rejoins the road first.
  const wide = Math.min(0.55, Math.abs(car.lateral) / 220);
  const look = (driver.lookAhead + Math.abs(car.speed) * 0.55) * (1 - wide);
  const targetArc = car.arc + look;
  const wobble = Math.sin(time * 0.35 + driver.wobblePhase) * 7;
  // Overtaking: a car close ahead on our line is steered around, not
  // bumped through — aim for the clear side of it (the side we are
  // already on) with room to pass, inside the road. Contact (world.js)
  // is the backstop when the pass is mistimed, not the passing move.
  let aimLat = driver.offset + wobble;
  // Pit stop (pits.js): a worn or bent rival aims for the box and
  // brakes to the limiter on approach; the pass waits until serviced.
  const lapArc = ((car.progress % track.length) + track.length) % track.length;
  const distToBox = (PITS.arcStart - lapArc + track.length) % track.length;
  const pitMode = needsPit(car, track) && (distToBox < PITS.approach || inPitBox(car, track));
  if (pitMode) aimLat = PITS.lateral;
  if (cars && !pitMode) {
    for (const other of cars) {
      if (other === car) continue;
      const gap = other.progress - car.progress;
      if (gap < 24 || gap > 150) continue;
      if (Math.abs(other.lateral - car.lateral) > 28) continue;
      const side = car.lateral >= other.lateral ? 1 : -1;
      aimLat = Math.max(-44, Math.min(44, other.lateral + side * 32));
      break;
    }
  }
  const p = track.atArc(targetArc);
  const rx = -p.ty;
  const ry = p.tx;
  const tx = p.x + rx * aimLat;
  const ty = p.y + ry * aimLat;

  const desired = Math.atan2(ty - car.y, tx - car.x);
  const err = wrapAngle(desired - car.heading);
  const steer = Math.max(-1, Math.min(1, err * 2.4));

  const brakeLook = 120 + Math.abs(car.speed) * 1.15;
  const curve = track.maxCurveAhead(car.arc, brakeLook);
  let targetSpeed = cornerSpeed(curve, spec.topSpeed) * driver.skill * driver.aggression;

  const gap = playerProgress - car.progress;
  const band = Math.max(RUBBER_BAND.min, Math.min(RUBBER_BAND.max, 1 + (gap / RUBBER_BAND.range) * RUBBER_BAND.strength));
  if (!car.isPlayer) targetSpeed *= band;
  targetSpeed = Math.min(targetSpeed, spec.topSpeed * 1.05);
  // Worn tyres slide sooner (tyres.js): ease the corner target as the
  // rubber goes off, so a late-race rival brakes earlier instead of
  // running wide. Straights below still ride the burst and the draft.
  targetSpeed *= 1 - (car.tyreWear || 0) * TYRES.aiBrakeScale;
  // Wet asphalt slides sooner too (weather.js): on the rain lap every
  // driver brakes earlier for the same corner, so the field stays on
  // the road instead of sliding wide together.
  targetSpeed *= wetCornerScale(track);
  // On a boost pad's burst down a straight, ride it instead of braking
  // against it; into a corner the braking zone still wins.
  if (car.boostTimer > 0 && curve < 0.002) targetSpeed = spec.topSpeed * 1.15;
  // In a rival's slipstream on a straight, stay in the throttle and let
  // the wake pull the car up to the pass; corners still brake first.
  if (car.slipping && curve < 0.002) targetSpeed = Math.max(targetSpeed, spec.topSpeed * 1.08);
  // Pit approach (pits.js): brake to the limiter early enough to be
  // counted in the box; burst and draft never override the limiter.
  if (pitMode) targetSpeed = Math.min(targetSpeed, PITS.pitSpeed);

  let throttle = 0;
  let brake = 0;
  if (car.speed < targetSpeed - 6) throttle = 1;
  else if (car.speed > targetSpeed + 14) brake = Math.min(1, (car.speed - targetSpeed) / 130);

  // A rival running wide lifts off rather than ploughing through the grass.
  if (Math.abs(car.lateral) > ROAD_HALF_WIDTH + 6) {
    throttle = Math.min(throttle, 0.35);
    if (car.speed > 170) brake = Math.max(brake, 0.5);
  }

  return { steer, throttle, brake, handbrake: false };
}

/** A steady, skilled driver used to stage the player's car in screenshot scenes. */
export function createAutopilot() {
  return { offset: 0, lookAhead: 190, skill: 0.99, aggression: 1.02, wobblePhase: 0 };
}
