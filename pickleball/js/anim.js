import { V3, Q4, v, frame, clamp, lerp, smooth, dampV, dampQ, damp, inv, wrapPi } from './util.js';
import { handFor } from './human.js';
const D = Math.PI / 180, UP = v(0, 1, 0), AX = v(1, 0, 0), AZ = v(0, 0, 1);
/* Swing tracks, seconds relative to contact.
   [t, outward, up, forward, turn-back deg, head droop deg, face pitch deg (minus = open), chest coil deg, chest pitch deg] */
const TR = {
  drive: { lead: .34, out: .60, k: [[-.26, .02, .10, -.60, 80, -18, 2, 52, 4], [-.11, .06, -.15, -.38, 58, 14, 4, 38, 8], [0, 0, 0, 0, 0, 0, 5, 6, 8], [.07, -.14, .12, .28, -28, -6, 10, -16, 6], [.22, -.66, .48, .24, -108, -42, 26, -44, 2], [.44, -.72, .44, .06, -120, -42, 26, -46, 2]] },
  drop: { lead: .32, out: .52, k: [[-.24, .02, -.02, -.34, 34, 4, -8, 28, 10], [-.10, .02, -.12, -.20, 20, 10, -14, 18, 12], [0, 0, 0, 0, 0, 0, -24, 5, 12], [.14, -.04, .16, .26, -10, -8, -30, -8, 9], [.32, -.12, .36, .32, -20, -20, -34, -16, 6], [.46, -.14, .36, .30, -22, -20, -34, -16, 6]] },
  dink: { lead: .26, out: .46, k: [[-.19, 0, -.04, -.17, 14, 5, -10, 12, 14], [-.08, 0, -.07, -.09, 8, 6, -16, 8, 15], [0, 0, 0, 0, 0, 0, -24, 3, 15], [.12, -.02, .08, .16, -6, -3, -30, -4, 13], [.36, -.03, .11, .19, -8, -4, -32, -5, 12]] },
  lob: { lead: .32, out: .52, k: [[-.24, .02, -.10, -.36, 30, 10, -16, 26, 12], [-.10, .02, -.18, -.20, 18, 14, -26, 16, 12], [0, 0, 0, 0, 0, 0, -42, 4, 10], [.14, -.05, .36, .20, -10, -20, -52, -10, 2], [.36, -.12, .75, .18, -20, -50, -58, -16, -4], [.5, -.12, .75, .18, -20, -50, -58, -16, -4]] },
  volley: { lead: .20, out: .42, k: [[-.14, 0, .05, -.20, 16, -6, -4, 16, 8], [0, 0, 0, 0, 0, 0, -3, 2, 9], [.09, -.02, -.03, .20, -3, 2, -6, -6, 9], [.28, -.04, -.03, .18, -4, 2, -6, -6, 9]] },
  smash: { lead: .40, out: .26, k: [[-.28, .16, -.42, -.34, 0, 0, -92, 48, -14], [-.12, .10, -.30, -.30, 0, 0, -70, 30, -10], [0, 0, 0, 0, 0, 0, 0, -8, 6], [.08, -.10, -.34, .36, 0, 0, 58, -28, 18], [.26, -.52, -1.15, .22, 0, 0, 128, -46, 26], [.46, -.52, -1.10, .12, 0, 0, 128, -44, 22]] },
  serve: { lead: .52, out: .42, k: [[-.42, .02, .10, -.74, 24, 10, 48, 40, 4], [-.16, .02, -.14, -.42, 14, 6, 26, 26, 10], [0, 0, 0, 0, 0, 0, -10, 2, 10], [.10, -.10, .30, .30, -10, -20, -40, -18, 6], [.34, -.42, .92, .22, -40, -80, -56, -34, 0], [.6, -.42, .90, .16, -40, -80, -56, -34, 0]] },
};
export const LEAD = Object.fromEntries(Object.entries(TR).map(([k, x]) => [k, x.lead])), OUT = Object.fromEntries(Object.entries(TR).map(([k, x]) => [k, x.out]));
function sample(k, t) { // monotone-ish hermite through the keys
  if (t <= k[0][0]) return k[0].slice(); const n = k.length; if (t >= k[n - 1][0]) return k[n - 1].slice(); let i = 0; while (t > k[i + 1][0]) i++;
  const a = k[i], b = k[i + 1], p = k[Math.max(0, i - 1)], q = k[Math.min(n - 1, i + 2)], h = b[0] - a[0], s = (t - a[0]) / h, s2 = s * s, s3 = s2 * s, r = [t];
  for (let j = 1; j < a.length; j++) { const ma = i ? (b[j] - p[j]) / (b[0] - p[0]) : 0, mb = i < n - 2 ? (q[j] - a[j]) / (q[0] - a[0]) : 0; r[j] = (2 * s3 - 3 * s2 + 1) * a[j] + (s3 - 2 * s2 + s) * h * ma + (-2 * s3 + 3 * s2) * b[j] + (s3 - s2) * h * mb; } return r;
}
const e1 = new Q4(), e2 = new Q4(), e3 = new Q4(), t1 = v(), t2 = v(), t3 = v();
const ypr = (y, p, r, o = new Q4()) => o.setFromAxisAngle(UP, y).multiply(e2.setFromAxisAngle(AX, p)).multiply(e3.setFromAxisAngle(AZ, r));
const LH0 = frame(v(1, 0, 0), v(0, -1, 0)).invert(); const leftQ = (f, p, o) => frame(f, p, o).multiply(LH0);
/* Static poses. x: + = character's left. c = paddle face, a = handle axis, n = palm normal, l = left wrist, lf/lp = its fingers/palm */
const POSE = {
  ready: { c: [.02, 1.06, .46], a: [.34, .66, .67], n: [1, 0, -.1], lg: 1, drop: .115, cp: 14, stance: .27, curl: .35 },
  walk: { c: [-.34, .62, .22], a: [-.05, -.55, .83], n: [1, 0, .05], l: [.34, .86, .10], lf: [.05, -1, .15], lp: [-1, 0, 0], drop: .012, cp: 2, stance: .105, curl: .45, swing: 1 },
  serve: { c: [-.40, .72, .22], a: [-.25, -.5, .8], n: [.9, -.1, .3], l: [.16, 1.02, .46], lf: [-.35, .1, .9], lp: [0, 1, 0], drop: .04, cp: 8, stance: .19, stag: .2, curl: .55 },
  hero: { c: [-.20, 1.56, .02], a: [.10, .62, -.78], n: [.55, .5, .45], l: [.27, 1.00, .02], lf: [-.72, -.35, .30], lp: [-.5, .1, -.85], drop: .008, cp: -2, cy: 10, stance: .15, curl: .4 },
  cocky: { c: [-.36, .70, .30], a: [-.18, -.42, .9], n: [.95, -.1, .1], l: [.27, 1.0, .0], lf: [-.72, -.35, .30], lp: [-.5, .1, -.85], drop: .01, cp: 0, cy: -14, stance: .16, curl: .4 },
  tap: { c: [-.10, 1.30, .66], a: [.10, .55, .83], n: [1, 0, -.1], l: [.33, .88, .12], lf: [0, -1, .2], lp: [-1, 0, 0], drop: .015, cp: 5, stance: .12, curl: .5 },
  pump: { c: [-.30, 1.36, .40], a: [.12, .86, .5], n: [.9, -.2, .2], l: [.25, 1.24, .36], lf: [-.1, .9, .3], lp: [-.6, 0, -.8], drop: .06, cp: -4, stance: .21, curl: 1, fist: 1 },
  arms: { c: [-.52, 2.12, .10], a: [-.28, .95, .05], n: [.3, 0, .95], l: [.50, 1.84, .06], lf: [.28, .95, .05], lp: [-.3, 0, .95], drop: .0, cp: -12, hp: -16, stance: .2, curl: .25 },
  sit: { c: [-.16, .66, .40], a: [-.5, -.1, .85], n: [0, -1, 0], l: [.15, .62, .36], lf: [-.25, -.1, .95], lp: [0, -1, 0], drop: 0, sit: .47, cp: 7, stance: .13, curl: .3 },
  sitcheer: { c: [-.42, 1.62, .16], a: [-.2, .95, .1], n: [.3, 0, .95], l: [.40, 1.36, .14], lf: [.25, .95, .05], lp: [-.3, 0, .95], drop: 0, sit: .47, cp: -4, stance: .14, curl: .2 },
  sad: { c: [-.30, .56, .16], a: [0, -.75, .65], n: [1, 0, 0], l: [.10, 1.0, .20], lf: [-.8, -.3, .2], lp: [0, 0, -1], drop: .03, cp: 20, hp: 26, stance: .12, curl: .5 },
};
export class Animator {
  constructor(h) {
    this.h = h; this.pos = v(); this.yaw = 0; this.vel = v(); this.t = Math.random() * 9; this.pose = 'ready'; this.look = null; this.swing = null; this.prep = null; this.prepW = 0; this.bounce = 1; this.hop = 0;
    this.foot = { Left: this.mkFoot(), Right: this.mkFoot() }; this.lastFoot = 'Left'; this.steps = []; this.cur = { c: v(0, 1, .5), q: new Q4(), l: v(.3, 1, .3), lq: new Q4(), drop: .1, cp: .2, cy: 0, hp: 0, stance: .25, curl: .4 }; this.leanX = 0; this.leanZ = 0; this.hy = 0; this.lookY = 0; this.lookP = 0; this.first = true; this.hipOff = v(); this.side = 1; this.bob = 0; this.stag = 0;
    this.out = { hips: v(), hipsQ: new Q4(), chestQ: new Q4(), headQ: new Q4(), foot: { Left: { p: v(), q: new Q4(), toe: 0 }, Right: { p: v(), q: new Q4(), toe: 0 } }, hand: { Left: { p: v(), q: new Q4(), pole: v() }, Right: { p: v(), q: new Q4(), pole: v() } } };
  }
  mkFoot() { return { p: v(), yaw: 0, from: v(), to: v(), fy: 0, ty: 0, t: 1, d: .2, lift: 0 }; }
  place(x, z, yaw) { this.pos.set(x, 0, z); this.yaw = yaw; this.vel.set(0, 0, 0); this.first = true; this.swing = null; this.prep = null; }
  toRoot(w, o = v()) { o.copy(w).sub(this.pos); return o.applyAxisAngle(UP, -this.yaw); }
  toWorld(r, o = v()) { return o.copy(r).applyAxisAngle(UP, this.yaw).add(this.pos); }
  /** type, contact point (world), seconds until contact, side +1 forehand / -1 backhand */
  startSwing(type, contact, tau, side) { this.swing = { type, c: contact.clone(), t: -tau, side, from: -Math.max(tau, .05) }; this.side = side; }
  setPrep(type, side) { this.prep = type; if (side) this.side = side; }
  contactFrame(type, y, side) { // handle axis + palm normal at impact, for the ball height
    const droop = type === 'serve' ? 58 : clamp(lerp(66, -28, inv(.18, 1.45, y / this.h.k)), -28, 66); return { droop, a: v(-side, 0, 0), n: v(0, 0, side) };
  }
  swingPose(type, side, c, t, oc, oq) {
    const s = sample(TR[type].k, t); oc.set(-side * s[1], s[2], s[3]).multiplyScalar(this.h.k).add(c);
    if (type === 'smash') { const q = ypr(-side * .1, s[6] * D, 0, e1); const a = t1.set(-side * .16, .98, .1).applyQuaternion(q), n = t2.set(0, -.12 * side, side).applyQuaternion(q); frame(a, n, oq); }
    else { const f = this.contactFrame(type, c.y, side), q = ypr(-side * s[4] * D, 0, 0, e1).multiply(e2.setFromAxisAngle(AZ, side * (f.droop + s[5]) * D)).multiply(e3.setFromAxisAngle(AX, s[6] * D)); frame(f.a.applyQuaternion(q), f.n.applyQuaternion(q), oq); }
    return s;
  }
  sitPose(P) { // static, used to bake the crowd
    const h = this.h, k = h.k, O = this.out; O.hips.set(0, .55, -.08); ypr(0, -.12, 0, O.hipsQ); ypr(0, P.cp * D, 0, O.chestQ); ypr(0, .06, 0, O.headQ); for (const s in O.foot) { const g = s === 'Left' ? 1 : -1; O.foot[s].p.set(g * P.stance * k, h.ankY, .40 * k); ypr(g * .15, 0, 0, O.foot[s].q); }
    const a = v(...P.a).normalize(), n = v(...P.n); handFor(h, v(...P.c), a, n, O.hand.Right.p, O.hand.Right.q); O.hand.Right.pole.set(-1, -.3, -.3); O.hand.Left.p.set(...P.l); leftQ(v(...P.lf), v(...P.lp), O.hand.Left.q); O.hand.Left.pole.set(1, -.3, -.3); O.curlL = .25; h.root.position.copy(this.pos); h.root.rotation.y = this.yaw; h.solve(O); }
  update(dt) {
    const h = this.h, k = h.k, C = this.cur, O = this.out; this.t += dt; const P = POSE[this.pose] || POSE.ready, sp = Math.hypot(this.vel.x, this.vel.z), snap = this.first;
    const lv = t3.copy(this.vel).applyAxisAngle(UP, -this.yaw).clone(); // local velocity
    // ---- swing clock
    let sw = this.swing, wS = 0, S = null; if (sw) { sw.t += dt; if (sw.t > .74) { this.swing = sw = null; } }
    this.prepW = damp(this.prepW, this.prep && !sw ? 1 : 0, 9, dt);
    // ---- base pose
    if (P.sit) { this.sitPose(P, dt); return; } const breathe = Math.sin(this.t * 1.7) * .006, a = v(...P.a).normalize(), n = v(...P.n), tc = v(...P.c).multiplyScalar(k), tq = frame(a, n); tc.y += breathe;
    if (P.swing && sp > .2) { const ph = this.gait || 0; tc.z += Math.sin(ph) * .16 * clamp(sp); }
    if (P.fist) { const f = Math.sin(this.t * 11) * .06; tc.y += f; }
    if (this.pose === 'arms') tc.x += Math.sin(this.t * 5) * .05;
    if (this.pose === 'ready') { tc.x -= clamp(lv.x, -3, 3) * -.03; tc.y -= this.bob * .02; if (this.prepW > .01 && this.prep) { const pc = v(), pq = new Q4(); const r = t2.set(-this.side * TR[this.prep].out * .8, this.prep === 'smash' ? 2.0 : .86, .3).multiplyScalar(k); this.swingPose(this.prep, this.side, r.clone(), TR[this.prep].k[0][0], pc, pq); tc.lerp(pc, this.prepW * .85); tq.slerp(pq, this.prepW * .85); } }
    const kk = snap ? 1e3 : 13; dampV(C.c, tc, kk, dt); dampQ(C.q, tq, kk, dt); C.drop = damp(C.drop, P.drop * k, snap ? 1e3 : 7, dt); C.curl = damp(C.curl, P.curl, snap ? 1e3 : 10, dt); C.stance = damp(C.stance, P.stance * k, snap ? 1e3 : 7, dt); this.stag = damp(this.stag, P.stag || 0, 6, dt);
    let coil = (P.cy || 0) + (this.prep && this.pose === 'ready' ? -this.side * TR[this.prep].k[0][7] * .7 * this.prepW : 0), cp = P.cp; C.hp = damp(C.hp, P.hp || 0, snap ? 1e3 : 6, dt); let drop = C.drop;
    const pc = C.c.clone(), pq = C.q.clone(); let lean = v();
    if (sw) {
      const c = this.toRoot(sw.c), oc = v(), oq = new Q4(); S = this.swingPose(sw.type, sw.side, c, sw.t, oc, oq); wS = smooth(inv(sw.from, Math.min(-.02, sw.from + .15), sw.t)) * (1 - smooth(inv(.42, .74, sw.t))); if (sw.from > -.1) wS = Math.max(wS, inv(sw.from, 0, sw.t) * (1 - smooth(inv(.42, .74, sw.t))));
      pc.lerp(oc, wS); pq.slerp(oq, wS); coil = lerp(coil, -sw.side * S[7], wS); cp = lerp(cp, S[8], wS);
      const near = Math.exp(-((sw.t - .02) ** 2) / .06); drop += clamp((.72 * k - c.y) * .42, -.06, .30) * near; lean.set(c.x * .22, 0, clamp(c.z - .35, -.3, .5) * .3).multiplyScalar(near); if (sw.type === 'smash') drop -= .05 * near;
    }
    C.cy = damp(C.cy, coil, sw ? 28 : (snap ? 1e3 : 9), dt); C.cp = damp(C.cp, cp + clamp(lv.z * 1.6, -6, 9), snap ? 1e3 : 10, dt);
    // ---- hips turn into the run
    let hyT = 0; if (sp > 1.4 && this.pose !== 'serve') { hyT = Math.atan2(lv.x, lv.z); if (Math.abs(hyT) > 1.75) hyT = wrapPi(hyT + Math.PI); hyT = clamp(hyT, -1.05, 1.05) * inv(1.4, 3.4, sp) * (sw ? .35 : 1); } this.hy = damp(this.hy, hyT, 9, dt);
    // ---- feet
    const st = C.stance, lunge = sw && sw.t < .2 ? this.toRoot(sw.c) : null, run = inv(.5, 3.2, sp); this.gait = (this.gait || 0) + dt * (4 + sp * 2.3) * (sp > .15 ? 1 : 0); const F = this.foot;
    const home = s => { const sg = s === 'Left' ? 1 : -1, r = v(sg * lerp(st, .085 * k, run), 0, sg * this.stag); if (sw && sw.type !== 'volley') { const lead = -sw.side === sg ? 0 : 1; r.z += (lead ? .24 : -.16) * k; } if (lunge && Math.sign(lunge.x) === sg) { const o = Math.abs(lunge.x) - .62 * k; r.x += sg * clamp(o, 0, .55); if (o > .1) r.z += clamp(lunge.z * .5, -.2, .4); } r.applyAxisAngle(UP, this.hy * .8); return this.toWorld(r); };
    if (snap) for (const s in F) { F[s].p.copy(home(s)); F[s].yaw = this.yaw + (s === 'Left' ? .2 : -.2); F[s].t = 1; }
    const busy = F.Left.t < 1 || F.Right.t < 1; this.steps.length = 0;
    for (const s in F) {
      const f = F[s]; if (f.t < 1) { f.t = Math.min(1, f.t + dt / f.d); const e = smooth(f.t), tgt = home(s).addScaledVector(this.vel, (1 - f.t) * f.d + f.d * .55); f.to.lerp(tgt, .35); f.p.lerpVectors(f.from, f.to, e); f.p.y = Math.sin(Math.PI * f.t) * f.lift; f.yaw = f.fy + wrapPi(f.ty - f.fy) * e; if (f.t >= 1) { f.p.y = 0; this.steps.push(f.p.clone()); this.lastFoot = s; } }
    }
    const er = s => t1.copy(home(s)).addScaledVector(this.vel, .08).sub(F[s].p).setY(0).length(), other = s => s === 'Left' ? 'Right' : 'Left';
    const go = (s, d, l) => { const f = F[s]; f.t = 0; f.d = d; f.lift = l; f.from.copy(f.p); f.fy = f.yaw; f.ty = this.yaw + this.hy * .85 + (s === 'Left' ? .22 : -.22) * (1 - run * .8); f.to.copy(home(s)).addScaledVector(this.vel, d * 1.5); };
    { const el = er('Left'), rr = er('Right'), th = lerp(.10, .20, run), cand = el > rr ? 'Left' : 'Right', nx = other(this.lastFoot), dur = lerp(.23, .155, inv(1, 5, sp)), late = F.Left.t < 1 ? F.Left.t : F.Right.t < 1 ? F.Right.t : 1; const s = sp > .6 ? nx : cand; if ((!busy || (sp > 2.4 && late > .72 && F[s].t >= 1)) && Math.max(el, rr) > th && F[s].t >= 1 && er(s) > th * .6) go(s, dur, .05 + .035 * sp); }
    // ---- hips
    const mid = t1.copy(F.Left.p).add(F.Right.p).multiplyScalar(.5).setY(0).clone(), mr = this.toRoot(mid); this.hipOff.lerp(t2.set(clamp(mr.x * .45, -.22, .22), 0, clamp(mr.z * .45, -.2, .2)), 1 - Math.exp(-12 * dt));
    this.leanX = damp(this.leanX, clamp(lv.x * -.030, -.16, .16), 8, dt); this.leanZ = damp(this.leanZ, clamp(lv.z * .028, -.1, .15), 8, dt);
    const air = Math.max(Math.sin(Math.PI * Math.min(1, F.Left.t)), Math.sin(Math.PI * Math.min(1, F.Right.t))); this.bob = damp(this.bob, sp > .5 ? air : 0, 18, dt); if (this.hop > 0) this.hop = Math.max(0, this.hop - dt / .34); const hop = Math.sin(this.hop * Math.PI);
    const H = O.hips.set(this.hipOff.x, h.hipY - drop - lerp(0, .035, run) + this.bob * .022 * (1 + run) + hop * .05 + breathe * .4, this.hipOff.z - drop * .22).add(lean); if (this.pose === 'ready' && !sw && sp < .4 && this.bounce) H.y += Math.abs(Math.sin(this.t * 4.6)) * .012;
    ypr(this.hy + C.cy * D * .42, .06 + drop * .75 + this.leanZ, this.leanX * -.5, O.hipsQ); ypr(this.hy * .25 + C.cy * D, C.cp * D + this.leanZ + drop * .55, this.leanX * -1 + (sw ? clamp(-lean.x * .55, -.22, .22) : 0), O.chestQ);
    if (sw && wS > .3) { const ax = t1.set(1, 0, 0).applyQuaternion(pq), nn = t2.set(0, 1, 0).applyQuaternion(pq), hp = v(), hq = new Q4(); handFor(h, pc, ax.clone(), nn.clone(), hp, hq); const sh = this.h.head0[this.h.ix.RightArm].clone().sub(this.h.head0[this.h.ix.Spine2]).applyQuaternion(O.chestQ).add(H).add(v(0, this.h.head0[this.h.ix.Spine2].y - h.hipY, .02)), d = hp.sub(sh), ex = d.length() - (h.len.ua + h.len.fa) * .96; if (ex > 0) { d.normalize().multiplyScalar(Math.min(ex, .42) * wS); H.x += d.x; H.z += d.z; H.y += Math.min(0, d.y) * .8; } }
    for (const s in F) {
      const f = F[s], o = O.foot[s], lift = f.t < 1 ? Math.sin(Math.PI * f.t) : 0, wy = f.yaw - this.yaw; this.toRoot(f.p, o.p); let pitch = 0; if (f.t < 1) pitch = lerp(.75, -.25, smooth(f.t * 1.15)) * clamp(.25 + run); else { const back = clamp(-(o.p.z - H.z) - .16, 0, .5); pitch = back * 1.5; } pitch += hop * .5;
      o.p.y = h.ankY + f.p.y + Math.max(0, Math.sin(pitch)) * .13 + hop * .03; if (f.t < 1) o.p.z -= Math.sin(pitch) * .04; ypr(wy, pitch, 0, o.q); o.toe = f.t < 1 ? 0 : pitch * .8;
      const hj = t1.set((s === 'Left' ? 1 : -1) * .1 * k, -.05, 0).applyQuaternion(O.hipsQ).add(H), d = hj.distanceTo(o.p), mx = h.legLen * .992; if (d > mx) { const dx = Math.hypot(hj.x - o.p.x, hj.z - o.p.z); const need = Math.sqrt(Math.max(.05, mx * mx - dx * dx)) + o.p.y; H.y -= clamp(hj.y - need, 0, .13 * k); }
    }
    // ---- head tracks the ball
    let ly = 0, lp = (C.cp * .35 + C.hp) * D; if (this.look) { const r = this.toRoot(this.look, t1), dy = r.y - (H.y + .62 * k); ly = clamp(Math.atan2(r.x, Math.max(.15, r.z)), -1.15, 1.15); lp = clamp(-Math.atan2(dy, Math.hypot(r.x, r.z)), -.75, .75) + .05; } this.lookY = damp(this.lookY, ly, 14, dt); this.lookP = damp(this.lookP, lp, 12, dt); ypr(this.lookY, this.lookP, 0, O.headQ);
    // ---- arms
    const reachFix = sw ? 0 : 1; if (reachFix) { pc.x += H.x; pc.z += H.z; pc.y += (h.hipY - H.y) * -.75; }
    const R = O.hand.Right, L = O.hand.Left; const ax = t1.set(1, 0, 0).applyQuaternion(pq).clone(), nn = t2.set(0, 1, 0).applyQuaternion(pq).clone(); handFor(h, pc, ax, nn, R.p, R.q); R.pole.set(-.55, -.8, -.35); if (sw && sw.type === 'smash') R.pole.lerp(t1.set(-1, -.1, -.2), wS); if (sw && sw.side < 0) R.pole.lerp(t1.set(-.5, -.75, .1), wS); if (this.pose === 'hero') R.pole.set(-.5, -.75, .45); R.pole.applyQuaternion(O.chestQ);
    const lt = v(), lq = new Q4(); if (P.lg) { const f = t1.copy(ax).multiplyScalar(.8).add(t2.set(-.35, .25, .1)).normalize(); leftQ(f, t3.set(-1, -.1, .1), lq); lt.copy(pc).addScaledVector(ax, -.13).add(t3.set(.055, -.01, 0)).addScaledVector(f, -.09); } else { lt.set(...P.l).multiplyScalar(k); lt.x += H.x; lt.z += H.z; lt.y += (H.y - h.hipY) * .75; if (P.swing && sp > .2) lt.z -= Math.sin(this.gait) * .18 * clamp(sp); leftQ(v(...P.lf), v(...P.lp), lq); }
    if (sw || this.prepW > .05) { const sd = sw ? sw.side : this.side, w = sw ? wS : this.prepW, tt = sw ? sw.t : -.3, b = smooth(inv(-.15, .25, tt)); const o = v(); if (sd > 0) o.set(lerp(.34, .36, b), lerp(1.16, 1.02, b), lerp(.46, .12, b)); else o.set(lerp(.30, .52, b), lerp(1.0, 1.02, b), lerp(.30, -.10, b)); if (sw && sw.type === 'smash') o.set(lerp(.22, .28, b), lerp(1.78, 1.02, b), lerp(.42, .22, b)); o.multiplyScalar(k); o.y += H.y - h.hipY; o.x += H.x; const q = leftQ(t1.set(.1, .35 + (sw && sw.type === 'smash' ? .5 : 0), .9), t2.set(-.4, -.85, .1), new Q4()); lt.lerp(o, w); lq.slerp(q, w); }
    dampV(C.l, lt, snap ? 1e3 : 16, dt); dampQ(C.lq, lq, snap ? 1e3 : 16, dt); L.p.copy(C.l); L.q.copy(C.lq); L.pole.set(.55, -.8, -.4); if (!P.lg && ['hero', 'cocky'].includes(this.pose)) L.pole.set(1, -.05, -.55); L.pole.applyQuaternion(O.chestQ); O.curlL = P.fist ? 1.25 : C.curl;
    h.root.position.copy(this.pos); h.root.rotation.y = this.yaw; h.solve(O); this.first = false;
  }
}
