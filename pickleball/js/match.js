import { THREE, V3, v, clamp, lerp, smooth, damp, inv, rand, gauss, pick, wrapPi } from './util.js';
import { HW, HL, NVZ, netHeight } from './court.js';
import { fly, at, solve, inCourt, inBox, R, DT } from './physics.js';
import { Animator, LEAD, OUT } from './anim.js';
import { paddle } from './paddles.js';
const DRIVE_PACE = .9, LINE = .012; // drives are hit flat: they hold their pace and travel on a line
export const SWEET = .74, FILL = .82; // where the green zone sits on the meter, and seconds to fill it
/** half-width of the perfect zone, per paddle and shot */
export const sweetW = (p, type) => (.045 + p.sweet * .0085) * (type === 'drive' ? .85 + p.power * .02 : .8 + p.control * .035);
class Player {
  constructor(m, h, side, o) { this.m = m; this.h = h; this.side = side; this.a = new Animator(h); this.o = o; this.pd = paddle(o.paddle); this.pos = this.a.pos; this.vel = this.a.vel; this.speed = 3.35 + o.speed * .17; this.plan = null; this.swing = null; this.arm = null; this.goal = v(0, 0, side * 6); this.react = 0; this.think = 0; this.recT = 0; }
  get right() { return this.side; } get fwd() { return -this.side; } get yaw() { return this.side > 0 ? Math.PI : 0; }
  place(x, z) { this.a.place(x, z, this.yaw); this.goal.set(x, 0, z); this.swing = this.plan = this.arm = null; this.a.setPrep(null); }
}
export class Match {
  /** cb: hooks for hud, fx, sound. me/op: {human, side stats} */
  constructor(me, op, o, cb) {
    this.cb = cb; this.o = o; this.to = o.to; this.t = 0; this.scale = 1; this.slow = 0; this.ball = { p: v(0, 1, 0), path: null, t0: 0, spin: 0, rot: v(), live: false }; this.P = [new Player(this, me.h, 1, me), new Player(this, op.h, -1, op)]; this.me = this.P[0]; this.op = this.P[1]; this.me.human = !o.demo; this.score = [0, 0]; this.server = o.demo ? 0 : 0; this.state = 'idle'; this.wait = 0; this.hits = 0; this.input = { x: 0, y: 0 }; this.aim = { x: 0, y: 0 }; this.stats = { perfect: 0, shots: 0, best: 0, winners: 0, aces: 0, fast: 0, points: 0 }; this.assist = o.assist !== false; this.tip = {}; this.kitchenHot = 0;
    this.r = op.rating; const k = inv(2.4, 6.6, this.r); this.ai = { react: lerp(.46, .17, k), err: lerp(.23, .069, k), aim: lerp(.45, .93, k), wide: lerp(.55, .22, k), stretch: lerp(.55, 1, k), judge: lerp(.7, .08, k) }; this.op.speed = 2.75 + op.speed * .20 + k * .9; if (o.demo) this.me.ai = true; this.op.ai = true; this.nextPoint(true);
  }
  other(p) { return p === this.me ? this.op : this.me; }
  idx(p) { return p === this.me ? 0 : 1; }
  // ---------------------------------------------------------------- points
  nextPoint(first) {
    const s = this.P[this.server], r = this.other(s), even = this.score[this.server] % 2 === 0, x = s.side * (even ? 1 : -1) * 1.45; this.sx = -Math.sign(x); this.hits = 0; this.over = false; this.ball.path = null; this.ball.live = false; this.last = null; this.rally = [];
    if (first) { s.place(x, s.side * (HL + .42)); r.place(-x, r.side * (HL + .55)); } else { s.goal.set(x, 0, s.side * (HL + .42)); r.goal.set(-x, 0, r.side * (HL + .55)); } this.setup = { sx: x }; for (const p of this.P) { p.plan = p.swing = p.arm = null; p.a.setPrep(null); p.a.pose = 'walk'; } this.state = 'walk'; this.wait = first ? .5 : 1.7; this.aim.x = this.aim.y = 0; this.cb.score?.(this, first);
  }
  ready() { const s = this.P[this.server], r = this.other(s); s.a.pose = 'serve'; r.a.pose = 'ready'; this.state = 'serve'; this.wait = s.ai ? rand(1.0, 1.7) : 0; this.cb.serve?.(this, s); }
  // ---------------------------------------------------------------- human input
  press(type) { const p = this.me; if (!p.human || this.over) return; if (this.state === 'serve' && this.P[this.server] !== p) return; if (!['serve', 'rally'].includes(this.state) || p.swing) return; const go = this.state === 'serve'; p.arm = { type, t0: go ? this.t : null, fill: FILL, held: true, power: 0, at: this.t }; this.aim.x *= .3; this.aim.y = 0; this.cb.charge?.(true, type); }
  release(type) { const a = this.me.arm; if (!a || !a.held || (type && a.type !== type)) return; if (a.t0 === null || this.t - a.at < .13) { if (a.t0 === null && this.ball.by === this.me) { this.me.arm = null; this.me.a.setPrep(null); this.cb.charge?.(false); return; } a.power = SWEET - sweetW(this.me.pd, a.type) * 1.2; a.tap = true; } else a.power = this.power(a); a.held = false; if (this.state === 'serve') this.doServe(this.me, a.power); }
  power(a) { return !a.held ? a.power : a.t0 === null ? 0 : clamp((this.t - a.t0) / a.fill, 0, 1); }
  target(out) { const p = this.me, a = p.arm || (p.swing && !p.swing.done ? { type: p.swing.shot } : null); if (!a) return null; const ax = this.aim.x, ay = this.aim.y, far = inv(NVZ, HL, Math.abs(p.pos.z)), t = this.state === 'serve' ? 'serve' : a.type === 'drop' && ay < -.55 ? 'lob' : a.type; let x = ax * (HW - .30) * .96, z = HL - .95 + ay * .7; if (t === 'serve') { x = this.sx * clamp(1.45 + ax * this.sx * 1.15, .3, HW - .28); z = HL - .55; } else if (t === 'dink') z = 1.15 + ay * .55 + far * .35; else if (t === 'drop') z = 1.45 + ay * .5; else if (t === 'lob') z = HL - 1.15 + ay * .4; out.set(x, .02, -z); return t; }
  /** what a coach would shout: the sensible shot for the ball that's coming */
  suggest() { const p = this.me, b = this.ball; if (this.state === 'serve') return this.P[this.server] === p ? 'serve' : null; if (this.state !== 'rally' || this.over || b.by === p || !p.plan) return null; const c = p.plan, d = Math.abs(c.c.z); if (c.over || c.y > 1.12) return 'drive'; if (d < NVZ + 1.5) return 'dink'; return this.hits > 2 || (this.hits === 2 && Math.abs(this.op.pos.z) < NVZ + 1.8) ? (Math.abs(this.op.pos.z) < NVZ + 1.8 ? 'drop' : 'drive') : 'drive'; }
  // ---------------------------------------------------------------- serve
  doServe(p, power) {
    if (p.swing) return; const c = v(p.pos.x + p.right * OUT.serve * p.h.k, .74 * p.h.k, p.pos.z + p.fwd * .40), side = 1; p.swing = { type: 'serve', shot: 'serve', c, t: this.t + LEAD.serve, side, power, serve: true }; p.a.startSwing('serve', c, LEAD.serve, side); this.toss = { p, t0: this.t, from: null };
  }
  // ---------------------------------------------------------------- the strike
  strike(p) {
    const s = p.swing, c = s.c, opp = this.other(p), pd = p.pd, fwd = p.fwd, human = p.human; let shot = s.shot, pow = s.power; const bv = this.ball.v, pace = s.serve || !bv ? 0 : inv(9, 17, Math.hypot(bv[3], bv[5])); if (human && s.live && p.arm) { pow = this.power(p.arm); } s.done = true;
    const w = sweetW(pd, shot === 'smash' ? 'drive' : shot) * (human ? 1 : .5), e = pow - SWEET, off = Math.abs(e) <= w ? 0 : (Math.abs(e) - w) * Math.sign(e), perfect = off === 0, stretch = Math.min(1.3, (s.stretch || 0) + pace * (human ? .18 : .55) * (1.2 - pd.control * .05)); let ax, ay; if (human) { ax = this.aim.x; ay = this.aim.y; } else { ax = s.ax; ay = s.ay || 0; }
    const sig = (human ? .055 + stretch * .28 : this.ai.err * .55 * (1 + stretch * 1.3)) * (1.35 - pd.control * .055) * (perfect ? .45 : 1), xm = HW - .30; let tx = ax * xm * (human ? .96 : 1) + gauss() * sig, spin = 0, V = v(), o, tz, dist = Math.abs(c.z);
    const tap = human && !!p.arm?.tap, bad = tap ? 0 : off * (1 + stretch * .5), pwr = (.86 + pd.power * .028) * (tap ? .84 : 1), flt = tap ? .42 : human && !perfect ? .06 + stretch * .22 : human ? stretch * .10 : stretch * .16 * this.ai.wide * 2;
    if (shot === 'serve') { tx = this.sx * clamp(1.45 + ax * this.sx * 1.15, .3, HW - .28) + gauss() * sig; tz = HL - .95 + ay * .4 + bad * (bad > 0 ? 7.2 : 5.0); spin = .15 + pd.spin * .03; o = { clear: Math.max(-.05, .62 + Math.min(0, bad) * 1.15), }; if (perfect) { tz = HL - .55; o.clear = .42; } }
    else if (shot === 'dink') { const far = inv(NVZ + .8, HL, dist); tz = 1.15 + ay * .55 + Math.max(0, bad) * (4.8 + far * 3) + Math.min(0, bad) * .8 + far * .35; spin = -.25; o = { clear: .11 + far * .16 + (bad > 0 ? bad * 3.4 : bad * 1.0) + Math.abs(gauss()) * sig * .3 + flt }; if (perfect) o.clear = .075 + far * .13 + flt; if (tap) tz += 1.5; }
    else if (shot === 'drop') { const far = inv(NVZ, HL, dist); tz = 1.45 + ay * .5 + Math.max(0, bad) * 7 + Math.min(0, bad) * 1.2; spin = .12 + pd.spin * .025; o = { clear: .26 + far * .16 + (bad > 0 ? bad * 2.6 : bad * 1.4) + Math.abs(gauss()) * sig * .3 + flt }; if (perfect) o.clear = .15 + far * .12 + flt; if (tap) tz += 1.6; }
    else if (shot === 'lob') { tz = HL - 1.15 + ay * .4 + bad * 6; spin = -.1; o = { clear: 2.55 + Math.min(0, bad) * 2.2 }; }
    else if (shot === 'smash') { tz = clamp(3.6 + ay * 1.6 + Math.max(0, bad) * 7.5 + gauss() * sig, 2.2, 9.5); spin = .1; o = { speed: (15.5 + p.o.power * .55) * pwr * (1 + Math.min(0, bad) * .5), minClear: .05 + Math.min(0, bad) * .2 }; }
    else { tz = HL - .75 + ay * .7 + (bad > 0 ? bad * 8.5 : bad * 2.2) + gauss() * sig * .8; const low = inv(.85, .30, c.y); spin = .10 + pd.spin * .016 + low * .26; // the lower the ball, the more it's brushed: same flat line, still quick
      o = { speed: ((s.volley ? 15.5 + p.o.power * .30 : 22 + p.o.power * .30) + (perfect ? 2.4 : 0) + inv(.95, 1.45, c.y) * (s.volley ? 4 : 2)) * pwr * (1 + bad * .55) * (1 - low * .08) * (s.volley ? .92 : 1), drag: LINE, minClear: .05 + low * .02 - Math.max(0, -bad) * .12 + flt * .5 }; }
    solve(c, tx, fwd * tz, o, spin, V); this.launch(p, c, V, spin, { drag: o.drag, shot, perfect, off, power: pow, tx, tz: fwd * tz, volley: s.volley, tap });
    if (human) { this.stats.shots++; if (perfect) this.stats.perfect++; p.arm = null; this.cb.charge?.(false); } p.recT = this.t; p.lastShot = shot; p.arm = null; p.a.setPrep(null);
    if (s.volley && Math.abs(p.pos.z) < NVZ + .02) this.fault(p, 'kitchen');
  }
  launch(p, c, V, spin, info) {
    const b = this.ball; const pace = info.shot === 'drive' ? DRIVE_PACE : 1; b.path = fly(c, V, spin, info.drag, pace); b.t0 = this.t; b.spin = spin; b.ei = 0; b.live = true; b.by = p; b.bounced = 0; b.hot = info.shot === 'smash' || (info.shot === 'drive' && info.perfect); this.hits++; const mph = V.length() * 2.237 * pace; info.mph = mph; info.hits = this.hits; this.last = info; if (p === this.me) this.stats.fast = Math.max(this.stats.fast, mph); this.state = 'rally'; if (info.shot === 'serve') this.toss = null;
    const fb = b.path.ev.find(e => e.k === 'bounce'), rcv = this.other(p); b.land = fb; b.net = b.path.ev.find(e => e.k === 'net'); b.out = b.net ? true : fb ? !(this.hits === 1 ? inBox(fb.x, fb.z, rcv.side, this.sx) : inCourt(fb.x, fb.z, rcv.side)) : true; for (const q of this.P) q.plan = null; rcv.react = this.t + (rcv.ai ? this.ai.react * rand(.7, 1.25) : .13); rcv.leave = rcv.ai && b.out && !b.net && fb && this.miss(fb) > this.ai.judge * rand(.5, 1.6); rcv.think = 0; rcv.a.hop = 1; if (rcv.ai) rcv.dec = null; info.y = c.y; info.d = Math.abs(c.z); info.st = +(p.swing?.stretch || 0).toFixed(2); this.cb.hit?.(this, p, c, info); if (info.shot === 'smash' || (info.perfect && info.shot === 'drive')) this.slow = .12;
  }
  miss(f) { return Math.max(Math.abs(f.x) - HW, Math.abs(f.z) - HL, 0); }
  // ---------------------------------------------------------------- finding a contact
  mustBounce() { return this.hits <= 2; }
  findContact(p, now, minLead) {
    const b = this.ball, path = b.path; if (!path || b.by === p) return null; const k = p.h.k, t0 = this.t - b.t0; let best = null; const bt = path.ev.filter(e => e.k === 'bounce').map(e => e.t), b1 = bt[0] ?? 99, b2 = bt[1] ?? path.T; const inK = Math.abs(p.pos.z) < NVZ + .1;
    for (let i = Math.ceil((t0 + minLead) / DT); i < path.P.length; i += 2) {
      const t = i * DT, s = path.P[i]; if (t > b2 - .02) break; if (s[2] * p.side < .12) continue; const vol = t < b1; if (vol && this.mustBounce()) continue; const y = s[1] / k; if (y < .13 || y > 2.42) continue; const tau = t - t0;
      const over = y > 1.72; for (const side of over ? [1] : [1, -1]) {
        const out = (over ? .26 : y < .45 ? .52 : side > 0 ? .62 : .52) * k, bx = s[0] - p.right * side * out, bz = s[2] - p.fwd * (over ? .28 : .40); const d = Math.hypot(bx - p.pos.x, bz - p.pos.z), can = tau * p.speed * .92 + .30; if (d > can + .55 * (p.ai ? this.ai.stretch : 1)) continue; if (vol && Math.abs(bz) < NVZ + .06) continue;
        let q = -d * .55 - Math.max(0, d - can) * 3.2; const ideal = over ? 2.05 : .92; q -= Math.abs(y - ideal) * (over ? .25 : 1.7); if (y < .4) q -= .35; if (side < 0) q -= .16; if (vol) q += (Math.abs(p.pos.z) < NVZ + 1.4 ? .42 : -.12) - (inK ? 1.2 : 0); if (over) q += .42; q -= tau * .10; if (Math.abs(s[2]) > HL + 2.6) q -= 1; if (!best || q > best.q) best = { q, t: b.t0 + t, c: v(s[0], s[1], s[2]), side, vol, bx, bz, over, stretch: clamp((d - can * .72) / .8, 0, 1), y };
      } } return best;
  }
  shotFor(want, ct) { if (want === 'drive' && ct.over) return ['smash', 'smash']; if (want === 'drive') return ['drive', ct.vol && Math.abs(ct.c.z) < 3.7 ? 'volley' : 'drive']; if (want === 'lob') return ['lob', 'lob']; if (want === 'drop') return ['drop', ct.vol ? 'dink' : 'drop']; return ['dink', 'dink']; }
  commit(p, want, ct, power, extra = {}) { const [shot, anim] = this.shotFor(want, ct); p.swing = { shot, type: anim, c: ct.c, t: ct.t, side: ct.side, power, volley: ct.vol, stretch: ct.stretch, bx: ct.bx, bz: ct.bz, ...extra }; p.a.startSwing(anim, ct.c, ct.t - this.t, ct.side); p.a.setPrep(null); }
  // ---------------------------------------------------------------- AI brain
  decide(p, ct) {
    const o = p.o, m = o.mix, opp = this.other(p), y = ct.c.y, d = Math.abs(ct.c.z), oppD = Math.abs(opp.pos.z), atNet = d < NVZ + 1.3, oppNet = oppD < NVZ + 1.4; let w = 'dink';
    if (this.hits === 1) w = Math.random() < .84 ? 'drive' : 'drop'; else if (ct.over) w = 'drive'; else if (atNet) { if (y > netHeight(0) + .10) w = Math.random() < .62 + m.drive * .36 ? 'drive' : 'dink'; else { const r = Math.random(); w = r < m.lob * .32 && oppNet ? 'lob' : r < m.lob * .32 + m.drive * .20 + Math.max(0, this.hits - 8) * .012 && y > .42 ? 'drive' : 'dink'; } if (!oppNet && y > .55 && Math.random() < .6) w = 'drive'; } else { const r = Math.random(); w = oppNet ? (r < m.lob * .5 ? 'lob' : r < m.lob * .5 + m.drop * .75 ? 'drop' : 'drive') : (r < .16 * m.drop ? 'drop' : 'drive'); }
    const away = -Math.sign(opp.pos.x || rand(-1, 1)), str = this.ai.aim * rand(.35, 1); let ax = Math.random() < .70 ? away * str : -away * str * .7; if (w === 'dink') ax = clamp(ax * 1.05, -.95, .95); if (w === 'lob') ax *= .5; const s = this.ball.path.P[Math.min(this.ball.path.P.length - 1, Math.round((ct.t - this.ball.t0) / DT))], pace = inv(9, 17, Math.hypot(s[3], s[5])), touch = 1.25 - o.touch * .045; const L = this.last, q = L.tap ? .5 : L.perfect ? 1.45 : .85, tired = Math.min(1.6, Math.max(0, this.hits - 4) * .05); const err = gauss() * this.ai.err * q * (w === 'drive' ? .8 : touch) * (1 + ct.stretch * 1.1 + pace * 1.3 + tired) + this.ai.err * .12; return { want: w, ax, ay: rand(-.3, .3), power: clamp(SWEET + err, .12, 1) };
  }
  // ---------------------------------------------------------------- per frame
  update(real) {
    let dt = real; if (this.slow > 0) { this.slow -= real; dt *= .22; } dt *= this.scale; this.t += dt; const b = this.ball; this.wait -= dt;
    if (this.state === 'walk') { const far = this.P.some(p => Math.hypot(p.goal.x - p.pos.x, p.goal.z - p.pos.z) > .25); if (this.wait < 0 && (!far || this.wait < -2.2)) this.ready(); }
    if (this.state === 'serve' && this.P[this.server].ai && this.wait < 0) { const s = this.P[this.server]; if (!s.swing) { s.srv = clamp(SWEET + gauss() * this.ai.err * .62, .3, 1); this.doServe(s, s.srv); s.swing.ax = rand(-.8, .8); this.wait = 9; } }
    for (const p of this.P) this.drive(p, dt);
    if (b.path && b.live) { const lt = this.t - b.t0; at(b.path, lt, b.p); const V = at(b.path, lt, b.p); b.rot.x += (V[5] * 9 + b.spin * 30 * Math.sign(V[5])) * dt; b.rot.z -= V[3] * 9 * dt; b.v = V; while (b.live && b.ei < b.path.ev.length && b.path.ev[b.ei].t <= lt) this.event(b.path.ev[b.ei++]); }
    else if (['serve', 'walk'].includes(this.state) || this.toss) { const s = this.P[this.server], hand = s.h.bones[s.h.ix.LeftHand]; if (this.state !== 'walk' || this.wait < .4) { const hp = hand.getWorldPosition(v()); hp.y += .055; hp.z += s.fwd * .07; if (s.swing && s.swing.serve && this.t > s.swing.t - .30) { const k = clamp((this.t - s.swing.t + .30) / .30); this.tf ||= hp.clone(); b.p.lerpVectors(this.tf, s.swing.c, k); b.p.y = lerp(this.tf.y, s.swing.c.y, k * k); } else { b.p.copy(hp); this.tf = null; } } }
    if (this.state === 'dead') { if (this.wait < 0) { if (this.done) { this.state = 'over'; this.cb.over?.(this); } else this.nextPoint(false); } }
    return dt;
  }
  drive(p, dt) {
    const b = this.ball, rally = this.state === 'rally' && !this.over, incoming = rally && b.by !== p && b.live; let gx = p.goal.x, gz = p.goal.z, spd = p.speed, manual = false; const I = this.input;
    if (p.human && this.state === 'serve' && this.P[this.server] === p) { if (p.arm) { this.aim.x = clamp(this.aim.x + I.x * dt * 2.4, -1, 1); this.aim.y = clamp(this.aim.y + I.y * dt * 2.4, -1, 1); if (p.arm.held && this.t - p.arm.t0 > FILL + .55) this.release(); } else if (Math.abs(I.x) > .1) { const sg = Math.sign(this.setup.sx); gx = p.goal.x = clamp(p.goal.x + I.x * dt * 2.5, sg > 0 ? .25 : -HW + .2, sg > 0 ? HW - .2 : -.25); } }
    if (p.swing) { const s = p.swing, left = s.t - this.t; if (!s.done && left <= 0) { if (this.over) s.done = true; else this.strike(p); } if (this.t > s.t + .16) p.swing = null; else if (!s.serve && s.bx !== undefined) { gx = s.bx; gz = s.bz; if (!s.done) spd = Math.max(spd * 1.1, Math.hypot(gx - p.pos.x, gz - p.pos.z) / Math.max(.05, left)); } }
    else if (incoming && this.t > p.react) {
      p.think -= dt; if (p.think <= 0 || !p.plan) { p.think = .05; const lead = p.ai ? .10 : .13; p.plan = this.findContact(p, this.t, lead); }
      let ct = p.plan; if (p.leave) ct = null;
      if (ct) { const tau = ct.t - this.t;
        if (p.ai) { p.dec ||= this.decide(p, ct); const [, an] = this.shotFor(p.dec.want, ct); if (tau < .75) p.a.setPrep(an, ct.side); if (tau <= LEAD[an]) this.commit(p, p.dec.want, ct, p.dec.power, { ax: p.dec.ax, ay: p.dec.ay }); gx = ct.bx; gz = ct.bz; }
        else { const arm = p.arm; if (arm) { if (arm.t0 === null) { arm.t0 = this.t; arm.fill = clamp(tau * .98, .40, FILL); } let want = arm.type; if (want === 'drop' && this.aim.y < -.55) want = 'lob'; const [, an] = this.shotFor(want, ct); p.a.setPrep(an, ct.side); if (tau <= LEAD[an]) this.commit(p, want, ct, this.power(arm), { live: true }); } if (this.assist || arm) { gx = ct.bx; gz = ct.bz; } }
      } else if (p.human) p.a.setPrep(null); else { gx = p.goal.x; gz = p.goal.z; if (!p.leave && b.land) { gx = lerp(p.pos.x, b.land.x, .8); } }
      p.goal.set(gx, 0, gz);
    } else if (rally && b.by === p) { // recover
      const soft = ['dink', 'drop', 'lob'].includes(p.lastShot), up = this.hits > 1 && (soft || Math.abs(p.pos.z) < 4.2 || this.hits === 2 || (p.ai && Math.random() < p.o.mix.rush * .02)); if (up) p.up = this.hits; gz = p.side * (p.up === this.hits ? NVZ + .42 : HL + .25); gx = clamp((b.land ? b.land.x : 0) * .32, -1.1, 1.1); p.goal.set(gx, 0, gz); spd *= .92;
    }
    if (p.human && rally && !p.swing) { // stick moves you; once you're charging it moves the target instead
      if (p.arm) { this.aim.x = clamp(this.aim.x + I.x * dt * 3.0, -1, 1); this.aim.y = clamp(this.aim.y + I.y * dt * 3.0, -1, 1); }
      else if (Math.hypot(I.x, I.y) > .15) { manual = true; gx = p.pos.x + I.x * 1.2; gz = p.pos.z - I.y * 1.2; p.goal.set(clamp(gx, -5, 5), 0, clamp(gz, .4, 9.6)); }
      const vol = incoming && !b.bounced && b.land && Math.abs(b.land.z) > NVZ + .3 && this.hits > 2; if (gz < NVZ + .14 && (vol || (!incoming && !manual) || (!incoming && manual && gz < NVZ))) gz = NVZ + .14; this.kitchenHot = damp(this.kitchenHot, vol && Math.abs(p.pos.z) < NVZ ? 1 : 0, 10, dt); if (!this.assist && !manual && !p.arm) { gx = p.pos.x; gz = p.pos.z; }
    } else if (p.human && p.swing) { this.aim.x = clamp(this.aim.x + I.x * dt * 3, -1, 1); this.aim.y = clamp(this.aim.y + I.y * dt * 3, -1, 1); }
    if (this.state === 'walk' || this.state === 'dead') spd = 2.4; if (gz * p.side < .45) gz = p.side * .45;
    const dx = gx - p.pos.x, dz = gz - p.pos.z, d = Math.hypot(dx, dz), want = d < .03 ? 0 : Math.min(spd, d * (p.swing ? 14 : 7)), acc = p.swing ? 40 : 11; const tx = d ? dx / d * want : 0, tz = d ? dz / d * want : 0; const k = 1 - Math.exp(-acc * dt); p.vel.x += (tx - p.vel.x) * k; p.vel.z += (tz - p.vel.z) * k; p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
    if (this.state === 'rally' && !this.over) p.a.pose = 'ready'; const wy = p.yaw + (this.state === 'walk' && Math.hypot(p.vel.x, p.vel.z) > .7 ? wrapPi(Math.atan2(p.vel.x, p.vel.z) - p.yaw) : 0); p.a.yaw += wrapPi(wy - p.a.yaw) * (1 - Math.exp(-6 * dt)); p.a.look = b.live || this.state === 'serve' ? b.p : (this.over ? null : v(0, 1.4, 0)); p.a.update(dt); for (const s of p.a.steps) this.cb.step?.(p, s, Math.hypot(p.vel.x, p.vel.z));
  }
  event(e) {
    const b = this.ball, by = b.by, rc = this.other(by); this.cb.event?.(this, e); if (this.over) return;
    if (e.k === 'net') return this.end(rc, by, this.hits === 1 ? 'Serve into the net' : 'Into the net', 'err');
    if (e.k === 'bounce') { b.bounced = e.n; if (e.n === 1) { const good = this.hits === 1 ? inBox(e.x, e.z, rc.side, this.sx) : inCourt(e.x, e.z, rc.side); if (!good) { const short = this.hits === 1 && Math.abs(e.z) <= NVZ + .06; return this.end(rc, by, this.hits === 1 ? (short ? 'Short serve' : 'Serve out') : e.z * rc.side < 0 ? 'Into the net' : Math.abs(e.x) > HW ? 'Wide' : 'Long', 'err'); } } else { if (by === this.me) { this.stats.winners++; if (this.hits === 1) this.stats.aces++; } return this.end(by, rc, this.hits === 1 ? 'Ace' : this.last.shot === 'smash' ? 'Put away' : 'Winner', 'win'); } }
  }
  fault(p, why) { this.end(this.other(p), p, why === 'kitchen' ? 'Kitchen violation' : 'Fault', 'err'); }
  end(w, l, why, kind) {
    if (this.over) return; this.over = true; const wi = this.idx(w), sv = this.server; let scored = false; if (wi === sv) { this.score[wi]++; scored = true; } else this.server = wi; if (w === this.me) this.stats.points++; this.stats.best = Math.max(this.stats.best, this.hits); this.done = scored && this.score[wi] >= this.to && this.score[wi] - this.score[1 - wi] >= 2; this.state = 'dead'; this.wait = this.done ? 3.4 : 2.5; const big = this.done || this.hits > 9 || this.last?.shot === 'smash' || why === 'Ace';
    for (const p of this.P) { p.arm = null; p.a.setPrep(null); p.plan = null; p.goal.copy(p.pos); } w.a.pose = this.done ? 'arms' : big ? 'pump' : pick(['pump', 'walk', 'walk']); l.a.pose = this.done || big ? 'sad' : 'walk'; this.cb.charge?.(false); this.cb.point?.(this, w, { why, kind, scored, sideout: !scored, big, done: this.done, hits: this.hits });
  }
}
