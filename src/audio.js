// Sound for the showcase: worklet-synthesised flat-plane V8, wind, and pre-rendered one-shots.

const WORKLET_SRC = `
const TAU = Math.PI * 2;
const AMP = [1, .88, 1.1, .84, 1.02, .98, .95, 1.15];
const OFF = [0, .022, -.016, .012, -.02, .017, .006, -.012];

class Svf {
  constructor(f, q) { this.a = 0; this.b = 0; this.bp = 0; this.lp = 0; this.set(f, q); }
  set(f, q) {
    const g = Math.tan(Math.PI * Math.min(f, sampleRate * .45) / sampleRate);
    this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  }
  run(x) {
    const v3 = x - this.b;
    const v1 = this.a1 * this.a + this.a2 * v3;
    const v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b;
    this.bp = v1 * this.k; this.lp = v2;
  }
}

// Reflection from the open pipe end: inverted, lowpassed.
class Pipe {
  constructor(sec, g) { this.d = new Float32Array(Math.max(2, Math.round(sec * sampleRate))); this.i = 0; this.g = g; this.z = 0; }
  run(x) {
    this.z += .45 * (this.d[this.i] - this.z);
    const y = x - this.g * this.z;
    this.d[this.i] = y;
    if (++this.i === this.d.length) this.i = 0;
    return y;
  }
}

class V8 extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 0, minValue: 0, maxValue: 10000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.seed = 22222; this.t = 0; this.wander = 0;
    this.rpm = 0; this.load = 0; this.gate = 0;
    this.until = 1; this.cyl = 0; this.jit = 0; this.crank = 0; this.fire = 0;
    this.nowA = 0; this.nowB = 0; this.nextA = 0; this.nextB = 0;
    this.a1 = 0; this.a2 = 0; this.b1 = 0; this.b2 = 0; this.pop = 0;
    this.pipeA = new Pipe(.0019, .42); this.pipeB = new Pipe(.0023, .42); this.tail = new Pipe(.0064, .25);
    this.f1 = new Svf(135, 1.1); this.f2 = new Svf(430, .9); this.f3 = new Svf(1650, 2.6); this.f4 = new Svf(3300, 1.8);
    this.intake = new Svf(500, 1.6); this.lp = new Svf(2000, .75); this.sideLp = new Svf(2500, .7);
    this.hx = 0; this.hy = 0; this.sx = 0; this.sy = 0; this.ox = 0; this.oy = 0;
    this.hp = 1 - TAU * 22 / sampleRate;
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return this.seed / 2147483648; }
  process(_, outputs, params) {
    const out = outputs[0], L = out[0], R = out[1] || L, n = L.length;
    const rpmT = params.rpm[0], loadT = params.load[0];
    const gateT = Math.min(1, Math.max(0, (rpmT - 80) / 320));
    if (gateT === 0 && this.gate < 1e-4) { this.gate = 0; this.rpm = rpmT; return true; }

    const sr = sampleRate, dt = n / sr;
    const rpm0 = this.rpm, dr = (rpmT - rpm0) / n;
    const load0 = this.load, dl = (loadT - load0) / n;
    this.rpm = rpmT; this.load = loadT;
    this.t += dt;
    const rn = Math.min(1, rpmT / 9000);
    const idle = Math.max(0, 1 - Math.max(0, rpmT - 800) / 1400) * (1 - loadT);
    this.wander += (this.rnd() - this.wander) * Math.min(1, dt * 5);
    const lope = 1 + idle * (.022 * Math.sin(TAU * 1.35 * this.t) + .012 * Math.sin(TAU * 3.1 * this.t) + .12 * this.wander);
    const hz = Math.max(20, rpmT) / 60 * 4;
    const tau = Math.max(.00007, Math.min(.0012, .055 / hz));
    const k = 1 - Math.exp(-1 / (tau * sr));
    const norm = 2.7 / k;
    this.lp.set(1000 + loadT * (3000 + 4200 * rn) + 2600 * rn, .75);
    this.intake.set(330 + 900 * rn, 1.6);
    const spread = .1 + .32 * idle;
    const turb = .16 + .42 * loadT;
    const drive = 1 + 1.1 * loadT;
    const inGain = loadT * (.25 + .75 * rn);
    const level = LEVEL(rn, loadT);
    const hp = this.hp;
    const overrun = loadT < .08 && rpmT > 3200;

    for (let i = 0; i < n; i++) {
      const inc = (rpm0 + dr * i) * lope / 15 / sr;
      const load = load0 + dl * i;
      const white = this.rnd();
      this.gate += (gateT - this.gate) * .0012;

      this.nowA = this.nextA; this.nowB = this.nextB; this.nextA = 0; this.nextB = 0;
      this.until -= inc;
      if (this.until <= 0 && inc > 0) {
        const c = this.cyl, nx = (c + 1) & 7;
        const frac = Math.min(1, -this.until / inc);
        let a = AMP[c] * (1 + this.rnd() * spread) * (.5 + .5 * load) * norm;
        if (overrun && this.rnd() > .95) { a *= 1.7; this.pop = 1; }
        if (c & 1) { this.nowB += a * frac; this.nextB = a * (1 - frac); }
        else { this.nowA += a * frac; this.nextA = a * (1 - frac); }
        const j = this.rnd() * (.008 + .03 * idle);
        this.until += 1 + OFF[nx] - OFF[c] + j - this.jit;
        this.jit = j; this.cyl = nx;
      }
      this.crank += inc / 4; if (this.crank >= 1) this.crank -= 1;
      this.fire += inc; if (this.fire >= 1) this.fire -= 1;

      this.a1 += k * (this.nowA - this.a1); this.a2 += k * (this.a1 - this.a2);
      this.b1 += k * (this.nowB - this.b1); this.b2 += k * (this.b1 - this.b2);
      this.pop *= .9985;
      const tn = white * (turb + this.pop * .8);
      const a = this.pipeA.run(this.a2 * (1 + tn));
      const b = this.pipeB.run(this.b2 * (1 + tn));

      const m = this.tail.run(a * .85 + b * .22);
      this.hy = m - this.hx + hp * this.hy; this.hx = m;
      const x = this.hy;
      this.f1.run(x); this.f2.run(x); this.f3.run(x); this.f4.run(x);
      let y = x * .38 + this.f1.bp * .75 + this.f2.bp * .45
        + this.f3.bp * (.35 + .75 * load) + this.f4.bp * (.15 + .6 * load * rn);

      const breath = .5 + .5 * Math.sin(TAU * this.fire);
      this.intake.run(white * .8 * breath + (breath - .5) * .25);
      y += this.intake.bp * inGain * .5;
      y += .05 * Math.sin(TAU * this.crank * 2) + .03 * Math.sin(TAU * this.crank);

      this.lp.run(Math.tanh(y * drive + .12) );
      const o = this.lp.lp;
      this.oy = o - this.ox + hp * this.oy; this.ox = o;

      const s = (a - b) * .16;
      this.sy = s - this.sx + hp * this.sy; this.sx = s;
      this.sideLp.run(Math.tanh(this.sy));
      const g = this.gate * level, sd = this.sideLp.lp;
      L[i] = Math.tanh((this.oy + sd) * g);
      R[i] = Math.tanh((this.oy - sd) * g);
    }
    return true;
  }
}
// Lifts closed-throttle idle, which is otherwise far quieter than the loaded engine.
function LEVEL(rn, load) { return (.3 + .22 * rn) * (.75 + .25 * load) + .33 * (1 - load) * Math.exp(-rn * rn * 30); }
registerProcessor('v8-engine', V8);
`;

