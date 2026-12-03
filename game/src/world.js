// Race state and rules, with no drawing and no browser in it: the grid, the
// countdown, laps, positions, the finish, car-to-car contact, tyre wear
// (tyres.js), damage (damage.js), the best-lap ghost (ghost.js), sector timing (sectors.js),
// and the particle field (tyre smoke, grass dust, barrier sparks, skid marks).
// step() advances one fixed step
// and returns what happened as bit flags so the caller can react with sound
// and announcements without the world knowing about either.
import { BARRIER_OFFSET, BOOST, CARS, COLLISION, COUNTDOWN_SECONDS, PARTICLE_POOL, RACE_LAPS, ROAD_HALF_WIDTH, SKID_POOL, SLIPSTREAM } from './config.js';
import { createCar, placeOnGrid, stepCar, triggerBoost } from './car.js';
import { createDriver, driveInput } from './ai.js';
import { createGhostRecorder, ghostDeltaAt, ghostPoseAt, recordGhostStep, resetGhostRecorder } from './ghost.js';
import { createSectorTracker, recordSectorStep, resetSectorTracker, sectorViewAt } from './sectors.js';
import { damageOnBump, damageOnScrape } from './damage.js';
import { wearTyres, wearTyresOnScrape } from './tyres.js';
import { applyTune, clampTuneIndex } from './tunes.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

export const EVENT_COUNT_TICK = 1;
export const EVENT_GO = 2;
export const EVENT_LAP = 4;
export const EVENT_FINISH = 8;
export const EVENT_SCRAPE = 16;

export const PARTICLE_SMOKE = 0;
export const PARTICLE_DUST = 1;
export const PARTICLE_SPARK = 2;

const GRID_ROW_GAP = 42;
const GRID_LATERAL = 20;

/** The driver half of a spec name ('Pax · Longtail' → 'Pax'). */
function driverOf(spec) {
  return spec.name.split(' · ')[0];
}

/**
 * The eight specs on the grid when the player drives CARS[playerCarIndex]:
 * the chosen spec moves into the player's slot (renamed 'YOU · <car>') and
 * the rival who had it takes the Kestrel's spec under their own name, so
 * the field always fields all eight distinct cars and the default choice
 * (index 0) returns CARS untouched — a seeded race with the default car is
 * byte-for-byte the race it always was. The player's tune (tunes.js)
 * then scales the player's spec alone; Balanced leaves it untouched.
 */
export function buildGridSpecs(playerCarIndex, tuneIndex = 0) {
  const tune = clampTuneIndex(tuneIndex);
  if (!playerCarIndex && !tune) return CARS;
  const specs = CARS.slice();
  if (playerCarIndex) {
    const chosen = CARS[playerCarIndex];
    specs[0] = { ...chosen, name: `YOU · ${chosen.short}` };
    specs[playerCarIndex] = { ...CARS[0], name: `${driverOf(chosen)} · ${CARS[0].short}` };
  }
  // The player's refit (tunes.js): rivals keep their own specs, and
  // Balanced returns the player's spec untouched.
  if (tune) specs[0] = applyTune(specs[0], tune);
  return specs;
}

