// Circuit geometry: closed Catmull-Rom splines through hand-placed control
// points. Four circuits, and they play differently: Coral Bay is a flowing
// coastal lap (shore straight, sweeper, hairpin, S-curves), Dune Ridge is a
// stop-start desert lap (long back straight, a left-right chicane, a
// double-apex carousel), Lantern Pass is a tight night mountain lap in
// the rain (switchbacks and a summit hairpin that punish carrying too
// much speed, on wet asphalt that gives every car less grip — weather.js),
// Rustfall Mesa is a dusk canyon lap (a long mesa straight into a canyon
// hairpin, then gully esses and a sweeping descent). Each spline is sampled
// once into a centreline with arc length, tangent and curvature per sample;
// cars ask this module where the road is, never the other way round.
import { BRAKE_BOARDS, ROAD_HALF_WIDTH } from './config.js';

/**
 * The four circuits. `points` run clockwise from just before the start
 * line; the spline is rotated so arc 0 (the line) sits on the start
 * straight. `corners` name the turns shown on boards and the minimap, by
 * control point. `theme` recolours the ground so the laps read apart at a
 * glance — coast day, desert day, mountain night, canyon dusk. Lantern
 * Pass alone carries `wet: true`: it is raced in the rain (weather.js),
 * so its asphalt gives every car less grip than the three dry laps.
 */
export const TRACKS = [
  {
    name: 'Coral Bay Circuit',
    tagline: 'hairpin, esses & shore straight',
    points: [
      [440, 1360], [520, 1500], [1100, 1520], [1700, 1480], [2150, 1300],
      [2400, 1000], [2350, 620], [2050, 400], [1720, 430],
      [1620, 680], [1350, 560], [1050, 330], [700, 380],
      [480, 650], [380, 1050],
    ],
    corners: [
      { name: 'T1 Shore Sweeper', control: 4 },
      { name: 'T2 Lighthouse Hairpin', control: 8 },
      { name: 'T3 Coral Esses', control: 11 },
      { name: 'T4 Palm Descent', control: 13 },
    ],
    theme: { grass: '#2e7d46', grassDark: '#276b3c', sand: '#e6cf9a', water: '#2b7fb8' },
  },
  {
    name: 'Dune Ridge Circuit',
    tagline: 'chicane, carousel & back straight',
    points: [
      [500, 1400], [1100, 1420], [1800, 1400], [2300, 1250], [2500, 950],
      [2350, 700], [2000, 760], [1750, 560], [1900, 330], [1500, 250],
      [1100, 380], [850, 300], [600, 480], [750, 750], [480, 950], [380, 1200],
    ],
    corners: [
      { name: 'T1 Ridge Kink', control: 3 },
      { name: 'T2 Switchback Chicane', control: 6 },
      { name: 'T3 Carousel', control: 9 },
      { name: 'T4 Dune Descent', control: 13 },
    ],
    theme: { grass: '#8a9455', grassDark: '#75804a', sand: '#e8d5a8', water: '#c9b183' },
  },
  {
    name: 'Lantern Pass Circuit',
    tagline: 'switchbacks, summit hairpin & night rain',
    wet: true,
    points: [
      [500, 1450], [1100, 1480], [1750, 1450], [2200, 1300], [2350, 1050],
      [2150, 800], [1850, 900], [1650, 650], [1850, 420], [1500, 300],
      [1150, 420], [900, 280], [650, 450], [800, 700], [550, 900], [400, 1150],
    ],
    corners: [
      { name: 'T1 Lantern Kink', control: 4 },
      { name: 'T2 Switchback', control: 7 },
      { name: 'T3 Summit Hairpin', control: 11 },
      { name: 'T4 Night Descent', control: 14 },
    ],
    theme: { grass: '#1d3a2f', grassDark: '#162c23', sand: '#8a7a5c', water: '#1b3a5c' },
  },
  {
    name: 'Rustfall Mesa Circuit',
    tagline: 'canyon hairpin, gully esses & mesa straight',
    points: [
      [500, 1420], [1150, 1450], [1800, 1430], [2250, 1280], [2450, 980],
      [2300, 680], [1950, 600], [1750, 380], [1950, 220], [1500, 260],
      [1150, 420], [850, 300], [600, 480], [700, 780], [450, 1050], [380, 1250],
    ],
    corners: [
      { name: 'T1 Canyon Gate', control: 3 },
      { name: 'T2 Mesa Hairpin', control: 7 },
      { name: 'T3 Gully Esses', control: 10 },
      { name: 'T4 Sunset Descent', control: 13 },
    ],
    theme: { grass: '#7a4a3a', grassDark: '#633a2e', sand: '#e0b48a', water: '#4a3a6b' },
  },
];

