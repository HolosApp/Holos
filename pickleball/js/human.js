import { THREE, V3, Q4, v, frame, clamp } from './util.js';
import { paddleMesh, paddle, FACE } from './paddles.js';
const A = 'assets/'; const TL = new THREE.TextureLoader(), texs = {}, chars = {};
let loading = false; THREE.DefaultLoadingManager.onStart = () => { loading = true; }; THREE.DefaultLoadingManager.onLoad = () => { loading = false; };
/** resolves once every texture asked for so far is in (or after a few seconds on a bad connection) */
export const texReady = async (max = 9000) => { const t0 = performance.now(); while (loading && performance.now() - t0 < max) await new Promise(r => setTimeout(r, 40)); };
export function tex(name, srgb = true) { return texs[name] ||= (() => { const t = TL.load(A + 'tex/' + name); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })(); }
export const loadChar = id => chars[id] ||= fetch(`${A}chars/${id}.json`).then(r => { if (!r.ok) throw Error(id + ' ' + r.status); return r.json(); }).then(decode).catch(e => { delete chars[id]; throw e; });
const bytes = b => { const s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; };
function decode(d) {
  for (const m of d.meshes) {
    const g = m.geo = new THREE.BufferGeometry(), q = new Uint16Array(bytes(m.pos)), P = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) P[i] = m.lo[i % 3] + q[i] / 65535 * (m.hi[i % 3] - m.lo[i % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(m.nor)), 3, true));
    g.setAttribute('uv', m.uvf ? new THREE.BufferAttribute(new Float32Array(bytes(m.uv)), 2) : new THREE.BufferAttribute(new Uint16Array(bytes(m.uv)), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(m.si)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(m.sw)), 4, true));
    const ix = bytes(m.ix); g.setIndex(new THREE.BufferAttribute(m.n < 65536 ? new Uint16Array(ix) : new Uint32Array(ix), 1));
    for (const k of ['pos', 'nor', 'uv', 'si', 'sw', 'ix']) delete m[k];
  } return d;
}
const HAIR = { black: '#2b2624', brown: '#6b452c', blond: '#e8c07a', auburn: '#94421f', grey: '#b9b9b6', white: '#f6f4ee', dark: '#453023' };
function material(m, look) {
  const S = o => new THREE.MeshStandardMaterial(o), c = look.kit || ['#1f4fd8', '#ffffff', '#ffd23f'];
  switch (m.mat) {
    case 'skin': { const k = new THREE.MeshPhysicalMaterial({ map: tex(m.map), roughness: .56, sheen: .35, sheenRoughness: .5, sheenColor: '#7a2e1c', specularIntensity: .55 }); k.userData.skin = 1; return k; }
    case 'kit': {
      const k = S({ roughness: .82, normalMap: tex(m.nm, false), side: THREE.DoubleSide }); k.map = tex(m.map + (look.design || 'side') + '.jpg', false);
      const u = c.map(x => ({ value: new THREE.Color(x) }));
      k.onBeforeCompile = s => { s.uniforms.kA = u[0]; s.uniforms.kB = u[1]; s.uniforms.kC = u[2]; s.fragmentShader = 'uniform vec3 kA,kB,kC;\n' + s.fragmentShader.replace('#include <map_fragment>', 'vec3 kt=texture2D(map,vMapUv).rgb; diffuseColor.rgb=mix(mix(kA,kB,smoothstep(.25,.75,kt.r)),kC,smoothstep(.3,.7,kt.g))*mix(.55,1.04,kt.b);'); }; return k;
    }
    case 'pants': return S({ color: look.shorts || '#15181f', roughness: .85, side: THREE.DoubleSide });
    case 'skirt': return S({ color: look.shorts || '#ffffff', roughness: .8, side: THREE.DoubleSide });
    case 'shoes': return S({ map: tex(m.map), color: look.shoes || '#ffffff', roughness: .6 });
    case 'eyes': return new THREE.MeshPhysicalMaterial({ map: tex(m.map), roughness: .12, clearcoat: 1, clearcoatRoughness: .05 });
    case 'brows': case 'lashes': return S({ map: tex(m.map), color: m.mat === 'brows' ? HAIR[look.hair] || '#4a382d' : '#fff', transparent: true, alphaTest: .12, depthWrite: false, roughness: .9, side: THREE.DoubleSide });
    case 'hair': return S({ map: tex(m.map), color: HAIR[look.hair] || HAIR.brown, alphaTest: .42, alphaToCoverage: true, roughness: .55, side: THREE.DoubleSide });
    case 'hat': return S({ color: look.hat || c[0], roughness: .8, side: THREE.DoubleSide });
    case 'brim': return S({ color: look.brim || look.hat || c[0], roughness: .8, side: THREE.DoubleSide });
    case 'wrist': return S({ color: look.wrist || c[1], roughness: .95 });
    case 'lens': return new THREE.MeshPhysicalMaterial({ color: '#0b0d12', roughness: .06, metalness: .4, clearcoat: 1, side: THREE.DoubleSide, envMapIntensity: 1.6 });
    default: return S({ color: '#111', roughness: .4 });
  }
}
/* ---- skeleton in "delta" space: every bone's world rotation is its rotation away from the T pose ---- */
const _a = v(), _b = v(), _c = v(), _d = v(), _e = v(), _q = new Q4(), _r = new Q4(), _s = new Q4(), Zp = v(0, 0, 1), Zn = v(0, 0, -1);
export const GRIP_AX = v(-.50, 0, .866), PALM = v(0, -1, 0), GRIP_OFF = v(-.082, -.030, .002);
const gripInv = frame(GRIP_AX, PALM).invert();
export class Human {
  static async load(id, look = {}, paddleId = 'starter') { return new Human(await loadChar(id), look, paddleId); }
  constructor(d, look, paddleId) {
    this.data = d; this.look = look; this.root = new THREE.Group(); this.ix = {}; const n = d.bones.length;
    this.bones = d.bones.map((b, i) => { const o = new THREE.Bone(); o.name = b.n; this.ix[b.n] = i; return o; });
    this.head0 = d.bones.map(b => v(...b.h)); this.tail0 = d.bones.map(b => v(...b.t)); this.par = d.bones.map(b => b.p);
    d.bones.forEach((b, i) => { if (b.p >= 0) { this.bones[b.p].add(this.bones[i]); this.bones[i].position.copy(this.head0[i]).sub(this.head0[b.p]); } else { this.root.add(this.bones[i]); this.bones[i].position.copy(this.head0[i]); } });
    this.root.updateMatrixWorld(true); this.skel = new THREE.Skeleton(this.bones); this.W = d.bones.map(() => new Q4()); this.P = this.head0.map(h => h.clone()); this.meshes = {};
    for (const m of d.meshes) { const s = new THREE.SkinnedMesh(m.geo, material(m, look)); s.bind(this.skel, new THREE.Matrix4()); s.castShadow = !['brows', 'lashes', 'eyes', 'lens'].includes(m.name); s.receiveShadow = m.name !== 'lashes'; s.frustumCulled = false; s.renderOrder = m.name === 'brows' ? 1 : m.name === 'lashes' ? 2 : 0; this.root.add(s); this.meshes[m.name] = s; }
    const L = (a, b) => this.head0[this.ix[a]].distanceTo(this.head0[this.ix[b]]);
    this.len = { ua: L('RightArm', 'RightForeArm'), fa: L('RightForeArm', 'RightHand'), ul: L('RightUpLeg', 'RightLeg'), ll: L('RightLeg', 'RightFoot') };
    this.hipY = this.head0[0].y; this.ankY = this.head0[this.ix.RightFoot].y; this.legLen = this.len.ul + this.len.ll; this.k = this.hipY / 1.02;
    this.rest = {}; for (const s of ['Left', 'Right']) { // measured rest frames: hand, elbow, knee
      const g = n => this.head0[this.ix[s + n]], f = g('HandMiddle1').clone().sub(g('Hand')), sd = g('HandIndex1').clone().sub(g('HandPinky1')), pm = new V3().crossVectors(f, sd).multiplyScalar(s === 'Left' ? 1 : -1), c0 = frame(v(s === 'Left' ? 1 : -1, 0, 0), PALM);
      const bend = (a, b, c, d) => { const l = c.clone().sub(a).normalize(), e = b.clone().sub(a); e.addScaledVector(l, -e.dot(l)); return e.length() > .012 ? e.normalize() : d.clone(); };
      const R = frame(f, pm).multiply(c0.invert()); this.rest[s] = { R, Ri: R.clone().invert(), hand: f.length(), elbow: bend(g('Arm'), g('ForeArm'), g('Hand'), Zn), knee: bend(g('UpLeg'), g('Leg'), g('Foot'), Zp), fa: g('Hand').clone().sub(g('ForeArm')).normalize() }; if (this.rest[s].knee.z < .5) this.rest[s].knee.copy(Zp);
    }
    this.grip = GRIP_OFF.clone().multiplyScalar(this.rest.Right.hand / .110); this.setPaddle(paddleId); this.curl(1, .5);
  }
  setPaddle(id) { if (this.paddle) this.paddle.removeFromParent(); this.paddleId = id; this.paddle = paddleMesh(paddle(id)); const h = this.bones[this.ix.RightHand]; h.add(this.paddle); const R = this.rest.Right.R; this.paddle.position.copy(this.grip).applyQuaternion(R); const m = new THREE.Matrix4().makeBasis(_a.crossVectors(GRIP_AX, PALM).normalize(), GRIP_AX, PALM); this.paddle.quaternion.setFromRotationMatrix(m).premultiply(R); }
  curl(r, l) { this._cr = r; this._cl = l; }
  /** set world rotation of bone, propagate its position from the parent */
  set(i, q) { const p = this.par[i]; this.W[i].copy(q); if (p >= 0) { this.P[i].copy(this.head0[i]).sub(this.head0[p]).applyQuaternion(this.W[p]).add(this.P[p]); _q.copy(this.W[p]).invert(); this.bones[i].quaternion.copy(_q.multiply(q)); } else { this.bones[i].quaternion.copy(q); this.bones[i].position.copy(this.P[i]); } }
  at(name) { return this.P[this.ix[name]]; }
  /** two-bone IK. a,b,c = joints, tgt = wrist/ankle, pole = bend direction, d0/p0 = rest direction/pole */
  ik(a, b, c, l1, l2, tgt, pole, p0) {
    const A0 = this.P[a]; _a.copy(tgt).sub(A0); let D = _a.length(); const mx = (l1 + l2) * .9985; if (D > mx) D = mx; if (D < .12) D = .12; _a.normalize();
    const ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca); _b.copy(pole).addScaledVector(_a, -pole.dot(_a)); if (_b.lengthSq() < 1e-6) _b.set(0, 0, 1); _b.normalize();
    _c.copy(_a).multiplyScalar(ca * l1).addScaledVector(_b, sa * l1); /* knee offset */ _d.copy(_a).multiplyScalar(D).sub(_c);
    _e.copy(this.head0[b]).sub(this.head0[a]); frame(_e, p0, _r).invert(); frame(_c, _b, _s).multiply(_r); const q1 = _s.clone();
    _e.copy(this.head0[c]).sub(this.head0[b]); frame(_e, p0, _r).invert(); frame(_d, _b, _s).multiply(_r); return [q1, _s.clone()];
  }
  /** pose: see Animator. All vectors in root space (facing +z, character's right = -x) */
  solve(p) {
    const I = this.ix; this.P[0].copy(p.hips); this.set(0, p.hipsQ); const q = new Q4();
    this.set(I.Spine, q.copy(p.hipsQ).slerp(p.chestQ, .34)); this.set(I.Spine1, q.copy(p.hipsQ).slerp(p.chestQ, .7)); this.set(I.Spine2, p.chestQ); this.set(I.Neck, q.copy(p.chestQ).slerp(p.headQ, .45)); this.set(I.Head, p.headQ);
    for (const s of ['Left', 'Right']) {
      const f = p.foot[s], u = I[s + 'UpLeg'], k = I[s + 'Leg'], a = I[s + 'Foot']; this.set(u, p.hipsQ); _e.set(0, 0, 1).applyQuaternion(f.q); const pole = _e.clone().setY(0).normalize().multiplyScalar(1).add(_b.set(0, 0, .5).applyQuaternion(p.hipsQ)); pole.x += (s === 'Left' ? .16 : -.16); pole.y += .12;
      const [q1, q2] = this.ik(u, k, a, this.len.ul, this.len.ll, f.p, pole, this.rest[s].knee); this.set(u, q1); this.set(k, q2); this.set(a, f.q); this.set(I[s + 'ToeBase'], q.copy(f.q).multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), -(f.toe || 0))));
    }
    for (const s of ['Left', 'Right']) {
      const h = p.hand[s], sg = s === 'Left' ? 1 : -1, c = I[s + 'Shoulder'], a = I[s + 'Arm'], b = I[s + 'ForeArm'], w = I[s + 'Hand']; this.set(c, p.chestQ);
      this.P[a].copy(this.head0[a]).sub(this.head0[c]).applyQuaternion(p.chestQ).add(this.P[c]); // clavicle follows the reach
      _a.copy(h.p).sub(this.P[a]); const reach = clamp(_a.length() / (this.len.ua + this.len.fa)); _a.normalize(); _b.set(sg, 0, 0).applyQuaternion(p.chestQ); _c.set(sg * (1 - .28 * reach), 0, 0).applyQuaternion(p.chestQ).addScaledVector(_a, .28 * reach); _c.y += clamp(_a.y) * .22; _q.setFromUnitVectors(_b, _c.normalize()); this.set(c, _r.copy(_q).multiply(p.chestQ).clone());
      this.set(a, p.chestQ); const [q1, q2] = this.ik(a, b, w, this.len.ua, this.len.fa, h.p, h.pole, this.rest[s].elbow); const rs = this.rest[s], hw = h.q.clone().multiply(rs.Ri); this.set(a, q1);
      // share the hand's roll with the forearm so the wrist doesn't candy-wrap
      const rel = q2.clone().invert().multiply(hw), dt = rel.x * rs.fa.x + rel.y * rs.fa.y + rel.z * rs.fa.z, tw = new Q4(rs.fa.x * dt, rs.fa.y * dt, rs.fa.z * dt, rel.w); if (tw.lengthSq() > 1e-6) { tw.normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w); q2.multiply(new Q4().slerp(tw, .6)); } this.set(b, q2);
      const lim = q2.angleTo(hw); if (lim > 1.35) hw.copy(q2.clone().slerp(hw, 1.35 / lim)); this.set(w, hw); const hq = hw.clone().multiply(rs.R), cu = s === 'Right' ? this._cr : (p.curlL ?? this._cl);
      ['Index', 'Middle', 'Ring', 'Pinky'].forEach((f, fi) => { let acc = 0; for (let j = 1; j <= 3; j++) { acc += cu * [1.0, 1.25, .8][j - 1] * (s === 'Right' ? [.92, 1, 1.04, 1.1][fi] : 1) + (1 - cu) * .12; _a.set(sg * .22, 0, 1).normalize(); if (s === 'Left') acc = Math.abs(acc); this.set(I[s + 'Hand' + f + j], q.copy(hq).multiply(_q.setFromAxisAngle(_a, -sg * acc)).multiply(rs.Ri).clone()); } });
      { let acc = 0; for (let j = 1; j <= 3; j++) { acc += cu * [.35, .55, .7][j - 1]; this.set(I[s + 'HandThumb' + j], q.copy(hq).multiply(_q.setFromAxisAngle(_a.set(1, 0, sg * -.25).normalize(), acc)).multiply(rs.Ri).clone()); } }
    }
  }
  /** world point of the paddle face centre */
  faceWorld(out = v()) { return this.paddle.localToWorld(out.set(0, FACE, 0)); }
  dispose() { this.root.removeFromParent(); for (const m of Object.values(this.meshes)) m.material.dispose(); this.skel.dispose(); }
}
/** hand rotation + wrist position that put the paddle face centre at c, handle axis a, palm normal n */
export function handFor(h, c, a, n, outP, outQ) { frame(a, n, outQ).multiply(gripInv); _a.copy(h.grip).applyQuaternion(outQ); _b.copy(a).normalize(); outP.copy(c).addScaledVector(_b, -FACE).sub(_a); }
