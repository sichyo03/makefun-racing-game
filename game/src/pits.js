// Pit stops: one marked box past the start line (track.js pitBox). Drive
// through it slowly and the crew fits fresh tyres and repairs damage
// (tyres.js/damage.js own those scales; car.js caps speed in the box).
// Rivals pit once, on lap two, when worn or bent past the thresholds;
// the player may pit on any lap by steering in and braking to the
// limiter first.
import { PITS } from './config.js';

/** True while the car sits inside the pit box (arc window + side of road). */
export function inPitBox(car, track) {
  const lapArc = ((car.progress % track.length) + track.length) % track.length;
  return lapArc >= PITS.arcStart && lapArc <= PITS.arcEnd
    && Math.abs(car.lateral - PITS.lateral) <= PITS.latHalf;
}

/** Rival strategy: one stop, decided late on lap one for the lap-two box. */
export function needsPit(car, track) {
  return !car.pitDone && car.lap <= 2 && car.progress > track.length * 0.5
    && (car.tyreWear >= PITS.wearThreshold || car.damage >= PITS.damageThreshold);
}

/**
 * One step of pit service: time in the box at limiter pace counts;
 * leaving early or blasting through earns nothing. Returns true on
 * the step the stop completes (fresh tyres, damage repaired).
 */
export function pitServiceStep(car, track, dt) {
  if (car.pitDone || car.lap < 2) { car.pitting = false; return false; }
  if (inPitBox(car, track) && Math.abs(car.speed) <= PITS.pitSpeed + 30) {
    car.pitting = true;
    car.pitTimer += dt;
    if (car.pitTimer >= PITS.serviceSeconds) {
      car.tyreWear = 0;
      car.damage = 0;
      car.pitDone = true;
      car.pitting = false;
      car.pitTimer = 0;
      return true;
    }
    return false;
  }
  car.pitting = false;
  if (!inPitBox(car, track)) car.pitTimer = 0;
  return false;
}
