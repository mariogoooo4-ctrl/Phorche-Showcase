import * as THREE from 'three';
import gsap from 'gsap';
import Lenis from 'lenis';
import { loadCar, WHEEL_RADIUS } from './car.js';
import { createSwarm, createWind, createStreaks, createFloor, createMonument, createHoops, createSmoke, TUBE } from './swarm.js';
import { createPost } from './post.js';
import { flight } from './flight.js';
import { createAudio } from './audio.js';
import { createType } from './type.js';

const $ = (q) => document.querySelector(q);
const { clamp, lerp, smoothstep, damp } = THREE.MathUtils;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 700 || matchMedia('(pointer: coarse)').matches;
const audio = createAudio();

/* ---------- renderer ---------- */
const canvas = $('#stage');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch {
  $('#gate-text').textContent = 'This showcase needs WebGL';
  $('#gate-sub').textContent = 'Turn on hardware acceleration, or try another browser.';
  throw new Error('WebGL unavailable');
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.localClippingEnabled = true;
renderer.transmissionResolutionScale = 0.5;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0b0c);
scene.fog = new THREE.Fog(0x0b0b0c, 10, 17);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
const { composer, bloom, fx } = createPost(renderer, scene, camera, devicePixelRatio > 1.4 ? 2 : 4);

// The lamp the visitor holds in the dark chapter. Always in the scene, so switching it on never recompiles a shader.
const lamp = new THREE.PointLight(0xfff1de, 0, 0, 1.7);
const orb = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8, 6.6), fog: false, transparent: true }));
orb.visible = false;
scene.add(lamp, orb);
const res = { value: new THREE.Vector2(1, 1) };

/* ---------- chapters ---------- */
// Camera is spherical around the car: r distance, th turn, ph height angle, ty look height, sx/sy frame shift.
const RED = 0xff0000;
const CH = [
  { name: 'Start', r: 6.25, th: 2.385, ph: 0.145, ty: 0.5, fov: 40, sx: 0.13, sy: 0.075, bg: [0x333333, 1], line: 1, grid: 0.2, speed: 1, bloom: 0.3 },
  { name: 'Air', r: 7.0, th: 1.98, ph: 0.3, ty: 0.55, fov: 38, sx: 0.1, sy: 0.05, bg: 'paint', line: 1, grid: 0.1, speed: 9, bloom: 0.22 },
  { name: 'Light', r: 6.2, th: 1.1, ph: 0.2, ty: 0.55, fov: 38, sx: 0.1, sy: 0.02, bg: [0x040405, 1], line: 1, grid: 0.05, speed: 0, bloom: 0.22 },
  { name: 'Launch', r: 6.5, th: 0.34, ph: 0.1, ty: 0.55, fov: 42, sx: 0, sy: 0.13, bg: [0x0c0c0f, 1], line: 1, grid: 0.16, speed: 0, bloom: 0.5 },
  { name: 'Garage', r: 7, th: -2.36, ph: 0.15, ty: 0.5, fov: 40, sx: -0.07, sy: 0.01, bg: [0x2b2c30, 1], line: 1, grid: 0.18, speed: 0, bloom: 0.3 },
];
const sections = [...document.querySelectorAll('#film section')];
const panels = sections.map((s) => s.querySelector('.panel'));
let tops = [];
const type = createType(panels, calm);

const PAINT = [['Red', '#ff0000'], ['Yellow', '#ffb800'], ['Blue', '#0a3dff'], ['Green', '#0b6b3a'], ['White', '#f2f4f7'], ['Grey', '#5b6068'], ['Black', '#0a0a0c']];
const WHEELS = [['Silver', '#ffffff'], ['Graphite', '#4a4d52'], ['Gold', '#d9a441'], ['Black', '#101012']];
const GLASS = [['Clear', '#ffffff'], ['Smoke', '#4c5057'], ['Amber', '#ffb36b']];

/* ---------- state ---------- */
const st = {
  t: 0, s: 0, live: false, intro: 0, vel: 0,
  yaw: 0, pitch: 0, yawV: 0, drag: false, idle: 0,
  hold: 0, holding: false, run: false, kmh: 0, drive: 0, kick: 0, reveal: 0,
  dist: 0, rear: 0, speed: 0, rpm: 0, blip: 0, night: 0, lights: 0, paint: new THREE.Color(RED), paintName: 'Red',
  curl: 0, loop: 0, orbit: 0, land: 0, pin: 0, donut: 0, donutOn: false, skidA: 0,
};
const ptr = { x: 0, y: 0, nx: 9, ny: 9, sx: 0, sy: 0, on: 0, seen: false };
let car, swarm, wind, streaks, floor, monument, hoops, smoke, lenis;

