function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function syntheticAudioLevel(seconds) {
  const beatHz = 2.0; // 120 BPM
  const phase = (seconds * beatHz) % 1;
  const kick = Math.exp(-phase * 7.5);
  const shimmer = 0.16 * (0.5 + 0.5 * Math.sin(seconds * Math.PI * 4));
  return clamp01(0.18 + 0.72 * kick + shimmer);
}

export function createAudioController({ onChange } = {}) {
  let enabled = false;
  let audioCtx = null;
  let audioStream = null;
  let audioAnalyser = null;
  let audioBins = null;
  let usingSynth = true;

  function teardown() {
    if (audioStream) {
      for (const track of audioStream.getTracks()) {
        track.stop();
      }
      audioStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch((err) => {
        console.warn('[satz/audio] AudioContext close failed:', err);
      });
      audioCtx = null;
    }
    audioAnalyser = null;
    audioBins = null;
    usingSynth = true;
  }

  return {
    syntheticLevel: syntheticAudioLevel,

    isEnabled() {
      return enabled;
    },

    isUsingSynth() {
      return usingSynth;
    },

    sample(seconds, isReactive = enabled) {
      if (!isReactive) return 0;
      if (audioAnalyser && audioBins && !usingSynth) {
        audioAnalyser.getByteFrequencyData(audioBins);
        let sum = 0;
        const count = Math.min(32, audioBins.length);
        for (let i = 0; i < count; i += 1) {
          sum += audioBins[i];
        }
        return clamp01((sum / (count * 255)) * 1.45);
      }
      return syntheticAudioLevel(seconds);
    },

    async setEnabled(nextEnabled) {
      enabled = Boolean(nextEnabled);
      if (!enabled) {
        teardown();
        onChange?.({ enabled, usingSynth });
        return;
      }

      usingSynth = true;
      onChange?.({ enabled, usingSynth });

      try {
        if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!enabled) {
            for (const track of stream.getTracks()) track.stop();
            return;
          }
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) {
            audioStream = stream;
            audioCtx = new Ctx();
            const source = audioCtx.createMediaStreamSource(stream);
            audioAnalyser = audioCtx.createAnalyser();
            audioAnalyser.fftSize = 256;
            audioAnalyser.smoothingTimeConstant = 0.78;
            source.connect(audioAnalyser);
            audioBins = new Uint8Array(audioAnalyser.frequencyBinCount);
            usingSynth = false;
          } else {
            for (const track of stream.getTracks()) track.stop();
          }
        }
      } catch (err) {
        console.warn('[satz/audio] Microphone unavailable, falling back to 120 BPM pulse:', err);
        usingSynth = true;
      }

      onChange?.({ enabled, usingSynth });
    },

    dispose() {
      enabled = false;
      teardown();
    },
  };
}
