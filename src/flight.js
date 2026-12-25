import * as THREE from 'three';

// The single take, in car space (metres, nose at -z). Each stop: camera position, where it looks, lens.
const STOPS = [
  { p: [1.75, 0.74, -2.95], l: [0.66, 0.6, -1.7], fov: 30 }, // headlight
  { p: [2.15, 0.48, -1.75], l: [0.8, 0.4, -1.12], fov: 32 }, // front wheel
  { p: [1.75, 1.35, 0.35], l: [0.1, 0.8, -0.25], fov: 42 }, // over the door
  { p: [-0.33, 1.08, 0.16], l: [-0.33, 0.78, -0.7], fov: 60 }, // driver's seat
  { p: [0.1, 1.95, 2.7], l: [0.0, 0.8, 0.6], fov: 44 }, // back over the engine deck
  { p: [0.75, 0.62, 4.3], l: [0.0, 0.5, 2.1], fov: 32 }, // exhausts
];
export const STOP_COUNT = STOPS.length;
const curve = (key) => new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...s[key])), false, 'centripetal');
const P = curve('p'), L = curve('l');

// u runs 0..1. Motion lingers at each stop and flows between them without ever halting.
export function flight(u, pos, look) {
  const n = STOPS.length - 1, x = Math.min(0.99999, Math.max(0, u)) * n, i = Math.floor(x), f = x - i;
  const g = f * 0.35 + (f * f * (3 - 2 * f)) * 0.65;
  P.getPoint((i + g) / n, pos); L.getPoint((i + g) / n, look);
  return STOPS[i].fov + (STOPS[i + 1].fov - STOPS[i].fov) * g;
}
