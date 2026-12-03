// Keyboard and pointer driving. Held keys give steer/throttle/brake/
// handbrake every frame; one-shot presses (confirm, pause, restart) are
// queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. The pointer steers toward
// itself and holding it down accelerates.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_TRACK = 8;
export const ACTION_CAR = 16;
export const ACTION_TUNE = 32;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const HANDBRAKE = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const TRACK = new Set(['KeyT']);
const CAR = new Set(['KeyC']);
const TUNE = new Set(['KeyV']);

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let handbrake = false;
  let actions = 0;
  let pointerDown = false;
  let pointerX = 0;
  let pointerY = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (HANDBRAKE.has(event.code)) {
      handbrake = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (TRACK.has(event.code)) {
      if (!event.repeat) actions |= ACTION_TRACK;
    } else if (CAR.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CAR;
    } else if (TUNE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_TUNE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (HANDBRAKE.has(event.code)) handbrake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false; right = false; up = false; down = false; handbrake = false; pointerDown = false;
  });
  target.addEventListener('pointerdown', (event) => {
    pointerDown = true;
    pointerX = event.clientX;
    pointerY = event.clientY;
    actions |= ACTION_CONFIRM;
  });
  target.addEventListener('pointermove', (event) => {
    pointerX = event.clientX;
    pointerY = event.clientY;
  });
  window.addEventListener('pointerup', () => { pointerDown = false; });

  return {
    /**
     * The driving input for this frame. `carScreen` is the player car's
     * position in client pixels (the camera keeps it near the centre), used
     * only for pointer steering.
     */
    drive(carScreen) {
      let steer = (right ? 1 : 0) - (left ? 1 : 0);
      let throttle = up ? 1 : 0;
      if (pointerDown && carScreen) {
        const dx = pointerX - carScreen.x;
        if (Math.abs(dx) > 24) steer = Math.max(-1, Math.min(1, dx / 220));
        throttle = 1;
      }
      return {
        steer,
        throttle,
        brake: down ? 1 : 0,
        handbrake,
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