/* ---------- load ---------- */
const gateText = $('#gate-text'), gateSub = $('#gate-sub');
Promise.all([
  loadCar((p) => { gateSub.textContent = `${Math.round(p * 100)}%`; }),
  document.fonts.load('800 80px "Anybody Variable"', '0123456789').catch(() => {}),
]).then(async ([{ car: c, hdr }]) => {
  car = c;
  scene.environment = hdr;
  swarm = createSwarm(car.points, small ? 22000 : 52000);
  wind = createWind(car.heightMap, res, small ? 70 : 120);
  streaks = createStreaks(res, small ? 220 : 420);
  floor = createFloor();
  monument = createMonument();
  hoops = createHoops();
  smoke = createSmoke(small ? 90 : 170);
  scene.add(car.root, swarm.mesh, wind.mesh, streaks.mesh, floor.mesh, monument.mesh, hoops.mesh, smoke.mesh);
  for (const w of car.wheels) w.rotation.order = 'YXZ';
  if (small) { car.glass.transmission = 0; car.glass.transparent = true; car.glass.opacity = 0.35; }
  resize();
  gateSub.textContent = 'Warming up';
  await renderer.compileAsync(scene, camera).catch(() => {});
  // Draw everything once behind the gate so no chapter stutters on first use.
  monument.write('0123456789'); monument.mesh.visible = true;
  render();
  car.cut(-3);
  gsap.to(swarm.u.uAlpha, { value: 1, duration: 1.4 });
  gateText.innerHTML = 'Draw a circle';
  gateSub.textContent = 'It starts the engine';
  $('#gate-skip').hidden = false;
  gate.ready = true;
  renderer.setAnimationLoop(frame);
}).catch((err) => {
  console.error(err);
  gateText.textContent = 'The car didn’t load';
  gateSub.textContent = 'Check your connection, then reload the page.';
});

/* ---------- gate: draw a circle ---------- */
const gate = { ready: false, down: false, last: 0, sum: 0, from: 0, done: false };
const angleAt = (e) => Math.atan2(innerHeight / 2 - e.clientY, e.clientX - innerWidth / 2);
function gateDown(e) { gate.down = true; gate.sum = 0; gate.last = gate.from = angleAt(e); swarm.u.uDrawFrom.value = gate.from; }
function gateMove(e) {
  if (!gate.down) return;
  const r = Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2);
  const a = angleAt(e);
  let d = a - gate.last;
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  gate.last = a;
  if (r < 28) return; // too close to the middle to mean anything
  gate.sum += d;
  audio.hit('tick');
  if (Math.abs(gate.sum) > 5.9) start();
}
function start() {
  if (gate.done || !gate.ready) return;
  gate.done = true; gate.down = false;
  audio.start().then(() => audio.hit('ignite'));
  $('#gate').classList.add('done');
  $('#gate').inert = true;
  const u = swarm.u;
  scrollTo(0, 0);
  gsap.timeline({ onComplete: () => { unlock(); pulse(1.2); } })
    .to(u.uDraw, { value: Math.sign(gate.sum || 1) * 6.3, duration: 0.35 })
    .to(u.uTight, { value: 1, duration: 0.35 }, 0)
    .to(st, { blip: 1, duration: 0.5, ease: 'power3.out' }, 0.35)
    .add(assemble(), 0.45)
    .to(st, { intro: 1, duration: 3.2, ease: 'power3.inOut' }, 0.3);
}
function unlock() {
  document.body.classList.remove('is-locked');
  st.live = true;
  lenis?.start();
  lenis?.resize();
}

// Swarm flies into the shape of the car, then solid metal sweeps through it nose to tail.
function assemble() {
  const u = swarm.u;
  return gsap.timeline()
    .set(u.uFront, { value: -3.2 }).set(u.uAlpha, { value: 1 }).add(() => car.cut(-3), 0)
    .fromTo(u.uForm, { value: 0 }, { value: 1, duration: calm ? 0.3 : 1.7, ease: 'power2.inOut' })
    .add(() => audio.hit('reveal'), 0.5)
    .to(u.uFront, { value: 3.2, duration: 1.7, ease: 'power1.inOut', onUpdate: () => car.cut(u.uFront.value) }, '-=0.25')
    .add(() => car.cut(10))
    .to(u.uAlpha, { value: 0, duration: 0.4 })
    .to(u.uDust, { value: 1, duration: 1.5 }, '-=1');
}

/* ---------- pointer ---------- */
let press = null;
addEventListener('pointermove', (e) => {
  ptr.nx = (e.clientX / innerWidth) * 2 - 1; ptr.ny = 1 - (e.clientY / innerHeight) * 2;
  if (!ptr.seen) { ptr.x = ptr.nx; ptr.y = ptr.ny; ptr.seen = true; }
  ptr.on = 1;
  if (!gate.done) return gate.ready && gateMove(e);
  if (st.drag) {
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    press.x = e.clientX; press.y = e.clientY; press.far += Math.abs(dx) + Math.abs(dy);
    st.yawV = -dx * 0.0052;
    st.yaw += st.yawV;
    if (e.pointerType === 'mouse') st.pitch = clamp(st.pitch + dy * 0.003, -0.12, 0.75);
    st.idle = 0;
  }
});
canvas.addEventListener('pointerdown', (e) => {
  if (!gate.done) { if (gate.ready) gateDown(e); return; }
  st.drag = true; press = { x: e.clientX, y: e.clientY, far: 0 };
  if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId);
});
const up = (e) => {
  gate.down = false;
  if (st.drag && press.far < 6 && e.type === 'pointerup' && hitsCar()) { st.blip = 1; st.kick = 0.35; pulse(1); }
  st.drag = false;
  if (e.pointerType !== 'mouse') ptr.on = 0;
};
addEventListener('pointerup', up); addEventListener('pointercancel', up);
document.documentElement.addEventListener('pointerleave', () => { ptr.on = 0; });
$('#gate-skip').addEventListener('click', start);

