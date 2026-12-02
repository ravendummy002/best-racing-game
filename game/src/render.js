// Drawing only: the race state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. A pseudo-3D road is projected
// segment by segment, roadside sprites and rival cars are placed on it, and the HUD
// and panels are drawn on top in canvas text. Flat shapes and gradients only —
// every pixel is drawn by this file, no image is loaded.
import {
  CAMERA_DEPTH,
  CAMERA_HEIGHT,
  DRAW_DISTANCE,
  FONT,
  PALETTE,
  RACE,
  ROAD_WIDTH,
  SEGMENT_COUNT,
  SEGMENT_LENGTH,
  VIEW,
} from './config.js';
import { segmentAt, walkVisible } from './track.js';
import { formatTime, ordinal } from './random.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACE, PHASE_TITLE } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** A rival car's size in world units (the road is 2 * ROAD_WIDTH wide). */
const CAR_WORLD_W = 460;
const CAR_WORLD_H = 300;
/** The horizon line: where the road vanishes, halfway down the playfield. */
const HORIZON = VIEW.height / 2;

const BILLBOARDS = ['EMBER CIRCUIT', 'SUNSET GP', 'TURBO', 'PIT LANE', 'EMBER COLA', 'DUSK OIL'];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const roadView = [];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    view.x = (canvas.width - VIEW.width * view.scale) / 2;
    view.y = (canvas.height - VIEW.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align = 'left', weight = 700) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function outlinedText(value, x, y, size, color, align = 'left') {
    context.font = `800 ${size}px ${FONT}`;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.lineWidth = Math.max(2, size / 8);
    context.strokeStyle = 'rgba(20, 8, 30, 0.85)';
    context.strokeText(value, x, y);
    context.fillStyle = color;
    context.fillText(value, x, y);
  }

  function quad(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.lineTo(x3, y3);
    context.lineTo(x4, y4);
    context.closePath();
    context.fill();
  }

  function drawSky(raceTime, totalCurve) {
    const gradient = context.createLinearGradient(0, 0, 0, HORIZON);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(0.55, PALETTE.skyMid);
    gradient.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = gradient;
    context.fillRect(0, 0, VIEW.width, HORIZON + 1);
    // The low sun, sliding a little with the road's bend for parallax.
    const sunX = VIEW.width * 0.66 - totalCurve * 14;
    const sunY = HORIZON - 46;
    const glow = context.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
    glow.addColorStop(0, PALETTE.sunGlow);
    glow.addColorStop(1, 'rgba(255, 126, 61, 0)');
    context.fillStyle = glow;
    context.fillRect(sunX - 150, sunY - 150, 300, 300);
    context.fillStyle = PALETTE.sunCore;
    context.beginPath();
    context.arc(sunX, sunY, 42, 0, Math.PI * 2);
    context.fill();
    // Two mountain ridges, the near one darker, both drifting with the curve.
    for (const [color, base, amp, speed] of [
      [PALETTE.mountainFar, HORIZON - 34, 26, 0.11],
      [PALETTE.mountainNear, HORIZON - 12, 18, 0.2],
    ]) {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, HORIZON);
      for (let x = 0; x <= VIEW.width; x += 16) {
        const y = base - Math.abs(Math.sin((x + totalCurve * 90 * speed) * 0.006)) * amp
          - Math.abs(Math.sin((x + totalCurve * 40) * 0.013)) * amp * 0.4;
        context.lineTo(x, y);
      }
      context.lineTo(VIEW.width, HORIZON);
      context.closePath();
      context.fill();
    }
    // Slow clouds catching the sunset.
    context.fillStyle = 'rgba(255, 190, 140, 0.5)';
    for (let i = 0; i < 4; i += 1) {
      const cx = ((i * 340 + raceTime * 6) % (VIEW.width + 240)) - 120;
      const cy = 52 + i * 34;
      context.beginPath();
      context.ellipse(cx, cy, 74, 13, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** Collect the visible road into roadView (nearest first), then paint it far first. */
  function drawRoad(race) {
    const { player } = race.state;
    roadView.length = 0;
    let totalCurve = 0;
    walkVisible(race.state.segments, player.z, player.x, (segment, near, far, xOffset, step) => {
      const z1 = Math.floor(player.z / SEGMENT_LENGTH) * SEGMENT_LENGTH + step * SEGMENT_LENGTH;
      roadView.push({ segment, near: { ...near }, far: { ...far }, xOffset, z1, z2: z1 + SEGMENT_LENGTH });
      totalCurve += segment.curve;
      return true;
    });
    // Ground: the desert floor the road runs through, banded per segment.
    context.fillStyle = PALETTE.groundA;
    context.fillRect(0, HORIZON, VIEW.width, VIEW.height - HORIZON);
    for (let i = roadView.length - 1; i >= 0; i -= 1) {
      const { segment, near, far } = roadView[i];
      const band = Math.floor(segment.index / 3) % 2 === 0 ? PALETTE.sandA : PALETTE.sandB;
      quad(0, far.y, VIEW.width, far.y, VIEW.width, near.y, 0, near.y, band);
    }
    // The road itself, with rumble strips, lane dashes and boost pads.
    for (let i = roadView.length - 1; i >= 0; i -= 1) {
      const { segment, near, far } = roadView[i];
      const light = Math.floor(segment.index / 3) % 2 === 0;
      const roadColor = light ? PALETTE.roadLight : PALETTE.roadDark;
      const rumble = light ? PALETTE.rumbleA : PALETTE.rumbleB;
      const lane = Math.floor(segment.index / 2) % 2 === 0;
      // Rumble strips: a slightly wider quad under the road, in alternating colours.
      quad(
        near.x - near.w * 1.18, near.y, near.x + near.w * 1.18, near.y,
        far.x + far.w * 1.18, far.y, far.x - far.w * 1.18, far.y, rumble,
      );
      // Asphalt.
      quad(near.x - near.w, near.y, near.x + near.w, near.y, far.x + far.w, far.y, far.x - far.w, far.y, roadColor);
      // Centre dashes, and the boost pad's chevrons.
      if (lane && near.w > 4) {
        const w = Math.max(1, near.w * 0.02);
        quad(near.x - w, near.y, near.x + w, near.y, far.x + w * 0.4, far.y, far.x - w * 0.4, far.y, PALETTE.lane);
      }
      if (segment.boost && near.w > 6) {
        const padW = near.w * 0.5;
        quad(near.x - padW, near.y, near.x + padW, near.y, far.x + far.w * 0.5, far.y, far.x - far.w * 0.5, far.y, '#19e3c8');
        quad(near.x - padW * 0.55, near.y, near.x + padW * 0.55, near.y, far.x + far.w * 0.28, far.y, far.x - far.w * 0.28, far.y, '#e8fff9');
      }
      // The start line: a chequered band across the road at segment 0.
      if (segment.index === 0 && near.w > 3) {
        const checks = 8;
        for (let c = 0; c < checks; c += 1) {
          const t0 = c / checks;
          const t1 = (c + 1) / checks;
          const x1 = lerp(near.x - near.w, near.x + near.w, t0);
          const x2 = lerp(near.x - near.w, near.x + near.w, t1);
          const x3 = lerp(far.x - far.w, far.x + far.w, t1);
          const x4 = lerp(far.x - far.w, far.x + far.w, t0);
          quad(x1, near.y, x2, near.y, x3, far.y, x4, far.y, c % 2 === 0 ? PALETTE.checkerA : PALETTE.checkerB);
        }
      }
    }
    return totalCurve;
  }

  /** Screen position of a car at absolute distance z, at road fraction x (-1..1). */
  function placeAt(z, xFraction) {
    for (let i = 0; i < roadView.length; i += 1) {
      const entry = roadView[i];
      if (z >= entry.z1 && z < entry.z2) {
        const t = (z - entry.z1) / SEGMENT_LENGTH;
        const scale = lerp(entry.near.scale, entry.far.scale, t);
        const centreX = lerp(entry.near.x, entry.far.x, t);
        const y = lerp(entry.near.y, entry.far.y, t);
        return {
          x: centreX + xFraction * ROAD_WIDTH * scale * (VIEW.width / 2),
          y,
          scale,
          visible: true,
        };
      }
    }
    return { x: 0, y: 0, scale: 0, visible: false };
  }

  function drawPalm(x, baseY, scale, lean) {
    const height = 620 * scale * (VIEW.height / 2);
    if (height < 4) return;
    const topX = x + lean * height * 0.25;
    const topY = baseY - height;
    context.strokeStyle = '#6b4423';
    context.lineWidth = Math.max(1, height * 0.06);
    context.beginPath();
    context.moveTo(x, baseY);
    context.quadraticCurveTo(x + lean * height * 0.1, baseY - height * 0.6, topX, topY);
    context.stroke();
    context.strokeStyle = '#2f9e4f';
    context.lineWidth = Math.max(1, height * 0.045);
    for (let frond = 0; frond < 6; frond += 1) {
      const angle = -Math.PI * (0.12 + frond * 0.15);
      const fx = topX + Math.cos(angle + lean * 0.3) * height * 0.42;
      const fy = topY + Math.sin(angle) * height * 0.42 + height * 0.16;
      context.beginPath();
      context.moveTo(topX, topY);
      context.quadraticCurveTo(topX + (fx - topX) * 0.6, topY - height * 0.12, fx, fy);
      context.stroke();
    }
  }

  function drawBillboard(x, baseY, scale, label) {
    const w = 1200 * scale * (VIEW.width / 2);
    const h = w * 0.42;
    if (w < 8) return;
    const postH = 200 * scale * (VIEW.height / 2);
    const topY = baseY - h - postH;
    context.fillStyle = '#241a33';
    context.fillRect(x - w / 2, topY, w, h);
    context.fillStyle = '#ffb03a';
    context.fillRect(x - w / 2, topY, w, Math.max(2, h * 0.08));
    context.fillStyle = '#fff6e8';
    context.font = `800 ${Math.max(6, h * 0.34)}px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, x, topY + h * 0.55);
    context.fillStyle = '#241a33';
    context.fillRect(x - w * 0.05, topY + h, w * 0.1, postH);
  }

  function drawGrandstand(x, baseY, scale, side) {
    const w = 2600 * scale * (VIEW.width / 2);
    const h = w * 0.3;
    if (w < 10) return;
    const topY = baseY - h;
    context.fillStyle = '#2a2140';
    context.fillRect(x - w / 2, topY, w, h);
    context.fillStyle = '#ff7e3d';
    context.fillRect(x - w / 2, topY, w, Math.max(2, h * 0.1));
    // The crowd: rows of coloured dots.
    const rows = 3;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < 12; c += 1) {
        const dotX = x - w / 2 + (w * (c + 0.5)) / 12;
        const dotY = topY + h * (0.3 + r * 0.22);
        context.fillStyle = ['#ffe14d', '#19c2ff', '#ff4dd2', '#7dff5e'][(r * 12 + c) % 4];
        context.beginPath();
        context.arc(dotX, dotY, Math.max(1, h * 0.045), 0, Math.PI * 2);
        context.fill();
      }
    }
    void side;
  }

  /** The finish gantry over the start line, drawn when its segment is in view. */
  function drawGantry() {
    for (let i = roadView.length - 1; i >= 0; i -= 1) {
      const { segment, near, far } = roadView[i];
      if (segment.index !== 0) continue;
      const y = far.y;
      const w = far.w;
      const x = far.x;
      const postH = Math.max(4, w * 0.55);
      context.fillStyle = PALETTE.gantry;
      context.fillRect(x - w * 1.12, y - postH, Math.max(2, w * 0.07), postH);
      context.fillRect(x + w * 1.05, y - postH, Math.max(2, w * 0.07), postH);
      const checks = 12;
      for (let c = 0; c < checks; c += 1) {
        const t0 = c / checks;
        const t1 = (c + 1) / checks;
        context.fillStyle = c % 2 === 0 ? PALETTE.checkerA : PALETTE.checkerB;
        context.fillRect(x - w * 1.12 + (w * 2.24 * t0), y - postH, w * 2.24 * (t1 - t0), Math.max(3, postH * 0.22));
      }
      // No text on the gantry: the chequered banner says finish by itself, and a
      // label here would collide with the race's own FINAL LAP message.
      return;
    }
  }

  /** A rear-view race car, drawn at screen (x, y) as its road contact point. */
  function drawCar(x, y, scale, color, dark, opts = {}) {
    const w = CAR_WORLD_W * scale * (VIEW.width / 2);
    const h = CAR_WORLD_H * scale * (VIEW.height / 2);
    if (w < 3 || y < HORIZON - 4) return;
    const lean = opts.lean ?? 0;
    const top = y - h;
    context.save();
    context.translate(x + lean * w * 0.08, y);
    // Boost flames behind the exhausts.
    if (opts.boosting) {
      const flame = h * (0.28 + 0.14 * Math.sin(Date.now() / 28));
      context.fillStyle = '#ffcf3d';
      context.beginPath();
      context.moveTo(-w * 0.22, -h * 0.06);
      context.lineTo(-w * 0.14, -h * 0.06 + flame);
      context.lineTo(-w * 0.06, -h * 0.06);
      context.closePath();
      context.fill();
      context.fillStyle = '#ff7a1a';
      context.beginPath();
      context.moveTo(w * 0.22, -h * 0.06);
      context.lineTo(w * 0.14, -h * 0.06 + flame);
      context.lineTo(w * 0.06, -h * 0.06);
      context.closePath();
      context.fill();
    }
    // Shadow under the car.
    context.fillStyle = 'rgba(10, 5, 18, 0.45)';
    context.beginPath();
    context.ellipse(0, -h * 0.02, w * 0.52, h * 0.1, 0, 0, Math.PI * 2);
    context.fill();
    // Body: wide at the bottom, narrower at the roof.
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-w * 0.5, -h * 0.08);
    context.lineTo(-w * 0.42, -h * 0.62);
    context.lineTo(-w * 0.34, -h * 0.86);
    context.lineTo(w * 0.34, -h * 0.86);
    context.lineTo(w * 0.42, -h * 0.62);
    context.lineTo(w * 0.5, -h * 0.08);
    context.closePath();
    context.fill();
    // Rear window and roof.
    context.fillStyle = '#14121f';
    context.beginPath();
    context.moveTo(-w * 0.3, -h * 0.8);
    context.lineTo(-w * 0.26, -h * 0.58);
    context.lineTo(w * 0.26, -h * 0.58);
    context.lineTo(w * 0.3, -h * 0.8);
    context.closePath();
    context.fill();
    // Spoiler, sitting on the roof on two short struts.
    context.fillStyle = dark;
    context.fillRect(-w * 0.46, -h * 0.94, w * 0.92, h * 0.08);
    context.fillRect(-w * 0.42, -h * 0.88, w * 0.06, h * 0.1);
    context.fillRect(w * 0.36, -h * 0.88, w * 0.06, h * 0.1);
    // Tail lights, bright when braking.
    context.fillStyle = opts.braking ? '#ff2e2e' : '#c22a2a';
    context.fillRect(-w * 0.44, -h * 0.34, w * 0.2, h * 0.12);
    context.fillRect(w * 0.24, -h * 0.34, w * 0.2, h * 0.12);
    if (opts.braking) {
      context.fillStyle = 'rgba(255, 60, 60, 0.35)';
      context.beginPath();
      context.ellipse(-w * 0.34, -h * 0.28, w * 0.22, h * 0.16, 0, 0, Math.PI * 2);
      context.ellipse(w * 0.34, -h * 0.28, w * 0.22, h * 0.16, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Wheels and the centre stripe.
    context.fillStyle = '#0d0b14';
    context.fillRect(-w * 0.52, -h * 0.16, w * 0.1, h * 0.2);
    context.fillRect(w * 0.42, -h * 0.16, w * 0.1, h * 0.2);
    context.fillStyle = 'rgba(255, 255, 255, 0.28)';
    context.fillRect(-w * 0.03, -h * 0.86, w * 0.06, h * 0.78);
    if (opts.name && y < VIEW.height - 60) {
      context.font = `800 ${Math.max(7, h * 0.16)}px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.fillStyle = '#fff6e8';
      context.fillText(opts.name, 0, top - Math.max(4, h * 0.08));
    }
    context.restore();
    void dark;
  }

  /** Roadside sprites and rival cars, far first so near things overlap them. */
  function drawSpritesAndCars(race, input) {
    const { player, rivals } = race.state;
    // Sprites ride on their segment's far point, drawn far to near.
    for (let i = roadView.length - 1; i >= 0; i -= 1) {
      const { segment, far } = roadView[i];
      const scale = far.scale;
      if (segment.palm) {
        const px = far.x + segment.palmSide * segment.palmOffset * far.w;
        drawPalm(px, far.y, scale * segment.palmScale, segment.palmSide * 0.4);
      }
      if (segment.billboard) {
        const bx = far.x + segment.billboardSide * 2.6 * far.w;
        drawBillboard(bx, far.y, scale, BILLBOARDS[segment.index % BILLBOARDS.length]);
      }
      if (segment.grandstand) {
        drawGrandstand(far.x - 2.9 * far.w, far.y, scale, -1);
        drawGrandstand(far.x + 2.9 * far.w, far.y, scale, 1);
      }
    }
    drawGantry();
    // Rivals, farthest first. A car right on the player's bumper is clamped so
    // it never grows past half the screen, and one under the nose is skipped.
    const ordered = [...rivals].sort((a, b) => b.z - a.z);
    for (const rival of ordered) {
      const dz = rival.z - player.z;
      if (dz < 60 || dz > DRAW_DISTANCE * SEGMENT_LENGTH) continue;
      const at = placeAt(rival.z, rival.x);
      if (!at.visible || at.scale <= 0) continue;
      drawCar(at.x, at.y, Math.min(at.scale, 0.0018), rival.color, rival.colorDark, { name: rival.name });
    }
    // The player's car, fixed at the bottom of the screen, leaning into the wheel.
    const steer = input ? input.driving().steer : 0;
    const speedPercent = player.speed / RACE.maxSpeed;
    const px = VIEW.width / 2 + steer * 46 + player.x * -18;
    drawCar(px, VIEW.height - 6, 0.00122 * (1 + speedPercent * 0.06), PALETTE.playerCar, PALETTE.playerCarDark, {
      lean: steer,
      boosting: player.boosting,
      braking: input ? input.driving().brake : false,
      name: '',
    });
    // Off-track dust kicked up behind the player.
    if (player.offTrack && player.speed > RACE.maxSpeed * 0.2) {
      context.fillStyle = 'rgba(214, 164, 110, 0.5)';
      for (let p = 0; p < 5; p += 1) {
        const dx = (Math.sin(Date.now() / 90 + p * 2.1) * 30 + (p - 2) * 26);
        context.beginPath();
        context.arc(px + dx, VIEW.height - 30 - p * 12, 9 + p * 2, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawPanel(x, y, w, h, title, lines, prompt, opacity = 0.72) {
    context.fillStyle = `rgba(16, 10, 28, ${opacity})`;
    context.beginPath();
    context.roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = 'rgba(255, 176, 58, 0.55)';
    context.lineWidth = 2;
    context.stroke();
    text(title, x + w / 2, y + 58, 44, PALETTE.hudText, 'center');
    lines.forEach((line, i) => {
      text(line.text, x + w / 2, y + 112 + i * 34, line.size ?? 21, line.color ?? PALETTE.muted, 'center');
    });
    if (prompt) text(prompt, x + w / 2, y + h - 26, 22, PALETTE.hudAccent, 'center');
  }

  function drawHud(race) {
    const { state } = race;
    const { player } = state;
    // LAP — top left, the biggest number on the screen.
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(18, 16, 218, 108, 12);
    context.fill();
    text('LAP', 34, 52, 22, PALETTE.hudAccent, 'left');
    outlinedText(`${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 34, 104, 52, PALETTE.hudText, 'left');
    // Speed — top right.
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(VIEW.width - 236, 16, 218, 108, 12);
    context.fill();
    text('SPEED', VIEW.width - 220, 52, 22, PALETTE.hudAccent, 'left');
    outlinedText(`${race.speedKmh()}`, VIEW.width - 220, 104, 52, PALETTE.hudText, 'left');
    text('km/h', VIEW.width - 96, 104, 22, PALETTE.muted, 'left');
    // Position — top centre.
    const posColor = state.position === 1 ? '#ffe14d' : PALETTE.hudText;
    outlinedText(ordinal(state.position), VIEW.width / 2, 74, 56, posColor, 'center');
    text(`of ${RACE.rivals + 1}`, VIEW.width / 2, 104, 20, PALETTE.muted, 'center');
    // Race time and best lap, under the position.
    text(`TIME ${formatTime(state.raceTime)}`, VIEW.width / 2, 134, 19, PALETTE.hudText, 'center');
    if (state.bestLap !== Infinity) text(`BEST ${formatTime(state.bestLap)}`, VIEW.width / 2, 158, 19, PALETTE.muted, 'center');
    // Boost meter — bottom left, with a label that says what fills it.
    const boostX = 18;
    const boostY = VIEW.height - 52;
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(boostX, boostY - 26, 240, 40, 10);
    context.fill();
    text('BOOST [SPACE]', boostX + 12, boostY - 6, 15, PALETTE.hudAccent, 'left');
    const meterW = 216;
    context.fillStyle = 'rgba(255, 255, 255, 0.16)';
    context.fillRect(boostX + 12, boostY + 2, meterW, 9);
    context.fillStyle = player.boost > 95 ? PALETTE.boostBarFull : PALETTE.boostBar;
    context.fillRect(boostX + 12, boostY + 2, meterW * (player.boost / 100), 9);
    if (player.slipstream) text('SLIPSTREAM!', boostX + 12, boostY + 34, 15, PALETTE.boostBar, 'left');
    else if (player.boosting) text('BOOST!', boostX + 12, boostY + 34, 15, PALETTE.boostBarFull, 'left');
    // Lap progress — top centre, under the race time: every car a dot on one line.
    const barX = VIEW.width / 2 - 260;
    const barY = 182;
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(barX - 14, barY - 14, 548, 30, 10);
    context.fill();
    context.fillStyle = 'rgba(255, 255, 255, 0.25)';
    context.fillRect(barX, barY, 520, 3);
    context.fillStyle = '#ffe14d';
    context.fillRect(barX, barY - 3, 520 * race.lapProgress(), 3);
    for (const car of race.fieldProgress()) {
      context.fillStyle = car.color;
      context.beginPath();
      context.arc(barX + 520 * car.progress, barY + 1.5, car.isPlayer ? 6 : 4, 0, Math.PI * 2);
      context.fill();
      if (car.isPlayer) {
        context.strokeStyle = '#fff';
        context.lineWidth = 1.5;
        context.stroke();
      }
    }
    // Transient race messages, centre screen.
    if (state.message) {
      outlinedText(state.message, VIEW.width / 2, 250, 54, '#ffe14d', 'center');
    }
  }

  function drawCountdown(race) {
    const shown = Math.ceil(race.state.countdown);
    const label = race.state.countdown > 0 ? String(Math.max(1, shown)) : 'GO!';
    // Three lights above the number, going green one by one.
    for (let i = 0; i < 3; i += 1) {
      const lit = shown <= 3 - i;
      context.fillStyle = lit ? '#37e05a' : 'rgba(255, 255, 255, 0.25)';
      context.beginPath();
      context.arc(VIEW.width / 2 - 56 + i * 56, 300, 22, 0, Math.PI * 2);
      context.fill();
    }
    outlinedText(label, VIEW.width / 2, 430, 110, label === 'GO!' ? '#37e05a' : PALETTE.hudText, 'center');
  }

  /** Paint one frame: sky, road, sprites, cars, then the HUD or a panel. */
  function draw(race, screen, best, input) {
    const { state } = race;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#1b0f2e';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // Parallax for the sky: the total bend of the road ahead.
    let totalCurve = 0;
    const startSeg = segmentAt(race.state.segments, race.state.player.z);
    for (let i = 0; i < 60; i += 1) {
      totalCurve += race.state.segments[(startSeg.index + i) % SEGMENT_COUNT].curve;
    }
    drawSky(state.raceTime, totalCurve);
    drawRoad(race);
    drawSpritesAndCars(race, input);
    if (screen === SCREEN_TITLE) {
      drawPanel(VIEW.width / 2 - 330, 120, 660, 400, 'EMBER CIRCUIT', [
        { text: 'Sunset Grand Prix — 3 laps, 8 cars, one sunset.', size: 22, color: PALETTE.hudText },
        { text: 'Brake early for the hairpin. Cut the apex. Draft the car ahead', size: 20 },
        { text: 'to fill your boost, then spend it on the cyan pads.', size: 20 },
        { text: '↑ / W throttle · ↓ / S brake · ← → steer · SPACE boost', size: 20, color: PALETTE.hudAccent },
        { text: 'Mouse: hold to drive, drag to steer. R restarts instantly.', size: 20, color: PALETTE.hudAccent },
        { text: best > 0 ? `Best finish: ${ordinal(best)}` : '', size: 20 },
      ], 'Press SPACE or click to race');
      return;
    }
    drawHud(race);
    if (screen === SCREEN_COUNTDOWN) drawCountdown(race);
    else if (screen === SCREEN_PAUSED) {
      drawPanel(VIEW.width / 2 - 260, 190, 520, 260, 'PAUSED', [
        { text: 'The sunset will wait.', size: 21 },
      ], 'Press P to keep racing');
    } else if (screen === SCREEN_OVER) {
      const lines = [
        { text: `You finished ${ordinal(state.position)} of ${RACE.rivals + 1}`, size: 26, color: PALETTE.hudText },
        { text: `Total time  ${formatTime(state.totalTime)}`, size: 22 },
        { text: `Best lap  ${formatTime(state.bestLap)}`, size: 22 },
        ...state.lapTimes.map((lap, i) => ({ text: `Lap ${i + 1}   ${formatTime(lap)}`, size: 20 })),
      ];
      drawPanel(VIEW.width / 2 - 330, 110, 660, 180 + lines.length * 34 + 60, 'RACE COMPLETE', lines, 'Press R or click to race again', 0.95);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
