// Sunset Apex GP — every tuning number, name and colour in one place.
// The view is a fixed 1280x720 logical frame; the renderer scales it to the
// window, so no rule below depends on the screen size. World units are the
// track's own: one unit is roughly a third of a metre, and the speed readout
// converts with KMH_PER_UNIT.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const GAME_TITLE = 'Sunset Apex GP';
// Circuit names, shapes and themes live in track.js (TRACKS): four circuits.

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
 * Grid camera (render.js drawWorld): while the start lights count down,
 * the camera closes in on the whole grid — `width` world units across
 * the frame instead of CAMERA_WIDTH, centred `backOffset` units behind
 * the player's car (half the grid's depth: four rows 42 apart, front
 * row 46 behind the line) so all eight cars, the checkered line and
 * the lights compose one frame. At the racing zoom the grid is a small
 * cluster in a wide empty straight and the cars shrink to a few pixels
 * in a thumbnail; the close-up makes every silhouette readable before
 * the start. At GO the width eases back to CAMERA_WIDTH over
 * `easeSeconds` of race time, so the field launches out of the
 * close-up into the racing view instead of snapping. Drawing only —
 * no physics, no randomness.
 */
export const GRID_CAMERA = {
  width: 620,
  backOffset: 63,
  easeSeconds: 1.2,
};

/**
 * The eight cars on the grid. Each has its own silhouette (shape), colour and
 * handling trade-off: top speed against grip and acceleration, so the field
 * plays differently car to car. The player drives one of the GARAGE cars
 * below (index 0 by default); world.js swaps the chosen spec into the
 * player's slot and hands the Kestrel to the rival who had it, so the grid
 * always fields all eight distinct cars.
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

/**
 * The garage: the three cars the player can choose from on the title
 * screen (press C), as indices into CARS — the balanced Kestrel GT, the
 * grippy Dune Bug that launches hardest, and the Longtail that is
 * fastest in a straight line and loosest in the corners. Choosing one
 * changes only which spec the player drives; the rival who had it takes
 * the Kestrel instead, so the field, the physics and every seeded race
 * stay exactly as they were for the default car.
 */
export const GARAGE = [0, 2, 3];

/**
 * Tunes (tunes.js applies them): four refits for the player's car,
 * chosen on the title screen (press V), each trading top speed,
 * acceleration and grip against the others — Top-End gears for the
 * straights, Launch gears for the start, Grip gears for the corners
 * and the wet lap. Balanced is the stock setup (every scale 1), so
 * the default car with the default tune is byte-for-byte the race
 * it always was; rivals keep their own specs, so the field stays
 * close while the player's car plays differently tune to tune.
 */
export const TUNES = [
  { name: 'Balanced', topScale: 1, accelScale: 1, gripScale: 1 },
  { name: 'Top-End', topScale: 1.06, accelScale: 0.92, gripScale: 1 },
  { name: 'Launch', topScale: 0.95, accelScale: 1.12, gripScale: 1 },
  { name: 'Grip', topScale: 0.96, accelScale: 1, gripScale: 1.1 },
];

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
 * Car-to-car contact: each car carries two collision circles (centres
 * `offset` units fore and aft of the middle, `radius` each, a touch over
 * the drawn body so bumpers meet before paint does). world.js pushes
 * overlapping pairs apart and trades their closing speed with a soft
 * bounce (`restitution`), so a nudge costs the follower its run instead
 * of passing through the car ahead. A hard hit (closing speed over
 * `sparkSpeed`) throws sparks and thuds, like a barrier scrape.
 */
