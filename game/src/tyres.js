// Tyre wear: each car starts a race on fresh tyres (car.tyreWear 0)
// and wears them toward the grip floor (1) by driving — rolling at
// speed, drifting, running off the road and scraping. car.js reads
// the wear as a grip multiplier, ai.js eases corner targets as tyres
// go off, and render.js shows the player's remaining tyre. The same
// rates apply to every car, so the whole field decays together and
// stays close while lap three slides sooner than lap one. No
// randomness: wear is a pure function of the flags physics sets, so
// a seed still fixes every race exactly.
import { TYRES } from './config.js';

/** The grip a worn tyre keeps: 1 fresh, TYRES.gripFloor fully worn. */
export function tyreGripScale(car) {
  return 1 - car.tyreWear * (1 - TYRES.gripFloor);
}

/** Tyre remaining as a whole percentage, for the HUD readout. */
export function tyrePercent(car) {
  return Math.round(100 * (1 - car.tyreWear));
}

/**
 * Wear one car's tyres for one step, from the flags stepCar just set:
 * rolling wear while moving at speed, faster while drifting or off
 * the road. Parked or creeping cars wear nothing.
 */
export function wearTyres(car, dt) {
  if (Math.abs(car.speed) <= TYRES.minSpeed) return;
  let wear = car.tyreWear + TYRES.rollingWearPerSecond * dt;
  if (car.drifting) wear += TYRES.driftWearPerSecond * dt;
  if (car.offRoad) wear += TYRES.offRoadWearPerSecond * dt;
  car.tyreWear = Math.min(1, wear);
}

/** A scrape or hard bump takes a lump out of the tyres at once. */
export function wearTyresOnScrape(car) {
  car.tyreWear = Math.min(1, car.tyreWear + TYRES.scrapeWear);
}
