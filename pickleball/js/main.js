import { THREE, v, clamp, lerp, damp, inv, pick } from './util.js';
import { View } from './render.js';
import { buildVenue, loadBrand, VENUES, HW, HL, NVZ } from './court.js';
import { Human, loadChar, texReady } from './human.js';
import { Animator } from './anim.js';
import { Match, SWEET, sweetW } from './match.js';
import { Fx } from './fx.js';
import { LADDER, kit, target } from './data.js';
import { paddle } from './paddles.js';
import { S, loadLocal, loadCloud, save, nextOpp, finish } from './save.js';
import { initAudio, sfx, murmur, mute, audio, room } from './audio.js';
import * as UI from './ui.js';
const $ = i => document.getElementById(i), sleep = t => new Promise(r => setTimeout(r, t)), frame = () => new Promise(r => requestAnimationFrame(r)), q = new URLSearchParams(location.search);
const view = new View($('app')), scene = view.scene, cam = view.cam; let venue = null, me = null, op = null, opId = -1, fx, match = null, hud = null, mode = 'boot', stage = null, paused = false, T = 0, idx = 0, busy = false, snap = null;
if (q.has('q')) { view.lock = 1; view.setQuality(+q.get('q')); }
const boot = (f, t) => { $('bootbar').style.width = f * 100 + '%'; if (t) $('boottxt').textContent = t; };
// ------------------------------------------------------------------ world
const fill = new THREE.DirectionalLight('#fff4e6', 0); scene.add(fill, fill.target); fill.position.set(1.6, 2.6, 9); fill.target.position.set(0, 1.2, 4.4);
const myLook = () => ({ ...kit(S.kit), hair: S.hair, id: undefined });
function setVenue(id) { if (venue?.id === id) return; venue?.dispose(); venue = buildVenue(id, scene, view.r, view.q > 0); view.grade.uniforms.ex.value = VENUES[id].exp; }
let dressN = 0; async function dress(k = S.kit, p = S.paddle) { const n = ++dressN, h = await Human.load(S.avatar, { ...kit(k), hair: S.hair }, p); if (n !== dressN) { h.dispose(); return; } const old = me; me = h; scene.add(h.root); old?.dispose(); if (stage?.who === 'me') setStage('me', stage.pose, true); }
let opN = 0; async function setOpp(i) { if (opId === i && op) return; const n = ++opN, o = LADDER[i], h = await Human.load(o.id, o.look, o.paddle); if (n !== opN) { h.dispose(); return; } op?.dispose(); op = h; opId = i; scene.add(h.root); if (stage?.who === 'op') setStage('op', stage.pose, true); }
function setStage(who, pose, keep) { const h = who === 'me' ? me : op; const a = new Animator(h); a.place(0, 4.4, keep ? stage.a.yaw : .15); a.pose = pose; a.look = v(1.5, 1.7, 12); stage = { who, pose, a, h, t: 0 }; for (let i = 0; i < 40; i++) a.update(1 / 30); vis(); }
function vis() { if (me) me.root.visible = mode === 'match' || stage?.who === 'me'; if (op) op.root.visible = mode === 'match' || stage?.who === 'op'; fx.g.visible = mode === 'match'; fill.intensity = mode === 'match' ? 0 : 1.5; }
const poseOf = o => ({ gary: 'tap', trevor: 'cocky', tyler: 'arms', marco: 'cocky', dex: 'arms', walt: 'hero', simone: 'hero' })[o.id] || pick(['hero', 'tap', 'cocky']);
// bust shots for the versus splash, rendered from the same models
const ps = new THREE.Scene(); { const k = new THREE.DirectionalLight('#fff3e0', 3.2), r = new THREE.DirectionalLight('#dce8ff', 2.4); k.position.set(-2, 3, 4); r.position.set(3, 2.4, -3); ps.add(k, r, new THREE.HemisphereLight('#fff', '#8a97b8', 1.9)); }
function portrait(h, flip) {
  const W = 620, H = 760, a = new Animator(h), par = h.root.parent, was = h.root.visible; a.place(0, 0, flip ? -.42 : .42); a.pose = 'cocky'; a.look = v(0, h.data.height * .93, 5); for (let i = 0; i < 40; i++) a.update(1 / 30); h.root.visible = true; ps.add(h.root); const c = new THREE.PerspectiveCamera(24, W / H, .1, 20), y = h.data.height * (h.k || 1); c.position.set(0, y * .86, 3.05); c.lookAt(0, y * .73, 0); c.updateMatrixWorld();
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType }), px = new Uint16Array(W * H * 4), r = view.r, cc = r.getClearColor(new THREE.Color()).clone(), ca = r.getClearAlpha(); ps.environment = scene.environment; ps.environmentIntensity = .7; r.setClearColor(0, 0); r.setRenderTarget(rt); r.clear(); r.render(ps, c); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); r.setClearColor(cc, ca); rt.dispose(); par?.add(h.root); h.root.visible = was;
  const e = document.createElement('canvas'); e.width = W; e.height = H; const x = e.getContext('2d'), im = x.createImageData(W, H), F = THREE.DataUtils.fromHalfFloat, lut = new Uint8Array(65536); for (let i = 0; i < 31744; i++) { const f = F(i) * .95, m = f * (2.2 * f + .03) / (f * (2.0 * f + .59) + .14); lut[i] = 255 * Math.min(1, m) ** (1 / 2.2); } for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = ((H - 1 - j) * W + i) * 4, d = (j * W + i) * 4, al = F(px[s + 3]); im.data[d] = lut[px[s]]; im.data[d + 1] = lut[px[s + 1]]; im.data[d + 2] = lut[px[s + 2]]; im.data[d + 3] = 255 * Math.min(1, al); } x.putImageData(im, 0, 0); return e;
}
const lum = c => { const k = new THREE.Color(c); return k.r * .3 + k.g * .6 + k.b * .1; };
const side = (h, look, flip) => ({ pic: portrait(h, flip), col: look.kit[0], ink: lum(look.kit[0]) > .32 ? '#0d1a3a' : '#fff' });
const wipe = async f => { const w = $('wipe'); w.className = 'in'; await sleep(290); await f(); await frame(); await frame(); w.className = 'out'; setTimeout(() => w.className = '', 360); };
// ------------------------------------------------------------------ actions the ui can call
const A = {
  view, get touch() { return document.body.classList.contains('touch'); }, get next() { return nextOpp(); },
  async home() { if (busy) return; busy = true; const go = async () => { mode = 'menu'; match = hud = null; setVenue(LADDER[nextOpp()].venue); await dress(); setStage('me', 'hero'); murmur(.05); UI.home(A); }; try { mode === 'match' || mode === 'res' ? await wipe(go) : await go(); } finally { busy = false; } },
  async ladder(i = nextOpp()) { if (typeof i !== 'number') i = nextOpp(); UI.ladder(A, i); if (stage?.who === 'me') { stage.who = 'op'; if (op) setStage('op', 'hero'); else vis(); } await setOpp(i); setStage('op', poseOf(LADDER[i])); },
  async locker(tab, sel) { if (mode !== 'menu') { mode = 'menu'; match = hud = null; } UI.locker(A, tab, sel); if (stage?.who !== 'me') setStage('me', 'hero'); await dress(tab === 'kit' && sel ? sel : S.kit, tab === 'paddle' && sel ? sel : S.paddle); },
  how() { UI.how(A); }, settings() { UI.settings(A); }, dress() { return dress(); }, opts() { if (match) match.assist = S.assist; },
  async play(i, resume) {
    if (busy) return; busy = true; initAudio(); mute(!S.sound); idx = i; const o = LADDER[i]; sfx.vs();
    try { await wipe(async () => { await Promise.all([dress(), setOpp(i)]); await texReady(); mode = 'vs'; stage = null; UI.vs(side(me, kit(S.kit), false), side(op, o.look, true), i); }); const t0 = performance.now(); await sleep(q.has('hold') ? 6000 : 380); setVenue(o.venue); mode = 'match'; start(i, resume); paused = true; view.render(T); await sleep(Math.max(0, 2300 - (performance.now() - t0))); await wipe(async () => { hud = new UI.Hud(A, i); wire(); hud.score(match); paused = false; }); } finally { busy = false; }
  },
  pause() { if (mode !== 'match' || paused || busy || match.state === 'over') return; paused = true; this.pz = UI.pause(A); murmur(0); }, resume() { paused = false; this.pz = null; murmur(crowdV); last = performance.now(); }, quit() { paused = false; end(true); },
};
// ------------------------------------------------------------------ match
let crowdV = .1, energy = 0, shake = 0, cine = null, taught = {};
function start(i, resume) {
  const o = LADDER[i], big = VENUES[o.venue].night ? 1 : 0; crowdV = o.venue === 'park' ? .06 : big ? .2 : .11; murmur(crowdV); room(o.venue === 'arena' || o.venue === 'final' ? 1 : o.venue === 'roof' ? .35 : o.venue === 'club' ? .2 : .05); cine = null; energy = 0; taught = {}; fx.clearTrail();
  const pan = p => clamp(p.x / 5, -.8, .8);
  match = new Match({ h: me, mix: { drive: .5, dink: .6, drop: .6, lob: .1, rush: .8 }, power: 5, touch: 5, speed: 6, spin: 5, paddle: S.paddle }, { h: op, ...o }, { to: target(i), assist: S.assist, demo: q.has('demo') }, {
    score: m => { hud?.score(m); cine = null; }, serve: (m, p) => { if (p === m.me) sfx.ui(); },
    charge: (on, type) => { if (on && hud) hud.zone(match.me.pd, match.state === 'serve' ? 'serve' : type); },
    hit(m, p, c, f) {
      const far = p === m.op, k = clamp(f.mph / 55); sfx.hit(k, pan(c), far, f.shot, p.pd.id); fx.clearTrail(); fx.puff(c, '#fff', .08, .32 + k * .4, .16, .8); if (f.perfect && !far) { sfx.perfect(); fx.puff(c, '#e6ff3f', .12, 1.0, .3, .9); hud?.tick(`Perfect ${f.shot}` + (f.shot === 'drive' || f.shot === 'smash' || f.shot === 'serve' ? `, ${Math.round(f.mph)} mph` : '')); }
      else if (!far && hud) { if (f.off > .06) hud.tick('Too much'); else if (f.off < -.12) hud.tick('Too soft'); else if (f.shot === 'smash') hud.tick(`Smash, ${Math.round(f.mph)} mph`); } if (f.shot === 'smash' || (f.shot === 'drive' && f.perfect)) shake = .5 * k; if (f.hits === 8 || f.hits === 14 || f.hits === 20) { energy = Math.min(1, energy + .4); sfx.claps(10, .8, .07); }
    },
    event(m, e) { const b = m.ball; if (e.k === 'bounce') { if (e.n < 3) { sfx.bounce(e.v, pan(b.p), b.p.z < 0); const g = v(e.x, .03, e.z); fx.puff(g, '#fff', .08, .4, .28, .35); fx.wave(g, '#fff', .26, .3); } } else { venue.net.userData.hit?.(e.x, e.k === 'cord' ? .5 : 1, Math.sign(b.v?.[5] || 1)); sfx.net(); if (e.k === 'cord') hud?.tick('Off the tape'); } },
    step(p, s, sp) { if (sp > .8) { sfx.step(p === match.me ? 1 : .5); if (sp > 3.2 && Math.random() < .22) sfx.squeak(); } },
    point(m, w, f) {
      hud?.score(m); hud?.light(null, null); const mine = w === m.me; energy = f.big ? 1 : .55; sfx.claps(f.big ? 60 : 22, f.big ? 2.6 : 1.4, f.big ? .2 : .13); murmur(crowdV * 2.2); setTimeout(() => match && murmur(crowdV), 1800); if (f.done) { (mine ? sfx.win : sfx.lose)(); hud?.say(mine ? 'You win' : `${o.name} wins`, `${m.score[0]}\u2013${m.score[1]}`, mine, 3); cine = { w, t: 0 }; return; }
      mine ? sfx.point() : sfx.lose(); const whose = f.kind === 'win' ? (mine ? f.why : `${o.name}: ${f.why.toLowerCase()}`) : f.why; hud?.say(whose, f.scored ? `${mine ? 'You score' : o.name + ' scores'}, ${m.score[m.server]}\u2013${m.score[1 - m.server]}` : `Side out, ${mine ? 'your' : `${o.name}\u2019s`} serve`, mine, 2); if (f.big && f.hits > 6) cine = { w, t: 0 };
    },
    over: () => end(),
  }); if (resume) { match.score = [...resume.s]; match.server = resume.v; match.nextPoint(true); } cam.clearViewOffset(); stage = null; vis(); camPos.set(0, 4, 14); camAt.set(0, .8, 0);
}
function end(forfeit) { if (mode !== 'match') return; const m = match, win = !forfeit && m.score[0] > m.score[1], sc = [...m.score]; if (q.has('demo')) return start(idx); const r = finish(idx, win, sc, m.stats); mode = 'res'; hud = null; match = null; fx.ball.visible = false; murmur(crowdV * .6); if (r.news.length) sfx.unlock(); setStage('me', win ? 'arms' : 'sad'); if (win) { energy = 1; sfx.claps(70, 3, .2); } UI.results(A, r, sc, m.stats, idx); loadChar(LADDER[nextOpp()].id).catch(() => { }); }
// ------------------------------------------------------------------ camera
const camPos = v(0, 4, 14), camAt = v(), _p = v(), _q = v(), aimV = v();
function camera(dt) {
  const as = innerWidth / innerHeight, tall = as < .9; if (mode === 'match') {
    cam.clearViewOffset(); const p = match.me.pos, b = match.ball.p; if (cine) { cine.t += dt; const w = cine.w, a = -.5 + cine.t * .22, d = tall ? 4.2 : 3.4, f = w.fwd; _p.set(w.pos.x + Math.sin(a) * d, 1.55, w.pos.z + f * Math.cos(a) * d); if (Math.abs(_p.z) < .5) _p.z = .5 * Math.sign(_p.z || 1); if (cine.t < dt * 1.5) { camPos.copy(_p); camAt.copy(w.pos).setY(1.15); } dampTo(camPos, _p, 6, dt); dampTo(camAt, _q.copy(w.pos).setY(1.15), 6, dt); cam.fov = damp(cam.fov, 38, 8, dt); }
    else { const up = inv(HL, NVZ, p.z); _p.set(p.x * (tall ? .62 : .5), tall ? lerp(6.3, 5.6, up) : lerp(4.5, 4.1, up), tall ? lerp(15.0, 12.2, up) : lerp(13.6, 10.6, up)); _q.set(p.x * .42 + b.x * .10, tall ? .1 : .35, tall ? .9 : lerp(1.0, .1, up)); if (cam._cut) { camPos.copy(_p); camAt.copy(_q); cam._cut = 0; } if (camPos.z < .6 || camPos.distanceTo(_p) > 9) { camPos.copy(_p); camAt.copy(_q); } dampTo(camPos, _p, 3.2, dt); dampTo(camAt, _q, 4, dt); cam.fov = damp(cam.fov, tall ? 47 : as < 1.45 ? 44 : 36, 6, dt); }
    cam.position.copy(camPos); if (shake > .01) { shake *= Math.exp(-9 * dt); cam.position.x += (Math.random() - .5) * shake * .09; cam.position.y += (Math.random() - .5) * shake * .09; } cam.lookAt(camAt);
  } else if (stage) { stage.t += dt; const res = mode === 'res', h = stage.h.data.height, s = Math.sin(T * .22) * .10, d = (tall ? 4.3 : 4.1) + (res ? 1.5 : 0); cam.position.set(Math.sin(.16 + s) * d, 1.18, 4.4 + Math.cos(.16 + s) * d); cam.lookAt(0, h * .54, 4.4); cam.fov = tall ? 33 : 31; const W = innerWidth, H = innerHeight; cam.setViewOffset(W, H, tall ? 0 : res ? 0 : -W * .19, tall ? H * (res ? .37 : stage.who === 'op' ? .335 : .25) : res ? H * .23 : 0, W, H); if (tall) cam.fov = stage.who === 'op' ? 60 : 52; }
  cam.updateProjectionMatrix();
}
const dampTo = (a, b, k, dt) => a.lerp(b, 1 - Math.exp(-k * dt));
// ------------------------------------------------------------------ input
const keys = new Set(), K = { KeyJ: 'dink', KeyK: 'drop', KeyL: 'drive', Space: 'drive', Digit1: 'dink', Digit2: 'drop', Digit3: 'drive' }; let drag = null, stick = null, padS = {};
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'match') { if (A.pz) { A.pz.remove(); A.resume(); } else A.pause(); } return; } if (mode !== 'match' || paused) return; if (K[e.code] || /^Arrow/.test(e.code)) e.preventDefault(); keys.add(e.code); if (K[e.code] && !e.repeat) match.press(K[e.code]); });
addEventListener('keyup', e => { keys.delete(e.code); if (mode === 'match' && K[e.code] && match) match.release(K[e.code]); }); addEventListener('blur', () => { keys.clear(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) A.pause(); });
addEventListener('pointerdown', e => { initAudio(); mute(!S.sound); if (e.pointerType === 'touch') document.body.classList.add('touch'); }, true); addEventListener('contextmenu', e => e.preventDefault());
function wire() {
  for (const t in hud.b) { const b = hud.b[t]; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t, dx: 0, dy: 0 }; match?.press(t); }); b.addEventListener('pointermove', e => { if (drag?.id === e.pointerId) { drag.dx = clamp((e.clientX - drag.x) / 70, -1, 1); drag.dy = clamp((drag.y - e.clientY) / 70, -1, 1); } }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, e => { if (drag?.id === e.pointerId) { match?.release(t); drag = null; } }); }
}
view.r.domElement.addEventListener('pointerdown', e => { if (mode !== 'match' || e.pointerType !== 'touch' || stick || e.clientX > innerWidth * .55) return; stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; view.r.domElement.setPointerCapture(e.pointerId); if (hud) hud.stick.style.cssText = `left:${e.clientX - 64}px;top:${e.clientY - 64}px;bottom:auto`; });
view.r.domElement.addEventListener('pointermove', e => { if (stick?.id === e.pointerId) { let x = (e.clientX - stick.x) / 52, y = (stick.y - e.clientY) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.dx = x; stick.dy = y; if (hud) hud.kn.style.transform = `translate(${x * 40}px,${-y * 40}px)`; } });
for (const n of ['pointerup', 'pointercancel']) view.r.domElement.addEventListener(n, e => { if (stick?.id === e.pointerId) { stick = null; if (hud) { hud.stick.style.cssText = ''; hud.kn.style.transform = ''; } } });
function input() {
  const h = (a, b) => keys.has(a) || keys.has(b) ? 1 : 0; let x = h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft'), y = h('KeyW', 'ArrowUp') - h('KeyS', 'ArrowDown'); if (x && y) { x *= .8; y *= .8; } if (stick) { x = stick.dx; y = stick.dy; }
  const g = navigator.getGamepads?.()?.[0]; if (g) { if (Math.hypot(g.axes[0], g.axes[1]) > .2) { x = g.axes[0]; y = -g.axes[1]; } [['drive', 0], ['dink', 2], ['drop', 1]].forEach(([t, i]) => { const d = g.buttons[i]?.pressed; if (d && !padS[t]) match.press(t); if (!d && padS[t]) match.release(t); padS[t] = d; }); }
  if (drag && Math.hypot(drag.dx, drag.dy) > .15 && (match.me.arm || match.me.swing)) { match.aim.x = drag.dx; match.aim.y = drag.dy; x = y = 0; } match.input.x = x; match.input.y = y;
}
// ------------------------------------------------------------------ loop
let last = performance.now(); const land = { x: 0, z: 0, left: 0, out: false };
function tips(m) { const w = S.wins + S.losses; if (w > 1) return null; const p = m.me, g = A.touch; if (m.state === 'serve' && m.P[m.server] === p) return p.arm ? 'Let go in the green' : g ? 'Hold any shot to serve' : 'Hold J, K or L to serve'; if (m.state === 'serve') return 'Their serve. Let it bounce first'; if (m.state !== 'rally' || m.over) return null; const s = m.suggest(); if (p.arm?.held) return p.arm.t0 === null ? 'Ready. Wait for it' : g ? 'Release in the green. Drag to aim' : 'Release in the green. Steer to aim'; if (p.arm || p.swing || !s || m.hits > 6) return null; return { drive: 'High or deep ball: hold Drive', dink: 'Low at the net: hold Dink', drop: 'They\u2019re at the net: hold Drop' }[s]; }
function step(dt) {
  T += dt; if (mode === 'match' && !paused) {
    input(); const m = match; for (const p of m.P) { const s = p.swing; if (s && !s.wh && !s.done && (s.type === 'drive' || s.type === 'smash') && s.t - m.t < .13) { s.wh = 1; sfx.whoosh(1, clamp(p.pos.x / 5, -.8, .8), p === m.op); } } const sdt = m.update(dt); if (m !== match) return; const p = m.me, b = m.ball, armed = p.arm && !m.over; const tgt = !m.over && m.target(aimV) ? aimV : null; let L = null; if (b.live && b.land && b.by === m.op && !b.bounced && !m.over && !b.net) { land.x = b.land.x; land.z = b.land.z; land.left = b.land.t - (m.t - b.t0); land.out = b.out; L = land; }
    fx.update(sdt, cam, b, m.state !== 'over' && (m.state !== 'walk' || m.wait < .4), L, tgt, armed ? m.power(p.arm) : .74);
    if (hud) { const type = p.arm ? (m.state === 'serve' ? 'serve' : p.arm.type) : null; hud.light(S.coach && !m.over ? m.suggest() : null, p.arm?.type); hud.tip(tips(m)); if (armed) { const pw = m.power(p.arm); const tc = A.touch; _p.set(p.pos.x + (tc ? -1.05 : .72), 1.75, p.pos.z).project(cam); hud.meter(true, clamp((_p.x + 1) / 2 * innerWidth, 20, innerWidth - 60), clamp((1 - _p.y) / 2 * innerHeight, 90, innerHeight - (tc && innerHeight > 520 ? 330 : 160)), pw, Math.abs(pw - SWEET) <= sweetW(p.pd, type)); } else hud.meter(false); }
  } else if (stage) stage.a.update(dt); if (mode === 'match' && paused && match) fx.update(0, cam, match.ball, true, null, null, 0);
  energy = damp(energy, mode === 'match' && match?.state === 'rally' ? clamp(match.hits / 30, 0, .3) : 0, .55, dt); venue?.cheer(energy); venue?.tick(dt); if (mode === 'match' && match || stage) camera(dt);
}
function loop(n) { requestAnimationFrame(loop); if (document.hidden) return; const real = (n - last) / 1000; last = n; if (mode === 'boot' || mode === 'vs') return; if (view.drawn && real < .5) view.watch(real); step(clamp(real, 0, .05)); view.render(T); view.drawn = 1; }
// ------------------------------------------------------------------ boot
async function begin(d) {
  loadLocal(); mute(!S.sound); fx = new Fx(scene); boot(.12); const L = LADDER[nextOpp()]; let n = 0; const s = t => boot(.12 + .6 * ++n / 2, t); await Promise.all([loadChar(S.avatar).then(() => s('Lacing up')), loadChar(L.id).then(() => s(`${L.name} is stretching`)), document.fonts?.load('900 40px Archivo').catch(() => { }), loadBrand()]); await frame(); setVenue(L.venue); boot(.86, 'Letting the crowd in'); await frame(); await dress(); mode = 'menu'; setStage('me', 'hero'); await texReady(); camera(0); view.render(0); boot(1); await frame(); $('boot').className = 'off'; setTimeout(() => $('boot').remove(), 600);
  last = performance.now(); requestAnimationFrame(loop); if (q.has('demo')) return A.play(+q.get('demo') || 0); if (d?.m && LADDER[d.m.i]) return A.play(d.m.i, d.m); S.seen ? UI.home(A) : UI.first(A); setOpp(nextOpp()).then(vis); loadCloud(() => { if (mode === 'menu' && !busy && S.seen) A.home(); });
}
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ m: mode === 'match' && match ? { i: idx, s: match.score, v: match.server } : null }));
const fail = e => { console.error(e); $('boottxt').textContent = 'Couldn\u2019t load the court. Reload to try again.'; };
if (hot?.ready) hot.ready(d => begin(d).catch(fail)); else begin(hot?.data).catch(fail);
window.__g = { A, S, get m() { return match; }, get mode() { return mode; }, view, step, sfx, audio };