const ray = new THREE.Raycaster(), carBox = new THREE.Box3(new THREE.Vector3(-1, 0, -2.3), new THREE.Vector3(1, 1.25, 2.3)), tmp = new THREE.Vector3();
const hitsCar = () => { ray.setFromCamera(tmp.set(ptr.nx, ptr.ny, 0), camera); return ray.ray.intersectsBox(carBox); };

/* ---------- scroll ---------- */
history.scrollRestoration = 'manual';
if (!calm) {
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
  lenis.stop();
}
function goto(i) {
  if (!st.live || st.run) return;
  const y = tops[i];
  if (lenis) lenis.scrollTo(y, { duration: 2, easing: (x) => 1 - Math.pow(1 - x, 4), force: true }); else scrollTo(0, y);
}
$('.mark').addEventListener('click', (e) => { e.preventDefault(); goto(0); });

const NUM = [1, 3, 5, 7, 9];
const ol = $('#tach ol');
const chapterButtons = CH.map((c, i) => {
  const li = document.createElement('li'), b = document.createElement('button');
  li.style.left = `${(NUM[i] / 9) * 100}%`;
  b.type = 'button'; b.dataset.n = NUM[i]; b.textContent = `${NUM[i]} ${c.name}`;
  b.setAttribute('aria-label', c.name);
  b.addEventListener('click', () => goto(i));
  li.append(b); ol.append(li);
  return b;
});
const ticks = Array.from({ length: 91 }, (_, i) => {
  const t = document.createElement('i');
  if (i >= 80) t.className = 'hot';
  $('#ticks').append(t);
  return t;
});
const rpmOut = $('#rpm');

/* ---------- launch ---------- */
const hold = $('#hold');
const press1 = (e) => { if (st.run || !st.live) return; e.preventDefault?.(); st.holding = true; lenis?.stop(); };
const letGo = () => { if (!st.holding) return; st.holding = false; if (!st.run) lenis?.start(); };
hold.addEventListener('pointerdown', press1);
hold.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo); addEventListener('blur', letGo);
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  const onHold = document.activeElement === hold;
  if (onHold || (e.code === 'Space' && document.activeElement === document.body && Math.abs(st.s - 3.2) < 0.45)) { e.preventDefault(); if (!e.repeat) press1(e); }
});
addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'Enter') letGo(); });

let runTl;
function launch() {
  st.run = true; st.holding = false;
  audio.hit('launch');
  const wild = !calm;
  pulse(1.6);
  const tl = runTl = gsap.timeline();
  tl.fromTo(fx.uShock, { value: 0.01 }, { value: 1, duration: 0.9, ease: 'power2.out' }, 0)
    .set(fx.uShock, { value: -1 }, 0.9)
    .fromTo(fx.uFlash, { value: wild ? 0.5 : 0 }, { value: 0, duration: 0.35 }, 0)
    .to(st, { hold: 0, duration: 0.2 }, 0)
    .to(st, { drive: 1, duration: 1.3, ease: 'power2.out' }, 0)
    .to(st, { kmh: 320, duration: wild ? 6.1 : 3.2, ease: 'power2.out' }, 0);
  // Hold the page still for the whole run, wherever it was started from.
  st.pin = st.s; tl.to(st, { pin: 3.56, duration: 0.8, ease: 'power2.inOut' }, 0);
  let end = 3.2;
  if (wild) {
    // The road rolls up into a tunnel, the car drives once around it, the camera swings to the nose.
    tl.to(st, { curl: 1, duration: 1.7, ease: 'power2.inOut' }, 0.5)
      .to(st, { loop: Math.PI * 2, duration: 2.5, ease: 'power2.inOut' }, 2.1)
      .add(() => audio.hit('paint'), 2.6)
      .to(st, { orbit: 2.35, duration: 2.1, ease: 'sine.inOut' }, 4.2);
    end = 6.2;
  }
  const arrive = () => {
    Object.assign(st, { drive: 0, kmh: 0, curl: 0, loop: 0, orbit: 0, land: 0, pin: 0, idle: 0, run: false });
    if (lenis) { lenis.start(); lenis.scrollTo(tops[4], { immediate: true, force: true }); } else scrollTo(0, tops[4]);
    readScroll(); st.s = target;
    pulse(0.7);
  };
  if (calm) { // no camera sweep for reduced motion: fade out, arrive, fade in
    const view3d = renderer.domElement;
    tl.to(view3d, { opacity: 0, duration: 0.5 }, end).add(arrive, end + 0.55).to(view3d, { opacity: 1, duration: 0.7 }, end + 0.7);
    return;
  }
  // Then one unbroken landing: brakes on, the tunnel opens back into road, and the same camera move carries on into the garage.
  tl.set(st, { land: 3.56 }, end)
    .to(st, { land: 4, duration: 3.8, ease: 'sine.inOut' }, end)
    .to(st, { kmh: 0, duration: 3.3, ease: 'power2.inOut' }, end)
    .to(st, { curl: 0, duration: 2.5, ease: 'power2.inOut' }, end + 0.1)
    .to(st, { drive: 0, duration: 3.5, ease: 'sine.inOut' }, end)
    .add(arrive, end + 3.85);
}
// Impatient? Scrolling or Escape fast-forwards the run.
const hurry = () => { if (st.run && runTl?.isActive() && runTl.time() > 1) runTl.timeScale(3); };
addEventListener('wheel', hurry, { passive: true });
addEventListener('keydown', (e) => { if (e.key === 'Escape') hurry(); });

