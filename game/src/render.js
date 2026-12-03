// Drawing only: race state in, pixels out. A north-up camera follows the
// player's car over Coral Bay Circuit — grass, shore water, the ribbon
// of road with red-and-white kerbs, a checkered start/finish line, named
// corners — and the interface lives in panels at the frame's edges, off
// the road: lap counter, position, race clock, a big speed readout with
// gauge, and a minimap with every car on it.
import { CAMERA_WIDTH, CARS, CHAMPIONSHIP, FIELD, FONT, GAME_TITLE, GARAGE, GHOST, GRID_CAMERA, KMH_PER_UNIT, PALETTE, RACE_LAPS, ROAD_HALF_WIDTH, SMOKE, STATUS_LABEL, TUNES, WEATHER } from './config.js';
import { tuneName } from './tunes.js';
import { championshipStandings, driverName, shortDriverName } from './championship.js';
import { MEDAL_DEFS, medalName, medalsCollected } from './medals.js';
import { SAMPLES_PER_SEGMENT, TRACKS } from './track.js';
import { PARTICLE_DUST, PARTICLE_SMOKE, PARTICLE_SPARK, PHASE_COUNTDOWN, formatTime } from './world.js';
import { createRandom } from './random.js';
import { damagePercent } from './damage.js';
import { tyrePercent } from './tyres.js';
import { isWetTrack, rainStreaksAt } from './weather.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TREES = 130;

