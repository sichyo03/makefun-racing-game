// Drawing only: race state in, pixels out. A north-up camera follows the
// player's car over Coral Bay Circuit — grass, shore water, the ribbon of
// road with red-and-white kerbs, a checkered start/finish line, named
// corners — and the interface lives in panels at the frame's edges, off the
// road: lap counter, position, race clock, a big speed readout with gauge,
// and a minimap with every car on it. Smoke, dust, sparks, skid marks and
// speed streaks make speed and drifting readable in a still frame.
import { CAMERA_WIDTH, CARS, FIELD, FONT, GAME_TITLE, KMH_PER_UNIT, PALETTE, RACE_LAPS, ROAD_HALF_WIDTH } from './config.js';
import { SAMPLES_PER_SEGMENT, TRACKS } from './track.js';
import { PARTICLE_DUST, PARTICLE_SMOKE, PARTICLE_SPARK, PHASE_COUNTDOWN, formatTime } from './world.js';
import { createRandom } from './random.js';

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

  function panel(x, y, w, h) {
    context.fillStyle = PALETTE.panel;
    context.globalAlpha = 0.88;
    context.fillRect(x, y, w, h);
    context.globalAlpha = 1;
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, w, h);
  }

  function drawWorld(state) {
    const player = state.player;
    // Camera follows the player with a little velocity lookahead.
    const tx = player.x + player.vx * 0.35;
    const ty = player.y + player.vy * 0.35;
    if (!camera.ready || Math.hypot(tx - camera.x, ty - camera.y) > 500) {
      camera.x = tx; camera.y = ty; camera.ready = true;
    } else {
      camera.x += (tx - camera.x) * 0.12;
      camera.y += (ty - camera.y) * 0.12;
    }
    const zoom = FIELD.width / CAMERA_WIDTH;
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

    for (const car of state.cars) drawCar(car);
    drawParticles(state);
    context.restore();
  }

  function drawCar(car) {
    const spec = car.spec;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.heading);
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

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const t = Math.max(0, p.life / p.maxLife);
      if (p.kind === PARTICLE_SMOKE) {
        context.fillStyle = `rgba(238,241,248,${(0.62 * t).toFixed(3)})`;
        context.beginPath();
        context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        context.fill();
      } else if (p.kind === PARTICLE_DUST) {
        context.fillStyle = `rgba(196,164,110,${(0.55 * t).toFixed(3)})`;
        context.beginPath();
        context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        context.fill();
      } else if (p.kind === PARTICLE_SPARK) {
        context.fillStyle = `rgba(255,190,60,${(0.95 * t).toFixed(3)})`;
        context.fillRect(p.x - 1.6, p.y - 1.6, 3.2, 3.2);
      }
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
    text(track.name.toUpperCase(), x + w / 2, y + h - 6, 11, PALETTE.muted, 'center', 700);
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
    if (player.boosting) text('BOOST!', gx, FIELD.height - 178, 24, '#40e0ff', 'center', 800);
    else if (player.slipping) text('SLIPSTREAM!', gx, FIELD.height - 178, 22, '#96dcff', 'center', 800);
    else if (player.drifting) text('DRIFT!', gx, FIELD.height - 178, 22, PALETTE.accent, 'center', 800);
    else if (player.offRoad) text('OFF ROAD', gx, FIELD.height - 178, 20, PALETTE.amber, 'center', 800);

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

  function drawTitle(state, best) {
    const w = 760;
    const h = 470;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    text(GAME_TITLE.toUpperCase(), FIELD.width / 2, y + 64, 46, PALETTE.accent, 'center', 800);
    text(`${track.name} · 3 laps · 8 cars · ${track.tagline}`, FIELD.width / 2, y + 94, 17, PALETTE.text, 'center');
    text(`2 tracks: ${TRACKS.map((t) => t.name).join('  ·  ')} — press T to switch`, FIELD.width / 2, y + 120, 16, PALETTE.muted, 'center');

    const lx = x + 44;
    text('CONTROLS', lx, y + 164, 16, PALETTE.accent, 'left', 800);
    const controls = [
      'W / ↑ accelerate      S / ↓ brake & reverse',
      'A D / ← → steer       Space handbrake drift',
      'Mouse: steer + hold to accelerate',
      'T switch track · P pause · R restart race',
      'Boost pads burst · Brake boards mark corners · Draft rivals to pass',
    ];
    controls.forEach((line, i) => text(line, lx, y + 190 + i * 24, 16, PALETTE.text, 'left'));

    text('THE FIELD — 8 CARS, 8 HANDLING TRADE-OFFS', lx, y + 306, 16, PALETTE.accent, 'left', 800);
    CARS.forEach((car, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = lx + col * 360;
      const cy = y + 332 + row * 26;
      context.fillStyle = car.color;
      context.fillRect(cx, cy - 11, 18, 12);
      text(`${car.name} — ${Math.round(car.topSpeed * KMH_PER_UNIT)} km/h`, cx + 26, cy, 15, PALETTE.text, 'left');
    });

    if (best > 0) text(`Best race: ${formatTime(best)}`, FIELD.width / 2, y + h - 58, 16, PALETTE.muted, 'center');
    text('Press Space, Enter or click to race', FIELD.width / 2, y + h - 26, 20, PALETTE.green, 'center', 800);
    void state;
  }

  function drawResults(state, best) {
    const w = 640;
    const h = 430;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    // Checkered banner.
    for (let i = 0; i < 32; i += 1) {
      context.fillStyle = i % 2 === 0 ? '#f5f5f5' : '#14161a';
      context.fillRect(x + i * (w / 32), y, w / 32, 14);
      context.fillStyle = i % 2 === 0 ? '#14161a' : '#f5f5f5';
      context.fillRect(x + i * (w / 32), y + 14, w / 32, 14);
    }
    text('FINISH', FIELD.width / 2, y + 72, 36, PALETTE.accent, 'center', 800);
    const winner = state.results[0];
    state.results.forEach((car, i) => {
      const ry = y + 110 + i * 32;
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
    });
    const player = state.player;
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
  function draw(state, screen, best) {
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
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawResults(state, best);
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