const TAU = Math.PI * 2;
const SHOTS = {
  ignite: { dur: 1.25, peak: 0.42, gap: 0.4 },
  reveal: { dur: 1.7, peak: 0.26, gap: 0.3 },
  launch: { dur: 1.1, peak: 0.6, gap: 0.25 },
  paint: { dur: 0.5, peak: 0.18, gap: 0.08 },
  tick: { dur: 0.014, peak: 0.09, gap: 0.045 },
};

function bandpass(sr, q) {
  let a = 0, b = 0;
  return (x, f) => {
    const g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr), k = 1 / q;
    const a1 = 1 / (1 + g * (g + k)), v3 = x - b;
    const v1 = a1 * a + g * a1 * v3, v2 = b + g * v1;
    a = 2 * v1 - a; b = 2 * v2 - b;
    return v1 * k;
  };
}

const noise = () => Math.random() * 2 - 1;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

const RENDER = {
  ignite(L, R, sr) {
    const whirr = bandpass(sr, 3), grit = bandpass(sr, 1.2), bark = bandpass(sr, 0.8);
    const hit = 0.74;
    let ph = 0, chug = 0, boom = 0;
    for (let i = 0; i < L.length; i++) {
      const t = i / sr;
      const on = smooth(t / 0.05) * (1 - smooth((t - hit + 0.02) / 0.09));
      chug += (8 + 5 * t) / sr;
      const c = 0.5 + 0.5 * Math.cos(TAU * chug);
      ph += (235 + 60 * smooth(t / 0.25) + 34 * c) / sr;
      const tone = Math.sin(TAU * ph) + 0.5 * Math.sin(TAU * ph * 2.01) + 0.3 * Math.sin(TAU * ph * 5.03);
      let v = on * (0.45 + 0.55 * c) * (0.2 * tone + whirr(tone * 0.5 + noise(), 1500 + 400 * c) * 0.5);
      v += on * 0.35 * c * c * grit(noise(), 260);
      let w = 0;
      if (t > hit) {
        const u = t - hit;
        boom += (52 + 75 * Math.exp(-u * 14)) / sr;
        const pulse = Math.pow(0.5 + 0.5 * Math.cos(TAU * boom * 2), 3);
        const env = smooth(u / 0.006) * Math.exp(-u * 6.5);
        v += env * (0.9 * Math.sin(TAU * boom) + 0.5 * pulse - 0.156);
        w = env * (0.35 + pulse) * bark(noise(), 380 + 900 * Math.exp(-u * 9)) * 1.3;
      }
      L[i] = v + w; R[i] = v + w * 0.8;
    }
  },
  reveal(L, R, sr) {
    const fl = bandpass(sr, 0.9), fr = bandpass(sr, 0.9);
    const n = L.length, dur = n / sr;
    for (let i = 0; i < n; i++) {
      const x = i / n, e = Math.pow(smooth(x / 0.68), 1.6) * (1 - smooth((x - 0.66) / 0.34));
      const f = 350 + 2600 * x * x;
      L[i] = fl(noise(), f) * e * 0.5; R[i] = fr(noise(), f * 1.12) * e * 0.5;
    }
    const notes = [587.3, 880, 1174.7, 1318.5, 1760, 2349.3, 2637];
    for (let g = 0; g < 130; g++) {
      const x = Math.pow(Math.random(), 0.7) * 0.86;
      const len = Math.floor((0.05 + Math.random() * 0.13) * sr);
      const at = Math.floor(x * dur * sr);
      const f = notes[(Math.random() * notes.length) | 0] * (1 + noise() * 0.006);
      const amp = 0.11 * Math.pow(smooth(x / 0.6), 1.2) * (1 - 0.7 * smooth((x - 0.6) / 0.26));
      const pan = Math.random(), end = Math.min(len, n - at);
      for (let i = 0; i < end; i++) {
        const w = 0.5 - 0.5 * Math.cos(TAU * i / len);
        const v = Math.sin(TAU * f * i / sr) * w * amp;
        L[at + i] += v * Math.sqrt(1 - pan); R[at + i] += v * Math.sqrt(pan);
      }
    }
  },
  launch(L, R, sr) {
    const body = bandpass(sr, 0.7), sq1 = bandpass(sr, 14), sq2 = bandpass(sr, 11), air = bandpass(sr, 0.8);
    let ph = 0, wob = 0, saw = 0;
    for (let i = 0; i < L.length; i++) {
      const t = i / sr;
      ph += (36 + 95 * Math.exp(-t * 17)) / sr;
      const v = Math.tanh(1.7 * Math.sin(TAU * ph)) * smooth(t / 0.003) * Math.exp(-t * 4.6)
        + body(noise(), 240) * Math.exp(-t * 20) * 1.1;
      const u = t - 0.07;
      let c = 0;
      if (u > 0) {
        const e = smooth(u / 0.03) * (1 - smooth((u - 0.16) / 0.34));
        wob += (noise() - wob) * 0.004;
        const f = (1180 - 420 * smooth(u / 0.5)) * (1 + wob * 0.6);
        saw += f / sr; saw -= Math.floor(saw);
        const src = noise() * 1.4 + (saw * 2 - 1) * 0.35;
        c = e * (sq1(src, f) * 0.75 + sq2(src, f * 1.83) * 0.4 + air(noise(), 2600) * 0.12);
      }
      L[i] = v + c; R[i] = v + c * 0.75;
    }
  },
  paint(L, R, sr) {
    const fl = bandpass(sr, 1.1), fr = bandpass(sr, 1.1), n = L.length;
    for (let i = 0; i < n; i++) {
      const x = i / n, e = Math.pow(Math.sin(Math.PI * Math.pow(x, 0.75)), 2);
      const f = 450 + 2300 * Math.sin(Math.PI * x);
      L[i] = fl(noise(), f) * e * (1.1 - 0.5 * x); R[i] = fr(noise(), f * 1.05) * e * (0.6 + 0.5 * x);
    }
  },
  tick(L, R, sr) {
    for (let i = 0; i < L.length; i++) {
      const t = i / sr;
      const v = Math.sin(TAU * 2900 * t) * Math.exp(-t * 900) + 0.5 * Math.sin(TAU * 5300 * t) * Math.exp(-t * 1500)
        + noise() * 0.5 * Math.exp(-t * 3500);
      L[i] = v; R[i] = v;
    }
  },
};

