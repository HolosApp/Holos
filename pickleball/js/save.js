import { LADDER, KITS, xpFor, target } from './data.js';
import { PADDLES } from './paddles.js';
const KEY = 'third-shot-1', fresh = () => ({ v: 1, name: 'You', avatar: 'p1', hair: 'brown', paddle: 'starter', kit: 'rec', rating: 2.5, beaten: 0, xp: 0, level: 1, total: 0, wins: 0, losses: 0, perfect: 0, fast: 0, best: 0, seen: false, cast: LADDER.length, sound: true, assist: true, coach: true, at: 0 });
export const S = fresh(); let ref = null, busy = false, dirty = false;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const take = o => { if (!o || o.v !== 1) return; for (const k in S) if (typeof o[k] === typeof S[k]) S[k] = o[k]; if (!(o.cast >= 16) && S.beaten > 3) S.beaten++; /* Cami joined at rung 4: keep everyone's place above her */ S.cast = LADDER.length; S.beaten = Math.max(0, Math.min(LADDER.length, S.beaten | 0)); };
export function loadLocal() { take(read()); }
export async function loadCloud(changed) { // progress follows you between devices when the page is signed in
  try { const c = window.claude; if (!c?.use) return; const [db, user] = await Promise.all([c.use('db'), c.use('user')]); const id = await user?.id?.(); if (!db || !id) return; const r = db.doc(`data/users/${id}/save`), s = await r.get(); if (s.metadata?.fromCache && !s.exists) return; ref = r; const d = s.exists ? s.data() : null; if (d && (d.total > S.total || (d.total === S.total && d.at > S.at))) { take(d); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } changed(); } else if (S.seen) push(); } catch { }
}
async function push() { if (!ref) return; if (busy) { dirty = true; return; } busy = true; try { await ref.set({ ...S }); } catch { } busy = false; if (dirty) { dirty = false; push(); } }
export function save() { S.at = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } push(); }
export const rank = () => LADDER.length + 1 - S.beaten;
export const nextOpp = () => Math.min(S.beaten, LADDER.length - 1);
export const owned = p => S.level >= p.lvl;
/** apply a finished match, returns what changed for the results screen */
export function finish(i, win, sc, st) {
  const o = LADDER[i], first = win && i === S.beaten, r0 = S.rating, x0 = S.xp, l0 = S.level, k0 = rank(), gap = o.rating - S.rating; let d = win ? (first ? Math.max(.08, .10 + gap * .55) : Math.max(.01, .03 + gap * .1)) : -Math.max(.01, Math.min(.06, .045 - gap * .03)); S.rating = Math.max(2, Math.min(8, +(S.rating + d).toFixed(2)));
  const parts = [[win ? 'Match won' : 'Match played', win ? 170 + i * 12 : 60 + i * 4], ['Points won', sc[0] * 8], ['Perfect shots', Math.min(40, st.perfect) * 4]]; if (first) parts.push(['New rung', 90]); if (win && sc[1] === 0) parts.push(['Pickled them', 120]); const gain = parts.reduce((a, b) => a + b[1], 0); S.xp += gain; S.total += gain; while (S.xp >= xpFor(S.level)) { S.xp -= xpFor(S.level); S.level++; }
  if (first) S.beaten++; win ? S.wins++ : S.losses++; S.perfect += st.perfect; S.fast = Math.max(S.fast, Math.round(st.fast)); S.best = Math.max(S.best, st.best); save();
  const news = [...PADDLES.filter(p => p.lvl > l0 && p.lvl <= S.level).map(p => ({ k: 'paddle', p })), ...KITS.filter(p => p.lvl > l0 && p.lvl <= S.level).map(p => ({ k: 'kit', p }))]; return { win, first, r0, r1: S.rating, x0, l0, l1: S.level, k0, k1: rank(), parts, gain, news, o };
}
