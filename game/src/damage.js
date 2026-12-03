// Damage: each car starts a race undamaged (car.damage 0) and takes
// damage from the hits the racing already deals — barrier scrapes and
// hard car-to-car bumps. car.js reads the damage as top-speed and
// acceleration scales, so a battered car pulls slower out of corners
// and tops out lower on the straights, and render.js shows the
// player's damage beside the tyre bar. The same lump applies to every
// car, so the whole field batters together and stays close while a
// clean driver keeps full pace to the flag. No randomness: damage is
// a pure function of the scrape and bump events physics already
// reports, so a seed still fixes every race exactly.
import { DAMAGE } from './config.js';

/** The top speed a damaged car keeps: 1 undamaged, DAMAGE.topFloor wrecked. */
export function damageTopScale(car) {
  return 1 - car.damage * (1 - DAMAGE.topFloor);
}

/** The acceleration a damaged car keeps: 1 undamaged, DAMAGE.accelFloor wrecked. */
export function damageAccelScale(car) {
  return 1 - car.damage * (1 - DAMAGE.accelFloor);
}

/** Damage taken as a whole percentage, for the HUD readout. */
export function damagePercent(car) {
  return Math.round(100 * car.damage);
}

/** A barrier scrape bends something at once. */
export function damageOnScrape(car) {
  car.damage = Math.min(1, car.damage + DAMAGE.scrapeDamage);
}

/** A hard bump bends both cars a little less than a wall does. */
export function damageOnBump(car) {
  car.damage = Math.min(1, car.damage + DAMAGE.bumpDamage);
}
