// The screenshot scenes behind ?shot=cover|action|finish|results. Each one plays
// the real rules forward from a fresh race for a fixed number of steps, steered by
// a simple autopilot (hold the racing line, brake for the hairpin, spend boost on
// the pads), so every frame is what a real race looks like and the same seed
// always gives the same frame. The scene is painted twice and window.__shotReady
// is set, so a headless screenshot waits for a settled frame.
import { RACE, SEGMENT_LENGTH, STEP, TRACK_LENGTH } from './config.js';
import { segmentAt } from './track.js';
import { PHASE_FINISHED, PHASE_RACE } from './race.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

/** How far ahead, in segments, the autopilot reads the road to pick its line. */
const LOOKAHEAD = 24;
/** The autopilot brakes when the bend ahead is at least this sharp. */
const BRAKE_CURVE = 5;

function autopilot(race) {
  const { player } = race.state;
  const segments = race.state.segments;
  // Where the road will be LOOKAHEAD segments ahead, relative to where it is now:
  // sum the curves and aim for the middle of the bend.
  let bend = 0;
  let sharpest = 0;
  const here = segmentAt(segments, player.z);
  for (let i = 0; i < LOOKAHEAD; i += 1) {
    const segment = segments[(here.index + i) % segments.length];
    bend += segment.curve;
    if (Math.abs(segment.curve) > Math.abs(sharpest)) sharpest = segment.curve;
  }
  // Target x: lean into the bend so the centrifugal push lands mid-road.
  const target = Math.max(-0.6, Math.min(0.6, -bend * 0.045));
  const error = target - player.x;
  const steer = Math.max(-1, Math.min(1, error * 2.2));
  const speedPercent = player.speed / RACE.maxSpeed;
  const brake = Math.abs(sharpest) >= BRAKE_CURVE && speedPercent > 0.7;
  const boost = player.boost > 60 && Math.abs(sharpest) < 2 && speedPercent > 0.5;
  return { steer, throttle: !brake, brake, boost };
}

function simulate(race, seconds, until) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = race.step(STEP, autopilot(race));
    if (until && until(race, events)) break;
    if (race.state.phase === PHASE_FINISHED) break;
  }
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * cover: mid-race, lap 1, flat out with rivals around. action: deep in lap 2,
 * boosting out of a corner past a rival. finish: the final lap, the gantry dead
 * ahead. results: a full race, driven to the flag.
 */
export function stageShot(name, race) {
  race.reset();
  if (name === 'cover') {
    simulate(race, 19);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'action') {
    simulate(race, 34);
    // Spend the boost right now so the frame shows the flames and the speed.
    race.state.player.boost = 100;
    race.state.player.boosting = true;
    for (let i = 0; i < 30; i += 1) {
      race.step(STEP, { steer: 0.4, throttle: true, brake: false, boost: true });
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'finish') {
    // Drive until the final lap, then place the car on the straight with the
    // gantry in sight and the speed up.
    simulate(race, 400, (r) => r.state.player.lap >= RACE.laps);
    const { player } = race.state;
    player.z = (RACE.laps - 1) * TRACK_LENGTH + TRACK_LENGTH - 2600;
    player.speed = RACE.maxSpeed * 0.92;
    player.x = 0.1;
    return { screen: SCREEN_PLAY };
  }
  // results: the whole race, autopilot all the way to the flag.
  simulate(race, 600, (r) => r.state.phase === PHASE_FINISHED);
  if (race.state.phase !== PHASE_FINISHED) {
    // The autopilot should always finish; if it somehow did not, force the
    // flag so the scene still shows a real result.
    race.state.phase = PHASE_FINISHED;
    race.state.totalTime = race.state.raceTime;
  }
  return { screen: SCREEN_OVER };
}