export function createWorld(random, track, playerCarIndex = 0, tuneIndex = 0) {
  const cars = buildGridSpecs(playerCarIndex, tuneIndex).map((spec, i) => createCar(spec, i === 0));
  const drivers = cars.map((car, i) => (i === 0 ? null : createDriver(random)));
  const particles = [];
  for (let i = 0; i < PARTICLE_POOL; i += 1) {
    particles.push({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 4 });
  }
  const skids = [];
  for (let i = 0; i < SKID_POOL; i += 1) {
    skids.push({ active: false, x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0 });
  }
  let skidCursor = 0;

  const state = {
    phase: PHASE_COUNTDOWN,
    countdown: COUNTDOWN_SECONDS,
    countdownShown: COUNTDOWN_SECONDS,
    time: 0,
    cars,
    player: cars[0],
    // The player's tune (tunes.js), for the HUD readout: the spec
    // already carries its scales; this only names the setup.
    tuneIndex: clampTuneIndex(tuneIndex),
    particles,
    skids,
    results: [],
    message: '',
    messageTime: 0,
    // Best-lap ghost (ghost.js): the recorder, and this step's replayed
    // pose + live delta for the renderer (null until a lap is banked).
    ghost: createGhostRecorder(),
    ghostPose: null,
    // Sector timing (sectors.js): the tracker, and this step's sector
    // view for the renderer (null until the line is first crossed).
    sectors: createSectorTracker(),
    sectorView: null,
    // Medal feats (medals.js judges them at the finish): the player's
    // pad hits, draft steps, drift steps, scrapes (barrier grazes and
    // hard bumps) and worst place held this race. Counted from flags
    // the physics already sets — read-only, no randomness, so a seed
    // still fixes every race exactly as before.
    feats: { padHits: 0, slipSteps: 0, driftSteps: 0, scrapes: 0, worstPlace: 1 },
  };

  function reset() {
    // Re-roll rival personalities from the same generator stream so a seed
    // fixes the whole race, grid included.
    for (let i = 1; i < cars.length; i += 1) drivers[i] = createDriver(random);
    cars.forEach((car, i) => {
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -GRID_LATERAL : GRID_LATERAL;
      placeOnGrid(car, track, 46 + row * GRID_ROW_GAP, side);
      car.place = i + 1;
    });
    for (const p of particles) p.active = false;
    for (const s of skids) s.active = false;
    state.phase = PHASE_COUNTDOWN;
    state.countdown = COUNTDOWN_SECONDS;
    state.countdownShown = COUNTDOWN_SECONDS;
    state.time = 0;
    state.results = [];
    state.message = '';
    state.messageTime = 0;
    // The lap being recorded is forgotten; the best lap (this circuit's
    // ghost) survives the reset, so a restarted race still races it.
    resetGhostRecorder(state.ghost);
    state.ghostPose = null;
    resetSectorTracker(state.sectors);
    state.sectorView = null;
    state.feats = { padHits: 0, slipSteps: 0, driftSteps: 0, scrapes: 0, worstPlace: 1 };
  }

  function spawnParticle(kind, x, y, vx, vy, life, size) {
    for (const p of particles) {
      if (p.active) continue;
      p.active = true;
      p.kind = kind;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.maxLife = life; p.size = size;
      return;
    }
  }

  function emitEffects(car, dt) {
    const backX = car.x - Math.cos(car.heading) * 14;
    const backY = car.y - Math.sin(car.heading) * 14;
    if (car.drifting) {
      spawnParticle(PARTICLE_SMOKE, backX, backY, -car.vx * 0.12 + (random() - 0.5) * 22, -car.vy * 0.12 + (random() - 0.5) * 22, 0.7 + random() * 0.5, 9 + random() * 8);
      spawnParticle(PARTICLE_SMOKE, backX + (random() - 0.5) * 10, backY + (random() - 0.5) * 10, -car.vx * 0.1 + (random() - 0.5) * 18, -car.vy * 0.1 + (random() - 0.5) * 18, 0.6 + random() * 0.45, 8 + random() * 7);
      const s = skids[skidCursor];
      skidCursor = (skidCursor + 1) % SKID_POOL;
      s.active = true;
      s.x1 = backX - car.vx * dt;
      s.y1 = backY - car.vy * dt;
      s.x2 = backX;
      s.y2 = backY;
      s.alpha = 0.55;
    }
    if (car.offRoad && Math.abs(car.speed) > 60) {
      spawnParticle(PARTICLE_DUST, backX, backY, -car.vx * 0.08 + (random() - 0.5) * 30, -car.vy * 0.08 + (random() - 0.5) * 30, 0.5 + random() * 0.35, 6 + random() * 6);
    }
    if (car.scraping) {
      for (let i = 0; i < 3; i += 1) {
        spawnParticle(PARTICLE_SPARK, car.x, car.y, (random() - 0.5) * 260, (random() - 0.5) * 260, 0.22 + random() * 0.2, 2.5);
      }
    }
    if (car.boosting) {
      // Exhaust sparks streaming backward: the burst reads at a glance.
      spawnParticle(PARTICLE_SPARK, backX, backY, -car.vx * 0.35 + (random() - 0.5) * 60, -car.vy * 0.35 + (random() - 0.5) * 60, 0.25 + random() * 0.2, 3);
      spawnParticle(PARTICLE_SPARK, backX, backY, -car.vx * 0.3 + (random() - 0.5) * 80, -car.vy * 0.3 + (random() - 0.5) * 80, 0.2 + random() * 0.18, 2.5);
    }
  }

  /**
   * Slipstream: a car tucked close behind a rival (progress gap inside
   * the window, near the same line, both on the road and moving) rides
   * the wake — car.js turns `slipping` into pull. Runs before the car's
   * step, on last step's positions, which is close enough at 60 Hz.
   */
  function checkSlipstream(car) {
    car.slipping = false;
    car.draftLead = null;
    if (Math.abs(car.speed) < SLIPSTREAM.minSpeed) return;
    if (Math.abs(car.lateral) > ROAD_HALF_WIDTH) return;
    for (const other of cars) {
      if (other === car) continue;
      const gap = other.progress - car.progress;
      if (gap < SLIPSTREAM.minGap || gap > SLIPSTREAM.maxGap) continue;
      if (Math.abs(other.lateral - car.lateral) > SLIPSTREAM.latWindow) continue;
      if (Math.abs(other.lateral) > ROAD_HALF_WIDTH) continue;
      if (Math.abs(other.speed) < SLIPSTREAM.minSpeed * 0.6) continue;
      car.slipping = true;
      car.draftLead = other;
      return;
    }
  }

  /** Driving over a boost pad (arc + lateral window) starts the burst. */
  function checkBoostPads(car) {
    if (car.boostTimer > 0.25) return;
    for (const pad of track.boostPads) {
      let dArc = car.arc - pad.arc;
      if (dArc > track.length / 2) dArc -= track.length;
      if (dArc < -track.length / 2) dArc += track.length;
      if (Math.abs(dArc) < BOOST.padArcHalf && Math.abs(car.lateral - pad.lateral) < BOOST.padLatHalf) {
        triggerBoost(car);
        if (car.isPlayer) state.feats.padHits += 1;
        return;
      }
    }
  }

  /** The two collision-circle centres of a car, fore and aft of its middle. */
  function collisionCircles(car) {
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    return [
      { x: car.x + fx * COLLISION.offset, y: car.y + fy * COLLISION.offset },
      { x: car.x - fx * COLLISION.offset, y: car.y - fy * COLLISION.offset },
    ];
  }

  /**
   * Car-to-car contact, after every car has moved: overlapping pairs are
   * pushed apart along the contact normal and trade their closing speed
   * with a soft bounce, so the field jostles instead of ghosting through
   * itself. The deepest circle pair of each car pair is the contact (one
   * push per pair, in fixed order, so a seed still fixes the race). A
   * hard hit throws sparks; returns true when the player's car took one,
   * for the scrape thud. Pushed cars are re-located on the track (and
   * kept inside the barrier) before laps and places are read.
   */
  function resolveCollisions() {
    let playerHard = false;
    const moved = new Set();
    const minDist = COLLISION.radius * 2;
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        let best = null;
        for (const ca of collisionCircles(a)) {
          for (const cb of collisionCircles(b)) {
            const dx = cb.x - ca.x;
            const dy = cb.y - ca.y;
            const dist2 = dx * dx + dy * dy;
            if (dist2 >= minDist * minDist) continue;
            const dist = Math.sqrt(dist2);
            const overlap = minDist - dist;
            if (!best || overlap > best.overlap) {
              best = { dx, dy, dist, overlap, mx: (ca.x + cb.x) / 2, my: (ca.y + cb.y) / 2 };
            }
          }
        }
        if (!best) continue;
        // Coincident centres (never on the grid) separate along A's nose.
        const nx = best.dist > 0.001 ? best.dx / best.dist : Math.cos(a.heading);
        const ny = best.dist > 0.001 ? best.dy / best.dist : Math.sin(a.heading);
        const push = best.overlap / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        moved.add(a); moved.add(b);
        const closing = -((b.vx - a.vx) * nx + (b.vy - a.vy) * ny);
        if (closing > 0) {
          const impulse = (closing * (1 + COLLISION.restitution)) / 2;
          a.vx -= nx * impulse; a.vy -= ny * impulse;
          b.vx += nx * impulse; b.vy += ny * impulse;
          if (closing > COLLISION.sparkSpeed) {
            for (let k = 0; k < 3; k += 1) {
              spawnParticle(PARTICLE_SPARK, best.mx, best.my, (random() - 0.5) * 260, (random() - 0.5) * 260, 0.22 + random() * 0.2, 2.5);
            }
            wearTyresOnScrape(a);
            wearTyresOnScrape(b);
            damageOnBump(a);
            damageOnBump(b);
            if (a.isPlayer || b.isPlayer) playerHard = true;
          }
        }
      }
    }
    const wall = ROAD_HALF_WIDTH + BARRIER_OFFSET;
    for (const car of moved) {
      let loc = track.locate(car.x, car.y, car.hint);
      if (Math.abs(loc.lateral) > wall) {
        const sign = Math.sign(loc.lateral);
        const wx = -loc.ty * sign;
        const wy = loc.tx * sign;
        car.x = loc.cx + wx * wall;
        car.y = loc.cy + wy * wall;
        const outward = car.vx * wx + car.vy * wy;
        if (outward > 0) { car.vx -= wx * outward; car.vy -= wy * outward; }
        loc = track.locate(car.x, car.y, car.hint);
      }
      car.hint = loc.index;
      car.arc = loc.arc;
      car.lateral = loc.lateral;
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      car.speed = car.vx * fx + car.vy * fy;
      car.lateralSpeed = car.vx * -fy + car.vy * fx;
    }
    return playerHard;
  }

  function stepParticles(dt) {
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 1.6 * dt;
      p.vy *= 1 - 1.6 * dt;
      if (p.kind !== PARTICLE_SPARK) p.size += 14 * dt;
    }
    for (const s of skids) {
      if (!s.active) continue;
      s.alpha -= dt * 0.045;
      if (s.alpha <= 0) s.active = false;
    }
  }

  function updateProgress(car) {
    const len = track.length;
    let delta = car.arc - (car.progress % len);
    // car.progress is continuous; compare against its wrapped position.
    const wrapped = ((car.progress % len) + len) % len;
    delta = car.arc - wrapped;
    if (delta > len / 2) delta -= len;
    if (delta < -len / 2) delta += len;
    const before = car.progress;
    car.progress += delta;
    // Crossing the start line forward (progress passes a whole lap) counts a lap.
    const lapBefore = Math.floor(before / len);
    const lapAfter = Math.floor(car.progress / len);
    // The grid sits behind the line (negative progress): crossing into
    // lap 0's territory starts lap 1, it does not complete one.
    if (lapAfter > lapBefore && lapAfter >= 1 && state.phase === PHASE_RACE) {
      const lapTime = state.time - car.lapStart;
      car.lapStart = state.time;
      if (car.lap >= 1 && lapTime > 5) {
        car.lastLap = lapTime;
        if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
      }
      car.lap += 1;
      if (car.lap > RACE_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = state.time;
        state.results.push(car);
        return true;
      }
    }
    return false;
  }

  function updatePlaces() {
    const order = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    order.forEach((car, i) => { car.place = i + 1; });
    if (state.player.place > state.feats.worstPlace) state.feats.worstPlace = state.player.place;
    return order;
  }

  /**
   * One fixed step. `playerInput` drives car 0; rivals drive themselves.
   * During the countdown every car is held on the grid.
   */
  function step(dt, playerInput) {
    let events = 0;
    if (state.messageTime > 0) state.messageTime -= dt;

    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      const shown = Math.max(0, Math.ceil(state.countdown));
      if (shown !== state.countdownShown) {
        state.countdownShown = shown;
        events |= EVENT_COUNT_TICK;
      }
      for (const car of cars) stepCar(car, track, { steer: 0, throttle: 0, brake: 0, handbrake: false }, dt, true);
      if (state.countdown <= 0) {
        state.phase = PHASE_RACE;
        state.time = 0;
        for (const car of cars) car.lapStart = 0;
        events |= EVENT_GO;
      }
      stepParticles(dt);
      return events;
    }

    state.time += dt;
    const playerProgress = state.player.progress;
    let playerFinishedNow = false;

    for (let i = 0; i < cars.length; i += 1) {
      const car = cars[i];
      const input = i === 0 ? playerInput : driveInput(car, drivers[i], track, playerProgress, state.time, cars);
      const wasScraping = car.scraping;
      checkSlipstream(car);
      stepCar(car, track, input, dt, false);
      checkBoostPads(car);
      // Tyres wear from the flags this step set (tyres.js), uniformly
      // for every car; a fresh scrape takes its lump at once, and
      // bends the car too (damage.js) — the same scrape, two costs.
      wearTyres(car, dt);
      if (car.scraping && !wasScraping) {
        wearTyresOnScrape(car);
        damageOnScrape(car);
        if (i === 0) {
          events |= EVENT_SCRAPE;
          state.feats.scrapes += 1;
        }
      }
      if (i === 0) {
        if (car.slipping) state.feats.slipSteps += 1;
        if (car.drifting) state.feats.driftSteps += 1;
      }
      emitEffects(car, dt);
    }

    // Contact is settled once every car has moved, before laps and
    // places are read from the pushed positions.
    if (resolveCollisions()) {
      events |= EVENT_SCRAPE;
      state.feats.scrapes += 1;
    }

    for (let i = 0; i < cars.length; i += 1) {
      const justFinished = updateProgress(cars[i]);
      if (justFinished && i === 0) playerFinishedNow = true;
      else if (justFinished) events |= EVENT_LAP;
    }

    const order = updatePlaces();
    state.order = order;

    // Best-lap ghost: record the player's step, then replay the banked
    // best lap at this lap's elapsed time with its live delta. Pure
    // bookkeeping on recorded states — no physics, no randomness.
    recordGhostStep(state.ghost, state.player, state.time, track.length);
    const pose = ghostPoseAt(state.ghost, state.time);
    state.ghostPose = pose
      ? { ...pose, delta: ghostDeltaAt(state.ghost, state.player, state.time, track.length) }
      : null;

    // Sector timing: time the player's step against the lap's gates,
    // then split it against the banked best lap for the HUD. Pure
    // bookkeeping on recorded progress — no physics, no randomness.
    recordSectorStep(state.sectors, state.player, state.time, track.length);
    state.sectorView = sectorViewAt(state.sectors, state.ghost.best, state.time, track.length);

    if (state.player.lap > 1 && state.phase === PHASE_RACE && !state.player.finished) {
      // Lap banner handled by the caller via EVENT_LAP on the crossing step.
    }
    if (playerFinishedNow) {
      events |= EVENT_FINISH;
      state.phase = PHASE_FINISHED;
      // Remaining cars are classified by progress for the results table.
      for (const car of order) {
        if (!state.results.includes(car)) state.results.push(car);
      }
    }
    stepParticles(dt);
    return events;
  }

  reset();
  state.order = updatePlaces();
  return { state, reset, step, drivers };
}

/** Seconds to m:ss.t for lap and race clocks. */
export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
