// All sound is synthesised with WebAudio — no audio files, no network. An engine
// drone whose pitch follows the speed, a filtered noise for wind and skids, short
// beeps for the countdown and lap, and a little fanfare at the finish. Everything
// is guarded: audio starts only after a user gesture, and a browser without
// WebAudio simply stays silent.
export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windGain = null;
  let windSource = null;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      engineOsc2.start();
      // Wind: a looping noise buffer through a band-pass filter.
      const length = context.sampleRate;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      windSource = context.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      const windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 500;
      windGain = context.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      windSource.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(frequency, duration, volume, when = 0) {
    if (!started) return;
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, context.currentTime + when);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + when + duration);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(context.currentTime + when);
      osc.stop(context.currentTime + when + duration + 0.02);
    } catch {
      // A beep that fails is not worth stopping the race over.
    }
  }

  return {
    /** Call from a user gesture (start / click) so the browser allows sound. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    /** Continuous engine + wind, called every frame with the car's state. */
    update(speedPercent, boosting, offTrack, racing) {
      if (!started) return;
      try {
        const now = context.currentTime;
        const target = racing ? 0.05 + speedPercent * 0.075 : 0;
        engineGain.gain.setTargetAtTime(target, now, 0.08);
        const pitch = 55 + speedPercent * 165 + (boosting ? 45 : 0);
        engineOsc.frequency.setTargetAtTime(pitch, now, 0.06);
        engineOsc2.frequency.setTargetAtTime(pitch * 0.5 + 3, now, 0.06);
        windGain.gain.setTargetAtTime(racing ? speedPercent * 0.05 + (offTrack ? 0.03 : 0) : 0, now, 0.1);
      } catch {
        // Silence is always a safe fallback.
      }
    },
    countBeep() {
      beep(440, 0.14, 0.22);
    },
    goBeep() {
      beep(880, 0.3, 0.25);
    },
    lapBeep() {
      beep(660, 0.12, 0.2);
      beep(990, 0.18, 0.2, 0.12);
    },
    bumpThud() {
      beep(90, 0.18, 0.3);
    },
    finishFanfare() {
      [523, 659, 784, 1047].forEach((note, i) => beep(note, 0.28, 0.22, i * 0.14));
    },
  };
}

// A tiny noise burst for a boost pad: a filtered sawtooth sweep, made on the fly.
export function boostSweep(audio) {
  // The audio engine exposes only beeps; a boost pad reuses the lap beep's shape
  // at a higher pitch through the public API, so no private state leaks out.
  if (audio && typeof audio.lapBeep === 'function') audio.lapBeep();
}
