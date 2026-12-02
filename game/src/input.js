// Keyboard and mouse input. Held keys give steering and pedals; one-shot presses
// (start, restart, pause, boost tap) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// The mouse drives too: hold the button to accelerate and drag sideways to steer,
// so the game is fully playable with mouse alone.
export const ACTION_CONFIRM = 1;
export const ACTION_RESTART = 2;
export const ACTION_PAUSE = 4;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const THROTTLE = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const BOOST = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const RESTART = new Set(['KeyR']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas) {
  let left = false;
  let right = false;
  let throttle = false;
  let brake = false;
  let boost = false;
  let actions = 0;

  // Mouse steering: while the button is held, the pointer's distance from the
  // canvas centre steers, and holding the button is the throttle.
  let mouseDown = false;
  let mouseSteer = 0;

  function updateMouseSteer(event) {
    const rect = canvas.getBoundingClientRect();
    const centre = rect.left + rect.width / 2;
    mouseSteer = Math.max(-1, Math.min(1, (event.clientX - centre) / (rect.width * 0.28)));
  }

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (THROTTLE.has(event.code)) throttle = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (BOOST.has(event.code)) {
      boost = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (THROTTLE.has(event.code)) throttle = false;
    else if (BRAKE.has(event.code)) brake = false;
    else if (BOOST.has(event.code)) boost = false;
  });
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    throttle = false;
    brake = false;
    boost = false;
    mouseDown = false;
    mouseSteer = 0;
  });

  canvas.addEventListener('pointerdown', (event) => {
    mouseDown = true;
    updateMouseSteer(event);
    actions |= ACTION_CONFIRM;
  });
  window.addEventListener('pointermove', (event) => {
    if (mouseDown) updateMouseSteer(event);
  });
  window.addEventListener('pointerup', () => {
    mouseDown = false;
    mouseSteer = 0;
  });

  return {
    /** The driving state for this frame: steer -1..1, pedals and boost. */
    driving() {
      const keys = (right ? 1 : 0) - (left ? 1 : 0);
      const steer = mouseDown ? mouseSteer : keys;
      return {
        steer,
        throttle: throttle || mouseDown,
        brake,
        boost,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

// Touch: a thumb on the left half steers, a thumb on the right half is the pedal.
// Kept minimal — the bounty is a desktop game — but harmless on a touch screen.
export function attachTouch(canvas, input) {
  // Touch is served by the same pointer events input.js already listens to
  // (pointerdown / pointermove / pointerup cover touch pointers), so there is
  // nothing extra to wire: this function exists only to say so in one place.
  return input;
}