export const SAMPLES_PER_SEGMENT = 44;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Brake boards for a sampled centreline: for each named corner, find its
 * tightest point (the apex a driver brakes for) and, when that corner's
 * allowed speed is slow enough to need real braking, stand distance
 * boards on the outside of the turn at the configured distances before
 * the apex. The allowed-speed rule matches the rival drivers' braking
 * (ai.js cornerSpeed: sqrt(260 / curvature)), so the boards mark the
 * braking zones the field actually uses — fast sweepers get none.
 */
export function buildBrakeBoards(points, length, corners) {
  const count = points.length;
  const boards = [];
  const indexNearArc = (arc) => {
    let a = arc % length;
    if (a < 0) a += length;
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid].arc <= a) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  for (const corner of corners) {
    // Samples are rotated so arc 0 is control point 1 (the start line).
    const markIndex = (((corner.control - 1) * SAMPLES_PER_SEGMENT) % count + count) % count;
    const markArc = points[markIndex].arc;
    // The apex: tightest curvature within 600 units either side of the mark.
    let apexIndex = markIndex;
    const from = indexNearArc(markArc - 600);
    const span = Math.floor(1200 / (length / count));
    for (let k = 0; k <= span; k += 2) {
      const i = (from + k) % count;
      if (points[i].curve > points[apexIndex].curve) apexIndex = i;
    }
    const apex = points[apexIndex];
    const allowed = Math.sqrt(260 / Math.max(apex.curve, 1e-9));
    if (allowed >= BRAKE_BOARDS.maxCornerSpeed) continue;
    // Outside of the turn from the bend's signed curvature at the apex:
    // the cross product of the tangents either side of it says which
    // way the road turns, and the boards stand opposite the turn's
    // centre. One sign per corner, applied at each board's own arc —
    // the lateral side stays the outside all the way through a bend.
    const before = points[(apexIndex - 8 + count) % count];
    const after = points[(apexIndex + 8) % count];
    const turn = before.tx * after.ty - before.ty * after.tx;
    const outside = turn >= 0 ? 1 : -1;
    BRAKE_BOARDS.distances.forEach((distance, d) => {
      boards.push({
        arc: apex.arc - distance,
        lateral: outside * (ROAD_HALF_WIDTH + BRAKE_BOARDS.sideOffset),
        label: BRAKE_BOARDS.labels[d],
        corner: corner.name,
        apexArc: apex.arc,
        cornerSpeed: Math.round(Math.max(80, allowed)),
      });
    });
  }
  return boards;
}

