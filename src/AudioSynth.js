export class AudioSynth {
  constructor() {
    this.context = null;
    this.nodes = null;
    this.enabled = false;
  }

  start() {
    if (this.enabled) {
      if (this.context?.state === 'suspended') this.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    this.context = new AudioContext();
    const ctx = this.context;
    const master = ctx.createGain();
    master.gain.value = 0.14;
    master.connect(ctx.destination);

    const engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.24;
    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    const subGain = ctx.createGain();
    subGain.gain.value = 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    const drive = ctx.createGain();
    drive.gain.value = 1.2;
    const distortion = ctx.createWaveShaper();
    distortion.curve = this.makeDistortion(130);
    distortion.oversample = '2x';
    engineOsc.connect(engineGain).connect(filter);
    subOsc.connect(subGain).connect(filter);
    filter.connect(drive).connect(distortion).connect(master);
    engineOsc.start();
    subOsc.start();

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 22;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 28;
    lfo.connect(lfoGain).connect(engineGain.gain);
    lfo.start();

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1200;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.0001;
    noise.connect(noiseFilter).connect(noiseGain).connect(master);
    noise.start();

    this.nodes = { engineOsc, subOsc, filter, drive, lfo, noiseGain, master };
    this.enabled = true;
  }

  update(speed, rpm, boosting, dt) {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime;
    const smooth = Math.max(0.015, dt * 2);
    const normalized = Math.max(0, Math.min(1, (rpm - 1200) / 7600));
    this.nodes.engineOsc.frequency.setTargetAtTime(38 + normalized * 155 + (boosting ? 28 : 0), now, smooth);
    this.nodes.subOsc.frequency.setTargetAtTime(19 + normalized * 77, now, smooth);
    this.nodes.filter.frequency.setTargetAtTime(380 + normalized * 1900 + (boosting ? 850 : 0), now, smooth);
    this.nodes.drive.gain.setTargetAtTime(1.2 + normalized * 3.8 + (boosting ? 1.2 : 0), now, smooth);
    this.nodes.noiseGain.gain.setTargetAtTime(Math.min(0.038, speed / 78 * 0.038) + (boosting ? 0.025 : 0), now, smooth);
    this.nodes.master.gain.setTargetAtTime(speed < 1 ? 0.035 : 0.14, now, 0.12);
  }

  shift() {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime;
    this.nodes.engineOsc.frequency.setTargetAtTime(42, now, 0.025);
    this.nodes.engineOsc.frequency.setTargetAtTime(115, now + 0.07, 0.12);
  }

  makeDistortion(amount) {
    const curve = new Float32Array(44100);
    const k = amount;
    const deg = Math.PI / 180;
    for (let i = 0; i < curve.length; i++) {
      const x = i * 2 / curve.length - 1;
      curve[i] = (3 + k) * x * 20 * deg / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }
}