/* ---------- ripples and donuts ---------- */
function pulse(power = 1) {
  const f = floor.u;
  gsap.killTweensOf([f.uPulse, f.uPulseA]);
  gsap.fromTo(f.uPulse, { value: 0.4 }, { value: 12, duration: 1.7, ease: 'power2.out' });
  gsap.fromTo(f.uPulseA, { value: calm ? 0.2 : power }, { value: 0, duration: 1.7, ease: 'power1.in' });
}
function donut() {
  if (st.run || !st.live || st.donutOn) return;
  st.donutOn = true; st.donut = 0; st.blip = 1;
  audio.hit('launch');
  gsap.timeline({ onComplete: () => { st.donutOn = false; st.donut = 0; st.skidA = 0; } })
    .set(st, { skidA: 1 })
    .to(st, { donut: Math.PI * 4, duration: calm ? 0.01 : 3.4, ease: 'power2.inOut' })
    .to(st, { skidA: 0, duration: 2.6, ease: 'power1.in' }, '+=0.4');
}

/* ---------- garage ---------- */
function kit(name, list, pick, custom) {
  const box = $(`[data-kit="${name}"]`), row = box.querySelector('div'), out = box.querySelector('legend b');
  const choose = (label, hex) => { out.textContent = label; pick(hex, label); };
  list.forEach(([label, hex], i) => {
    const l = document.createElement('label');
    l.className = 'sw'; l.style.setProperty('--c', hex); l.title = label;
    l.innerHTML = `<input type="radio" name="${name}" aria-label="${label}"${i ? '' : ' checked'}><i></i>`;
    l.firstChild.addEventListener('change', () => choose(label, hex));
    row.append(l);
  });
  if (custom) {
    const l = document.createElement('label');
    l.className = 'sw any'; l.title = 'Any colour';
    l.innerHTML = `<input type="color" value="#ff5a00" aria-label="Any colour"><i></i>`;
    l.firstChild.addEventListener('change', (e) => {
      row.querySelectorAll('[type=radio]').forEach((r) => { r.checked = false; });
      choose('Yours', e.target.value);
    });
    row.append(l);
  }
  out.textContent = list[0][0];
}
let paintTween;
kit('paint', PAINT, (hex, label) => {
  if (!car) return;
  const w = car.wave;
  if (paintTween?.isActive()) paintTween.progress(1);
  st.paint.set(hex); st.paintName = label;
  w.uNext.value.set(hex);
  swarm.u.uColor.value.set(hex).lerp(new THREE.Color(1, 1, 1), 0.12);
  audio.hit('paint');
  paintTween = gsap.timeline()
    .set(w.uGlow, { value: 1 }).set(swarm.u.uWaveOn, { value: 1 })
    .fromTo(w.uWave, { value: -2.7 }, { value: 2.7, duration: calm ? 0.01 : 1.25, ease: 'power2.inOut', onUpdate: () => { swarm.u.uWave.value = w.uWave.value; } })
    .add(() => { car.body.color.set(hex); w.uWave.value = -10; w.uGlow.value = 0; swarm.u.uWaveOn.value = 0; });
}, true);
const tint = (mat) => (hex) => { const c = new THREE.Color(hex); gsap.to(mat().color, { r: c.r, g: c.g, b: c.b, duration: 0.6 }); audio.hit('tick'); };
kit('wheels', WHEELS, tint(() => car.details));
kit('glass', GLASS, tint(() => car.glass));