function renderShot(name, sr) {
  const { dur, peak } = SHOTS[name];
  const n = Math.ceil(dur * sr);
  const L = new Float32Array(n), R = new Float32Array(n);
  RENDER[name](L, R, sr);
  let max = 1e-6;
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(L[i]), Math.abs(R[i]));
  const fade = Math.max(1, Math.floor(Math.min(0.03, dur * 0.25) * sr));
  for (let i = 0; i < n; i++) {
    const g = peak / max * Math.min(1, (n - 1 - i) / fade);
    L[i] *= g; R[i] *= g;
  }
  return [L, R];
}

// Transparent below 0.7, eases to a 0.9 ceiling.
function ceilingCurve() {
  const c = new Float32Array(4097);
  for (let i = 0; i < c.length; i++) {
    const x = i / 2048 - 1, a = Math.abs(x);
    c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.2 * Math.tanh((a - 0.7) / 0.2));
  }
  return c;
}

const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0); // NaN -> 0

export function createAudio() {
  let ctx = null, startPromise = null, dead = false;
  let muted = false, sleepTimer = 0, wakeAt = 0;
  let mix, out, rpmParam = null, loadParam = null, fallback = null;
  let windFilter, windGain, roadGain, clock = 0;
  const buffers = {};
  const lastHit = { ignite: -9, reveal: -9, launch: -9, paint: -9, tick: -9 };

  const hidden = () => typeof document !== 'undefined' && document.hidden;
  const swallow = () => {};

  function wake() {
    if (!ctx || muted || hidden()) return Promise.resolve();
    wakeAt = performance.now();
    if (ctx.state === 'running') return Promise.resolve();
    try { return Promise.resolve(ctx.resume()).catch(swallow); } catch { return Promise.resolve(); }
  }
  function sleep() {
    try { ctx.suspend().catch(swallow); } catch { /* closed */ }
  }
  function onVisibility() {
    if (hidden()) sleep(); else wake();
  }

  function build(AC) {
    ctx = new AC({ latencyHint: 'interactive' });
    mix = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6; comp.knee.value = 0; comp.ratio.value = 12;
    comp.attack.value = 0.002; comp.release.value = 0.16;
    // Undo the node's built-in makeup gain: 0.6 * 5.5 dB.
    const trim = ctx.createGain(); trim.gain.value = Math.pow(10, -3.3 / 20);
    const ceil = ctx.createWaveShaper(); ceil.curve = ceilingCurve();
    out = ctx.createGain(); out.gain.value = 0;
    mix.connect(comp).connect(trim).connect(ceil).connect(out).connect(ctx.destination);
    fade();

    const sr = ctx.sampleRate;
    const nb = ctx.createBuffer(2, Math.floor(sr * 3.7), sr);
    for (let c = 0; c < 2; c++) {
      const d = nb.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = noise();
    }
    const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true;
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 350; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    const road = ctx.createBiquadFilter(); road.type = 'lowpass'; road.frequency.value = 130; road.Q.value = 0.8;
    roadGain = ctx.createGain(); roadGain.gain.value = 0;
    src.connect(windFilter).connect(windGain).connect(mix);
    src.connect(road).connect(roadGain).connect(mix);
    src.start();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  }

  async function buildEngine() {
    let url = '';
    try {
      url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      const node = new AudioWorkletNode(ctx, 'v8-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.onprocessorerror = () => { node.disconnect(); buildFallback(); };
      node.connect(mix);
      rpmParam = node.parameters.get('rpm'); loadParam = node.parameters.get('load');
    } catch {
      buildFallback();
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }

  // One wave period = one 720 degree engine cycle, so firing order sits at harmonic 8.
  function buildFallback() {
    rpmParam = loadParam = null;
    try {
      const N = 320, re = new Float32Array(N), im = new Float32Array(N);
      const amp = [1, 0.92, 1.06, 0.88, 1.03, 0.95, 1.09, 0.9], off = [0, 0.022, -0.016, 0.012, -0.02, 0.017, 0.006, -0.012];
      for (let h = 1; h < N; h++) {
        const roll = 1 / (1 + Math.pow(h / 26, 2));
        for (let c = 0; c < 8; c++) {
          const p = TAU * h * (c + off[c]) / 8;
          re[h] += amp[c] * Math.cos(p) * roll; im[h] += amp[c] * Math.sin(p) * roll;
        }
      }
      const osc = ctx.createOscillator(); osc.setPeriodicWave(ctx.createPeriodicWave(re, im)); osc.frequency.value = 0;
      const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 170; body.Q.value = 1; body.gain.value = 5;
      const horn = ctx.createBiquadFilter(); horn.type = 'peaking'; horn.frequency.value = 720; horn.Q.value = 1.6; horn.gain.value = 6;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.8;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 28;
      const gain = ctx.createGain(); gain.gain.value = 0;
      osc.connect(body).connect(horn).connect(lp).connect(hp).connect(gain).connect(mix);
      osc.start();
      fallback = { osc: osc.frequency, lp: lp.frequency, gain: gain.gain };
    } catch { fallback = null; }
  }

  function getBuffer(name) {
    if (!buffers[name]) {
      const [L, R] = renderShot(name, ctx.sampleRate);
      const b = ctx.createBuffer(2, L.length, ctx.sampleRate);
      b.getChannelData(0).set(L); b.getChannelData(1).set(R);
      buffers[name] = b;
    }
    return buffers[name];
  }
  function warm(names) {
    if (!names.length) return;
    setTimeout(() => {
      try { getBuffer(names[0]); } catch { /* rendered again on demand */ }
      warm(names.slice(1));
    }, 120);
  }

  function fade() {
    out.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.06);
  }

  function start() {
    if (dead) return Promise.resolve();
    if (startPromise) { wake(); return startPromise; }
    try {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) { dead = true; return Promise.resolve(); }
      build(AC);
      const woke = wake();
      const engine = buildEngine();
      if (muted || hidden()) sleep();
      warm(['tick', 'ignite', 'reveal', 'launch', 'paint']);
      // resume() can stay pending forever without a gesture, so don't wait on it indefinitely.
      startPromise = Promise.race([Promise.all([woke, engine]), new Promise((r) => setTimeout(r, 1500))]).then(swallow, swallow);
      return startPromise;
    } catch {
      dead = true;
      try { ctx?.close()?.catch(swallow); } catch { /* already closed */ }
      ctx = null;
      return Promise.resolve();
    }
  }

  function setMuted(value) {
    muted = !!value;
    if (!ctx) return;
    clearTimeout(sleepTimer);
    fade();
    if (muted) sleepTimer = setTimeout(sleep, 450); else wake();
  }

  function update(s) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const rpm = clamp01(s.rpm / 9000) * 9000, load = clamp01(s.load), speed = clamp01(s.speed);
    clock += clamp01(s.dt);
    if (rpmParam) {
      rpmParam.setTargetAtTime(rpm, now, 0.025);
      loadParam.setTargetAtTime(load, now, 0.04);
    } else if (fallback) {
      const rn = rpm / 9000, lope = rpm < 1600 ? 1 + 0.02 * Math.sin(clock * 8.5) + 0.012 * Math.sin(clock * 19) : 1;
      fallback.osc.setTargetAtTime(rpm / 120 * lope, now, 0.025);
      fallback.lp.setTargetAtTime(600 + load * 3800 + rn * 2200, now, 0.04);
      fallback.gain.setTargetAtTime(clamp01((rpm - 80) / 320) * (0.13 + 0.1 * rn) * (0.75 + 0.25 * load), now, 0.04);
    }
    const gust = 1 + 0.16 * Math.sin(clock * 1.7) + 0.1 * Math.sin(clock * 4.3 + 1);
    windFilter.frequency.setTargetAtTime(320 + 1100 * speed * gust, now, 0.12);
    windGain.gain.setTargetAtTime(0.16 * speed * speed * gust, now, 0.12);
    roadGain.gain.setTargetAtTime(0.3 * speed, now, 0.12);
  }

  function hit(name) {
    const shot = SHOTS[name];
    if (!shot || !ctx || muted || hidden()) return;
    // A context that never resumed would queue everything up and play it at once.
    if (ctx.state !== 'running' && performance.now() - wakeAt > 1000) return;
    const now = performance.now() / 1000;
    if (now - lastHit[name] < shot.gap) return;
    lastHit[name] = now;
    try {
      const src = ctx.createBufferSource();
      src.buffer = getBuffer(name);
      if (name === 'tick') src.playbackRate.value = 0.94 + Math.random() * 0.12;
      src.connect(mix);
      src.start();
    } catch { /* a missed one-shot is not worth an error */ }
  }

  return { start, setMuted, update, hit };
}
