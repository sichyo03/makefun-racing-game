// The championship: a three-round cup across the three circuits. Every
// finished race awards points by finishing position (CHAMPIONSHIP.points
// in config.js) and the season table carries across races and track
// switches, so a single race is never the whole story — finishing fourth
// twice can beat winning once and crashing out. Pure bookkeeping: no
// drawing, no physics, no randomness, so a seed still fixes every race
// and the table is a plain function of the results fed to it.
import { CHAMPIONSHIP } from './config.js';

/**
 * A fresh season: no rounds run, every driver on zero. `points` is keyed
 * by driver name (the half of a spec name before ' · '), stable across
 * worlds, track switches and garage choices, unlike car objects, which
 * are rebuilt per circuit.
 */
export function createChampionship() {
  return { round: 0, points: {}, lastAward: {} };
}

/** The driver half of a spec name ('Odo · Hauler' → 'Odo', 'YOU · Dart' → 'YOU'). */
export function driverName(specName) {
  return specName.split(' · ')[0];
}

/**
 * Award one finished race: `results` is the classified order (winner
 * first, as world.js builds it). Returns the points each driver gained
 * this round, keyed by spec name, and advances the season by one round.
 * After the final round the next award starts a new season from zero,
 * so the cup always has a next race.
 */
export function awardRace(championship, results) {
  if (championship.round >= CHAMPIONSHIP.rounds) {
    championship.round = 0;
    championship.points = {};
  }
  const gained = {};
  results.forEach((car, i) => {
    const pts = CHAMPIONSHIP.points[i] ?? 0;
    const driver = driverName(car.spec.name);
    gained[driver] = pts;
    championship.points[driver] = (championship.points[driver] ?? 0) + pts;
  });
  championship.round += 1;
  championship.lastAward = gained;
  return gained;
}

/**
 * The season table, leader first: [{ name, points, gained }] with ties
 * broken by this round's award, then by name, so the order is stable
 * and a screenshot of it never shuffles between paints.
 */
export function championshipStandings(championship) {
  return Object.keys(championship.points)
    .map((name) => ({
      name,
      points: championship.points[name],
      gained: championship.lastAward[name] ?? 0,
    }))
    .sort((a, b) => b.points - a.points || b.gained - a.gained || a.name.localeCompare(b.name));
}

/** The short driver name for the standings line ('YOU' → 'You'). */
export function shortDriverName(name) {
  return driverName(name).replace('YOU', 'You');
}