$('#night').addEventListener('click', (e) => {
  const on = !st.lights; st.lights = on ? 1 : 0;
  e.currentTarget.setAttribute('aria-pressed', on);
  gsap.to(st, { night: on ? 1 : 0, duration: 0.9 });
  audio.hit('tick');
});
$('#donut').addEventListener('click', donut);
$('#shot').addEventListener('click', () => {
  render(0);
  canvas.toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `458-${st.paintName.toLowerCase()}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  fx.uFlash.value = 0.7; gsap.to(fx.uFlash, { value: 0, duration: 0.5 });
});
$('#sound').addEventListener('click', (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', on);
  e.currentTarget.textContent = on ? 'Sound on' : 'Sound off';
  audio.setMuted(!on);
});

/* ---------- layout ---------- */
// Draw every physical pixel (up to 2 per CSS pixel); on ordinary screens draw a few extra and shrink them, which smooths edges.
const SHARP = devicePixelRatio > 1.2 ? Math.min(devicePixelRatio, 2) : 1.35, SOFT = Math.max(1, SHARP * 0.75);
let ratio = SHARP, lastW = 0, tachW = 0;
function resize() {
  const w = innerWidth, h = innerHeight;
  // Mobile address bars change only the height; keep section sizes stable then.
  if (w !== lastW || !small) { for (const s of sections) s.style.height = `${(s.dataset.h / 100) * h}px`; lastW = w; }
  tops = sections.map((s) => s.offsetTop);
  tops[4] = Math.min(tops[4], document.documentElement.scrollHeight - h);
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  composer.setPixelRatio(ratio); composer.setSize(w, h);
  camera.aspect = w / h;
  res.value.set(w * ratio, h * ratio);
  fx.uAspect.value = w / h;
  tachW = $('#ticks').clientWidth;
  if (swarm) { swarm.u.uAspect.value = w / h; swarm.u.uPx.value = ratio * clamp(h / 850, 0.75, 1.4); }
}
addEventListener('resize', () => { resize(); type.dirty(); });

let target = 0;
function readScroll() {
  const y = scrollY;
  let i = 0;
  while (i < 3 && y >= tops[i + 1]) i++;
  target = clamp(i + (y - tops[i]) / (tops[i + 1] - tops[i]), 0, 4);
}

/* ---------- frame ---------- */
const mix = {}, bgA = new THREE.Color(), bgB = new THREE.Color(), bg = new THREE.Color(0x0b0b0c), look = new THREE.Vector3(), view = new THREE.Vector3();
const hand = new THREE.Vector3(0, -9, 0), plane = new THREE.Plane(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
let slow = 0, cool = 0, chapter = -1, handOn = 0, steer = 0;
const flyP = new THREE.Vector3(), flyL = new THREE.Vector3(), beats = [...document.querySelectorAll('#beats span')];

const bgOf = (c, out) => (c.bg === 'paint' ? out.copy(st.paint).multiplyScalar(0.42).addScalar(0.004) : out.set(c.bg[0]).multiplyScalar(c.bg[1]));
const seen = (i) => {
  const d = st.s - i;
  const out = i === 4 ? 1 : 1 - (i === 2 ? smoothstep(d, 0.72, 0.8) : smoothstep(d, 0.52, 0.66));
  return (i === 0 ? 1 : smoothstep(d, -0.16, -0.03)) * out;
};

let prev = performance.now();
function frame(now) {
  const raw = (now - prev) / 1000; prev = now;
  if (raw < 0.5) adapt(raw * 1000);
  step(Math.min(raw, 0.05), now);
}
function step(dt, now) {
  lenis?.raf(now);
  update(dt);
  render(dt);
}

function update(dt) {
  st.t += dt;
  const T = st.t;
  if (st.live) readScroll();
  const before = st.s;
  st.s = st.land || st.pin || (calm || !lenis ? damp(st.s, target, 10, dt) : target);
  st.vel = damp(st.vel, dt ? clamp((st.s - before) / dt, -3, 3) : 0, 6, dt);
  const s = st.s, i = Math.min(3, Math.floor(s)), k = smoothstep(s - i, 0.56, 1);
  const A = CH[i], B = CH[i + 1];
  for (const key of ['r', 'th', 'ph', 'ty', 'fov', 'sx', 'sy', 'line', 'grid', 'speed', 'bloom']) mix[key] = lerp(A[key], B[key], k);

  /* launch */
  if (st.holding && s > 2.8 && s < 3.7) {
    st.hold = Math.min(1, st.hold + dt / 1.7);
    if (st.hold >= 1) launch();
  } else if (!st.run) st.hold = Math.max(0, st.hold - dt * 1.8);
  hold.style.setProperty('--p', st.hold);
  const h = st.hold, d = st.drive, shake = calm ? 0 : h * h * 0.6 + d * 0.5;

  /* speeds */
  st.blip = damp(st.blip, 0, 2.2, dt); st.kick = damp(st.kick, 0, 3, dt);
  const want = lerp(mix.speed * (1 + st.blip * 3) * (gate.done ? 1 : 0), st.kmh ? 4 + (st.kmh / 320) * 46 : 0, Math.min(1, d * 4));
  st.speed = damp(st.speed, want, 4, dt);
  st.dist += st.speed * dt;
  st.rear += (st.speed + h * 34) * dt;
  steer = damp(steer, st.live && ptr.on && s < 0.6 && !small ? -ptr.nx * 0.3 : 0, 4, dt);
  car.spin(-st.dist / WHEEL_RADIUS, -st.rear / WHEEL_RADIUS);

  /* the dark chapter: how deep in it we are, and how far along the single take */
  const dark = smoothstep(s, 1.58, 1.93) * (1 - smoothstep(s, 2.74, 2.98));
  const fly = clamp((s - 1.8) / 1.04, 0, 1);

  /* donut: one full turn on the way from Start to Air, or on request in the garage */
  const e01 = smoothstep(s, 0.58, 0.97), turn = (calm ? 0 : e01 * Math.PI * 2) + st.donut;
  const rate = dt ? clamp((turn - lastTurn) / dt, -9, 9) : 0; lastTurn = turn;
  spinRate = damp(spinRate, rate, 10, dt);
  car.root.rotation.set(0, turn, st.loop);
  car.root.position.set(Math.sin(st.loop) * TUBE, TUBE * (1 - Math.cos(st.loop)), 0);
  car.root.updateMatrixWorld();
  const slide = Math.min(1, Math.abs(spinRate) / 3);
  st.rear += slide * 26 * dt;
  car.wheels[0].rotation.y = car.wheels[1].rotation.y = steer - clamp(spinRate * 0.16, -0.5, 0.5);
  puff += Math.max(slide * 62, h * 60, d && !st.land && st.kmh < 90 ? 60 : 0, st.land && st.kmh > 15 && st.kmh < 150 ? 34 : 0) * dt * (small ? 0.55 : 1);
  if (dark > 0.5 || calm || puff > 8) puff = 0;
  while (puff >= 1) {
    puff--;
    tmp.set(Math.random() < 0.5 ? -0.82 : 0.82, 0, 1.55).applyMatrix4(car.root.matrixWorld);
    smoke.emit(tmp.x, tmp.y, tmp.z, tmp.x * slide * 0.9, 0, tmp.z * slide * 0.9 + h * 1.8);
  }
  smoke.update(dt, st.speed * 0.35);
  /* shake */
  car.model.position.set(shake * 0.006 * Math.sin(T * 91), shake * 0.006 * Math.sin(T * 77), 0);
  car.model.rotation.z = damp(car.model.rotation.z, clamp(spinRate * 0.012, -0.05, 0.05), 8, dt);
  car.model.rotation.x = damp(car.model.rotation.x, d * 0.012 - h * 0.008 + st.kick * 0.02, 8, dt);

  /* colour */
  bgOf(A, bgA); bgOf(B, bgB); bgA.lerp(bgB, k);
  bg.set(0x0b0b0c).lerp(bgA, st.intro);
  bg.lerp(bgB.setRGB(0.13, 0.004, 0.002), h * 0.9);
  bg.multiplyScalar(1 - st.night * smoothstep(s, 3.5, 4) * 0.82);
  smoke.u.uColor.value.copy(bg).multiplyScalar(0.7).addScalar(lerp(0.34, 0.1, st.night * smoothstep(s, 3.5, 4)));
  scene.background.copy(bg); scene.fog.color.copy(bg);
  const night = st.night * smoothstep(s, 3.5, 4);
  scene.environmentIntensity = lerp(1, 0.16, night) * lerp(1, 0.62, Math.max(d, h * 0.6)) * lerp(1, 0.07, dark);
  // Reflections slide with the cursor in the dark, and make one full pass over the paint while landing.
  scene.environmentRotation.y = dark * ptr.x * 1.3 + (st.land ? k * Math.PI * 2 : 0);
  car.tail.emissiveIntensity = 0.25 + night * 5 + h * 9 + d * 2 + (st.land ? Math.sin(Math.min(1, (s - 3.56) / 0.4) * Math.PI) * 9 : 0) + dark * smoothstep(fly, 0.72, 0.88) * 5;
  for (const l of car.lamps) l.emissiveIntensity = night * 9 + st.blip * 3 + dark * (1 - smoothstep(fly, 0.3, 0.5)) * 6;
  bloom.strength = mix.bloom * (1 + night * 1.6 + d * 0.5);

  /* camera */
  ptr.x = damp(ptr.x, ptr.on ? ptr.nx : 0, 5, dt); ptr.y = damp(ptr.y, ptr.on ? ptr.ny : 0, 5, dt);
  st.idle += dt;
  if (!st.drag) {
    st.yaw += st.yawV; st.yawV *= Math.exp(-dt * 3.2);
    if (s < 3.75) { st.yaw = damp(st.yaw, 0, 1.6, dt); st.pitch = damp(st.pitch, 0, 1.6, dt); }
    else if (!st.run && st.idle > 3.5 && !calm) st.yaw += dt * 0.1 * smoothstep(st.idle, 3.5, 6);
  } else st.yawV *= 0.8;
  const tall = camera.aspect < 1, fit = tall ? clamp(0.98 / camera.aspect, 1, 2.1) : clamp(1.55 / camera.aspect, 1, 1.35);
  const open = 1 - st.intro;
  const orbit = st.land && st.orbit ? st.orbit + (Math.PI * 2 - st.orbit) * k : st.orbit;
  const side = Math.abs(Math.sin(mix.th + orbit));
  const r = mix.r * fit * (1 - h * 0.13) * (1 + open * 0.35) * (1 - d * 0.4) * (1 - st.curl * side * 0.3) * (1 + slide * 0.12) * (1 + 0.3 * Math.sin(st.loop / 2) ** 2);
  const th = mix.th * (1 - Math.sin(st.loop / 2) ** 2) + orbit + st.yaw + (calm ? 0 : ptr.x * -0.07) - open * 1.5;
  const ph = clamp(mix.ph + st.pitch + (calm ? 0 : ptr.y * -0.035) + open * 0.35, 0.03, 1.3);
  look.set(car.root.position.x * 0.74, mix.ty * Math.cos(st.loop) * 0.5 + mix.ty * 0.5 + car.root.position.y * 0.74, 0);
  view.set(Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph));
  camera.position.copy(look).addScaledVector(view, r);
  scene.fog.near = r + 4; scene.fog.far = r + 11;
  camera.position.x += shake * 0.018 * Math.sin(T * 63); camera.position.y += shake * 0.014 * Math.sin(T * 81);
  camera.fov = mix.fov + (calm ? 0 : d * 32) - h * 3;
  if (dark > 0) {
    const lens = flight(fly, flyP, flyL) * (tall ? 1.45 : 1);
    if (!calm) { flyP.y += ptr.y * 0.05; flyL.x += ptr.x * 0.06; }
    camera.position.lerp(flyP, dark); look.lerp(flyL, dark); camera.fov = lerp(camera.fov, lens, dark);
  }
  camera.lookAt(look);
  if (st.loop) camera.rotateZ(Math.sin(st.loop) * 0.5);
  const sx = tall ? 0 : mix.sx, sy = tall ? [0.08, 0.1, 0.02, 0.09, 0.12][Math.round(s)] : mix.sy;
  shiftY = damp(shiftY, sy, 5, dt);
  camera.setViewOffset(innerWidth, innerHeight, -sx * innerWidth * st.intro, shiftY * innerHeight * st.intro, innerWidth, innerHeight);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  /* cursor in the world */
  ray.setFromCamera(tmp.set(ptr.x, ptr.y, 0), camera);
  plane.setFromNormalAndCoplanarPoint(view, tmp.set(0, 0.7, 0));
  lamp.intensity = dark * dark * 0.95; orb.visible = dark > 0.02;
  if (orb.visible) {
    // With no cursor (or a lifted finger) the lamp wanders by itself.
    auto = damp(auto, ptr.on, 4, dt);
    ray.setFromCamera(tmp.set(lerp(Math.sin(T * 0.7) * 0.55, ptr.x, auto), lerp(0.15 + Math.cos(T * 0.9) * 0.35, ptr.y, auto), 0), camera);
    const reach = camera.position.distanceTo(look) * 0.55;
    lamp.position.copy(ray.ray.origin).addScaledVector(ray.ray.direction, reach);
    // Dim as it nears the bodywork, so the paint keeps one brightness instead of burning out.
    const pts = swarm.mesh.geometry.attributes.position.array; let near = reach * reach;
    for (let n = 0; n < pts.length; n += 120) near = Math.min(near, (pts[n] - lamp.position.x) ** 2 + (pts[n + 1] - lamp.position.y) ** 2 + (pts[n + 2] - lamp.position.z) ** 2);
    gain = damp(gain, Math.min(1, near * 3 + 0.03), 8, dt);
    const cabin = smoothstep(fly, 0.42, 0.54) * (1 - smoothstep(fly, 0.66, 0.78)); // pale leather all around: less light needed
    lamp.intensity *= gain * 1.5 * (1 - cabin * (tall ? 0.8 : 0.55));
    orb.position.copy(lamp.position); orb.scale.setScalar(reach * 0.011); orb.material.opacity = dark;
    ray.setFromCamera(tmp.set(ptr.x, ptr.y, 0), camera);
  }
  if (ray.ray.intersectPlane(plane, hitP)) hand.lerp(hitP, 1 - Math.exp(-dt * 12));
  handOn = damp(handOn, ptr.on, 4, dt);
  wind.u.uHand.value.copy(hand); wind.u.uHandOn.value = handOn;
  if (ray.ray.intersectPlane(ground, hitP)) floor.u.uHand.value.set(hitP.x, hitP.z);
  floor.u.uHandOn.value = handOn * lerp(0.8, 0.25, dark) * st.intro;

  /* effects */
  const u = swarm.u;
  u.uTime.value = wind.u.uTime.value = streaks.u.uTime.value = fx.uTime.value = T;
  u.uTan.value = Math.tan((camera.fov * Math.PI) / 360);
  u.uPointer.value.set(ptr.x, ptr.y); u.uPush.value = handOn * (gate.down ? 0.15 : 1);
  if (!gate.done) {
    if (!gate.down) gate.sum *= Math.exp(-dt * 3.5);
    u.uDraw.value = gate.sum;
    st.blip = Math.abs(gate.sum) / 9;
  }
  u.uFlow.value = st.dist * 0.6;
  if (st.live && !st.run) u.uDust.value = damp(u.uDust.value, 1 - dark * 0.6, 3, dt);
  const air = smoothstep(s, 0.9, 1.06) * (1 - smoothstep(s, 1.55, 1.84));
  wind.u.uAlpha.value = air; wind.mesh.visible = air > 0.01;
  streaks.u.uDist.value = st.dist * 1.5; streaks.u.uSpeed.value = d * (0.25 + st.kmh / 320);
  streaks.u.uColor.value.copy(u.uColor.value); streaks.mesh.visible = d > 0.01;
  floor.u.uOffset.value = st.dist % 0.5; floor.u.uLine.value.setScalar(mix.line);
  floor.u.uAlpha.value = mix.grid; floor.u.uGlow.value.copy(u.uColor.value);
  floor.u.uCurl.value = st.curl; floor.u.uTime.value = T;
  floor.u.uSkid.value = Math.min(turn, 6.2); floor.u.uSkidA.value = Math.max(st.skidA, e01 > 0.01 && !calm ? 1 - smoothstep(s, 1.15, 1.45) : 0);
  hoops.mesh.visible = st.curl > 0.02;
  if (hoops.mesh.visible) { hoops.update(st.dist * 0.8, lerp(2.4, 1, st.curl)); hoops.mat.opacity = st.curl; hoops.mat.color.copy(u.uColor.value).multiplyScalar(3.2).addScalar(0.25); }
  smoke.u.uTime.value = T; smoke.u.uH.value = res.value.y;
  floor.u.uBlur.value = smoothstep(st.speed, 8, 30); floor.u.uRadius.value = st.intro * 13;
  fx.uSplit.value = calm ? 0 : h * 0.02 + Math.min(0.03, Math.abs(st.vel) * 0.03);
  fx.uTint.value = h * 0.5; fx.uVig.value = 0.5;
  fx.uRush.value = calm ? 0 : d * Math.min(1, st.kmh / 220) * 0.22 * Math.abs(view.z);
  if (fx.uRush.value > 0.002) {
    tmp.copy(camera.position); tmp.z += view.z > 0 ? -60 : 60; tmp.project(camera);
    // Everything outside a circle around the car streaks; the circle is the car's size on screen.
    fx.uCar.value.z = Math.max(0.2, 1.25 / (camera.position.distanceTo(car.root.position) * Math.tan((camera.fov * Math.PI) / 360)));
    const eyeX = tmp.x, eyeY = tmp.y;
    tmp.set(0, 0.6, 0).applyMatrix4(car.root.matrixWorld).project(camera);
    fx.uCar.value.x = tmp.x * 0.5 + 0.5; fx.uCar.value.y = tmp.y * 0.5 + 0.5;
    fx.uEye.value.set(clamp(eyeX * 0.5 + 0.5, -1, 2), clamp(eyeY * 0.5 + 0.5, -1, 2));
  }

  /* numerals */
  let text = '9000', show = seen(0) * smoothstep(st.intro, 0.6, 1);
  let soft = 0.9;
  if (st.run && !(st.land && s > 3.84)) { text = String(Math.round(st.kmh)); show = st.land ? 1 - smoothstep(s, 3.66, 3.83) : 1; }
  else if (s > 3.6) { text = st.paintName; show = seen(4); soft = 0.09; }
  else if (s > 2.5) { text = String(Math.round(st.rpm * 100) * 10); show = smoothstep(h, 0.02, 0.15) * seen(3); }
  monument.write(text);
  monument.mat.opacity = show * soft; monument.mesh.visible = show > 0.01;
  const back = 3.4, wide = 2 * Math.tan((camera.fov * Math.PI) / 360) * (r + back) * camera.aspect;
  const size = Math.min((wide * (tall ? 0.94 : 0.8)) / 3.2, tall ? 9 : 2.7);
  monument.mesh.scale.setScalar(size);
  monument.mesh.position.set(-Math.sin(th) * back, size * 0.44 + (tall ? 0.6 : 0), -Math.cos(th) * back);
  monument.mesh.rotation.y = th;

  /* rev counter and copy */
  const base = st.intro * (1 + (s / 4) * 8);
  const live = st.land ? lerp(6.6, 9, k) : d ? 6.6 + 2.2 * ((st.kmh / 62) % 1) : lerp(base + Math.abs(st.vel) * 0.25, 9, h);
  const rpmT = Math.min(9, live + st.blip * (gate.done ? 4 : 1));
  st.rpm = damp(st.rpm, rpmT, d ? 18 : 12, dt);
  drawTach();
  const sound = st.land ? 900 + st.kmh * 17 + k * 1040 : d || h ? st.rpm * 1000 : 900 + s * 260 + st.blip * 5200 + Math.min(1, Math.abs(st.vel)) * 1700 + slide * 4200;
  audio.update({ rpm: gate.done ? sound * smoothstep(st.intro, 0.02, 0.2) : 0, load: clamp(h + d + st.blip + Math.abs(st.vel) * 0.5, 0, 1), speed: clamp(st.speed / 50 + air * 0.25, 0, 1), dt });

  const narrow = innerWidth <= 760;
  type.pointer(ptr, handOn * (small ? 0 : 1));
  const stretch = clamp(Math.abs(st.vel) * 26, 0, narrow ? 6 : 30), full = narrow ? 86 : 104;
  panels.forEach((p, n) => {
    let v = st.live || st.run ? seen(n) : n === 0 ? smoothstep(st.intro, 0.75, 1) : 0;
    if (n === 3 && st.run) v = 0;
    const vis = v > 0.01;
    if (vis || p._vis) {
      p.style.opacity = v; p.style.visibility = vis ? 'visible' : 'hidden'; p.inert = v < 0.5;
      type.draw(n, v, full + stretch, st.s > n ? -1 : 1);
      p.style.transform = `translateY(${((1 - v) * (st.s > n ? -34 : 34)).toFixed(1)}px)`;
    }
    p._vis = vis;
  });
  if (dark > 0) { const at = fly < 0.16 ? 0 : fly < 0.44 ? 1 : fly < 0.76 ? 2 : 3; beats.forEach((b, n) => b.classList.toggle('on', n === at)); }
  const c = Math.round(clamp(s - 0.25, 0, 4));
  if (c !== chapter) { chapterButtons.forEach((b, n) => (n === c ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'))); chapter = c; }
}
let gain = 0.2, shiftY = 0, auto = 0, lastTurn = 0, spinRate = 0, puff = 0;

function drawTach() {
  const x = st.rpm * 10;
  ticks.forEach((t, n) => {
    const near = Math.exp(-((n - x) ** 2) / 14);
    const major = n % 10 === 0 ? 0.24 : 0;
    t.style.transform = `scaleY(${(0.26 + major + near * (0.5 - major * 0.5)).toFixed(3)})`;
    const on = n <= x + 0.3;
    if (on !== t._on) { t.classList.toggle('on', on); t._on = on; }
  });
  rpmOut.textContent = `${(Math.round(st.rpm * 100) * 10).toLocaleString('en')} rpm`;
  const W = tachW;
  rpmOut.style.transform = `translateX(${clamp((st.rpm / 9) * W - 36, 0, W - 78).toFixed(1)}px)`;
}

function render() { composer.render(); }

// Sharpness first: only a long run of slow frames gives up pixels, and never below SOFT.
function adapt(ms) {
  if (st.run) return;
  cool -= ms;
  slow = ms > 30 ? slow + 1 : Math.max(0, slow - 1.5);
  if (cool > 0 || slow < 70 || ratio <= SOFT) return;
  ratio = Math.max(SOFT, ratio - SHARP * 0.125); slow = 0; cool = 4000; resize();
}

if (import.meta.env.DEV) {
  import('./dev.js').then(({ devTools }) => devTools({
    st, gsap, step, fx, renderer, start, get car() { return car; }, get swarm() { return swarm; }, get tops() { return tops; }, get lenis() { return lenis; }, get ratio() { return ratio; },
  }));
}