/** Build circuit `index` (0 = Coral Bay, 1 = Dune Ridge, 2 = Lantern Pass, 3 = Rustfall Mesa) as a sampled centreline. */
export function createTrack(index = 0) {
  const layout = TRACKS[((index % TRACKS.length) + TRACKS.length) % TRACKS.length];
  const CONTROL_POINTS = layout.points;
  const points = [];
  const n = CONTROL_POINTS.length;
  for (let seg = 0; seg < n; seg += 1) {
    const p0 = CONTROL_POINTS[(seg - 1 + n) % n];
    const p1 = CONTROL_POINTS[seg];
    const p2 = CONTROL_POINTS[(seg + 1) % n];
    const p3 = CONTROL_POINTS[(seg + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT);
      points.push({ x, y, arc: 0, tx: 1, ty: 0, curve: 0 });
    }
  }
  // Rotate so sample 0 (arc 0, the start/finish line) sits on the shore
  // straight at control point 1, not on the bend that feeds into it.
  const rotated = points.slice(SAMPLES_PER_SEGMENT).concat(points.slice(0, SAMPLES_PER_SEGMENT));
  points.length = 0;
  points.push(...rotated);
  const count = points.length;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % count];
    a.arc = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < count; i += 1) {
    const prev = points[(i - 2 + count) % count];
    const next = points[(i + 2) % count];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    points[i].tx = dx / m;
    points[i].ty = dy / m;
  }
  for (let i = 0; i < count; i += 1) {
    const a = points[(i - 4 + count) % count];
    const b = points[(i + 4) % count];
    const angA = Math.atan2(a.ty, a.tx);
    const angB = Math.atan2(b.ty, b.tx);
    const span = 8 * (length / count);
    points[i].curve = Math.abs(wrapAngle(angB - angA)) / span;
  }

  const spacing = length / count;

  // Boost pads sit on straights, never in a braking zone: one per third of
  // the lap, each on that third's straightest sample (lowest curvature), so
  // both circuits get three pads a driver can aim for on the racing line.
  // Samples within 280 units of the start line are skipped, so no pad sits
  // on the grid or the finish straight's first metres.
  const boostPads = [];
  for (let sector = 0; sector < 3; sector += 1) {
    const from = Math.floor((count * sector) / 3);
    const to = Math.floor((count * (sector + 1)) / 3);
    let best = -1;
    for (let i = from; i < to; i += 1) {
      const arc = points[i].arc;
      if (arc < 280 || arc > length - 280) continue;
      if (best === -1 || points[i].curve < points[best].curve) best = i;
    }
    if (best === -1) best = from;
    boostPads.push({ arc: points[best].arc, lateral: 0 });
  }

  /** Sample index nearest to (x, y), searching a window around `hint` first. */
  function nearestIndex(x, y, hint) {
    let best = -1;
    let bestDist = Infinity;
    const WINDOW = 36;
    for (let k = -WINDOW; k <= WINDOW; k += 1) {
      const i = (((hint + k) % count) + count) % count;
      const dx = points[i].x - x;
      const dy = points[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; best = i; }
    }
    if (bestDist > (ROAD_HALF_WIDTH * 3) ** 2) {
      for (let i = 0; i < count; i += 1) {
        const dx = points[i].x - x;
        const dy = points[i].y - y;
        const d = dx * dx + dy * dy;
        if (d < bestDist) { bestDist = d; best = i; }
      }
    }
    return best;
  }

  /** Where a car at (x, y) sits relative to the road: centreline point, signed lateral offset, arc. */
  function locate(x, y, hint) {
    const i = nearestIndex(x, y, hint);
    const p = points[i];
    const rx = -p.ty;
    const ry = p.tx;
    const lateral = (x - p.x) * rx + (y - p.y) * ry;
    const along = (x - p.x) * p.tx + (y - p.y) * p.ty;
    return { index: i, arc: p.arc + along, lateral, cx: p.x, cy: p.y, tx: p.tx, ty: p.ty, curve: p.curve };
  }

  /** Sample index whose arc is at or just before `arc` (samples are not evenly spaced). */
  function indexAtArc(arc) {
    let a = arc % length;
    if (a < 0) a += length;
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid].arc <= a) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Centreline point (with tangent and curvature) at a given arc length, wrapped. */
  function atArc(arc) {
    let a = arc % length;
    if (a < 0) a += length;
    const i = indexAtArc(a);
    const j = (i + 1) % count;
    const p = points[i];
    const q = points[j];
    const segLen = (j === 0 ? length : q.arc) - p.arc;
    const t = segLen > 0 ? (a - p.arc) / segLen : 0;
    return {
      x: p.x + (q.x - p.x) * t,
      y: p.y + (q.y - p.y) * t,
      tx: p.tx + (q.tx - p.tx) * t,
      ty: p.ty + (q.ty - p.ty) * t,
      curve: p.curve + (q.curve - p.curve) * t,
      index: i,
    };
  }

  /** The tightest curvature within `lookAhead` units ahead of `arc` — braking zones come from this. */
  function maxCurveAhead(arc, lookAhead) {
    let worst = 0;
    const steps = Math.max(1, Math.floor(lookAhead / spacing));
    const start = indexAtArc(arc);
    for (let k = 0; k <= steps; k += 3) {
      const c = points[(start + k) % count].curve;
      if (c > worst) worst = c;
    }
    return worst;
  }

  /** World bounds of the circuit, for the minimap and scenery. */
  function bounds() {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  }

  // Brake boards stand before the corners that need them (see
  // buildBrakeBoards): computed once here so the renderer only draws them.
  const brakeBoards = buildBrakeBoards(points, length, layout.corners);

  // Sector gates at a third and two-thirds of the lap (sectors.js times
  // the lap in three equal parts): computed once here so the renderer
  // only draws the gates and the minimap ticks.
  const sectorArcs = [length / 3, (length * 2) / 3];

  return {
    points, count, length, spacing, locate, atArc, maxCurveAhead, bounds, boostPads, brakeBoards, sectorArcs,
    halfWidth: ROAD_HALF_WIDTH,
    name: layout.name, tagline: layout.tagline, corners: layout.corners, theme: layout.theme,
    wet: Boolean(layout.wet),
  };
}
