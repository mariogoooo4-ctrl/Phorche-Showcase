import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

export const WHEEL_RADIUS = 0.358;

export async function loadCar(onProgress) {
  const manager = new THREE.LoadingManager();
  const parts = { car: 0, hdr: 0 };
  const report = (k) => (e) => {
    const total = e.total || (k === 'car' ? 1681572 : 1397783);
    parts[k] = Math.min(1, e.loaded / total);
    onProgress?.(parts.car * 0.55 + parts.hdr * 0.4);
  };
  const draco = new DRACOLoader(manager).setDecoderPath('./draco/');
  const gltfLoader = new GLTFLoader(manager).setDRACOLoader(draco);

  const [gltf, hdr, ao] = await Promise.all([
    gltfLoader.loadAsync('./models/ferrari.glb', report('car')),
    new HDRLoader(manager).loadAsync('./hdr/venice_sunset_1k.hdr', report('hdr')),
    new THREE.TextureLoader(manager).loadAsync('./models/ferrari_ao.png'),
  ]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  draco.dispose();
  return { car: new Car(gltf.scene.children[0], ao), hdr };
}

class Car {
  constructor(model, ao) {
    this.root = new THREE.Group();
    this.root.add(model);
    this.model = model;
    this.clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10);

    // Same three materials as the three.js example.
    this.wave = {
      uWave: { value: -10 }, uNext: { value: new THREE.Color(0xff0000) }, uGlow: { value: 0 },
    };
    this.body = new THREE.MeshPhysicalMaterial({
      color: 0xff0000, metalness: 1, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03,
    });
    this.body.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.wave);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vCarZ;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvCarZ = (modelMatrix * vec4(transformed, 1.)).z;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vCarZ; uniform float uWave, uGlow; uniform vec3 uNext;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float waveD = vCarZ - uWave;
          diffuseColor.rgb = mix(uNext, diffuseColor.rgb, step(0., waveD));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += mix(uNext, vec3(1.), .55) * exp(-abs(waveD) * 22.) * uGlow * 5.;`);
    };
    this.details = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.5 });
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.25, roughness: 0, transmission: 1 });

    const get = (n) => model.getObjectByName(n);
    get('body').material = this.body;
    for (const n of ['rim_fl', 'rim_fr', 'rim_rr', 'rim_rl', 'trim']) get(n).material = this.details;
    get('glass').material = this.glass;

    this.lamps = [];
    const materials = new Set();
    model.traverse((o) => { if (o.isMesh) materials.add(o.material); });
    for (const m of materials) {
      m.clippingPlanes = [this.clip];
      if (/Taillight/.test(m.name)) { m.emissive = new THREE.Color(0xff1408); m.emissiveIntensity = 0.25; this.tail = m; }
      if (/Turn_Signal|Projector/.test(m.name)) { m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = 0; this.lamps.push(m); }
    }

    this.wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map(get);
    this.brakes = this.wheels.map((w) => w.children.find((c) => /^brake/.test(c.name)));

    model.updateWorldMatrix(true, true);

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4),
      new THREE.MeshBasicMaterial({
        map: ao, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true,
        premultipliedAlpha: true, depthWrite: false, fog: false,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.004;
    this.shadow.renderOrder = 2;
    this.root.add(this.shadow);

    this.sample();
  }

  // Scatter points over the outer surface: they are the swarm's car shape, and give the wind a height map.
  sample() {
    const names = ['body', 'glass', 'chrome', 'lights_red', 'grills', 'tire', 'wheel', 'rim'];
    const meshes = [];
    this.model.traverse((o) => { if (o.isMesh && names.some((n) => o.name.startsWith(n))) meshes.push(o); });
    const total = 60000;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const areas = meshes.map((m) => {
      const p = m.geometry.attributes.position, ix = m.geometry.index;
      let sum = 0;
      for (let i = 0; i < ix.count; i += 3) {
        a.fromBufferAttribute(p, ix.getX(i)); b.fromBufferAttribute(p, ix.getX(i + 1)).sub(a); c.fromBufferAttribute(p, ix.getX(i + 2)).sub(a);
        sum += b.cross(c).length() / 2;
      }
      return sum * (m.name.startsWith('body') ? 1.6 : 0.6);
    });
    const areaSum = areas.reduce((x, y) => x + y, 0);
    const out = [];
    meshes.forEach((m, i) => {
      const s = new MeshSurfaceSampler(m).build();
      const n = Math.round((areas[i] / areaSum) * total);
      for (let k = 0; k < n; k++) { s.sample(a); a.applyMatrix4(m.matrixWorld); out.push(a.x, a.y, a.z); }
    });
    // Shuffle so any prefix is an even sample of the whole car.
    for (let i = out.length / 3 - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      for (let k = 0; k < 3; k++) { const t = out[i * 3 + k]; out[i * 3 + k] = out[j * 3 + k]; out[j * 3 + k] = t; }
    }
    this.points = new Float32Array(out);

    const W = 48, H = 96;
    let grid = new Float32Array(W * H);
    for (let i = 0; i < out.length; i += 3) {
      const x = Math.floor(((out[i] + 1.5) / 3) * W), z = Math.floor(((out[i + 2] + 3) / 6) * H);
      if (x >= 0 && x < W && z >= 0 && z < H) grid[z * W + x] = Math.max(grid[z * W + x], out[i + 1]);
    }
    const pass = (r, fn) => {
      const next = new Float32Array(W * H);
      for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
        let acc = 0, n = 0;
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          const v = grid[Math.min(H - 1, Math.max(0, z + dz)) * W + Math.min(W - 1, Math.max(0, x + dx))];
          acc = fn === 'max' ? Math.max(acc, v) : acc + v; n++;
        }
        next[z * W + x] = fn === 'max' ? acc : acc / n;
      }
      grid = next;
    };
    pass(3, 'max'); pass(2, 'avg'); pass(2, 'avg');
    const bytes = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) { bytes[i * 4] = Math.min(255, (grid[i] / 1.5) * 255); bytes[i * 4 + 3] = 255; }
    this.heightMap = new THREE.DataTexture(bytes, W, H);
    this.heightMap.magFilter = this.heightMap.minFilter = THREE.LinearFilter;
    this.heightMap.needsUpdate = true;
  }

  // Solid behind the front, still particles ahead of it.
  cut(front) { this.clip.constant = front; this.shadow.visible = front > 2; }

  spin(front, rear) {
    this.wheels.forEach((w, i) => {
      w.rotation.x = i < 2 ? front : rear;
      this.brakes[i].rotation.x = -w.rotation.x; // calipers don't turn with the wheel
    });
  }
}
