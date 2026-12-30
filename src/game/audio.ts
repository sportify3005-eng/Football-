/** All sound is synthesised with Web Audio. */
export class Sound {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicBus!: GainNode;
  private crowdGain!: GainNode;
  private crowdFilter!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private nextStep = 0;
  private step = 0;
  private timer = 0;
  private swell = 0;
  muted = false;
  musicOn = true;
  intensity = 0; // 0 menu, 1 match

  resume() {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
  }

  private init() {
    const AC = window.AudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    const comp = c.createDynamicsCompressor();
    comp.connect(c.destination);
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(comp);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);
    this.musicBus = c.createGain();
    this.musicBus.gain.value = 0.16;
    this.musicBus.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = last * 0.6 + (Math.random() * 2 - 1) * 0.4;
      d[i] = last * 2;
    }
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.crowdFilter = c.createBiquadFilter();
    this.crowdFilter.type = 'bandpass';
    this.crowdFilter.frequency.value = 620;
    this.crowdFilter.Q.value = 0.7;
    this.crowdGain = c.createGain();
    this.crowdGain.gain.value = 0;
    src.connect(this.crowdFilter).connect(this.crowdGain).connect(this.master);
    src.start();
    this.nextStep = c.currentTime + 0.1;
    this.timer = window.setInterval(() => this.sequence(), 60);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.value = m ? 0 : 0.85;
  }

  dispose() {
    clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }

  private env(t: number, peak: number, attack: number, decay: number, dest: AudioNode = this.sfx) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, dest?: AudioNode, attack = 0.005) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    o.connect(this.env(t, vol, attack, dur, dest ?? this.sfx));
    o.start(t);
    o.stop(t + dur + attack + 0.05);
  }

  private hiss(freq: number, q: number, dur: number, vol: number, delay = 0, sweepTo?: number, type: BiquadFilterType = 'bandpass', dest?: AudioNode, attack = 0.004) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    s.connect(f).connect(this.env(t, vol, attack, dur, dest ?? this.sfx));
    s.start(t, Math.random());
    s.stop(t + dur + attack + 0.05);
  }

  kick(power: number) {
    this.tone('sine', 160 + power * 60, 45, 0.13 + power * 0.08, 0.5 + power * 0.4);
    this.hiss(1800, 0.8, 0.05, 0.35 + power * 0.3);
    if (power > 0.75) this.hiss(500, 1, 0.35, 0.35, 0.01, 2600);
  }
  bounce(speed: number) {
    this.tone('sine', 120, 60, 0.08, Math.min(0.3, speed * 0.04));
  }
  post(speed: number) {
    const v = Math.min(0.5, 0.15 + speed * 0.02);
    for (const [f, k] of [[523, 1], [1341, 0.6], [2217, 0.35]]) this.tone('sine', f, f * 0.99, 0.7, v * k);
    this.hiss(3000, 2, 0.04, v);
  }
  net() {
    this.hiss(3500, 0.6, 0.45, 0.4, 0, 900);
    this.hiss(900, 1, 0.3, 0.25, 0.03);
  }
  tackle() {
    this.hiss(700, 1, 0.12, 0.5);
    this.tone('triangle', 110, 50, 0.12, 0.45);
  }
  slide() {
    this.hiss(1400, 0.7, 0.4, 0.3, 0, 500);
  }
  /** a held catch is a soft leather thump; a punch clear cracks */
  save(caught = false) {
    if (caught) {
      this.tone('sine', 130, 55, 0.14, 0.6);
      this.hiss(520, 0.9, 0.09, 0.45, 0, undefined, 'lowpass');
    } else {
      this.tone('square', 190, 70, 0.1, 0.25);
      this.hiss(1100, 1, 0.14, 0.5);
    }
    this.cheer(0.5);
  }
  whistle(kind: 'start' | 'half' | 'end' | 'short') {
    const blow = (delay: number, dur: number) => {
      this.tone('square', 2350, 2320, dur, 0.09, delay, undefined, 0.02);
      this.tone('square', 2410, 2390, dur, 0.07, delay, undefined, 0.02);
      this.tone('sine', 2380, 2360, dur, 0.14, delay, undefined, 0.02);
    };
    if (kind === 'short') blow(0, 0.16);
    else if (kind === 'start') blow(0, 0.42);
    else if (kind === 'half') { blow(0, 0.25); blow(0.35, 0.55); }
    else { blow(0, 0.25); blow(0.35, 0.25); blow(0.7, 0.9); }
  }
  ui(kind: 'move' | 'select' | 'back') {
    if (kind === 'move') this.tone('square', 660, 660, 0.04, 0.08);
    else if (kind === 'select') { this.tone('square', 660, 660, 0.06, 0.1); this.tone('square', 990, 990, 0.1, 0.1, 0.06); }
    else this.tone('square', 440, 300, 0.1, 0.1);
  }
  superCharge() {
    this.tone('sawtooth', 80, 640, 1.0, 0.22, 0, undefined, 0.3);
    this.tone('sawtooth', 120, 965, 1.0, 0.16, 0, undefined, 0.3);
    this.hiss(300, 2, 1.1, 0.4, 0, 6000, 'bandpass', undefined, 0.4);
    [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.14, 0.1, 0.35 + i * 0.09));
  }
  superHit() {
    this.tone('sine', 220, 30, 0.8, 0.9);
    this.hiss(4000, 0.5, 0.7, 0.6, 0, 200, 'lowpass');
    this.tone('sawtooth', 700, 90, 0.5, 0.2);
  }
  impact() {
    this.tone('sine', 120, 28, 0.6, 0.9);
    this.hiss(2500, 0.5, 0.25, 0.5, 0, 300, 'lowpass');
  }
  cheer(amount: number) {
    this.swell = Math.max(this.swell, amount);
  }
  goal() {
    this.cheer(1.6);
    this.hiss(900, 0.4, 3.2, 0.55, 0, 1400, 'bandpass', undefined, 0.25);
    [392, 523, 659, 784, 1047].forEach((f, i) => {
      this.tone('sawtooth', f, f, i === 4 ? 0.9 : 0.14, 0.12, 0.1 + i * 0.12);
      this.tone('square', f * 1.5, f * 1.5, i === 4 ? 0.9 : 0.14, 0.05, 0.1 + i * 0.12);
    });
  }

  update(dt: number, excitement: number) {
    if (!this.ctx) return;
    this.swell = Math.max(0, this.swell - dt * 0.4);
    const lvl = this.intensity ? 0.07 + excitement * 0.1 + this.swell * 0.28 : 0.025;
    this.crowdGain.gain.setTargetAtTime(lvl * (1 + Math.sin(this.ctx.currentTime * 2.3) * 0.08), this.ctx.currentTime, 0.12);
    this.crowdFilter.frequency.setTargetAtTime(560 + this.swell * 500, this.ctx.currentTime, 0.2);
    this.musicBus.gain.setTargetAtTime(this.musicOn ? (this.intensity ? 0.07 : 0.2) : 0, this.ctx.currentTime, 0.3);
  }

  /** driving anime-opening loop: drums, bass, arpeggio, lead */
  private sequence() {
    const c = this.ctx;
    if (!c || !this.musicOn || c.state !== 'running') return;
    const spb = 60 / 156 / 4;
    if (this.nextStep < c.currentTime) this.nextStep = c.currentTime;
    const chords = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]];
    const lead = [76, 0, 76, 74, 72, 0, 69, 0, 72, 0, 74, 0, 76, 0, 81, 0, 77, 0, 76, 74, 72, 0, 69, 0, 72, 74, 76, 0, 72, 0, 0, 0, 79, 0, 79, 77, 76, 0, 74, 0, 71, 0, 74, 0, 79, 0, 83, 0, 80, 0, 0, 80, 83, 0, 81, 0, 80, 0, 76, 0, 71, 0, 74, 0];
    const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    const M = this.musicBus;
    while (this.nextStep < c.currentTime + 0.18) {
      const s = this.step % 64;
      const d = this.nextStep - c.currentTime;
      const ch = chords[Math.floor(s / 16) % 4];
      if (s % 4 === 0) this.tone('sine', 150, 42, 0.14, 0.9, d, M);
      if (s % 8 === 4) this.hiss(1900, 0.7, 0.13, 0.7, d, undefined, 'bandpass', M);
      if (s % 2 === 0) this.hiss(8000, 1, 0.03, s % 4 === 2 ? 0.4 : 0.2, d, undefined, 'highpass', M);
      if (s % 2 === 0) this.tone('sawtooth', hz(ch[0] - 24 + (s % 4 === 2 ? 12 : 0)), hz(ch[0] - 24 + (s % 4 === 2 ? 12 : 0)), spb * 1.6, 0.35, d, M);
      this.tone('square', hz(ch[s % 3] + 12), hz(ch[s % 3] + 12), spb * 0.8, 0.07, d, M);
      if (lead[s] && Math.floor(this.step / 64) % 4 !== 0) {
        this.tone('square', hz(lead[s]), hz(lead[s]), spb * 1.8, 0.16, d, M, 0.01);
        this.tone('sawtooth', hz(lead[s]) * 1.005, hz(lead[s]) * 1.005, spb * 1.8, 0.1, d, M, 0.01);
      }
      this.nextStep += spb;
      this.step++;
    }
  }
}
