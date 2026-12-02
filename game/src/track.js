// The circuit itself: a closed loop of road segments built from the section table
// in config.js. Each segment knows its curve, its world z, whether it carries a
// boost pad, and which roadside decoration stands on it. Nothing here draws; the
// renderer asks for segments by index and projects them itself.
import {
  BOOST_SEGMENTS,
  CAMERA_DEPTH,
  CAMERA_HEIGHT,
  DECOR,
  DRAW_DISTANCE,
  ROAD_WIDTH,
  SEGMENT_COUNT,
  SEGMENT_LENGTH,
  TRACK_LENGTH,
  TRACK_SECTIONS,
  VIEW,
} from './config.js';
import { randomInt } from './random.js';

export const TRACK = { length: TRACK_LENGTH, segments: SEGMENT_COUNT };

/** Build the segment list once. `random` places the palm trees deterministically. */
export function buildTrack(random) {
  const segments = [];
  let index = 0;
  for (const [count, curve] of TRACK_SECTIONS) {
    for (let step = 0; step < count; step += 1) {
      const boost = BOOST_SEGMENTS.includes(index);
      const grandstand = index >= DECOR.grandstandFrom && index <= DECOR.grandstandTo;
      const billboard = index % DECOR.billboardEvery === 0 && index !== 0;
      const palm = index % DECOR.palmModulo === DECOR.palmRemainder;
      // Palms lean on a random side and at a random distance off the road; billboards
      // sit further out so they never cover the racing line.
      const palmSide = palm ? (random() < 0.5 ? -1 : 1) : 0;
      const palmOffset = palm ? 1.6 + random() * 1.4 : 0;
      const palmScale = palm ? 0.8 + random() * 0.7 : 1;
      segments.push({
        index,
        curve,
        z1: index * SEGMENT_LENGTH,
        z2: (index + 1) * SEGMENT_LENGTH,
        boost,
        grandstand,
        billboard,
        billboardSide: billboard ? (Math.floor(index / DECOR.billboardEvery) % 2 === 0 ? -1 : 1) : 0,
        palm,
        palmSide,
        palmOffset,
        palmScale,
        // World-space anchor for the segment's roadside objects, filled in below.
        spriteX: 0,
        spriteOffset: 0,
      });
      index += 1;
    }
  }
  return segments;
}

/** The segment a z position (any lap, any size) falls in. */
export function segmentAt(segments, z) {
  const wrapped = ((z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  return segments[Math.floor(wrapped / SEGMENT_LENGTH) % SEGMENT_COUNT];
}

/**
 * Project one world point onto the screen. `camera` holds the camera's world x, y
 * and z. Returns screen x, y and the projected half-width of the road at that depth.
 */
export function project(worldX, worldY, worldZ, camera, out) {
  const dx = worldX - camera.x;
  const dy = worldY - camera.y;
  const dz = worldZ - camera.z;
  const scale = CAMERA_DEPTH / Math.max(1, dz);
  out.x = Math.round(VIEW.width / 2 + (scale * dx * VIEW.width) / 2);
  out.y = Math.round(VIEW.height / 2 - (scale * dy * VIEW.height) / 2);
  out.w = Math.round((scale * ROAD_WIDTH * VIEW.width) / 2);
  out.scale = scale;
  return out;
}

/**
 * Walk the visible segments ahead of the player and call `visit` for each, from
 * nearest to farthest, with the accumulated curve offset applied. The visitor gets
 * the segment, its projected near/far points and the curve offset at its far end;
 * returning false stops the walk (used for the horizon clip).
 *
 * playerZ is absolute distance along the loop (it grows past TRACK_LENGTH as laps
 * pass), so each segment's world z is its base z plus the lap offset, plus one
 * extra lap when the segment index wrapped past the start line.
 */
export function walkVisible(segments, playerZ, playerX, visit) {
  const base = segmentAt(segments, playerZ);
  const basePercent = (((playerZ % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const lapOffset = Math.floor(playerZ / TRACK_LENGTH) * TRACK_LENGTH;
  const camera = {
    x: playerX * ROAD_WIDTH,
    y: CAMERA_HEIGHT,
    z: playerZ,
  };
  let xOffset = 0;
  let dx = -(base.curve * basePercent);
  const near = { x: 0, y: 0, w: 0, scale: 0 };
  const far = { x: 0, y: 0, w: 0, scale: 0 };
  for (let step = 0; step < DRAW_DISTANCE; step += 1) {
    const segment = segments[(base.index + step) % SEGMENT_COUNT];
    const looped = segment.index < base.index;
    const z1 = segment.z1 + lapOffset + (looped ? TRACK_LENGTH : 0);
    const z2 = segment.z2 + lapOffset + (looped ? TRACK_LENGTH : 0);
    if (z1 <= playerZ) {
      // The camera sits inside this segment: skip its road, keep its curve.
      xOffset += dx;
      dx += segment.curve;
      continue;
    }
    project(xOffset, 0, z1, camera, near);
    project(xOffset + dx, 0, z2, camera, far);
    // No early exit on y here: a near segment's near edge sits below the screen
    // while its far edge is still visible, so the walk always runs the full
    // draw distance and the canvas clips what falls off-screen.
    const keepGoing = visit(segment, near, far, xOffset, step);
    xOffset += dx;
    dx += segment.curve;
    if (keepGoing === false) break;
  }
}
