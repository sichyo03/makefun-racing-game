// One car's physics: an arcade bicycle model. Velocity is kept as a vector;
// each step splits it into forward and lateral parts along the heading, the
// lateral part decays by grip (handbrake cuts grip, so the car slides — a
// drift you can see), and steering turns the heading in proportion to speed.
// The road pushes back here too: grass drags, the barrier scrapes speed off.
import { BARRIER_OFFSET, BOOST, PHYSICS, PITS, ROAD_HALF_WIDTH, SLIPSTREAM } from './config.js';
import { damageAccelScale, damageTopScale } from './damage.js';
import { tyreGripScale } from './tyres.js';
import { wetGripScale } from './weather.js';

export function createCar(spec, isPlayer) {
  return {
    spec,
    isPlayer: Boolean(isPlayer),
    x: 0, y: 0,
    vx: 0, vy: 0,
    heading: 0,
    speed: 0,          // signed forward speed, world units/s
    lateralSpeed: 0,   // sideways slide, world units/s (drift when large)
    drifting: false,
    offRoad: false,
    scraping: false,
    boostTimer: 0,     // seconds of boost-pad burst left
    boosting: false,   // true while the burst is pushing (flame + HUD read this)
    slipping: false,   // true while tucked in a rival's slipstream (world.js sets it)
    draftLead: null,   // the car whose wake this one rides, for the renderer
    tyreWear: 0,       // 0 fresh .. 1 worn to the grip floor (tyres.js wears it)
    damage: 0,         // 0 undamaged .. 1 wrecked (damage.js bends it on scrapes and bumps)
    pitTimer: 0,       // seconds of pit service banked in the box (pits.js)
    pitting: false,    // true while service is counting (HUD reads this)
    pitDone: false,    // true once serviced this race (pits.js)
    inPitBox: false,   // true inside the box this step (world.js sets it; caps speed)
    steerVisual: 0,    // smoothed steering for the front wheels in the drawing
    // Race bookkeeping, owned by world.js but stored on the car.
    hint: 0,
    arc: 0,
    lateral: 0,
    progress: 0,
    lap: 1,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    finished: false,
    finishTime: 0,
    place: 0,
  };
}

/** Put a car on the grid: arc position behind the line, lateral offset, facing along the track. */
export function placeOnGrid(car, track, arcBehind, lateral) {
  const p = track.atArc(-arcBehind);
  const rx = -p.ty;
  const ry = p.tx;
  car.x = p.x + rx * lateral;
  car.y = p.y + ry * lateral;
  car.heading = Math.atan2(p.ty, p.tx);
  car.vx = 0; car.vy = 0;
  car.speed = 0; car.lateralSpeed = 0;
  car.hint = p.index;
  car.arc = -arcBehind;
  car.lateral = lateral;
  car.progress = -arcBehind;
  car.lap = 1;
  car.lapStart = 0;
  car.lastLap = 0;
  car.bestLap = 0;
  car.finished = false;
  car.finishTime = 0;
  car.place = 0;
  car.drifting = false;
  car.offRoad = false;
  car.scraping = false;
  car.boostTimer = 0;
  car.boosting = false;
  car.slipping = false;
  car.draftLead = null;
  car.tyreWear = 0; // fresh tyres on the grid, every race
  car.damage = 0; // undamaged on the grid, every race
  car.pitTimer = 0; car.pitting = false; car.pitDone = false; car.inPitBox = false;
}

/** A boost pad was driven over: start (or refresh) the forward burst. */
export function triggerBoost(car) {
  car.boostTimer = BOOST.seconds;
  car.boosting = true;
}

/**
 * Advance one car by dt under `input` = { steer -1..1, throttle 0..1,
 * brake 0..1, handbrake bool }. `locked` holds the car still (countdown).
 * Returns nothing; read car.drifting / offRoad / scraping for effects.
 */
