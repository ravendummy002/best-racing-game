// Boot and the one loop: input is read every frame, the race advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between title, countdown, race, paused
// and results. ?shot=cover|action|finish|results (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, RACE, STEP } from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import {
  EVENT_BUMP,
  EVENT_COUNT_BEEP,
  EVENT_FINISH,
  EVENT_GO,
  EVENT_LAP,
  PHASE_COUNTDOWN,
  PHASE_FINISHED,
  PHASE_RACE,
  PHASE_TITLE,
  createRace,
} from './race.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  SCREEN_COUNTDOWN,
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
  createRenderer,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const segments = buildTrack(createRandom(seed));
const race = createRace(segments, createRandom(seed + 7));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best finish then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, 0, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    race.reset();
    accumulator = 0;
    screen = SCREEN_COUNTDOWN;
    announce('Lights out soon. Hold Up or the mouse button to launch.');
  }

  function finishRace() {
    screen = SCREEN_OVER;
    if (race.state.position < best || best === 0) {
      best = race.state.position;
      saveBest(best);
    }
    announce(`Race complete. You finished ${race.state.position} of ${RACE.rivals + 1}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_COUNT_BEEP) audio.countBeep();
    if (events & EVENT_GO) {
      audio.goBeep();
      announce('Go!');
    }
    if (events & EVENT_LAP) audio.lapBeep();
    if (events & EVENT_BUMP) audio.bumpThud();
    if (events & EVENT_FINISH) {
      audio.finishFanfare();
      finishRace();
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_OVER || screen === SCREEN_PAUSED)) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startRace();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    }
  }

  function step() {
    if (race.state.phase === PHASE_TITLE) return;
    const events = race.step(STEP, input.driving());
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
      // The countdown lives in the race; the screen follows the race phase.
      if (race.state.phase === PHASE_RACE && screen === SCREEN_COUNTDOWN) screen = SCREEN_PLAY;
    } else {
      accumulator = 0;
    }
    const racing = screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN;
    const { player } = race.state;
    audio.update(player.speed / RACE.maxSpeed, player.boosting, player.offTrack, racing);
    renderer.draw(race, screen, best, input);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Circuit. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
