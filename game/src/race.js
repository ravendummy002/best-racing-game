// The race itself: no drawing, no browser in it. The player's car, seven rivals,
// laps, timing, boost pads, slipstream, off-track slowdown and bumps. step()
// advances one fixed step and returns what happened as bit flags, so the caller
// (the loop, the sound engine, the screenshot stager) can react.
import {
  KMH_PER_UNIT,
  RACE,
  RIVALS,
  SEGMENT_LENGTH,
  TRACK_LENGTH,
} from './config.js';
import { segmentAt } from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_BOOST_PAD = 4;
export const EVENT_BUMP = 8;
export const EVENT_COUNT_BEEP = 16;
export const EVENT_GO = 32;
export const EVENT_SLIPSTREAM = 64;

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

/** How far off the road a car may go before it is stopped by the scenery. */
const X_LIMIT = 2.4;
/** |x| beyond this counts as off-track (1.0 is the road's edge). */
const OFF_TRACK = 1.05;

function makeRival(def, index, random) {
  return {
    name: def.name,
    color: def.color,
    colorDark: def.colorDark,
    pace: def.pace,
    // Staggered ahead of the player on the grid, so the race starts as a chase.
    z: 600 + index * 320,
    x: -0.55 + (index % 4) * 0.36,
    xTarget: 0,
    speed: 0,
    wobble: 0.25 + random() * 0.35,
    phase: random() * Math.PI * 2,
    lap: 1,
  };
}

