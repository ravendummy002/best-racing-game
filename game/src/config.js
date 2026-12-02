// Every tuning number, colour and the shape of the Ember Circuit in one place.
// The world is a closed loop of road segments; the renderer projects them with a
// simple perspective camera, so no rule here depends on the screen size.
export const STEP = 1 / 60;

export const VIEW = { width: 1280, height: 720 };

/** World units per road segment; the whole loop is SEGMENTS * SEGMENT_LENGTH long. */
export const SEGMENT_LENGTH = 200;
/** Half the road's width in world units; the player sits at x = 0 in the middle. */
export const ROAD_WIDTH = 2100;
/** How far ahead the renderer draws, in segments. */
export const DRAW_DISTANCE = 170;
/** Camera height above the road and the perspective depth (1 / tan(fov / 2)). */
export const CAMERA_HEIGHT = 1150;
export const CAMERA_DEPTH = 0.84;

export const RACE = {
  laps: 3,
  rivals: 7,
  /** Top speed in world units per second; the HUD shows it as km/h. */
  maxSpeed: 5600,
  /** Acceleration while the throttle is held, world units per second squared. */
  accel: 3000,
  braking: 5200,
  /** Natural drag when neither pedal is held. */
  drag: 900,
  /** Off-track top speed as a fraction of maxSpeed. */
  offTrackLimit: 0.38,
  /** How hard a curve throws the car outwards (fraction of speed). */
  centrifugal: 0.22,
  /** Steering rate, scaled down as speed rises so the car stays controllable. */
  steerRate: 2.6,
  /** Boost: extra speed while boosting, and how fast the meter drains / fills. */
  boostSpeed: 0.42,
  boostDrain: 55,
  padGain: 45,
  slipstreamGain: 26,
  slipstreamRange: 700,
  slipstreamWidth: 0.24,
  /** How close two cars must be (world units along the road) to count as touching. */
  bumpDistance: 170,
  bumpWidth: 0.22,
  /** A rival hit costs this much speed. */
  bumpSlow: 0.55,
  /** Seconds of countdown before the lights go green. */
  countdown: 3,
};

/** km/h shown for one world unit per second. */
export const KMH_PER_UNIT = 0.044;

/**
 * The circuit, as runs of segments: [segment count, curve]. Curve is positive for a
 * right-hander, negative for a left-hander; 0 is a straight. The numbers below draw
 * one memorable lap: a long start straight, a sweeping right, a left sweeper, a
 * hairpin, an S-bend and a fast final left back onto the straight.
 */
export const TRACK_SECTIONS = [
  [40, 0],
  [50, 2],
  [30, 0],
  [60, -3],
  [20, 0],
  [40, 5],
  [30, 0],
  [30, 3],
  [30, -3],
  [40, 0],
  [50, -2],
];

/** Segment indices (counted from the start line) that carry a boost pad. */
export const BOOST_SEGMENTS = [62, 168, 292, 372];

export const PALETTE = {
  skyTop: '#2b1055',
  skyMid: '#7b2d8b',
  skyLow: '#ff7e3d',
  sunCore: '#ffd76a',
  sunGlow: '#ff9a3d',
  mountainFar: '#4a235a',
  mountainNear: '#33183f',
  groundA: '#b4552d',
  groundB: '#a84a26',
  sandA: '#c96a35',
  sandB: '#bd5f2e',
  roadLight: '#4b4258',
  roadDark: '#453d52',
  roadEdge: '#f5ede0',
  rumbleA: '#e23b3b',
  rumbleB: '#f5ede0',
  lane: '#ffd76a',
  gantry: '#1c1a24',
  checkerA: '#f5f2ea',
  checkerB: '#14121a',
  hudPanel: 'rgba(16, 10, 28, 0.72)',
  hudText: '#fff6e8',
  hudAccent: '#ffb03a',
  hudDanger: '#ff4d4d',
  boostBar: '#37e0c8',
  boostBarFull: '#ffe14d',
  playerCar: '#ff6a1a',
  playerCarDark: '#c24a08',
  playerTrim: '#37e0c8',
  text: '#fff6e8',
  muted: '#d8c3ae',
};

/** The seven rivals: name, car colour and base pace (fraction of the player's top speed). */
export const RIVALS = [
  { name: 'VEX', color: '#19c2ff', colorDark: '#0b7fb5', pace: 0.94 },
  { name: 'NOVA', color: '#ffe14d', colorDark: '#c9a90a', pace: 0.93 },
  { name: 'ORCHID', color: '#ff4dd2', colorDark: '#b50f8d', pace: 0.92 },
  { name: 'MOSS', color: '#7dff5e', colorDark: '#3da32a', pace: 0.91 },
  { name: 'IVORY', color: '#f5f2ea', colorDark: '#b9b4a6', pace: 0.9 },
  { name: 'AZURE', color: '#5e7dff', colorDark: '#2c46c9', pace: 0.89 },
  { name: 'EMBER-2', color: '#ff9a3d', colorDark: '#c96a10', pace: 0.88 },
];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'ember-circuit.best';

/** Total segments in one lap, from the section table above. */
export const SEGMENT_COUNT = TRACK_SECTIONS.reduce((sum, section) => sum + section[0], 0);

/** One lap's length in world units. */
export const TRACK_LENGTH = SEGMENT_COUNT * SEGMENT_LENGTH;

/**
 * The roadside: which segments carry a palm, a billboard or a grandstand. Kept in
 * config so the track and the renderer agree without sharing code.
 */
export const DECOR = {
  /** Every Nth segment gets a billboard, alternating sides. */
  billboardEvery: 34,
  /** Palm trees are scattered by the seeded random on segments whose index % 7 == 3. */
  palmModulo: 7,
  palmRemainder: 3,
  /** The start/finish straight carries grandstands on both sides. */
  grandstandFrom: 0,
  grandstandTo: 18,
};
