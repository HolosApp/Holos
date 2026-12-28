import * as THREE from '../vendor/three/three.module.min.js';
export { THREE };
export const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
export const v = (x = 0, y = 0, z = 0) => new V3(x, y, z);
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const dampV = (a, b, k, dt) => a.lerp(b, 1 - Math.exp(-k * dt));
export const dampQ = (a, b, k, dt) => a.slerp(b, 1 - Math.exp(-k * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];
export const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += Math.random(); return (s - 3) / 0.707; };
export const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export function canvasTex(w, h, draw, o = {}) {
  const t = new THREE.CanvasTexture(canvas(w, h, draw));
  if (!o.linear) t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
  t.anisotropy = o.aniso ?? 8; return t;
}
const mA = new THREE.Matrix4(), X = v(), Y = v(), Z = v();
/** quaternion of the frame whose first axis is a and whose second axis is closest to b */
export function frame(a, b, out = new Q4()) {
  X.copy(a).normalize(); Z.crossVectors(X, b); if (Z.lengthSq() < 1e-8) Z.crossVectors(X, Math.abs(X.y) < .9 ? Y.set(0, 1, 0) : Y.set(1, 0, 0));
  Z.normalize(); Y.crossVectors(Z, X); return out.setFromRotationMatrix(mA.makeBasis(X, Y, Z));
}
