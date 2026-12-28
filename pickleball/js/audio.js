/* everything is synthesised, no samples */
let A = null, out, crowdG, nb; export const audio = { on: true };
export function initAudio() {
  if (A) { A.resume?.(); return; } try { A = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = A.createGain(); out.gain.value = audio.on ? .9 : 0; const c = A.createDynamicsCompressor(); out.connect(c); c.connect(A.destination);
  nb = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  crowdG = A.createGain(); crowdG.gain.value = 0; const s = A.createBufferSource(); s.buffer = nb; s.loop = true; const f = A.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = .5; const g = A.createGain(); g.gain.value = .5; s.connect(f); f.connect(g); g.connect(crowdG); crowdG.connect(out); s.start();
}
export function mute(m) { audio.on = !m; if (out) out.gain.setTargetAtTime(m ? 0 : .9, A.currentTime, .03); }
const env = (g, t, a, d, v) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
function burst(f, q, d, v, type = 'bandpass', at = 0, pan = 0) { if (!A) return; const t = A.currentTime + at, s = A.createBufferSource(); s.buffer = nb; const b = A.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = A.createGain(); env(g, t, .001, d, v); const p = A.createStereoPanner ? A.createStereoPanner() : null; s.connect(b); b.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out); s.start(t, Math.random()); s.stop(t + d + .05); }
function tone(f0, f1, d, v, type = 'sine', at = 0) { if (!A) return; const t = A.currentTime + at, o = A.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); const g = A.createGain(); env(g, t, .002, d, v); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .05); }
export const sfx = {
  hit(p, pan, far) { const v = (.35 + p * .75) * (far ? .55 : 1); burst(1150 + p * 260, 3.2, .045, v * 1.7, 'bandpass', 0, pan); tone(1180 + p * 220, 620, .05, v * .55, 'triangle'); tone(310, 150, .07, v * .35); if (p > .75) burst(2600, 1, .03, v * .5, 'highpass', 0, pan); },
  bounce(p, pan, far) { const v = Math.min(1, .15 + p * .1) * (far ? .5 : 1); burst(760, 4, .035, v, 'bandpass', 0, pan); tone(520, 330, .045, v * .4, 'triangle'); },
  net() { burst(380, 1.2, .16, .5); burst(1800, .8, .06, .12); }, step(p = 1) { burst(2100 + Math.random() * 700, 2, .03, .035 * p); }, squeak() { tone(1700 + Math.random() * 500, 2300, .06, .035, 'sine'); },
  ui() { tone(620, 840, .05, .14, 'triangle'); }, back() { tone(520, 360, .06, .12, 'triangle'); }, perfect() { tone(1320, 1330, .16, .14); tone(1980, 1990, .22, .09, 'sine', .04); },
  point() { [523, 659, 784].forEach((f, i) => tone(f, f, .16, .13, 'triangle', i * .08)); }, lose() { tone(330, 220, .28, .14, 'triangle'); }, win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, .34, .16, 'triangle', i * .11)); }, unlock() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, .4, .12, 'triangle', i * .07)); }, vs() { burst(140, .7, .7, 1.1, 'lowpass'); tone(90, 40, .6, .7); burst(3000, .6, .22, .22, 'highpass'); },
  claps(n = 26, dur = 1.8, v = .16) { for (let i = 0; i < n; i++) burst(900 + Math.random() * 1500, 1.4, .02 + Math.random() * .02, v * (.4 + Math.random() * .6), 'bandpass', Math.pow(Math.random(), 1.4) * dur, Math.random() * 1.6 - .8); }, gasp() { burst(700, .7, .5, .16, 'bandpass'); },
};
export function murmur(v) { if (A) crowdG.gain.setTargetAtTime(v, A.currentTime, .5); }
