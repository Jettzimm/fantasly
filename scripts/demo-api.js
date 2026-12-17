// Backend for the click-through demo: the real app code on an in-memory store, with made-up friends who play by themselves.
import { createService, memoryStore } from '../core/service.js';
import { getGame, numberOfDate } from '../core/games.js';
import { addDays, dayIn, zoned, hourIn } from '../core/dates.js';
const KEY = 'fantasly-demo-8', TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'America/New_York'; } })();
let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage off */ }
const remote = { maptap: async name => { const d = dayIn(now(), TZ), r = roll(getGame('maptap'), 'you', d, .8); return { id: 'demo-' + name.toLowerCase(), name, scores: { [d]: { value: r.value, rounds: [] } } }; } };
let off = saved?.off || 0, store, svc, ME = 'you';
const now = () => Date.now() + off * 86400000, save = () => { try { localStorage.setItem(KEY, JSON.stringify({ off, data: store.dump() })); } catch { /* storage off */ } };
const R = 'abcdefghijkmnpqrstuvwxyz23456789', rnd = k => Array.from({ length: k }, () => R[Math.random() * 32 | 0]).join('');
const auth = { random: rnd, pick: (A, k) => Array.from({ length: k }, () => A[Math.random() * A.length | 0]).join(''), shuffle: a => [...a].sort(() => Math.random() - .5), digest: s => 'd' + s, hash: async p => 'h' + p, verify: async (p, h) => 'h' + p === h };
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const FR = [['maya', 'Maya', '#0f8a5f', .75], ['theo', 'Theo', '#d9730d', .45], ['priya', 'Priya', '#a03bb0', .85], ['sam', 'Sam', '#0b8296', .5], ['lou', 'Lou', '#c2276f', .35], ['dex', 'Dex', '#6d7a12', .6], ['nina', 'Nina', '#5b4bd0', .7]];
function roll(g, u, d, skill) { // a believable result for this player on this day
  const a = hash(u + d + g.id), b = hash(d + u), q = Math.min(1, Math.max(0, skill * .55 + a * .6 - .1)); if (b < .07 && u !== 'you') return null;
  if (g.id === 'wordle') { const v = q > .93 ? 2 : q > .62 ? 3 : q > .34 ? 4 : q > .16 ? 5 : 6; const row = (k, s) => [...'01234'].map(i => hash(u + d + k + i) < s ? '🟩' : hash(i + k + d + u) < .35 ? '🟨' : '⬛').join(''); return { value: v, failed: false, number: numberOfDate(g, d), grid: [...Array(v - 1)].map((_, i) => row(i, i / v)).concat('🟩🟩🟩🟩🟩').join('\n') }; }
  if (g.id === 'connections') { const v = q > .6 ? 0 : q > .4 ? 1 : q > .2 ? 2 : 3; const m = ['🟨🟩🟨🟨', '🟦🟪🟦🟦', '🟩🟩🟦🟩']; return { value: v, failed: false, groups: 4, number: numberOfDate(g, d), grid: ['🟨🟨🟨🟨', ...m.slice(0, v), '🟩🟩🟩🟩', '🟦🟦🟦🟦', '🟪🟪🟪🟪'].join('\n') }; }
  if (g.id === 'maptap') { const s = [0, 1, 2, 3, 4].map(i => Math.min(100, Math.round(45 + q * 45 + hash(u + d + i) * 18))); return { value: Math.round(s.reduce((x, y, i) => x + y * [1, 1, 2, 3, 3][i], 0)), failed: false, number: null, grid: s.map(x => x + (x > 94 ? '🎯' : x > 84 ? '🔥' : x > 69 ? '🌟' : '🤨')).join(' ') }; }
  if (g.id === 'krillion') { const T = [['⬛', 0], ['🫧', 10], ['🐟', 30], ['🦑', 60], ['🏮', 85], ['🌟', 100]], s = [0, 1, 2, 3, 4, 5, 6].map(i => T[Math.min(5, Math.floor(hash(u + d + i + 'k') * 4 + q * 2))]); return { value: s.reduce((x, y) => x + y[1], 0), failed: false, number: numberOfDate(g, d), grid: s.map(x => x[0]).join('') }; }
  if (g.ranks) return { value: Math.round(3 + q * 6), failed: false, number: null, grid: '' };
  if (g.time) return { value: Math.max(12, Math.round(g.top * (1 - q) * .6 + 20)), failed: false, number: null, grid: '' };
  const lo = g.min, hi = g.max > 5000 ? g.top : g.max, up = g.points({ value: hi }) > g.points({ value: lo }); return { value: Math.round(up ? lo + (hi - lo) * (.3 + q * .65) : lo + (hi - lo) * (1 - q) * .7), failed: false, number: null, grid: '' };
}
const gameOf = id => getGame(id, new Proxy({}, { get: (_, k) => store.get('games', k) || undefined }));
function play() { // friends post their results for every day up to now
  const t = now(), today = dayIn(t, TZ), h = hourIn(t, TZ);
  for (const l of store.all('leagues')) if (l.start) for (const u of l.order) for (let d = l.start; d <= today; d = addDays(d, 1)) {
    const k = `${u}|${l.game}|${d}`; if (store.get('scores', k) || (u === ME && (d >= today || !l.seeded || d >= l.seeded))) continue;
    if (d === today && u !== ME && hash(u + d + 'late') > .62) continue; const r = roll(gameOf(l.game), u, d, u === ME ? .72 : FR.find(f => f[0] === u)?.[3] ?? .5);
    if (r) store.put('scores', k, { id: k, user: u, game: l.game, date: d, result: r, source: l.game === 'maptap' ? 'sync' : l.game === 'krillion' ? 'share' : ['sync', 'share', 'share'][hash(u) * 3 | 0], at: Math.min(t, zoned(d, 8 + Math.floor(hash(k) * 12), TZ)), playedAt: null });
  }
  save();
}
function seed() {
  off = 0; store = memoryStore(); svc = createService({ store, now, auth, remote });
  const today = dayIn(now(), TZ), mk = (id, name, color) => store.put('users', id, { id, name, color, email: id + '@example.com', hash: 'hdemo', tz: TZ, created: now() - 9e9, links: { krillion: { name: id === 'you' ? 'you_dives' : id + '_dives', key: 'k' }, ...(id !== 'you' && { maptap: { name: name + ' Maps', key: 'm', id: 'x' } }) }, ...(id !== 'you' && { lastSync: hash(id) > .4 ? 1 : null }) });
  mk('you', 'You', '#17133a'); FR.forEach(([i, nm, c]) => mk(i, nm, c));
  const lg = (code, name, game, ids, start, rules) => { const o = [...ids]; store.put('leagues', code, { id: code, code, name, game, size: ids.length, rules: { format: 'season', matchup: 'weekly', weeks: 8, playoffs: 4, roundDays: 7, days: 'all', scoring: 'total', proof: 'open', hide: true, lock: 12, par: 1, tie: 'extra', seeding: 'random', ...rules }, owner: ids[0], status: start ? 'live' : 'lobby', tz: TZ, created: now() - 5e9, ...(game === 'krillion' && { seen: Object.fromEntries(ids.map(i => [i, 1])) }), ...(start && { start, order: o, seeded: today }) }); ids.forEach((u, i) => store.put('members', `${code}|${u}`, { league: code, user: u, joined: i })); };
  lg('FEUD24', 'The Breakfast Feud', 'wordle', ['you', 'maya', 'theo', 'priya', 'sam', 'lou', 'dex', 'nina'], addDays(today, -31));
  lg('KR1LLS', 'Krill or Be Krilled', 'krillion', ['maya', 'you', 'dex', 'priya', 'lou', 'theo'], addDays(today, -2), { format: 'tournament', roundDays: 3, matchup: 'weekly', proof: 'strict' });
  lg('MAPMEN', 'Lost on Purpose', 'maptap', ['you', 'sam', 'nina', 'theo'], null, { matchup: 'daily', weeks: 4, playoffs: 2, roundDays: 3, proof: 'linked' });
  lg('SPELLN', 'Bee Mean', 'spellingbee', ['sam', 'you', 'nina', 'lou'], addDays(today, -9), { matchup: 'daily', weeks: 3, playoffs: 2, roundDays: 3 });
  play();
}
function boot() { if (saved?.data) { store = memoryStore(saved.data); svc = createService({ store, now, auth, remote }); play(); } else seed(); }
try { boot(); } catch { seed(); }
export async function api(method, path, body) { if (path === '/pull' && body.game === 'krillion') { const n = await DEMO.sync(); return { status: n.startsWith('Synced') ? 'saved' : 'recent' }; } const r = await svc.handle(method, path, body, ME); if (r.status >= 400) throw Object.assign(new Error(r.data.error), { status: r.status, ask: r.data.ask }); if (method !== 'GET') { play(); } return structuredClone(r.data); }
function sample(gid) {
  const g = gameOf(gid), d = dayIn(now(), TZ), r = roll(g, 'you', d, .8) || { value: g.min, grid: '' }, date = new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' }), num = r.number ?? 1200;
  const T = { wordle: `Wordle ${num.toLocaleString('en-US')} ${r.value}/6\n\n${r.grid}`, connections: `Connections\nPuzzle #${num}\n${r.grid}`, maptap: `www.maptap.gg ${date}\n${r.grid}\nFinal score: ${r.value}`, krillion: `Krillion #${num} 🦐\n${r.value} points\n${r.grid}`, mini: `I solved the ${+d.slice(5, 7)}/${+d.slice(8)}/${d.slice(0, 4)} New York Times Mini Crossword in 0:${String(Math.min(59, r.value)).padStart(2, '0')}!`, strands: `Strands #${numberOfDate(g, d)}\n“Demo”\n🔵🔵💡🔵\n🟡🔵`, spellingbee: 'Spelling Bee\nGenius' };
  return T[gid] || `${g.name} #1200\n(sample results aren't set up for this game, so use Type it in)`;
}
export const DEMO = {
  now, sample,
  bar: (r, S) => `<div class="demo"><div class="wrap"><span>Demo with made-up friends. Saved in this browser only.</span>${r.page === 'league' && S.league?.status === 'lobby' && S.league.members.length < S.league.size ? '<button data-act="demo" data-v="fill">Fill with friends</button>' : ''}<button data-act="demo" data-v="day">Skip to tomorrow</button><button data-act="demo" data-v="week">Skip a week</button><button data-act="demo" data-v="reset">Reset</button></div></div>`,
  async act(v, l) {
    if (v === 'reset') { seed(); return 'home'; }
    if (v === 'fill') { const l2 = store.find('leagues', 'code', l.code)[0]; FR.map(f => f[0]).filter(i => !l.members.some(m => m.id === i)).slice(0, l.size - l.members.length).forEach((u, i) => store.put('members', `${l2.id}|${u}`, { league: l2.id, user: u, joined: now() + i })); l2.seen = Object.fromEntries(FR.map(f => [f[0], 1])); store.put('leagues', l2.id, l2); save(); return null; }
    const from = dayIn(now(), TZ), k = v === 'week' ? 7 : 1; off += k; // play your own days too when skipping a week, so it isn't all zeros
    if (v === 'week') for (const x of store.all('leagues')) if (x.start && x.order.includes(ME)) store.put('leagues', x.id, { ...x, seeded: addDays(from, 7) });
    play(); return null;
  },
  async sync() { const d = dayIn(now(), TZ); let c = 0, nm = []; for (const m of store.find('members', 'user', ME)) { const l = store.get('leagues', m.league), k = `${ME}|${l.game}|${d}`; if (store.get('scores', k) || !l.start) continue; const r = roll(gameOf(l.game), 'you', d, .8); if (r) { store.put('scores', k, { id: k, user: ME, game: l.game, date: d, result: r, source: 'sync', at: now(), playedAt: now() }); c++; nm.push(gameOf(l.game).name); } } const u = store.get('users', ME); store.put('users', ME, { ...u, keys: [{ id: 'demo', from: 'browser', made: now() }], lastSync: now() }); save(); return c ? `Synced ${nm.join(' and ')}` : "Today's scores are already in"; },
};
