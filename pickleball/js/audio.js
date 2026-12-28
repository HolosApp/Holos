/* Paddle hits and court bounces are real: cut from a CC0 field recording of two outdoor games (see README).
   court.wav holds 18 slices of .2 s: 7 hard hits, 6 soft hits, 5 bounces. The rest is synthesised. */
let A = null, out, crowdG, nb, wet, hits = null, raw = fetch(new URL('../assets/snd/court.wav', import.meta.url)).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
const SET = { hard: [0, 7], soft: [7, 6], bounce: [13, 5] }, was = {}, TONE = { starter: .95, softy: .93, banger: 1.045, spinner: 1, reset: .96, thermo: 1.025, tour: 1.01, legend: .975 };
function real(set, gain, rate, pan, echo = 1) {
  if (!A || !hits) return false; const [a, n] = SET[set]; let i; do i = Math.random() * n | 0; while (i === was[set]); was[set] = i; // never the same slice twice running
  const s = A.createBufferSource(), g = A.createGain(); s.buffer = hits; s.playbackRate.value = rate * (.98 + Math.random() * .04); g.gain.value = gain * (.92 + Math.random() * .16); s.connect(g); let o = g; if (A.createStereoPanner) { o = A.createStereoPanner(); o.pan.value = pan; g.connect(o); } o.connect(out); if (echo) o.connect(wet); s.start(0, (a + i) * .2, .195); return true;
}
/** how much the venue echoes: 0 open park, 1 arena */
export function room(v) { if (A) wet.gain.value = .05 + v * .30; roomV = v; } let roomV = 0; export const audio = { on: true };
export function initAudio() {
  if (A) { A.resume?.(); return; } try { A = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = A.createGain(); out.gain.value = audio.on ? .9 : 0; const c = A.createDynamicsCompressor(); c.threshold.value = -7; c.ratio.value = 5; c.attack.value = .001; c.release.value = .12; out.connect(c); c.connect(A.destination);
  nb = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  { const L = A.sampleRate * .7 | 0, ir = A.createBuffer(2, L, A.sampleRate); for (let k = 0; k < 2; k++) { const e = ir.getChannelData(k); for (let i = 0; i < L; i++) { const t = i / A.sampleRate; e[i] = t < .018 ? 0 : (Math.random() * 2 - 1) * Math.exp(-t * 8.5) * .5; } } const cv = A.createConvolver(); cv.buffer = ir; const lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; wet = A.createGain(); wet.connect(cv); cv.connect(lp); lp.connect(out); room(roomV); }
  raw.then(b => b && A.decodeAudioData(b)).then(b => { hits = b || null; audio.ready = !!b; }).catch(() => { });
  audio.ctx = A; audio.out = out; crowdG = A.createGain(); crowdG.gain.value = 0; const s = A.createBufferSource(); s.buffer = nb; s.loop = true; const f = A.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = .5; const g = A.createGain(); g.gain.value = .5; s.connect(f); f.connect(g); g.connect(crowdG); crowdG.connect(out); s.start();
}
export function mute(m) { audio.on = !m; if (out) out.gain.setTargetAtTime(m ? 0 : .9, A.currentTime, .03); }
const env = (g, t, a, d, v) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
function burst(f, q, d, v, type = 'bandpass', at = 0, pan = 0) { if (!A) return; const t = A.currentTime + at, s = A.createBufferSource(); s.buffer = nb; const b = A.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = A.createGain(); env(g, t, .001, d, v); const p = A.createStereoPanner ? A.createStereoPanner() : null; s.connect(b); b.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out); s.start(t, Math.random()); s.stop(t + d + .05); }
function tone(f0, f1, d, v, type = 'sine', at = 0) { if (!A) return; const t = A.currentTime + at, o = A.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); const g = A.createGain(); env(g, t, .002, d, v); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .05); }
export const sfx = {
  hit(p, pan, far, shot, pad) {
    const big = shot === 'drive' || shot === 'smash' || shot === 'serve', d = far ? .62 : 1, r = TONE[pad] || 1;
    if (real(big ? 'hard' : 'soft', (big ? .62 + p * .62 : shot === 'dink' ? .34 : .46) * d, r * (big ? 1 + (p - .7) * .05 : .985), pan)) { if (big && p > .6) { tone(190, 80, .05, (p - .45) * .30 * d); burst(3400, .8, .018, (p - .5) * .5 * d, 'highpass', 0, pan); } return; }
    const v = (.35 + p * .75) * (far ? .55 : 1); burst(1150 + p * 260, 3.2, .045, v * 1.7, 'bandpass', 0, pan); tone(1180 + p * 220, 620, .05, v * .55, 'triangle'); tone(310, 150, .07, v * .35); if (p > .75) burst(2600, 1, .03, v * .5, 'highpass', 0, pan); },
  bounce(p, pan, far) { if (real('bounce', Math.min(.62, .10 + p * .055) * (far ? .6 : 1), 1, pan)) return; const v = Math.min(1, .15 + p * .1) * (far ? .5 : 1); burst(760, 4, .035, v, 'bandpass', 0, pan); tone(520, 330, .045, v * .4, 'triangle'); },
  whoosh(p, pan, far) { if (!A) return; const t = A.currentTime, s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(); s.buffer = nb; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(320, t); f.frequency.exponentialRampToValueAtTime(1500, t + .12); f.frequency.exponentialRampToValueAtTime(500, t + .24); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.16 * p * (far ? .4 : 1), t + .11); g.gain.exponentialRampToValueAtTime(.0001, t + .25); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + .27); },
  net() { burst(380, 1.2, .16, .5); burst(1800, .8, .06, .12); }, step(p = 1) { burst(2100 + Math.random() * 700, 2, .03, .035 * p); }, squeak() { tone(1700 + Math.random() * 500, 2300, .06, .035, 'sine'); },
  ui() { tone(620, 840, .05, .14, 'triangle'); }, back() { tone(520, 360, .06, .12, 'triangle'); }, perfect() { tone(1320, 1330, .16, .14); tone(1980, 1990, .22, .09, 'sine', .04); },
  point() { [523, 659, 784].forEach((f, i) => tone(f, f, .16, .13, 'triangle', i * .08)); }, lose() { tone(330, 220, .28, .14, 'triangle'); }, win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, .34, .16, 'triangle', i * .11)); }, unlock() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, .4, .12, 'triangle', i * .07)); }, vs() { burst(140, .7, .7, 1.1, 'lowpass'); tone(90, 40, .6, .7); burst(3000, .6, .22, .22, 'highpass'); },
  claps(n = 26, dur = 1.8, v = .16) { for (let i = 0; i < n; i++) burst(900 + Math.random() * 1500, 1.4, .02 + Math.random() * .02, v * (.4 + Math.random() * .6), 'bandpass', Math.pow(Math.random(), 1.4) * dur, Math.random() * 1.6 - .8); }, gasp() { burst(700, .7, .5, .16, 'bandpass'); },
};
export function murmur(v) { if (A) crowdG.gain.setTargetAtTime(v, A.currentTime, .5); }
