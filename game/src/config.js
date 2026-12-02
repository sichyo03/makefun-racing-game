// Sunset Apex GP — every tuning number, name and colour in one place.
// The view is a fixed 1280x720 logical frame; the renderer scales it to the
// window, so no rule below depends on the screen size. World units are the
// track's own: one unit is roughly a third of a metre, and the speed readout
// converts with KMH_PER_UNIT.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const GAME_TITLE = 'Sunset Apex GP';
// Circuit names, shapes and themes live in track.js (TRACKS): two circuits.

/** A race is this many laps of the circuit; the finish line ends it. */
export const RACE_LAPS = 3;

/** Seconds of start lights before GO: 3, 2, 1, then green. */
export const COUNTDOWN_SECONDS = 3;

/** Road half-width in world units; the barrier sits a little beyond the kerb. */
export const ROAD_HALF_WIDTH = 58;
export const BARRIER_OFFSET = 30;

/** Speed readout conversion: world units per second to km/h. */
export const KMH_PER_UNIT = 0.55;

/** Camera zoom: world units shown across the 1280-wide frame. */
export const CAMERA_WIDTH = 980;

/**
 * The eight cars on the grid. Each has its own silhouette (shape), colour and
 * handling trade-off: top speed against grip and acceleration, so the field
 * plays differently car to car. Index 0 is the player's car.
 */
export const CARS = [
  { name: 'YOU · Kestrel GT', short: 'Kestrel', shape: 'wedge', color: '#ffd23f', trim: '#7a4d00', topSpeed: 425, accel: 210, grip: 7.5, turn: 2.35 },
  { name: 'Mara · Viper S', short: 'Viper', shape: 'coupe', color: '#e5534b', trim: '#5c1712', topSpeed: 445, accel: 195, grip: 6.2, turn: 2.15 },
  { name: 'Juno · Dune Bug', short: 'Buggy', shape: 'buggy', color: '#4fc3f7', trim: '#0d3d57', topSpeed: 395, accel: 235, grip: 8.6, turn: 2.6 },
  { name: 'Pax · Longtail', short: 'Longtail', shape: 'longtail', color: '#9b7bff', trim: '#35205e', topSpeed: 455, accel: 185, grip: 5.6, turn: 1.95 },
  { name: 'Rhea · Sprinter', short: 'Sprinter', shape: 'coupe', color: '#3ddc84', trim: '#0d4d2a', topSpeed: 415, accel: 225, grip: 7.0, turn: 2.45 },
  { name: 'Odo · Hauler', short: 'Hauler', shape: 'hauler', color: '#ff9f43', trim: '#6e3c07', topSpeed: 405, accel: 200, grip: 6.8, turn: 2.05 },
  { name: 'Ivy · Dart', short: 'Dart', shape: 'wedge', color: '#ff6b9d', trim: '#631e3a', topSpeed: 435, accel: 215, grip: 6.6, turn: 2.3 },
  { name: 'Sol · Arrow', short: 'Arrow', shape: 'arrow', color: '#e8ecf1', trim: '#39424f', topSpeed: 450, accel: 190, grip: 5.9, turn: 2.0 },
];

/** Car body size in world units (length along heading, width across). */
export const CAR_SIZE = { length: 36, width: 19 };

/** Physics constants shared by every car; per-car numbers live in CARS. */
export const PHYSICS = {
  brakeDecel: 340,
  reverseTop: 90,
  drag: 0.22,
  rollingDrag: 14,
  handbrakeGripScale: 0.16,
  handbrakeDrag: 60,
  offRoadDrag: 2.4,
  offRoadTopScale: 0.55,
  wallSpeedKeep: 0.55,
  steerSpeedFalloff: 0.35,
};

/**
 * Boost pads: glowing chevrons on the straights (placed by track.js on the
 * straightest sample of each third of the lap). Driving over one bursts
 * the car forward for `seconds` at a raised top speed — speed you can see
 * in the frame, earned by taking the racing line through the pad.
 */
export const BOOST = {
  seconds: 1.4,
  topScale: 1.18,
  accel: 300,
  padArcHalf: 34,
  padLatHalf: 42,
};

/**
 * Slipstream: tuck in close behind a rival on a straight and the wake
 * pulls you along — a raised top speed and a steady push while you hold
 * the draft, weaker than a boost pad so the pads still matter. world.js
 * finds the car ahead (progress gap + lateral window); car.js applies
 * the pull. Road only, like the pads: grass breaks the draft.
 */
export const SLIPSTREAM = {
  minGap: 38,
  maxGap: 190,
  latWindow: 24,
  minSpeed: 150,
  topScale: 1.10,
  accel: 150,
};

/**
 * Brake boards: trackside distance boards before corners that truly need
 * braking. track.js finds each named corner's tightest point and boards it
 * only when that corner's allowed speed (the same curvature rule the rival
 * drivers brake by) is well under top speed, so fast sweepers stay bare.
 * World units are roughly a third of a metre, so the boards stand 300 and
 * 150 units out — labelled 100 and 50, metres to the apex.
 */
export const BRAKE_BOARDS = {
  distances: [300, 150],
  labels: ['100', '50'],
  sideOffset: 78,
  maxCornerSpeed: 300,
};

/** How hard the rubber band pulls a rival toward the player's pace. */
export const RUBBER_BAND = { range: 900, strength: 0.16, min: 0.82, max: 1.18 };

/** Particle pool: smoke, dust, sparks and skid marks share one budget. */
export const PARTICLE_POOL = 900;
export const SKID_POOL = 700;

export const PALETTE = {
  backdrop: '#0b1020',
  grass: '#2e7d46',
  grassDark: '#276b3c',
  sand: '#e6cf9a',
  water: '#2b7fb8',
  asphalt: '#3a3f47',
  asphaltEdge: '#2c3038',
  kerbRed: '#d64541',
  kerbWhite: '#f2f2f2',
  line: '#e8e8e8',
  panel: '#101827',
  panelEdge: '#2c3e5d',
  text: '#f4f6fb',
  muted: '#a7b3c7',
  accent: '#ffd23f',
  green: '#3ddc84',
  red: '#e5534b',
  amber: '#ffb02e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-apex-gp.best';
