import { HW, HL, NVZ, netHeight } from './court.js';
export const R = .037, G = 9.81, KD = .040, KM = .62, REST = .73;
const STEP = 1 / 120;
/** integrates one step in place. s = [x,y,z,vx,vy,vz,spin,drag]; spin +1 = heavy topspin, -1 = heavy backspin */
function step(s, h) { const vh = Math.hypot(s[3], s[5]), v = Math.hypot(vh, s[4]), k = s[7] * v; s[3] -= k * s[3] * h; s[5] -= k * s[5] * h; s[4] += (-G - k * s[4] - KM * s[6] * vh) * h; s[0] += s[3] * h; s[1] += s[4] * h; s[2] += s[5] * h; }
/** full deterministic flight: samples every 1/120 s plus net and bounce events */
export function fly(p, v, spin, drag = KD, pace = 1) { // pace: how fast it travels along the same path
  const s = [p.x, p.y, p.z, v.x, v.y, v.z, spin, drag], P = [[...s]], ev = []; let b = 0, hitNet = false;
  for (let i = 1; i < 660; i++) {
    const z0 = s[2], x0 = s[0], y0 = s[1]; step(s, STEP * pace); const t = i * STEP;
    if (!hitNet && z0 * s[2] < 0 && Math.abs(s[0]) < HW + .15) { const f = z0 / (z0 - s[2]), x = x0 + (s[0] - x0) * f, y = y0 + (s[1] - y0) * f, n = netHeight(x); if (y < n + R * .7) { hitNet = true; if (y > n - .045 && b === 0) { ev.push({ t, k: 'cord', x, y }); s[5] *= .42; s[3] *= .7; s[4] = Math.max(.5, Math.abs(s[4]) * .35); s[1] = n + R; s[6] = 0; } else { ev.push({ t, k: 'net', x, y }); s[2] = z0; s[5] *= -.10; s[3] *= .25; s[4] *= .15; s[6] = 0; } } }
    if (s[1] < R && s[4] < 0) { b++; s[7] = KD; const im = -s[4]; ev.push({ t, k: 'bounce', n: b, x: s[0], z: s[2], v: im }); s[1] = R; s[4] = im * REST * (1 - .04 * Math.min(im, 5) / 5); const f = .80 + .13 * s[6]; s[3] *= f; s[5] *= f; s[6] *= .35; if (b >= 3) { P.push([...s]); break; } }
    P.push([...s]);
  } return { P, ev, T: (P.length - 1) * STEP };
}
export function at(path, t, o) { const f = Math.max(0, t) / STEP, i = Math.min(path.P.length - 1, f | 0), j = Math.min(path.P.length - 1, i + 1), k = f - (f | 0), a = path.P[i], b = path.P[j]; o.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k); return a; }
export const DT = STEP;
function probe(p, dx, dz, vh, vy, spin, drag) { const s = [p.x, p.y, p.z, dx * vh, vy, dz * vh, spin, drag], h = 1 / 90; let cl = null; for (let i = 0; i < 520; i++) { const z0 = s[2], y0 = s[1]; step(s, h); if (cl === null && z0 * s[2] <= 0) { const f = z0 / (z0 - s[2] || 1e-9); cl = y0 + (s[1] - y0) * f; } if (s[1] <= R && s[4] < 0) break; } return [Math.hypot(s[0] - p.x, s[2] - p.z), cl]; }
/** launch velocity that lands on (tx,tz): either at a given horizontal speed, or with a given clearance over the net */
export function solve(p, tx, tz, { speed, clear, minClear = -9, drag = KD }, spin, out) {
  let dx = tx - p.x, dz = tz - p.z; const D = Math.hypot(dx, dz); dx /= D; dz /= D; const nh = netHeight(p.x + dx * (Math.abs(p.z) / Math.max(.05, Math.abs(dz))));
  const vyFor = vh => { let a = -14, b = 15; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; probe(p, dx, dz, vh, m, spin, drag)[0] < D ? a = m : b = m; } return (a + b) / 2; };
  let vh = speed, vy; if (speed) { for (let i = 0; i < 16; i++) { vy = vyFor(vh); const c = probe(p, dx, dz, vh, vy, spin, drag)[1]; if (c === null || c - nh >= minClear) break; vh *= .96; } }
  else { let a = 1.6, b = 20; for (let i = 0; i < 13; i++) { const m = (a + b) / 2, y = vyFor(m), c = probe(p, dx, dz, m, y, spin, drag)[1]; (c ?? 9) - nh > clear ? a = m : b = m; } vh = (a + b) / 2; vy = vyFor(vh); }
  return out.set(dx * vh, vy, dz * vh);
}
export const inCourt = (x, z, side) => Math.abs(x) <= HW + R && z * side > 0 && Math.abs(z) <= HL + R;
export const inBox = (x, z, side, sx) => z * side > NVZ + .05 && Math.abs(z) <= HL + R && x * sx > -.025 - R && Math.abs(x) <= HW + R;
