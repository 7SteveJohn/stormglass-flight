// Stormglass sound: everything synthesized with WebAudio, no assets.
// Engine hum tracks throttle, rain is filtered noise, thunder is a low
// noise swell, gates ring a brass bell, landing thumps the wheels.

export class StormAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch set per frame.
    this.engineOsc = [0, 7].map((detune) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = detune;
      o.frequency.value = 62;
      return o;
    });
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    for (const o of this.engineOsc) { o.connect(this.engineFilter); o.start(); }
    this.engineFilter.connect(this.engineGain).connect(this.master);

    // Rain: looped white noise, highpassed hiss at low level.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const rain = ctx.createBufferSource();
    rain.buffer = buf; rain.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass'; rainFilter.frequency.value = 1400;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0.035;
    rain.connect(rainFilter).connect(this.rainGain).connect(this.master);
    rain.start();
  }

  setEngine(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 48 + throttle * 74 + speed * 0.22 : 0;
    for (const o of this.engineOsc) o.frequency.setTargetAtTime(Math.max(1, rpm), t, 0.09);
    this.engineGain.gain.setTargetAtTime(flying && !this.muted ? 0.055 + throttle * 0.05 : 0, t, 0.12);
    this.rainGain.gain.setTargetAtTime(this.muted ? 0 : 0.035, t, 0.2);
  }

  bell(step = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const base = 523 * Math.pow(1.122, step);
    for (const [mult, gain] of [[1, 0.16], [2.76, 0.05], [5.4, 0.02]]) {
      const o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = base * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + 1.2);
    }
  }

  thunder() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(55, t + 1.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 2.2);
  }

  thump(big = false) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(big ? 88 : 64, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.32);
    const g = ctx.createGain();
    g.gain.setValueAtTime(big ? 0.4 : 0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.45);
    if (big) this.thunder();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