export function createRace(segments, random) {
  const player = {
    z: 0,
    x: 0,
    speed: 0,
    lap: 1,
    boost: 100,
    boosting: false,
    slipstream: false,
    offTrack: false,
    bumpCooldown: 0,
  };
  const rivals = RIVALS.map((def, index) => makeRival(def, index, random));
  const state = {
    phase: PHASE_TITLE,
    segments,
    player,
    rivals,
    countdown: RACE.countdown,
    countdownShown: 4,
    raceTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: Infinity,
    totalTime: 0,
    position: 8,
    message: '',
    messageUntil: 0,
    finishedAt: 0,
  };

  function reset() {
    player.z = 0;
    player.x = 0;
    player.speed = 0;
    player.lap = 1;
    player.boost = 100;
    player.boosting = false;
    player.slipstream = false;
    player.offTrack = false;
    player.bumpCooldown = 0;
    rivals.forEach((rival, index) => {
      rival.z = 600 + index * 320;
      rival.x = -0.55 + (index % 4) * 0.36;
      rival.xTarget = rival.x;
      rival.speed = 0;
      rival.lap = 1;
    });
    state.phase = PHASE_COUNTDOWN;
    state.countdown = RACE.countdown;
    state.countdownShown = 4;
    state.raceTime = 0;
    state.lapStart = 0;
    state.lapTimes = [];
    state.bestLap = Infinity;
    state.totalTime = 0;
    state.position = 8;
    state.message = '';
    state.messageUntil = 0;
    state.finishedAt = 0;
  }

  function totalDistance(car) {
    return car.z;
  }

  function updatePosition() {
    let place = 1;
    for (const rival of rivals) {
      if (totalDistance(rival) > totalDistance(player)) place += 1;
    }
    state.position = place;
  }

  function showMessage(text, seconds) {
    state.message = text;
    state.messageUntil = state.raceTime + seconds;
  }

  function crossLap() {
    const lapTime = state.raceTime - state.lapStart;
    state.lapTimes.push(lapTime);
    if (lapTime < state.bestLap) state.bestLap = lapTime;
    state.lapStart = state.raceTime;
    player.lap += 1;
    if (player.lap > RACE.laps) {
      state.phase = PHASE_FINISHED;
      state.totalTime = state.raceTime;
      state.finishedAt = state.raceTime;
      return EVENT_FINISH;
    }
    showMessage(player.lap === RACE.laps ? 'FINAL LAP!' : `LAP ${player.lap}/${RACE.laps}`, 2.5);
    return EVENT_LAP;
  }

  function stepPlayer(dt, input) {
    const speedPercent = player.speed / RACE.maxSpeed;
    const segment = segmentAt(segments, player.z);
    const onPad = segment.boost && Math.abs(player.x) < 1;

    // Throttle, brake and drag.
    if (input.throttle) player.speed += RACE.accel * dt;
    else if (input.brake) player.speed -= RACE.braking * dt;
    else player.speed -= RACE.drag * dt;
    if (player.speed < 0) player.speed = 0;

    // Boost: Space spends the meter for extra top speed.
    player.boosting = input.boost && player.boost > 0 && player.speed > RACE.maxSpeed * 0.3;
    if (player.boosting) player.boost = Math.max(0, player.boost - RACE.boostDrain * dt);
    const topSpeed = RACE.maxSpeed * (player.boosting ? 1 + RACE.boostSpeed : 1);

    // Off-track: the sand drags the car down hard.
    player.offTrack = Math.abs(player.x) > OFF_TRACK;
    const limit = player.offTrack ? RACE.maxSpeed * RACE.offTrackLimit : topSpeed;
    if (player.speed > limit) player.speed = Math.max(limit, player.speed - RACE.braking * 1.4 * dt);

    // Steering, weaker at speed; the curve throws the car outwards.
    const steerAuthority = 0.4 + 0.6 * (1 - speedPercent * 0.55);
    player.x += input.steer * RACE.steerRate * steerAuthority * dt;
    player.x -= dt * RACE.centrifugal * speedPercent * segment.curve * 0.45;
    if (player.x < -X_LIMIT) player.x = -X_LIMIT;
    if (player.x > X_LIMIT) player.x = X_LIMIT;

    // Boost pads on the road refill the meter and kick the car.
    let events = 0;
    if (onPad) {
      if (player.boost < 100) {
        player.boost = Math.min(100, player.boost + RACE.padGain * dt * 2);
        events |= EVENT_BOOST_PAD;
      }
      player.speed = Math.min(topSpeed, player.speed + RACE.accel * 0.6 * dt);
    }

    // Slipstream: tucked behind a rival, the meter fills and the car gains.
    player.slipstream = false;
    for (const rival of rivals) {
      const ahead = rival.z - player.z;
      if (ahead > 0 && ahead < RACE.slipstreamRange && Math.abs(rival.x - player.x) < RACE.slipstreamWidth) {
        player.slipstream = true;
        break;
      }
    }
    if (player.slipstream) {
      player.boost = Math.min(100, player.boost + RACE.slipstreamGain * dt);
      player.speed = Math.min(topSpeed, player.speed + RACE.accel * 0.25 * dt);
      events |= EVENT_SLIPSTREAM;
    }

    // Bumps: trading paint with a rival costs speed and shoves the car sideways.
    if (player.bumpCooldown > 0) player.bumpCooldown -= dt;
    for (const rival of rivals) {
      const dz = rival.z - player.z;
      if (Math.abs(dz) < RACE.bumpDistance && Math.abs(rival.x - player.x) < RACE.bumpWidth) {
        if (player.bumpCooldown <= 0) {
          player.speed *= RACE.bumpSlow;
          player.x += player.x < rival.x ? -0.18 : 0.18;
          player.bumpCooldown = 0.6;
          events |= EVENT_BUMP;
        }
        break;
      }
    }

    const previousLap = Math.floor(player.z / TRACK_LENGTH);
    player.z += player.speed * dt;
    if (Math.floor(player.z / TRACK_LENGTH) > previousLap) events |= crossLap();
    return events;
  }

  function stepRivals(dt) {
    for (const rival of rivals) {
      // A rival's pace wobbles gently, so the field breathes instead of marching.
      const wobble = 0.97 + 0.05 * Math.sin(state.raceTime * rival.wobble + rival.phase);
      let target = RACE.maxSpeed * rival.pace * wobble;
      // Rubber band: a rival far ahead eases off, one far behind pushes on, so the
      // field stays close for the whole race instead of spreading out.
      const gap = rival.z - player.z;
      if (gap > 2600) target *= 0.95;
      else if (gap < -2600) target *= 1.05;
      const segment = segmentAt(segments, rival.z);
      // Rivals brake for the hairpin like everyone else.
      if (Math.abs(segment.curve) >= 5) target *= 0.72;
      else if (Math.abs(segment.curve) >= 3) target *= 0.86;
      if (rival.speed < target) rival.speed = Math.min(target, rival.speed + RACE.accel * 0.9 * dt);
      else rival.speed = Math.max(target, rival.speed - RACE.braking * dt);
      rival.z += rival.speed * dt;
      rival.lap = Math.floor(rival.z / TRACK_LENGTH) + 1;
      // Drift across the road: each rival picks a line and wanders along it.
      rival.xTarget = 0.55 * Math.sin(state.raceTime * rival.wobble * 0.6 + rival.phase);
      rival.x += (rival.xTarget - rival.x) * Math.min(1, dt * 0.9);
      if (rival.x > 0.85) rival.x = 0.85;
      if (rival.x < -0.85) rival.x = -0.85;
    }
  }

  /**
   * One fixed step. `input` is { steer (-1..1), throttle, brake, boost }. Returns
   * a bitmask of EVENT_* flags for the sound engine and the loop to react to.
   */
  function step(dt, input) {
    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      const shown = Math.ceil(state.countdown);
      let events = 0;
      if (shown !== state.countdownShown && shown > 0) {
        state.countdownShown = shown;
        events |= EVENT_COUNT_BEEP;
      }
      if (state.countdown <= 0) {
        state.phase = PHASE_RACE;
        state.raceTime = 0;
        state.lapStart = 0;
        events |= EVENT_GO;
      }
      // The grid creeps forward on the lights, the way a real start does.
      player.speed = Math.max(0, player.speed + 120 * dt);
      stepRivals(dt * 0.2);
      return events;
    }
    if (state.phase !== PHASE_RACE) return 0;
    state.raceTime += dt;
    let events = stepPlayer(dt, input);
    stepRivals(dt);
    updatePosition();
    if (state.message && state.raceTime > state.messageUntil) state.message = '';
    return events;
  }

  /** The speed the HUD shows, in km/h. */
  function speedKmh() {
    return Math.round(player.speed * KMH_PER_UNIT);
  }

  /** Fraction of the current lap completed, 0..1, for the progress bar. */
  function lapProgress() {
    return ((player.z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH / TRACK_LENGTH;
  }

  /** Race progress of every car (0..1 across all laps) for the progress bar dots. */
  function fieldProgress() {
    const total = RACE.laps * TRACK_LENGTH;
    const cars = [{ x: player.x, progress: player.z / total, isPlayer: true, color: '#ff6a1a' }];
    for (const rival of rivals) {
      cars.push({ x: rival.x, progress: rival.z / total, isPlayer: false, color: rival.color });
    }
    return cars;
  }

  reset();
  // The title screen shows the grid at rest; reset() leaves the race in countdown,
  // so put it back to title until the player starts.
  state.phase = PHASE_TITLE;

  return { state, reset, step, speedKmh, lapProgress, fieldProgress };
}