export function stepCar(car, track, input, dt, locked) {
  const spec = car.spec;
  car.scraping = false;
  if (locked) {
    car.vx = 0; car.vy = 0; car.speed = 0; car.lateralSpeed = 0;
    car.steerVisual += (input.steer - car.steerVisual) * Math.min(1, dt * 10);
    return;
  }

  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vl = car.vx * rx + car.vy * ry;

  const onRoad = Math.abs(car.lateral) <= ROAD_HALF_WIDTH;
  car.offRoad = !onRoad;

  // Boost-pad burst: a raised top speed and a hard push along the heading
  // while the timer runs. It only works on the road — grass kills it, so
  // the pad rewards the racing line, not a shortcut.
  if (car.boostTimer > 0) car.boostTimer = Math.max(0, car.boostTimer - dt);
  car.boosting = car.boostTimer > 0 && onRoad;
  // The slipstream's pull: a raised top speed while holding a rival's
  // wake on the road. A boost-pad burst outranks it when both apply.
  const draftScale = car.boosting ? BOOST.topScale : (car.slipping && onRoad ? SLIPSTREAM.topScale : 1);
  // Damage (damage.js): a battered car tops out lower and pulls
  // slower, so scrapes cost pace for the rest of the race — braking
  // early and staying off the wall keep full power to the flag.
  const topSpeed = spec.topSpeed * damageTopScale(car) * (onRoad ? 1 : PHYSICS.offRoadTopScale) * draftScale;
  // Pit limiter (pits.js): while service counts, the car may not pull
  // past pit speed — braking in earns the stop, blasting through the
  // box on the racing line never does.
  const cappedTop = car.pitting ? Math.min(topSpeed, PITS.pitSpeed) : topSpeed;

  // Engine, brake and reverse along the heading.
  if (input.throttle > 0 && vf < cappedTop) {
    vf += spec.accel * damageAccelScale(car) * input.throttle * dt * (1 - Math.max(0, vf) / (cappedTop * 1.6));
  }
  if (car.boosting && vf < cappedTop) {
    vf += BOOST.accel * dt * (1 - Math.max(0, vf) / (cappedTop * 1.6));
  }
  if (car.slipping && onRoad && !car.boosting && vf < cappedTop) {
    vf += SLIPSTREAM.accel * dt * (1 - Math.max(0, vf) / (cappedTop * 1.6));
  }
  if (input.brake > 0) {
    if (vf > 4) vf -= PHYSICS.brakeDecel * input.brake * dt;
    else vf = Math.max(-PHYSICS.reverseTop, vf - spec.accel * 0.6 * input.brake * dt);
  }
  if (input.handbrake && vf > 0) vf -= PHYSICS.handbrakeDrag * dt;

  // Drag: air, rolling, and the grass grabbing at the tyres.
  vf -= vf * PHYSICS.drag * dt;
  if (Math.abs(vf) > 0.01) vf -= Math.sign(vf) * PHYSICS.rollingDrag * dt;
  if (!onRoad) vf -= vf * PHYSICS.offRoadDrag * dt;
  if (input.throttle === 0 && input.brake === 0 && Math.abs(vf) < 3) vf = 0;

  // Steering turns the heading; authority fades a little at very high speed
  // but never vanishes, so a car nosed into the barrier can still turn out.
  const speedFactor = 0.3 + 0.7 * Math.min(1, Math.abs(vf) / 90);
  const authority = 1 - PHYSICS.steerSpeedFalloff * Math.min(1, Math.abs(vf) / spec.topSpeed);
  const turnRate = spec.turn * speedFactor * authority;
  car.heading += input.steer * turnRate * dt * (vf < 0 ? -1 : 1);
  car.steerVisual += (input.steer - car.steerVisual) * Math.min(1, dt * 10);

  // Grip kills sideways slide; the handbrake loosens it into a drift,
  // worn tyres (tyres.js) let the slide run longer late in a race, and
  // wet asphalt (weather.js, Lantern Pass in the rain) gives every car
  // less grip from the first lap — braking early matters more there.
  const grip = spec.grip * tyreGripScale(car) * wetGripScale(track) * (input.handbrake ? PHYSICS.handbrakeGripScale : 1) * (onRoad ? 1 : 0.7);
  vl *= Math.exp(-grip * dt);

  // Recompose the velocity in the frame it was decomposed in (the heading
  // BEFORE this step's steering). The heading has already turned above, so
  // next step the velocity points a little across the nose — that slip is
  // the drift. Grip is what pulls the velocity back in line over time.
  car.vx = fx * vf + rx * vl;
  car.vy = fy * vf + ry * vl;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = vf;
  car.lateralSpeed = vl;
  car.drifting = Math.abs(vl) > 42 && Math.abs(vf) > 80;

  // The barrier: clamp to the wall line, kill outward velocity, scrape speed.
  const loc = track.locate(car.x, car.y, car.hint);
  car.hint = loc.index;
  car.arc = loc.arc;
  car.lateral = loc.lateral;
  const wall = ROAD_HALF_WIDTH + BARRIER_OFFSET;
  if (Math.abs(loc.lateral) > wall) {
    const sign = Math.sign(loc.lateral);
    const wx = -loc.ty * sign;
    const wy = loc.tx * sign;
    car.x = loc.cx + wx * wall;
    car.y = loc.cy + wy * wall;
    const outward = car.vx * wx + car.vy * wy;
    if (outward > 0) {
      car.vx -= wx * outward;
      car.vy -= wy * outward;
    }
    // A real impact (fast outward velocity) scrubs speed hard; merely
    // sliding along the wall only grazes it, so the car can drive away.
    const keep = outward > 40 ? PHYSICS.wallSpeedKeep : 0.985;
    car.vx *= keep;
    car.vy *= keep;
    car.scraping = outward > 25;
    const reloc = track.locate(car.x, car.y, car.hint);
    car.hint = reloc.index;
    car.arc = reloc.arc;
    car.lateral = reloc.lateral;
  }
}
