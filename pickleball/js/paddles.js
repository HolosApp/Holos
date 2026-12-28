import { THREE, canvasTex, clamp } from './util.js';
/* Stats run 1-10. sweet = size of the perfect zone on the power meter. lvl = player level that unlocks it. */
export const PADDLES = [
  { id: 'starter', name: 'Rec Center Loaner', lvl: 1, shape: 'std', power: 4, control: 5, spin: 3, sweet: 6, base: '#c9342c', ink: '#ffffff', art: 'stripe', blurb: 'Found in a bin by the courts. Honest wood-grain energy.' },
  { id: 'softy', name: 'Butter 16', lvl: 2, shape: 'std', power: 3, control: 8, spin: 4, sweet: 7, base: '#f6d34a', ink: '#1c2a3a', art: 'dots', blurb: 'Thick foam core. Dinks land like they were placed by hand.' },
  { id: 'banger', name: 'Haymaker', lvl: 4, shape: 'long', power: 8, control: 4, spin: 5, sweet: 4, base: '#16181d', ink: '#ff5a1f', art: 'bolt', blurb: 'Thin core, long face, short temper.' },
  { id: 'spinner', name: 'Grit Lab Raw', lvl: 6, shape: 'hybrid', power: 5, control: 6, spin: 9, sweet: 5, base: '#23262b', ink: '#8df0ff', art: 'weave', blurb: 'Raw carbon face. Topspin that dives at the baseline.' },
  { id: 'reset', name: 'Glasshouse', lvl: 9, shape: 'wide', power: 4, control: 9, spin: 6, sweet: 9, base: '#0e6b5e', ink: '#e9fff4', art: 'rings', blurb: 'A sweet spot the size of a dinner plate.' },
  { id: 'thermo', name: 'Thermo 14', lvl: 12, shape: 'long', power: 9, control: 6, spin: 7, sweet: 5, base: '#5b1fd1', ink: '#ffd23f', art: 'flare', blurb: 'Thermoformed edges. The pop is a little rude.' },
  { id: 'tour', name: 'Tour Issue', lvl: 16, shape: 'hybrid', power: 8, control: 8, spin: 8, sweet: 7, base: '#f4f5f7', ink: '#1446ff', art: 'split', blurb: 'What the main draw is holding. No weak column on the stat sheet.' },
  { id: 'legend', name: 'The Third Shot', lvl: 20, shape: 'long', power: 9, control: 9, spin: 9, sweet: 8, base: '#0a0a0c', ink: '#d8ff2e', art: 'crown', blurb: 'Beat the ladder and nobody asks what paddle you use. They already know.' },
];
export const paddle = id => PADDLES.find(p => p.id === id) || PADDLES[0];
const SH = { std: [.100, .133, .62], long: [.0925, .148, .50], hybrid: [.096, .142, .56], wide: [.105, .128, .72] };
/** art shared by the 3D face and the 2D icon; draws in a w x h box, head filling it */
export function drawFace(c, w, h, p) {
  c.fillStyle = p.base; c.fillRect(0, 0, w, h); c.save(); c.strokeStyle = c.fillStyle = p.ink; const u = w / 100;
  c.lineWidth = 5 * u; c.lineCap = 'butt';
  if (p.art === 'stripe') { for (let i = 0; i < 3; i++) c.fillRect(0, h * .56 + i * 11 * u, w, 5 * u); }
  if (p.art === 'dots') for (let y = 0; y < 16; y++) for (let x = 0; x < 11; x++) { const r = 4.4 * u * clamp((y - 3) / 12); c.beginPath(); c.arc(x * 10 * u + (y % 2) * 5 * u, y * 9.4 * u, r, 0, 7); c.fill(); }
  if (p.art === 'bolt') { c.beginPath(); [[62, 8], [20, 78], [47, 78], [34, 138], [84, 58], [55, 58], [76, 8]].forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x * u, y * u)); c.fill(); }
  if (p.art === 'weave') { c.globalAlpha = .13; for (let y = 0; y < h; y += 5 * u) for (let x = (y / (5 * u) % 2) * 5 * u; x < w; x += 10 * u) c.fillRect(x, y, 5 * u, 5 * u); c.globalAlpha = 1; c.lineWidth = 2 * u; c.strokeRect(14 * u, 24 * u, 72 * u, 24 * u); }
  if (p.art === 'rings') { c.lineWidth = 3 * u; for (let r = 8; r < 90; r += 9) { c.globalAlpha = 1 - r / 100; c.beginPath(); c.arc(w / 2, h * .5, r * u, 0, 7); c.stroke(); } }
  if (p.art === 'flare') { const g = c.createLinearGradient(0, h, w * .4, 0); g.addColorStop(0, p.ink); g.addColorStop(.35, '#ff4f6d'); g.addColorStop(.8, p.base); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  if (p.art === 'split') { c.beginPath(); c.moveTo(0, h * .62); c.lineTo(w, h * .30); c.lineTo(w, h); c.lineTo(0, h); c.fill(); c.fillStyle = '#ff2d55'; c.beginPath(); c.moveTo(0, h * .56); c.lineTo(w, h * .24); c.lineTo(w, h * .28); c.lineTo(0, h * .60); c.fill(); }
  if (p.art === 'crown') { c.lineWidth = 3 * u; c.beginPath(); c.moveTo(22 * u, 92 * u); [[18, 52], [36, 70], [50, 40], [64, 70], [82, 52], [78, 92]].forEach(([x, y]) => c.lineTo(x * u, y * u)); c.closePath(); c.stroke(); c.fillRect(22 * u, 97 * u, 56 * u, 3 * u); }
  c.restore(); c.globalAlpha = 1; c.fillStyle = p.art === 'split' ? '#fff' : p.ink; c.font = `800 italic ${9 * u}px Archivo, Arial, sans-serif`; c.textAlign = 'center';
  c.fillText(p.name.split(' ')[0].toUpperCase(), w / 2, h * .93);
}
export function headPath(ctx, w, h, n = .62) { const N = 96; for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2, a = Math.cos(t), b = Math.sin(t); const e = n; ctx[i ? 'lineTo' : 'moveTo'](w / 2 + Math.sign(a) * Math.abs(a) ** e * w / 2, h / 2 + Math.sign(b) * Math.abs(b) ** e * h / 2); } }
export function paddleIcon(p, px = 220) {
  const c = document.createElement('canvas'); c.width = px; c.height = px * 1.62; const x = c.getContext('2d'), [hw, hh, e] = SH[p.shape], w = px * .86 * hw / .105, h = w * hh / hw, ox = (px - w) / 2, oy = px * .03;
  x.fillStyle = '#1a1c20'; const gw = px * .15; x.beginPath(); x.roundRect(px / 2 - gw / 2, oy + h * .93, gw, px * .50, gw * .3); x.fill(); x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = px * .008; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(px / 2 - gw / 2, oy + h + i * px * .05); x.lineTo(px / 2 + gw / 2, oy + h + (i + .7) * px * .05); x.stroke(); }
  x.translate(ox, oy); x.beginPath(); headPath(x, w, h, e); x.save(); x.clip(); drawFace(x, w, h, p); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,.28)'); g.addColorStop(.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.restore();
  x.lineWidth = px * .03; x.strokeStyle = '#0d0e10'; x.beginPath(); headPath(x, w, h, e); x.stroke(); return c;
}
/** origin = centre of the grip, +Y = towards the head, +Z = hitting face */
export const FACE = .205;
export function paddleMesh(p) {
  const g = new THREE.Group(), [hw, hh, e] = SH[p.shape], N = 72, T = .0075, pts = [];
  for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2, a = Math.cos(t), b = Math.sin(t); pts.push([Math.sign(a) * Math.abs(a) ** e * hw, Math.sign(b) * Math.abs(b) ** e * hh]); }
  const mk = z => { const P = [0, 0, z], U = [.5, .5], I = [], s = Math.sign(z); pts.forEach(([x, y]) => { P.push(x, y, z); U.push(.5 + s * x / hw / 2, .5 + y / hh / 2); }); for (let i = 0; i < N; i++) { const a = 1 + i, b = 1 + (i + 1) % N; s > 0 ? I.push(0, a, b) : I.push(0, b, a); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setIndex(I); G.computeVertexNormals(); return G; };
  const map = canvasTex(256, Math.round(256 * hh / hw), (c, w, h) => { drawFace(c, w, h, p); c.globalAlpha = .06; for (let i = 0; i < 2600; i++) { c.fillStyle = i % 2 ? '#fff' : '#000'; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); } });
  const fm = new THREE.MeshStandardMaterial({ map, roughness: .42, metalness: .05 });
  const head = new THREE.Group(); head.position.y = FACE; head.add(new THREE.Mesh(mk(T), fm), new THREE.Mesh(mk(-T), fm));
  const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), true), 96, .0098, 8, true); head.add(new THREE.Mesh(rim, new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: .35 })));
  const gm = new THREE.MeshStandardMaterial({ roughness: .85, map: canvasTex(64, 256, (c, w, h) => { c.fillStyle = '#17191c'; c.fillRect(0, 0, w, h); c.strokeStyle = '#34383e'; c.lineWidth = 5; for (let i = -2; i < 12; i++) { c.beginPath(); c.moveTo(0, i * 24); c.lineTo(w, i * 24 + 20); c.stroke(); } }) });
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(.0165, .118, 4, 14), gm); grip.scale.z = .8; grip.position.y = .003;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(.0185, .0185, .008, 16), new THREE.MeshStandardMaterial({ color: p.ink, roughness: .5 })); col.scale.z = .8; col.position.y = .062;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.02, .021, .012, 16), new THREE.MeshStandardMaterial({ color: p.base, roughness: .5 })); cap.scale.z = .85; cap.position.y = -.078;
  g.add(head, grip, col, cap); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
