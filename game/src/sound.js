// Tiny WebAudio sound, all synthesised in code: an engine hum whose pitch
// follows the player's speed, countdown beeps, a GO chime, a scrape thud and
// a finish fanfare. Created lazily on the first user gesture; every call is
// safe before that (and in screenshot mode, where it is never created).

export function createSound() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, seconds, gain, when) {
    if (!ctx) return;
    const t = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds);
  }

  return {
    /** Call from a user gesture (key or click) so the browser allows audio. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    /** Engine pitch and loudness from the player's speed (0..1 of top speed). */
    engine(speed01, racing) {
      if (!ctx || !engineOsc) return;
      engineOsc.frequency.value = 55 + speed01 * 165;
      engineGain.gain.value = racing ? 0.035 + speed01 * 0.05 : 0;
    },
    countTick() { beep(440, 0.12, 0.08, 0); },
    go() { beep(880, 0.35, 0.1, 0); },
    lap() { beep(660, 0.12, 0.07, 0); beep(990, 0.16, 0.07, 0.12); },
    scrape() { beep(140, 0.14, 0.12, 0); },
    finish() {
      beep(523, 0.16, 0.09, 0);
      beep(659, 0.16, 0.09, 0.16);
      beep(784, 0.16, 0.09, 0.32);
      beep(1046, 0.4, 0.1, 0.48);
    },
  };
}
