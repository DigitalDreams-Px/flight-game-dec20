// Sound, synthesised with WebAudio — no audio files. A puttering engine whose
// note follows the throttle, wind that rises with speed, and little chimes and
// thuds for rings, parcels and scrapes. Starts on the first user gesture.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    // Wind: looped filtered noise, gain follows airspeed.
    const noiseLength = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(ctx.destination);
    noise.start();
  }

  function update(plane, flying) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const engineLevel = flying && plane.fuel > 0 ? 0.028 + plane.throttle * 0.05 : 0;
    engineGain.gain.setTargetAtTime(engineLevel, t, 0.12);
    engineOsc.frequency.setTargetAtTime(48 + plane.throttle * 74 + plane.speed * 0.22, t, 0.12);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.055, plane.speed * 0.0008) : 0, t, 0.2);
  }

  function tone(freq, seconds, type, level, delay = 0, slideTo = null) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  return {
    start,
    update,
    toggleMute() {
      muted = !muted;
      if (ctx && muted) {
        engineGain.gain.value = 0;
        windGain.gain.value = 0;
      }
      return muted;
    },
    ring() { tone(880, 0.28, 'sine', 0.12); tone(1318, 0.4, 'sine', 0.1, 0.09); },
    delivered() { tone(659, 0.22, 'triangle', 0.14); tone(988, 0.36, 'triangle', 0.14, 0.11); },
    missed() { tone(330, 0.3, 'triangle', 0.1, 0, 247); },
    scrape() { tone(90, 0.4, 'sawtooth', 0.16, 0, 45); },
    stall() { tone(1175, 0.16, 'square', 0.045); tone(1175, 0.16, 'square', 0.045, 0.2); },
    landed() { tone(523, 0.3, 'triangle', 0.13); tone(659, 0.3, 'triangle', 0.13, 0.14); tone(784, 0.55, 'triangle', 0.14, 0.28); },
    crashed() { tone(70, 0.9, 'sawtooth', 0.2, 0, 32); },
  };
}