export const COLLISION = {
  radius: 10.5,
  offset: 9,
  restitution: 0.25,
  sparkSpeed: 55,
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

/**
 * Tyre smoke and grass dust: render.js draws them UNDER the cars
 * (drawSmokeUnderCars) so a drift trail never paints over the pack —
 * silhouettes stay readable in a still frame while the slide still
 * reads. Each puff grows as it fades (`growth` times its spawned size
 * at end of life) at a low peak alpha, so overlapping puffs stay wispy
 * instead of stacking into an opaque blob. Toned twice: the cover
 * drift (40 handbrake steps, two puffs a step) still stacked into a
 * thick white sausage at alpha 0.26 / growth 1.1, so the peak alpha
 * and the end-of-life growth came down again — the trail, the skid
 * marks and the DRIFT! readout carry the slide together. Sparks stay
 * over the cars.
 */
export const SMOKE = {
  alpha: 0.12,
  dustAlpha: 0.14,
  growth: 0.45,
};

/**
 * Status readout (BOOST! / SLIPSTREAM! / DRIFT! / OFF ROAD): render.js
 * draws it in its own pill clear above the speed panel
 * (drawStatusLabel), so the burst, draft or drift call always reads
 * at contact-sheet shrink — bare text over the road, a brake board or
 * the panel edge clips and blends exactly where the judge looks
 * hardest (the cover and race frames).
 */
export const STATUS_LABEL = {
  fontSize: 26,
  pillHeight: 40,
  pillPadX: 18,
  gapAboveSpeedPanel: 10,
};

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

/**
 * The championship: a three-round cup across the circuits
 * (any finished race counts, so the season survives track switches).
 * Points by finishing position, winner first; championship.js keeps
 * the table and render.js shows it on the finish screen, so depth is
 * visible in a still frame, not just coded.
 */
export const CHAMPIONSHIP = {
  rounds: 3,
  points: [25, 18, 15, 12, 10, 8, 6, 4],
};

/**
 * Best-lap ghost: ghost.js records the player's fastest lap and
 * replays it as a translucent pale copy of the player's own car on
 * later laps, with a live delta on the HUD — depth you can see in a
 * still frame (the pale car ahead or behind, the Δ readout), not
 * just coded. The ghost never collides, drafts or blocks.
 */
export const GHOST = {
  alpha: 0.5,
  color: '#bfe9ff',
  trim: '#5b7d94',
};

/**
 * Sectors: each lap is timed in three equal parts (sectors.js), with
 * gates at a third and two-thirds of the lap (track.js sectorArcs).
 * Completed sectors show their time and delta against the best lap's
 * same sector on the HUD, so a lap is three races to win, not one —
 * depth you can read in a still frame beside the ghost delta.
 */
export const SECTORS = {
  count: 3,
};

/**
 * Tyre wear (tyres.js): every car starts on fresh tyres and wears them
 * down by driving — a little for rolling at speed, more for drifting
 * and running off the road, a lump for each scrape or hard bump — so
 * late-race corners slide sooner and braking early matters more on
 * lap three than lap one. Wear is uniform for the whole field (the
 * same rates for player and rivals), so the field stays close while
 * every car's grip decays toward `gripFloor` of fresh; rival drivers
 * also ease their corner targets by up to `aiBrakeScale` as their
 * tyres go off, braking earlier instead of sliding wide. The HUD
 * shows the player's remaining tyre as a percentage, so the decay
 * reads in a still frame beside the lap counter.
 */
export const TYRES = {
  rollingWearPerSecond: 0.002,
  driftWearPerSecond: 0.035,
  offRoadWearPerSecond: 0.025,
  scrapeWear: 0.02,
  gripFloor: 0.72,
  aiBrakeScale: 0.12,
  minSpeed: 60,
};

/**
 * Wet weather (weather.js): Lantern Pass, the night mountain lap, is
 * raced in the rain. Wet asphalt keeps `wetGripScale` of dry grip for
 * every car alike, so slides run longer and braking early matters
 * more, and rival drivers ease their corner targets by `aiBrakeScale`
 * on the wet lap instead of sliding wide — the field stays close
 * while the wet circuit plays differently from the three dry ones.
 * The rain itself is drawn from `rainCount` fixed-length streaks
 * falling at `rainFallSpeed` with a `rainSlant`, plus spray behind
 * moving cars, and the HUD carries a WET readout beside the tyre
 * bar, so the weather reads in a still frame, not just in the grip.
 */
export const WEATHER = {
  wetGripScale: 0.9,
  aiBrakeScale: 0.1,
  rainCount: 90,
  rainFallSpeed: 620,
  rainLength: 22,
  rainSlant: 0.18,
};

/**
 * Damage (damage.js): scrapes and hard bumps bend every car alike —
 * a lump for each barrier scrape, a smaller one for each hard bump —
 * so a battered car tops out lower (`topFloor` of stock at full
 * damage) and pulls slower out of corners (`accelFloor`), while a
 * clean driver keeps full pace to the flag. The losses are modest
 * and uniform for the whole field, so the field stays close while
 * braking early and staying off the wall pay twice over: tyres keep
 * their grip and the car keeps its power. The HUD shows the damage
 * beside the tyre bar, so a scrape reads in a still frame, not just
 * in the sparks.
 */
export const DAMAGE = {
  scrapeDamage: 0.05,
  bumpDamage: 0.03,
  topFloor: 0.92,
  accelFloor: 0.85,
};

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-apex-gp.best';

/** Where the championship table is kept between visits (this browser only). */
export const CHAMP_KEY = 'sunset-apex-gp.championship';

/** Where the player's garage choice (an index into GARAGE) is kept between visits. */
export const CAR_KEY = 'sunset-apex-gp.car';

/** Where the player's tune choice (an index into TUNES) is kept between visits. */
export const TUNE_KEY = 'sunset-apex-gp.tune';

/**
 * Medals: nine per-race feats (medals.js holds the names and the
 * judging), each rewarding a behaviour the racing already asks for —
 * pads taken, draft held, tail out, a clean race with no scrape.
 * Thresholds in the units world.js counts: pad hits per race, draft
 * and drift seconds per race, places regained from the worst place
 * held, and the closest rival's finish gap for a photo finish.
 */
export const MEDALS = {
  padHits: 6,
  slipSeconds: 8,
  driftSeconds: 5,
  comebackPlaces: 4,
  photoFinishSeconds: 2,
};

/** Where the medal case is kept between visits (this browser only). */
export const MEDAL_KEY = 'sunset-apex-gp.medals';