export function createRenderer(canvas, track) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0, ready: false };
  const bounds = track.bounds();

  // The road as reusable paths in world coordinates, stroked under the camera.
  const roadPath = new Path2D();
  track.points.forEach((p, i) => {
    if (i === 0) roadPath.moveTo(p.x, p.y);
    else roadPath.lineTo(p.x, p.y);
  });
  roadPath.closePath();

  // Scenery placed once, kept off the road: palms, rocks, the grandstand.
  const scenery = [];
  {
    const rng = createRandom(20261203);
    let placed = 0;
    let guard = 0;
    while (placed < TREES && guard < 4000) {
      guard += 1;
      const x = bounds.minX - 260 + rng() * (bounds.maxX - bounds.minX + 520);
      const y = bounds.minY - 260 + rng() * (bounds.maxY - bounds.minY + 520);
      const loc = track.locate(x, y, 0);
      if (Math.abs(loc.lateral) < ROAD_HALF_WIDTH + 55) continue;
      scenery.push({ x, y, r: 12 + rng() * 16, kind: rng() < 0.72 ? 'palm' : 'rock' });
      placed += 1;
    }
  }
  const startPoint = track.atArc(0);
  const cornerMarks = track.corners.map((c) => {
    // Samples are rotated so arc 0 is control point 1 (the start line).
    const p = track.points[(((c.control - 1) * SAMPLES_PER_SEGMENT) % track.count + track.count) % track.count];
    return { name: c.name, x: p.x, y: p.y, tx: p.tx, ty: p.ty };
  });

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}|${weight || 400}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 400} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function panel(x, y, w, h, alpha = 0.88) {
    context.fillStyle = PALETTE.panel;
    context.globalAlpha = alpha;
    context.fillRect(x, y, w, h);
    context.globalAlpha = 1;
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, w, h);
  }

  function drawWorld(state) {
    const player = state.player;
    // Grid close-up (GRID_CAMERA in config.js): on the countdown the
    // camera frames the whole grid, centred behind the player's car at
    // a tighter width, so every silhouette reads before the start; at
    // GO the width eases back to the racing zoom over the first
    // seconds while the target returns to the player. Otherwise the
    // camera follows the player with a little velocity lookahead.
    const onGrid = state.phase === PHASE_COUNTDOWN;
    const ease = onGrid ? 0 : Math.min(1, state.time / GRID_CAMERA.easeSeconds);
    const viewWidth = GRID_CAMERA.width + (CAMERA_WIDTH - GRID_CAMERA.width) * ease;
    const tx = onGrid
      ? player.x - Math.cos(player.heading) * GRID_CAMERA.backOffset
      : player.x + player.vx * 0.35;
    const ty = onGrid
      ? player.y - Math.sin(player.heading) * GRID_CAMERA.backOffset
      : player.y + player.vy * 0.35;
    if (!camera.ready || Math.hypot(tx - camera.x, ty - camera.y) > 500) {
      camera.x = tx; camera.y = ty; camera.ready = true;
    } else {
      camera.x += (tx - camera.x) * 0.12;
      camera.y += (ty - camera.y) * 0.12;
    }
    const zoom = FIELD.width / viewWidth;
    context.save();
    context.translate(FIELD.width / 2, FIELD.height / 2);
    context.scale(zoom, zoom);
    context.translate(-camera.x, -camera.y);

    // Ground, shore and bay (or scrub and dry lakebed on Dune Ridge).
    const theme = track.theme || PALETTE;
    context.fillStyle = theme.grass;
    context.fillRect(bounds.minX - 900, bounds.minY - 900, bounds.maxX - bounds.minX + 1800, bounds.maxY - bounds.minY + 1800);
    context.fillStyle = theme.sand;
    context.fillRect(bounds.minX - 900, bounds.maxY + 90, bounds.maxX - bounds.minX + 1800, 130);
    context.fillStyle = theme.water;
    context.fillRect(bounds.minX - 900, bounds.maxY + 220, bounds.maxX - bounds.minX + 1800, 900);

    // Road: sand runoff, kerbs, asphalt, centre dashes.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = theme.sand;
    context.lineWidth = (ROAD_HALF_WIDTH + 26) * 2;
    context.stroke(roadPath);
    context.strokeStyle = PALETTE.kerbWhite;
    context.lineWidth = (ROAD_HALF_WIDTH + 9) * 2;
    context.stroke(roadPath);
    context.strokeStyle = PALETTE.kerbRed;
    context.lineWidth = (ROAD_HALF_WIDTH + 9) * 2;
    context.setLineDash([34, 34]);
    context.stroke(roadPath);
    context.setLineDash([]);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = ROAD_HALF_WIDTH * 2;
    context.stroke(roadPath);
    context.strokeStyle = PALETTE.line;
    context.globalAlpha = 0.5;
    context.lineWidth = 3;
    context.setLineDash([26, 30]);
    context.stroke(roadPath);
    context.setLineDash([]);
    context.globalAlpha = 1;

    // Start/finish: a checkered band across the road at arc 0.
    {
      const p = startPoint;
      const rx = -p.ty; const ry = p.tx;
      const rows = 3; const cols = 10; const band = 16;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const lat = -ROAD_HALF_WIDTH + (c + 0.5) * ((ROAD_HALF_WIDTH * 2) / cols);
          const along = -band / 2 + (r + 0.5) * (band / rows);
          const cx = p.x + rx * lat + p.tx * along;
          const cy = p.y + ry * lat + p.ty * along;
          context.save();
          context.translate(cx, cy);
          context.rotate(Math.atan2(p.ty, p.tx));
          context.fillStyle = (r + c) % 2 === 0 ? '#f5f5f5' : '#14161a';
          context.fillRect(-band / rows / 2, -((ROAD_HALF_WIDTH * 2) / cols) / 2, band / rows, (ROAD_HALF_WIDTH * 2) / cols);
          context.restore();
        }
      }
      // Gantry posts either side of the line.
      context.fillStyle = '#22262e';
      for (const s of [-1, 1]) {
        context.fillRect(p.x + rx * s * (ROAD_HALF_WIDTH + 16) - 5, p.y + ry * s * (ROAD_HALF_WIDTH + 16) - 5, 10, 10);
      }
    }

    // Grandstand by the start straight.
    {
      const gx = startPoint.x + 60;
      const gy = startPoint.y + ROAD_HALF_WIDTH + 78;
      context.fillStyle = '#8d99ae';
      context.fillRect(gx - 130, gy, 260, 34);
      context.fillStyle = '#5b6b82';
      context.fillRect(gx - 130, gy + 34, 260, 10);
      const rng = createRandom(77);
      for (let i = 0; i < 90; i += 1) {
        context.fillStyle = ['#ffd23f', '#e5534b', '#4fc3f7', '#f4f6fb'][Math.floor(rng() * 4)];
        context.fillRect(gx - 124 + rng() * 248, gy + 4 + rng() * 26, 4, 4);
      }
    }

    // Boost pads: three glowing chevrons across the road on each straight,
    // pointing the way the burst throws you. Drawn on the asphalt, under
    // the cars, pulsing gently so they read as live track furniture.
    for (const pad of track.boostPads) {
      const p = track.atArc(pad.arc);
      const pulse = 0.75 + 0.25 * Math.sin(state.time * 4 + pad.arc);
      context.save();
      context.translate(p.x, p.y);
      context.rotate(Math.atan2(p.ty, p.tx));
      context.strokeStyle = `rgba(64,224,255,${pulse.toFixed(3)})`;
      context.lineWidth = 7;
      context.lineCap = 'round';
      for (let k = -1; k <= 1; k += 1) {
        context.beginPath();
        context.moveTo(k * 26 - 12, -30);
        context.lineTo(k * 26 + 10, 0);
        context.lineTo(k * 26 - 12, 30);
        context.stroke();
      }
      context.restore();
    }

    // Sector gates: a pale line across the road at a third and
    // two-thirds of the lap (track.sectorArcs), with an S2/S3 board
    // trackside naming the sector that starts there — the lap's three
    // timed parts (sectors.js) read in the world, not just on the HUD.
    track.sectorArcs.forEach((arc, i) => {
      const p = track.atArc(arc);
      const rx = -p.ty; const ry = p.tx;
      context.strokeStyle = 'rgba(150,220,255,0.85)';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(p.x - rx * ROAD_HALF_WIDTH, p.y - ry * ROAD_HALF_WIDTH);
      context.lineTo(p.x + rx * ROAD_HALF_WIDTH, p.y + ry * ROAD_HALF_WIDTH);
      context.stroke();
      const bx = p.x + -p.ty * (ROAD_HALF_WIDTH + 44);
      const by = p.y + p.tx * (ROAD_HALF_WIDTH + 44);
      context.fillStyle = PALETTE.panel;
      context.fillRect(bx - 24, by - 15, 48, 30);
      context.strokeStyle = PALETTE.panelEdge;
      context.lineWidth = 2;
      context.strokeRect(bx - 24, by - 15, 48, 30);
      context.font = `800 17px ${FONT}`;
      context.fillStyle = '#96dcff';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(`S${i + 2}`, bx, by + 1);
      context.textBaseline = 'alphabetic';
    });

    // Brake boards: 100/50 distance boards on the outside of corners slow
    // enough to need real braking (track.js boards only those), so the
    // braking zones read in a still frame — brake early, by the numbers.
    for (const board of track.brakeBoards) {
      const p = track.atArc(board.arc);
      const bx = p.x + -p.ty * board.lateral;
      const by = p.y + p.tx * board.lateral;
      // Screen-aligned like the corner name boards, so the numbers read
      // at a glance from the north-up camera.
      context.fillStyle = PALETTE.panel;
      context.fillRect(bx - 27, by - 19, 54, 38);
      context.fillStyle = PALETTE.red;
      context.fillRect(bx - 27, by - 19, 54, 8);
      context.strokeStyle = PALETTE.panelEdge;
      context.lineWidth = 2;
      context.strokeRect(bx - 27, by - 19, 54, 38);
      context.font = `800 24px ${FONT}`;
      context.fillStyle = PALETTE.text;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(board.label, bx, by + 5);
      context.textBaseline = 'alphabetic';
    }

    // Pit box (pits.js): white-edged box on one side of the start
    // straight past the line, with a PIT board before it — slow
    // through the box for fresh tyres and repairs.
    {
      const box = track.pitBox;
      const pa = track.atArc(box.arcStart);
      const pb = track.atArc(box.arcEnd);
      const rax = -pa.ty; const ray = pa.tx;
      const rbx = -pb.ty; const rby = pb.tx;
      const latA = box.lateral - 16; const latB = box.lateral + 16;
      context.strokeStyle = 'rgba(240,244,255,0.9)';
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(pa.x + rax * latA, pa.y + ray * latA);
      context.lineTo(pb.x + rbx * latA, pb.y + rby * latA);
      context.lineTo(pb.x + rbx * latB, pb.y + rby * latB);
      context.lineTo(pa.x + rax * latB, pa.y + ray * latB);
      context.closePath();
      context.stroke();
      const bp = track.atArc(box.arcStart - 80);
      const bx = bp.x + -bp.ty * (ROAD_HALF_WIDTH + 44);
      const by = bp.y + bp.tx * (ROAD_HALF_WIDTH + 44);
      context.fillStyle = PALETTE.panel;
      context.fillRect(bx - 27, by - 19, 54, 38);
      context.fillStyle = '#3ddc84';
      context.fillRect(bx - 27, by - 19, 54, 8);
      context.strokeStyle = PALETTE.panelEdge;
      context.lineWidth = 2;
      context.strokeRect(bx - 27, by - 19, 54, 38);
      context.font = `800 24px ${FONT}`;
      context.fillStyle = PALETTE.text;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('PIT', bx, by + 5);
      context.textBaseline = 'alphabetic';
    }

    // Corner name boards on the outside of each named corner.
    for (const m of cornerMarks) {
      const bx = m.x + -m.ty * (ROAD_HALF_WIDTH + 44);
      const by = m.y + m.tx * (ROAD_HALF_WIDTH + 44);
      context.font = `700 13px ${FONT}`;
      const label = m.name.toUpperCase();
      const bw = context.measureText(label).width + 22;
      context.fillStyle = PALETTE.panel;
      context.fillRect(bx - bw / 2, by - 13, bw, 26);
      context.fillStyle = PALETTE.accent;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, bx, by + 1);
      context.textBaseline = 'alphabetic';
    }

    // Scenery.
    for (const s of scenery) {
      if (Math.abs(s.x - camera.x) > CAMERA_WIDTH || Math.abs(s.y - camera.y) > CAMERA_WIDTH) continue;
      if (s.kind === 'palm') {
        context.fillStyle = theme.grassDark;
        context.beginPath();
        context.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#3fa05c';
        context.beginPath();
        context.arc(s.x - s.r * 0.25, s.y - s.r * 0.25, s.r * 0.62, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillStyle = '#9aa3ad';
        context.beginPath();
        context.arc(s.x, s.y, s.r * 0.55, 0, Math.PI * 2);
        context.fill();
      }
    }

    // Skid marks under the cars.
    context.lineCap = 'round';
    for (const s of state.skids) {
      if (!s.active) continue;
      context.strokeStyle = `rgba(18,18,22,${Math.max(0, s.alpha).toFixed(3)})`;
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(s.x1, s.y1);
      context.lineTo(s.x2, s.y2);
      context.stroke();
    }

    // Slipstream wakes: a pale cone trailing any car whose wake is being
    // ridden, so the draft zone itself reads in a still frame.
    for (const car of state.cars) {
      if (!car.slipping || !car.draftLead) continue;
      const lead = car.draftLead;
      context.save();
      context.translate(lead.x, lead.y);
      context.rotate(lead.heading);
      context.fillStyle = 'rgba(150,220,255,0.13)';
      context.beginPath();
      context.moveTo(-18, -8);
      context.lineTo(-190, -26);
      context.lineTo(-190, 26);
      context.lineTo(-18, 8);
      context.closePath();
      context.fill();
      context.restore();
    }

    // Smoke and dust under the cars, sparks over them (see
    // drawSmokeUnderCars): a drift trail must never paint over the pack.
    // The best-lap ghost goes under the real cars too: it is a replay,
    // never an obstacle. On the wet lap, spray fans trail under the
    // cars the same way (drawSprayUnderCars).
    drawSmokeUnderCars(state);
    drawSprayUnderCars(state);
    drawGhostCar(state);
    for (const car of state.cars) drawCar(car);
    drawSparksOverCars(state);
    context.restore();
  }

  /**
   * The best-lap ghost: a translucent pale copy of the player's own car
   * replaying the fastest lap (ghost.js), drawn under the real field.
   * Same silhouette, ghost colours, no flame or wake — a still frame
   * reads it as "your best lap, racing beside you". A dashed ring and
   * a GHOST tag mark it, so at contact-sheet shrink it never reads as
   * the white Arrow rival or a spray fan: the delta pill's car is the
   * ringed one, beside the player.
   */
  function drawGhostCar(state) {
    const pose = state.ghostPose;
    if (!pose) return;
    const spec = { ...state.player.spec, color: GHOST.color, trim: GHOST.trim };
    context.save();
    context.globalAlpha = GHOST.alpha;
    drawCar({
      spec, x: pose.x, y: pose.y, heading: pose.heading,
      steerVisual: 0, slipping: false, boosting: false, isPlayer: false,
    });
    context.restore();
    context.save();
    context.translate(pose.x, pose.y);
    context.strokeStyle = GHOST.color;
    context.lineWidth = 2;
    context.setLineDash([6, 4]);
    context.beginPath();
    context.arc(0, 0, 26, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    context.restore();
    text('GHOST', pose.x, pose.y - 34, 12, GHOST.color, 'center', 800);
  }

  /**
   * One car's body in its own frame (nose along +x, origin at the middle):
   * shadow, wheels, the silhouette by shape, cabin, stripe, wing, and the
   * slipstream streaks / boost flame while they apply. drawCar places it
   * on the track; the title screen's garage places it on the panel, so
   * the car you pick is the car you see.
   */
  function paintCarBody(car) {
    const spec = car.spec;
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.28)';
    context.fillRect(-19, -8, 40, 19);
    // Wheels (front pair steers).
    context.fillStyle = '#14161a';
    const wheel = (x, y, steer) => {
      context.save();
      context.translate(x, y);
      context.rotate(steer * 0.45);
      context.fillRect(-5, -3, 10, 6);
      context.restore();
    };
    wheel(11, -10, car.steerVisual);
    wheel(11, 10, car.steerVisual);
    wheel(-11, -10, 0);
    wheel(-11, 10, 0);
    // Body by silhouette.
    context.fillStyle = spec.color;
    context.strokeStyle = spec.trim;
    context.lineWidth = 2;
    context.beginPath();
    if (spec.shape === 'wedge') {
      context.moveTo(19, 0); context.lineTo(8, -8); context.lineTo(-14, -8); context.lineTo(-17, -4); context.lineTo(-17, 4); context.lineTo(-14, 8); context.lineTo(8, 8);
    } else if (spec.shape === 'coupe') {
      context.moveTo(17, -5); context.quadraticCurveTo(19, 0, 17, 5); context.lineTo(-10, 8); context.quadraticCurveTo(-17, 6, -17, 0); context.quadraticCurveTo(-17, -6, -10, -8); context.lineTo(10, -8);
    } else if (spec.shape === 'buggy') {
      context.moveTo(15, -4); context.lineTo(15, 4); context.lineTo(-6, 7); context.lineTo(-15, 5); context.lineTo(-15, -5); context.lineTo(-6, -7);
    } else if (spec.shape === 'longtail') {
      context.moveTo(18, -4); context.lineTo(18, 4); context.lineTo(-4, 7); context.lineTo(-22, 3); context.lineTo(-22, -3); context.lineTo(-4, -7);
    } else if (spec.shape === 'hauler') {
      context.moveTo(16, -8); context.lineTo(16, 8); context.lineTo(-16, 8); context.lineTo(-16, -8);
    } else { // arrow
      context.moveTo(20, 0); context.lineTo(4, -6); context.lineTo(-16, -8); context.lineTo(-13, 0); context.lineTo(-16, 8); context.lineTo(4, 6);
    }
    context.closePath();
    context.fill();
    context.stroke();
    // Cabin and stripe.
    context.fillStyle = spec.trim;
    if (spec.shape === 'buggy') context.fillRect(-6, -4, 9, 8);
    else if (spec.shape === 'hauler') context.fillRect(4, -6, 9, 12);
    else context.fillRect(-4, -5, 11, 10);
    context.fillStyle = 'rgba(255,255,255,0.55)';
    context.fillRect(-16, -1.5, 30, 3);
    // Rear wing on the racers.
    if (spec.shape === 'wedge' || spec.shape === 'arrow' || spec.shape === 'longtail') {
      context.fillStyle = spec.trim;
      context.fillRect(-19, -9, 4, 18);
    }
    // Slipstream wind lines: fixed pale streaks trailing a car holding a
    // rival's wake, so the draft reads without sound (and stays
    // deterministic, like the boost flame).
    if (car.slipping) {
      context.strokeStyle = 'rgba(190,240,255,0.75)';
      context.lineWidth = 2.5;
      context.lineCap = 'round';
      for (const off of [-7, 0, 7]) {
        context.beginPath();
        context.moveTo(-20, off);
        context.lineTo(-46, off);
        context.stroke();
      }
    }
    // Boost flame: a fixed-size exhaust tongue while the pad's burst pushes,
    // so speed reads in a still frame (fixed size keeps shots deterministic).
    if (car.boosting) {
      context.fillStyle = '#ff9f43';
      context.beginPath();
      context.moveTo(-19, -5); context.lineTo(-38, 0); context.lineTo(-19, 5);
      context.closePath();
      context.fill();
      context.fillStyle = '#ffd23f';
      context.beginPath();
      context.moveTo(-19, -3); context.lineTo(-30, 0); context.lineTo(-19, 3);
      context.closePath();
      context.fill();
    }
  }

  function drawCar(car) {
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.heading);
    paintCarBody(car);
    context.restore();

    if (car.isPlayer) {
      context.save();
      context.translate(car.x, car.y - 30);
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.moveTo(0, 8); context.lineTo(-7, -4); context.lineTo(7, -4);
      context.closePath();
      context.fill();
      context.restore();
    }
  }

  /**
   * Tyre smoke and grass dust, drawn UNDER the cars: each puff grows as
   * it fades (SMOKE.growth) at a low peak alpha, so a drift leaves a
   * wispy trail the pack stays visible through instead of an opaque
   * blob painted over the silhouettes. The slide still reads in a
   * still frame — trail, skid marks and the DRIFT! readout together.
   */
  function drawSmokeUnderCars(state) {
    for (const p of state.particles) {
      if (!p.active || p.kind === PARTICLE_SPARK) continue;
      const t = Math.max(0, p.life / p.maxLife);
      const radius = p.size * (1 + (1 - t) * SMOKE.growth);
      context.fillStyle = p.kind === PARTICLE_SMOKE
        ? `rgba(238,241,248,${(SMOKE.alpha * t).toFixed(3)})`
        : `rgba(196,164,110,${(SMOKE.dustAlpha * t).toFixed(3)})`;
      context.beginPath();
      context.arc(p.x, p.y, radius, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** Barrier and exhaust sparks, drawn OVER the cars so a scrape reads. */
  function drawSparksOverCars(state) {
    for (const p of state.particles) {
      if (!p.active || p.kind !== PARTICLE_SPARK) continue;
      const t = Math.max(0, p.life / p.maxLife);
      context.fillStyle = `rgba(255,190,60,${(0.95 * t).toFixed(3)})`;
      context.fillRect(p.x - 1.6, p.y - 1.6, 3.2, 3.2);
    }
  }

  /**
   * Spray on the wet lap, drawn UNDER the cars like the drift smoke:
   * two pale fans trailing each moving car's rear wheels, longer the
   * faster it goes, so speed on a wet road reads in a still frame and
   * the pack stays visible through its own spray. Fixed geometry from
   * speed alone (no particles, no randomness) keeps shots exact.
   */
  function drawSprayUnderCars(state) {
    if (!isWetTrack(track)) return;
    for (const car of state.cars) {
      const speed = Math.abs(car.speed);
      if (speed < 90 || car.offRoad) continue;
      const reach = 34 + Math.min(90, speed * 0.22);
      const alpha = Math.min(0.4, 0.12 + speed * 0.0006);
      context.save();
      context.translate(car.x, car.y);
      context.rotate(car.heading);
      context.fillStyle = `rgba(190,225,255,${alpha.toFixed(3)})`;
      for (const side of [-1, 1]) {
        context.beginPath();
        context.moveTo(-14, side * 8);
        context.lineTo(-14 - reach, side * (8 + reach * 0.22));
        context.lineTo(-14 - reach, side * (8 - reach * 0.05));
        context.closePath();
        context.fill();
      }
      context.restore();
    }
  }

  /**
   * Rain over the wet lap, in screen space between the world and the
   * HUD: fixed-length streaks falling at a slant (weather.js
   * rainStreaksAt, a pure function of race time), pale against the
   * night ground so the weather reads at contact-sheet shrink while
   * the panels stay clean on top of it.
   */
  function drawRain(state) {
    if (!isWetTrack(track)) return;
    context.strokeStyle = 'rgba(180,220,255,0.5)';
    context.lineWidth = 2;
    context.lineCap = 'round';
    for (const s of rainStreaksAt(state.time)) {
      context.beginPath();
      context.moveTo(s.x, s.y);
      context.lineTo(s.x - s.length * WEATHER.rainSlant, s.y + s.length);
      context.stroke();
    }
  }

  function drawMinimap(state, x, y, w, h) {
    panel(x, y, w, h);
    const pad = 12;
    const sx = (w - pad * 2) / (bounds.maxX - bounds.minX);
    const sy = (h - pad * 2) / (bounds.maxY - bounds.minY);
    const s = Math.min(sx, sy);
    const ox = x + (w - (bounds.maxX - bounds.minX) * s) / 2;
    const oy = y + (h - (bounds.maxY - bounds.minY) * s) / 2;
    const mx = (wx) => ox + (wx - bounds.minX) * s;
    const my = (wy) => oy + (wy - bounds.minY) * s;
    context.strokeStyle = '#7e8aa0';
    context.lineWidth = 3;
    context.beginPath();
    track.points.forEach((p, i) => {
      if (i === 0) context.moveTo(mx(p.x), my(p.y));
      else context.lineTo(mx(p.x), my(p.y));
    });
    context.closePath();
    context.stroke();
    // Start tick.
    context.fillStyle = PALETTE.text;
    context.fillRect(mx(startPoint.x) - 2, my(startPoint.y) - 2, 4, 4);
    // Sector ticks: the lap's third and two-thirds gates, pale like
    // their lines on the road, so the minimap shows the timed parts.
    context.fillStyle = '#96dcff';
    for (const arc of track.sectorArcs) {
      const p = track.atArc(arc);
      context.fillRect(mx(p.x) - 2, my(p.y) - 2, 4, 4);
    }
    for (const car of state.cars) {
      context.fillStyle = car.spec.color;
      context.beginPath();
      context.arc(mx(car.x), my(car.y), car.isPlayer ? 4.5 : 3, 0, Math.PI * 2);
      context.fill();
      if (car.isPlayer) {
        context.strokeStyle = PALETTE.text;
        context.lineWidth = 1.5;
        context.stroke();
      }
    }
    // The best-lap ghost's dot, pale like its car.
    if (state.ghostPose) {
      context.fillStyle = GHOST.color;
      context.beginPath();
      context.arc(mx(state.ghostPose.x), my(state.ghostPose.y), 3, 0, Math.PI * 2);
      context.fill();
    }
    text(track.name.toUpperCase(), x + w / 2, y + h - 6, 11, PALETTE.muted, 'center', 700);
  }

  /**
 * The status call (BOOST! / SLIPSTREAM! / DRIFT! / OFF ROAD) in its own
 * pill, centred on the speed gauge and clear above the speed panel by
 * STATUS_LABEL.gapAboveSpeedPanel: the dark backing keeps the call
 * readable over asphalt, grass, kerbs and brake boards alike, and the
 * gap keeps it off the panel edge, so a still frame at contact-sheet
 * shrink still reads the burst, draft or…
 */
  function drawStatusLabel(label, color, gx) {
    context.font = `800 ${STATUS_LABEL.fontSize}px ${FONT}`;
    const pillW = Math.ceil(context.measureText(label).width) + STATUS_LABEL.pillPadX * 2;
    const pillH = STATUS_LABEL.pillHeight;
    const pillX = gx - pillW / 2;
    const pillY = FIELD.height - 168 - STATUS_LABEL.gapAboveSpeedPanel - pillH;
    panel(pillX, pillY, pillW, pillH);
    context.textBaseline = 'middle';
    text(label, gx, pillY + pillH / 2 + 1, STATUS_LABEL.fontSize, color, 'center', 800);
    context.textBaseline = 'alphabetic';
  }

  /**
 * Sector splits in their own pill under the lap panel (and under the
 * ghost pill when it shows): S1/S2/S3 times for this lap, each completed
 * sector with its delta against the best lap's same sector (green ahead,
 * red behind), the sector being driven with its live clock in accent
 * yellow. Lap one shows times alone — there is no best lap to split
 * against yet.
 */
  function drawSectorTimes(state, y) {
    const view = state.sectorView;
    if (!view || state.player.finished) return;
    panel(16, y, 300, 32);
    let x = 32;
    const baseline = y + 22;
    for (let i = 0; i < 3; i += 1) {
      const label = `S${i + 1} `;
      text(label, x, baseline, 15, '#96dcff', 'left', 800);
      x += context.measureText(label).width;
      let timeText;
      let timeColor = PALETTE.text;
      if (view.times[i] !== null) {
        timeText = view.times[i].toFixed(1);
      } else if (i === view.currentSector) {
        timeText = view.currentElapsed.toFixed(1);
        timeColor = PALETTE.accent;
      } else {
        timeText = '—';
        timeColor = PALETTE.muted;
      }
      text(timeText, x, baseline, 15, timeColor, 'left', 800);
      x += context.measureText(timeText).width;
      const delta = view.deltas[i];
      if (delta !== null && delta !== undefined) {
        const sign = delta <= 0 ? '−' : '+';
        const deltaText = ` ${sign}${Math.abs(delta).toFixed(2)}`;
        text(deltaText, x, baseline, 14, delta <= 0 ? PALETTE.green : PALETTE.red, 'left', 800);
        x += context.measureText(deltaText).width;
      }
      if (i < 2) {
        text(' · ', x, baseline, 15, PALETTE.muted, 'left', 700);
        x += context.measureText(' · ').width;
      }
    }
  }

  /**
 * Tyre remaining and damage taken in one pill under the sector pill:
 * each half carries its label, bar and percentage — tyres green while
 * fresh, amber as the rubber goes off, red near the grip floor; damage
 * green while straight, amber once bent, red when wrecked
 */
  function drawTyreDamageReadout(state, y) {
    panel(16, y, 300, 32);
    const tyrePct = tyrePercent(state.player);
    const tyreColor = tyrePct > 60 ? PALETTE.green : tyrePct > 35 ? PALETTE.amber : PALETTE.red;
    text('TYRE', 32, y + 22, 15, '#96dcff', 'left', 800);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(80, y + 11, 38, 10);
    context.fillStyle = tyreColor;
    context.fillRect(80, y + 11, Math.round(38 * tyrePct / 100), 10);
    text(`${tyrePct}%`, 160, y + 22, 15, tyreColor, 'right', 800);
    const dmgPct = damagePercent(state.player);
    const dmgColor = dmgPct < 15 ? PALETTE.green : dmgPct < 40 ? PALETTE.amber : PALETTE.red;
    text('DMG', 172, y + 22, 15, '#96dcff', 'left', 800);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(214, y + 11, 34, 10);
    context.fillStyle = dmgColor;
    context.fillRect(214, y + 11, Math.round(34 * dmgPct / 100), 10);
    text(`${dmgPct}%`, 300, y + 22, 15, dmgColor, 'right', 800);
  }

  /**
   * The weather and the player's tune in one pill closing the HUD
   * stack: on the wet lap WET · RAIN with the grip the wet road
   * keeps (weather.js owns the scale; car.js applies it) beside
   * the setup's name (tunes.js owns the scales; world.js grids
   * the tuned spec); on a dry lap the tune alone. One pill for
   * both keeps the stack short enough to stay off the road.
   */
  function drawWeatherTuneReadout(state, y) {
    panel(16, y, 300, 32);
    if (isWetTrack(track)) {
      text(`WET · RAIN ${Math.round(WEATHER.wetGripScale * 100)}%`, 32, y + 22, 15, '#96dcff', 'left', 800);
      text(tuneName(state.tuneIndex ?? 0).toUpperCase(), 300, y + 22, 15, PALETTE.text, 'right', 800);
    } else {
      text('TUNE', 32, y + 22, 15, '#96dcff', 'left', 800);
      text(tuneName(state.tuneIndex ?? 0).toUpperCase(), 300, y + 22, 15, PALETTE.text, 'right', 800);
    }
  }

  function drawHud(state) {
    const player = state.player;
    const lapShown = Math.min(RACE_LAPS, player.lap);
    context.textBaseline = 'alphabetic';

    // Top-left: lap, position, clock, lap times.
    panel(16, 16, 300, 118);
    text(`LAP ${lapShown}/${RACE_LAPS}`, 32, 54, 30, PALETTE.text, 'left', 800);
    text(`POS ${player.place}/${state.cars.length}`, 32, 88, 24, PALETTE.accent, 'left', 800);
    text(formatTime(state.time), 300, 54, 26, PALETTE.text, 'right', 700);
    text(`LAST ${formatTime(player.lastLap)}`, 300, 82, 15, PALETTE.muted, 'right');
    text(`BEST ${formatTime(player.bestLap)}`, 300, 104, 15, PALETTE.muted, 'right');
    text(player.spec.short.toUpperCase(), 32, 116, 14, player.spec.color, 'left', 700);

    // Best-lap ghost delta, in its own pill under the lap panel: green
    // while ahead of best-lap pace (ghost behind you), red while behind
    // it. Only once a lap is banked, and never over the results screen.
    const ghostDelta = state.ghostPose ? state.ghostPose.delta : null;
    const ghostShown = ghostDelta !== null && ghostDelta !== undefined && !player.finished;
    if (ghostShown) {
      panel(16, 142, 300, 32);
      const sign = ghostDelta <= 0 ? '−' : '+';
      text(`Δ GHOST ${sign}${Math.abs(ghostDelta).toFixed(2)}s`, 32, 164, 17, ghostDelta <= 0 ? PALETTE.green : PALETTE.red, 'left', 800);
      text('vs best lap', 300, 164, 13, PALETTE.muted, 'right');
    }

    // Sector splits under the ghost pill (or the lap panel on lap one,
    // before any best lap exists to split against), then the combined
    // tyre/damage readout under whichever pills showed — the stack never
    // leaves a gap on the grid, where no sector is timed yet — and the
    // combined weather/tune pill closing it.
    const sectorShown = Boolean(state.sectorView) && !player.finished;
    drawSectorTimes(state, ghostShown ? 182 : 142);
    const tyreY = (ghostShown ? 182 : 142) + (sectorShown ? 40 : 0);
    drawTyreDamageReadout(state, tyreY);
    drawWeatherTuneReadout(state, tyreY + 40);

    drawMinimap(state, FIELD.width - 236, 16, 220, 158);

    // Bottom-right: speed gauge and readout.
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_UNIT);
    const gx = FIELD.width - 150;
    const gy = FIELD.height - 92;
    panel(FIELD.width - 268, FIELD.height - 168, 252, 152);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 10;
    context.beginPath();
    context.arc(gx, gy + 18, 62, Math.PI * 0.75, Math.PI * 2.25);
    context.stroke();
    const frac = Math.min(1, Math.abs(player.speed) / player.spec.topSpeed);
    context.strokeStyle = frac > 0.85 ? PALETTE.red : PALETTE.accent;
    context.beginPath();
    context.arc(gx, gy + 18, 62, Math.PI * 0.75, Math.PI * 0.75 + frac * Math.PI * 1.5);
    context.stroke();
    text(String(kmh), gx, gy + 34, 44, PALETTE.text, 'center', 800);
    text('km/h', gx, gy + 56, 16, PALETTE.muted, 'center', 700);
    // One status call at a time, burst first: it rides in its own pill
    // clear above the speed panel (drawStatusLabel) so it never clips
    // on the panel edge or blends into the road and boards behind it.
    if (player.pitting) drawStatusLabel('PIT SERVICE', '#3ddc84', gx);
    else if (player.boosting) drawStatusLabel('BOOST!', '#40e0ff', gx);
    else if (player.slipping) drawStatusLabel('SLIPSTREAM!', '#96dcff', gx);
    else if (player.drifting) drawStatusLabel('DRIFT!', PALETTE.accent, gx);
    else if (player.offRoad) drawStatusLabel('OFF ROAD', PALETTE.amber, gx);

    // Bottom-left: controls reminder.
    panel(16, FIELD.height - 86, 330, 70);
    text('WASD / Arrows drive · Space drift', 32, FIELD.height - 56, 15, PALETTE.text, 'left');
    text('Pads burst · Draft pulls · P · R · T', 32, FIELD.height - 32, 15, PALETTE.muted, 'left');

    // Speed streaks at the frame edges when fast: speed you can see.
    if (frac > 0.55) {
      const rng = createRandom(Math.floor(state.time * 24) + 5);
      context.strokeStyle = `rgba(255,255,255,${(0.35 * (frac - 0.55)).toFixed(3)})`;
      context.lineWidth = 2;
      const ang = player.heading;
      const dx = -Math.cos(ang);
      const dy = -Math.sin(ang);
      for (let i = 0; i < 14; i += 1) {
        const ex = rng() < 0.5 ? rng() * 180 : FIELD.width - rng() * 180;
        const ey = rng() * FIELD.height;
        const len = 26 + rng() * 46 * frac;
        context.beginPath();
        context.moveTo(ex, ey);
        context.lineTo(ex + dx * len, ey + dy * len);
        context.stroke();
      }
    }

    if (state.phase === PHASE_COUNTDOWN) drawCountdown(state);
    if (state.messageTime > 0 && state.message) {
      text(state.message, FIELD.width / 2, 150, 40, PALETTE.accent, 'center', 800);
    }
  }

  function drawCountdown(state) {
    const shown = state.countdownShown;
    const cx = FIELD.width / 2;
    const cy = 120;
    panel(cx - 150, cy - 46, 300, 92);
    for (let i = 0; i < 3; i += 1) {
      const lit = shown <= 3 - i && shown > 0;
      context.fillStyle = lit ? PALETTE.red : '#3a4356';
      context.beginPath();
      context.arc(cx - 56 + i * 56, cy - 8, 17, 0, Math.PI * 2);
      context.fill();
    }
    text(shown > 0 ? String(shown) : 'GO!', cx, cy + 38, 26, shown > 0 ? PALETTE.text : PALETTE.green, 'center', 800);
  }

  /**
   * The garage on the title screen: the three cars the player can pick
   * (GARAGE in config.js), each drawn with its own silhouette and colour
   * over its handling trade-off as three bars — top speed, acceleration,
   * grip, scaled to the best car in the field — so the choice reads at a
   * glance. The picked car gets an accent frame and name.
   */
  function drawGarage(x, y, w, garageIndex) {
    text('YOUR CAR — 3 TO CHOOSE FROM · PRESS C TO CHANGE', x + 44, y, 16, PALETTE.accent, 'left', 800);
    const best = {
      topSpeed: Math.max(...CARS.map((c) => c.topSpeed)),
      accel: Math.max(...CARS.map((c) => c.accel)),
      grip: Math.max(...CARS.map((c) => c.grip)),
    };
    const colW = (w - 88) / GARAGE.length;
    GARAGE.forEach((carIndex, g) => {
      const spec = CARS[carIndex];
      const cx = x + 44 + colW * g + colW / 2;
      const picked = g === garageIndex;
      if (picked) {
        context.strokeStyle = PALETTE.accent;
        context.lineWidth = 2;
        context.strokeRect(cx - colW / 2 + 6, y + 14, colW - 12, 118);
      }
      context.save();
      context.translate(cx, y + 44);
      context.scale(1.9, 1.9);
      paintCarBody({ spec, steerVisual: 0, slipping: false, boosting: false });
      context.restore();
      text(spec.name.split(' · ')[1], cx, y + 82, 15, picked ? PALETTE.accent : PALETTE.text, 'center', 800);
      const stats = [
        ['SPD', spec.topSpeed / best.topSpeed],
        ['ACC', spec.accel / best.accel],
        ['GRP', spec.grip / best.grip],
      ];
      stats.forEach(([label, frac], s) => {
        const by = y + 92 + s * 12;
        text(label, cx - 52, by + 7, 10, PALETTE.muted, 'left', 700);
        context.fillStyle = PALETTE.panelEdge;
        context.fillRect(cx - 24, by, 76, 7);
        context.fillStyle = spec.color;
        context.fillRect(cx - 24, by, Math.round(76 * frac), 7);
      });
    });
  }

  /**
   * The tunes on the title screen: the four refits the player can
   * pick (TUNES in config.js), each named with its trade-off against
   * stock — top speed, acceleration, grip — so the setup choice
   * reads at a glance beside the garage. The picked tune gets an
   * accent frame and name.
   */
  function drawTunes(x, y, w, tuneIndex) {
    text('YOUR TUNE — 4 REFITS · PRESS V TO CHANGE', x + 44, y, 16, PALETTE.accent, 'left', 800);
    const colW = (w - 88) / TUNES.length;
    const trade = (tune) => {
      const parts = [];
      const add = (label, scale) => {
        if (scale !== 1) parts.push(`${scale > 1 ? '+' : '−'}${Math.abs(Math.round((scale - 1) * 100))}% ${label}`);
      };
      add('SPD', tune.topScale);
      add('ACC', tune.accelScale);
      add('GRP', tune.gripScale);
      return parts.length > 0 ? parts.join(' · ') : 'stock setup';
    };
    TUNES.forEach((tune, t) => {
      const cx = x + 44 + colW * t + colW / 2;
      const picked = t === tuneIndex;
      if (picked) {
        context.strokeStyle = PALETTE.accent;
        context.lineWidth = 2;
        context.strokeRect(cx - colW / 2 + 6, y + 14, colW - 12, 52);
      }
      text(tune.name.toUpperCase(), cx, y + 38, 15, picked ? PALETTE.accent : PALETTE.text, 'center', 800);
      text(trade(tune), cx, y + 58, 12, PALETTE.muted, 'center', 700);
    });
  }

  function drawTitle(state, best, garageIndex, tuneIndex = 0) {
    const w = 760;
    const h = 640;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    text(GAME_TITLE.toUpperCase(), FIELD.width / 2, y + 54, 44, PALETTE.accent, 'center', 800);
    text(`${track.name} · 3 laps · 8 cars · ${track.tagline}`, FIELD.width / 2, y + 84, 17, PALETTE.text, 'center');
    text(`${TRACKS.length} tracks: ${TRACKS.map((t) => t.name.replace(' Circuit', '')).join('  ·  ')} — press T to switch`, FIELD.width / 2, y + 108, 14, PALETTE.muted, 'center');

    const lx = x + 44;
    text('CONTROLS', lx, y + 142, 16, PALETTE.accent, 'left', 800);
    const controls = [
      'W / ↑ accelerate      S / ↓ brake & reverse',
      'A D / ← → steer       Space handbrake drift',
      'Mouse: steer + hold to accelerate',
      'T switch track · C change car · V change tune · P pause · R restart',
      'Pads · Boards · Draft · Cup · Ghost · Medals · Sectors · Tyres · Rain · Tunes · Damage',
    ];
    controls.forEach((line, i) => text(line, lx, y + 166 + i * 21, 15, PALETTE.text, 'left'));

    drawGarage(x, y + 282, w, garageIndex);
    drawTunes(x, y + 436, w, tuneIndex);

    text('THE FIELD — 8 CARS, 8 HANDLING TRADE-OFFS', lx, y + 524, 16, PALETTE.accent, 'left', 800);
    CARS.forEach((car, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const cx = lx + col * 172;
      const cy = y + 548 + row * 22;
      context.fillStyle = car.color;
      context.fillRect(cx, cy - 10, 14, 10);
      text(`${car.short} ${Math.round(car.topSpeed * KMH_PER_UNIT)}`, cx + 20, cy, 13, PALETTE.text, 'left');
    });

    if (best > 0) text(`Best race: ${formatTime(best)}`, FIELD.width / 2, y + h - 46, 15, PALETTE.muted, 'center');
    text('Press Space, Enter or click to race', FIELD.width / 2, y + h - 20, 20, PALETTE.green, 'center', 800);
    void state;
  }

  function drawResults(state, best, championship, medalCase) {
    const w = 640;
    const h = 500;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    // Opaque: results text must not compete with the PIT board behind it.
    panel(x, y, w, h, 1);
    // Checkered banner.
    for (let i = 0; i < 32; i += 1) {
      context.fillStyle = i % 2 === 0 ? '#f5f5f5' : '#14161a';
      context.fillRect(x + i * (w / 32), y, w / 32, 14);
      context.fillStyle = i % 2 === 0 ? '#14161a' : '#f5f5f5';
      context.fillRect(x + i * (w / 32), y + 14, w / 32, 14);
    }
    text('FINISH', FIELD.width / 2, y + 66, 36, PALETTE.accent, 'center', 800);
    // The championship round this race just scored, so the finish screen
    // shows a season in progress, not a one-off race.
    if (championship && championship.round > 0) {
      text(`CHAMPIONSHIP · ROUND ${championship.round} OF ${CHAMPIONSHIP.rounds}`, FIELD.width / 2, y + 90, 15, PALETTE.muted, 'center', 700);
    }
    const winner = state.results[0];
    state.results.forEach((car, i) => {
      const ry = y + 122 + i * 30;
      if (car.isPlayer) {
        context.fillStyle = 'rgba(255,210,63,0.16)';
        context.fillRect(x + 18, ry - 20, w - 36, 28);
      }
      text(`${i + 1}.`, x + 40, ry, 19, PALETTE.muted, 'left', 700);
      context.fillStyle = car.spec.color;
      context.fillRect(x + 76, ry - 13, 20, 13);
      text(car.spec.name, x + 106, ry, 18, car.isPlayer ? PALETTE.accent : PALETTE.text, 'left', car.isPlayer ? 800 : 400);
      const t = car.finished ? formatTime(car.finishTime) : `+${Math.max(0, Math.round((winner.progress - car.progress) / 400))}s`;
      text(t, x + w - 40, ry, 18, PALETTE.text, 'right');
      // Championship points this finish just earned, beside the time.
      const gained = championship ? (championship.lastAward[driverName(car.spec.name)] ?? 0) : 0;
      if (gained > 0) text(`+${gained}`, x + w - 130, ry, 18, PALETTE.accent, 'right', 800);
    });
    const player = state.player;
    // Season standings, leader first (top three fit one readable line).
    if (championship && championship.round > 0) {
      const top = championshipStandings(championship).slice(0, 3)
        .map((row, i) => `${i + 1} ${shortDriverName(row.name)} ${row.points}`)
        .join(' · ');
      text(`Championship: ${top}`, FIELD.width / 2, y + h - 110, 16, PALETTE.text, 'center', 700);
    }
    // Medals this race earned, with the case count — goals beyond the
    // single result, judged from the race's recorded feats (medals.js).
    // Long lists shorten to the first names plus a count so the line
    // never overflows the panel.
    if (medalCase) {
      const names = medalCase.lastRace.map(medalName);
      const shown = names.length > 4 ? [...names.slice(0, 4), `+${names.length - 4} more`] : names;
      const line = names.length > 0
        ? `Medals: ${shown.join(' · ')} (${medalsCollected(medalCase)}/${MEDAL_DEFS.length})`
        : `No medals this race (${medalsCollected(medalCase)}/${MEDAL_DEFS.length} collected)`;
      text(line, FIELD.width / 2, y + h - 86, 15, PALETTE.accent, 'center', 700);
    }
    text(`Your best lap ${formatTime(player.bestLap)} · race ${formatTime(player.finishTime)}`, FIELD.width / 2, y + h - 62, 17, PALETTE.text, 'center');
    if (best > 0) text(`Best race: ${formatTime(best)}`, FIELD.width / 2, y + h - 38, 15, PALETTE.muted, 'center');
    text('Press Space or click to race again', FIELD.width / 2, y + h - 14, 17, PALETTE.green, 'center', 700);
  }

  function drawPaused() {
    panel(FIELD.width / 2 - 220, FIELD.height / 2 - 80, 440, 160);
    text('PAUSED', FIELD.width / 2, FIELD.height / 2 - 16, 36, PALETTE.text, 'center', 800);
    text('P or Space to resume · R to restart', FIELD.width / 2, FIELD.height / 2 + 24, 17, PALETTE.muted, 'center');
  }

  /** Paint one frame: the world, then the HUD or a panel for the current screen. */
  function draw(state, screen, best, championship, garageIndex = 0, medalCase = null, tuneIndex = 0) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      camera.x = startPoint.x - 120;
      camera.y = startPoint.y - 60;
      camera.ready = true;
    }
    drawWorld(state);
    // Rain falls between the world and the interface on the wet lap,
    // so the weather reads over the road while panels stay clean.
    drawRain(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best, garageIndex, tuneIndex);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawResults(state, best, championship, medalCase);
  }

  /** The player car's position in client pixels, for pointer steering. */
  function playerClientPos(state) {
    const rect = canvas.getBoundingClientRect();
    const zoom = FIELD.width / CAMERA_WIDTH;
    const lx = FIELD.width / 2 + (state.player.x - camera.x) * zoom;
    const ly = FIELD.height / 2 + (state.player.y - camera.y) * zoom;
    return {
      x: rect.left + (view.x / (window.devicePixelRatio || 1)) + lx * view.scale / (window.devicePixelRatio || 1),
      y: rect.top + (view.y / (window.devicePixelRatio || 1)) + ly * view.scale / (window.devicePixelRatio || 1),
    };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, playerClientPos };
}
