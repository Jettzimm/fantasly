// Game catalog: how each game's result is read, checked and turned into league points.
// A result is { value, failed, number, date, grid, detail }. Points are always worked out here, never by a client.
import { addDays, diffDays, isDay, iso } from './dates.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const int = s => parseInt(String(s).replace(/[,.\s]/g, ''), 10);
const secs = s => { const p = s.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
export const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const SQ = /[🟩🟨🟦🟪🟥🟧🟫⬛⬜⬜️🔵🟡💡🟢🔴🫧🤡🐟🦑🏮🌟🎯]/u;
const gridOf = t => t.split('\n').map(l => l.trim()).filter(l => SQ.test(l) && !/[a-z]{3}/i.test(l)).slice(0, 12).join('\n');

// "June 18", "Dec 16, 2026", "16 Dec". The year is the one that puts the day closest to today.
function wordDate(t, today) {
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b(?:,?\s+(20\d\d))?/i);
  if (!m) return null;
  const mk = y => `${y}-${String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  if (m[3]) return isDay(mk(m[3])) ? mk(m[3]) : null;
  const y = +today.slice(0, 4);
  return [y - 1, y, y + 1].map(mk).filter(isDay).sort((a, b) => Math.abs(diffDays(a, today)) - Math.abs(diffDays(b, today)))[0] || null;
}

// Scoring families
const guesses = max => ({ slash: max,
  min: 1, max, unit: 'guesses', canFail: true, best: 1,
  points: r => r.failed ? 1 : max + 2 - r.value,
  show: r => r.failed ? `X/${max}` : `${r.value}/${max}`,
  rule: `${max + 1} points for getting it in one, one fewer for each extra guess. Not solving it earns 1.`,
  top: max + 1,
});
const raw = (max, unit = 'points') => ({
  min: 0, max, unit, canFail: false,
  points: r => Math.max(1, r.value), show: r => r.value.toLocaleString('en-US'),
  rule: `Your score in the game is your league score, up to ${max.toLocaleString('en-US')} a day.`, top: max,
});
const timed = cap => ({
  min: 1, max: 86399, unit: 'seconds', time: true, cap, canFail: false,
  points: (r, par = 1) => Math.max(1, cap * par - r.value), show: r => clock(r.value),
  rule: `One point for every second under ${clock(cap)}. Slower solves still earn 1.`, top: cap - 1,
});
const fewest = (cap, unit = 'guesses') => ({
  min: 1, max: 9999, unit, canFail: true, best: 1,
  points: r => r.failed ? 1 : Math.max(1, cap + 1 - r.value), show: r => r.failed ? 'Gave up' : `${r.value}`,
  rule: `${cap} points for one guess, one fewer for each extra. Finishing always earns at least 1.`, top: cap,
});
// "Game 123 4/6" share lines
const slash = (re, max) => t => { const m = t.match(re); return m && { number: int(m[1]), failed: /x/i.test(m[2]), value: /x/i.test(m[2]) ? max : int(m[2]) }; };

// Puzzle numbers published for 16 December 2026, turned into the day puzzle 0 would have been.
const on16 = n => addDays('2026-12-16', -n);

const G = [
  { id: 'wordle', name: 'Wordle', by: 'NYT', url: 'https://www.nytimes.com/games/wordle/index.html', color: '#4b9a52', sync: 'account', tag: 'word',
    epoch: '2021-06-19', ...guesses(6), detect: /^\s*Wordle [\d,.]+ [1-6X]\/6/mi, parse: slash(/Wordle ([\d,.]+) ([1-6X])\/6/i, 6) },
  { id: 'connections', name: 'Connections', by: 'NYT', url: 'https://www.nytimes.com/games/connections', color: '#8f5fb8', sync: 'account', tag: 'word',
    epoch: '2023-06-11', min: 0, max: 4, unit: 'mistakes', canFail: true, best: 0, top: 8,
    points: r => r.failed ? 1 + Math.min(2, r.groups || 0) : 8 - r.value,
    show: r => r.failed ? 'Lost' : r.value === 0 ? 'Perfect' : `${r.value} miss${r.value > 1 ? 'es' : ''}`,
    rule: '8 points for a perfect solve, minus 1 for each mistake. A loss earns 1, plus 1 for each group you found.',
    detect: /Connections\s*\n?\s*Puzzle #?[\d,.]+/i,
    parse: t => {
      const m = t.match(/Puzzle #?([\d,.]+)/i); if (!m) return null;
      const rows = t.split('\n').map(l => [...l].filter(c => '🟨🟩🟦🟪'.includes(c))).filter(r => r.length === 4);
      if (!rows.length || rows.length > 8) return null;
      const groups = rows.filter(r => r.every(c => c === r[0])).length, value = rows.length - groups;
      if (groups > 4 || value > 4 || (groups < 4 && value < 4)) return null;
      return { number: int(m[1]), value, groups, failed: groups < 4 };
    } },
  { id: 'krillion', name: 'Krillion', by: 'krillion.io', url: 'https://krillion.io', color: '#0f7c94', sync: 'share', tag: 'trivia',
    epoch: '2026-07-15', ...raw(700), detect: /Krillion\s*#\s*[\d,]+/i,
    parse: t => { const m = t.match(/Krillion\s*#\s*([\d,]+)([\s\S]*)/i); if (!m) return null; const n = m[2].replace(/([\d,]+)\s*m\b/gi, '').match(/\d[\d,]*/); return n && { number: int(m[1]), value: int(n[0]) }; } },
  { id: 'maptap', name: 'MapTap', by: 'maptap.gg', url: 'https://maptap.gg', color: '#2c74d6', sync: 'share', tag: 'geography',
    ...raw(1000), detect: /maptap\.gg/i, needsDate: true,
    parse: (t, today) => { const m = t.match(/Final score:\s*([\d,]+)/i); return m && { value: int(m[1]), date: wordDate(t, today) }; } },
  { id: 'mini', name: 'The Mini', by: 'NYT', url: 'https://www.nytimes.com/crosswords/game/mini', color: '#3f8fd0', sync: 'account', tag: 'word',
    ...timed(300), detect: /New York Times Mini Crossword/i, needsDate: true,
    parse: (t, today) => { const s = t.match(/in (\d+:\d\d(?::\d\d)?)/), d = t.match(/(\d{1,2})\/(\d{1,2})\/(20\d\d)/); return s && { value: secs(s[1]), date: d ? `${d[3]}-${d[1].padStart(2, '0')}-${d[2].padStart(2, '0')}` : wordDate(t, today) }; } },
  { id: 'strands', name: 'Strands', by: 'NYT', url: 'https://www.nytimes.com/games/strands', color: '#3a8f9e', sync: 'share', tag: 'word',
    epoch: '2024-03-03', min: 0, max: 9, unit: 'hints', canFail: false, best: 0, top: 10,
    points: r => Math.max(1, 10 - r.value), show: r => r.value ? `${r.value} hint${r.value > 1 ? 's' : ''}` : 'No hints',
    rule: '10 points with no hints, minus 1 for each hint.', detect: /Strands #[\d,.]+/i,
    parse: t => { const m = t.match(/Strands #([\d,.]+)/i); return m && /[🔵🟡]/u.test(t) ? { number: int(m[1]), value: Math.min(9, (t.match(/💡/gu) || []).length) } : null; } },
  { id: 'spellingbee', name: 'Spelling Bee', by: 'NYT', url: 'https://www.nytimes.com/puzzles/spelling-bee', color: '#d99a00', sync: 'account', tag: 'word',
    min: 0, max: 9, unit: 'rank', canFail: false, best: 9, top: 10,
    ranks: ['Beginner', 'Good Start', 'Moving Up', 'Good', 'Solid', 'Nice', 'Great', 'Amazing', 'Genius', 'Queen Bee'],
    grows: true, points(r) { return r.value + 1; }, show(r) { return this.ranks[r.value]; },
    rule: '1 point for Beginner up to 9 for Genius and 10 for Queen Bee.', detect: /Spelling Bee/i,
    parse(t) { const k = [...this.ranks].sort((a, b) => b.length - a.length).find(k => new RegExp(`\\b${k}\\b`, 'i').test(t)), i = this.ranks.indexOf(k); return i < 0 ? null : { value: i }; } },
  { id: 'pips', name: 'Pips (hard)', by: 'NYT', url: 'https://www.nytimes.com/games/pips', color: '#c45f8a', sync: 'share', tag: 'logic',
    ...timed(900), detect: /Pips #\d+/i, parse: t => { const n = t.match(/Pips #([\d,]+)/i), s = t.match(/(\d+:\d\d(?::\d\d)?)/); return n && s && /hard/i.test(t) ? { number: int(n[1]), value: secs(s[1]) } : null; } },
  { id: 'queens', epoch: on16(960), name: 'Queens', by: 'LinkedIn', url: 'https://www.linkedin.com/games/queens', color: '#b3472e', sync: 'share', tag: 'logic', ...timed(300) },
  { id: 'tango', epoch: on16(800), name: 'Tango', by: 'LinkedIn', url: 'https://www.linkedin.com/games/tango', color: '#d07a1c', sync: 'share', tag: 'logic', ...timed(300) },
  { id: 'zip', epoch: on16(639), name: 'Zip', by: 'LinkedIn', url: 'https://www.linkedin.com/games/zip', color: '#e0562f', sync: 'share', tag: 'logic', ...timed(180) },
  { id: 'minisudoku', epoch: on16(492), name: 'Mini Sudoku', by: 'LinkedIn', url: 'https://www.linkedin.com/games/mini-sudoku', color: '#4a6b8a', sync: 'share', tag: 'logic', ...timed(300) },
  { id: 'crossclimb', epoch: on16(960), name: 'Crossclimb', by: 'LinkedIn', url: 'https://www.linkedin.com/games/crossclimb', color: '#2f7f86', sync: 'share', tag: 'word', ...timed(300) },
  { id: 'pinpoint', epoch: on16(960), name: 'Pinpoint', by: 'LinkedIn', url: 'https://www.linkedin.com/games/pinpoint', color: '#3d6fb5', sync: 'share', tag: 'word', ...guesses(5),
    detect: /Pinpoint #\d+/i, parse: t => { const m = t.match(/Pinpoint #([\d,]+)/i), g = t.match(/(\d) guess/i), x = /\(X\/5\)|📌.*X/i.test(t); return m && (g || x) ? { number: int(m[1]), value: x ? 5 : int(g[1]), failed: x } : null; } },
  { id: 'worldle', epoch: on16(1790), name: 'Worldle', by: 'Teuteuf', url: 'https://worldle.teuteuf.fr', color: '#2f8f6b', sync: 'share', tag: 'geography', ...guesses(6),
    detect: /#Worldle #\d+/i, parse: slash(/#Worldle #(\d+)[^\n]*?([1-6X])\/6/i, 6) },
  { id: 'globle', name: 'Globle', by: 'globle-game.com', url: 'https://globle-game.com', color: '#b5543a', sync: 'share', tag: 'geography', ...fewest(25),
    detect: /#globle/i, parse: (t, today) => { const m = t.match(/=\s*(\d+)/); return m && { value: int(m[1]), date: wordDate(t, today) }; } },
  { id: 'travle', name: 'Travle', by: 'travle.earth', url: 'https://travle.earth', color: '#5a8f3c', sync: 'share', tag: 'geography', min: 0, max: 20, unit: 'extra guesses', canFail: true, best: 0, top: 10,
    points: r => r.failed ? 1 : Math.max(2, 10 - r.value), show: r => r.failed ? 'Lost' : `+${r.value}`, rule: '10 points for a perfect route, minus 1 for each extra guess. A loss earns 1.',
    detect: /#travle #\d+/i, parse: t => { const m = t.match(/#travle #(\d+)\s*(\+\d+|\([^)]*away\)|\?)/i); return m && { number: int(m[1]), failed: !m[2].startsWith('+'), value: m[2].startsWith('+') ? int(m[2].slice(1)) : 20 }; } },
  { id: 'timeguessr', name: 'TimeGuessr', by: 'timeguessr.com', url: 'https://timeguessr.com', color: '#7a5b3a', sync: 'share', tag: 'geography', ...raw(50000),
    detect: /TimeGuessr #?\d+/i, parse: t => { const m = t.match(/TimeGuessr #?(\d+)[^\d]+([\d,]+)\s*\/\s*50,?000/i); return m && { number: int(m[1]), value: int(m[2]) }; } },
  { id: 'framed', name: 'Framed', by: 'framed.wtf', url: 'https://framed.wtf', color: '#8c2f39', sync: 'share', tag: 'movies and music', ...guesses(6),
    detect: /Framed #\d+/i, parse: t => strip(t, /Framed #(\d+)/i, 6) },
  { id: 'guessthegame', name: 'GuessTheGame', by: 'guessthe.game', url: 'https://guessthe.game', color: '#5b4bb5', sync: 'share', tag: 'movies and music', ...guesses(6),
    detect: /#?GuessTheGame #\d+/i, parse: t => strip(t, /GuessTheGame #(\d+)/i, 6) },
  { id: 'bandle', epoch: on16(1582), name: 'Bandle', by: 'bandle.app', url: 'https://bandle.app', color: '#a34b9c', sync: 'share', tag: 'movies and music', ...guesses(6),
    detect: /Bandle #\d+/i, parse: slash(/Bandle #(\d+)\s+([1-6X])\/6/i, 6) },
  { id: 'contexto', epoch: on16(1550), name: 'Contexto', by: 'contexto.me', url: 'https://contexto.me', color: '#26867a', sync: 'share', tag: 'word', ...fewest(100),
    detect: /contexto\.me #?\d+/i, parse: t => { const m = t.match(/contexto\.me #?(\d+)/i), g = t.match(/in (\d+) guess/i), q = /gave up/i.test(t); return m && (g || q) ? { number: int(m[1]), value: g ? int(g[1]) : 100, failed: q } : null; } },
  { id: 'quordle', epoch: on16(1787), name: 'Quordle', by: 'Merriam-Webster', url: 'https://www.merriam-webster.com/games/quordle', color: '#31708f', sync: 'share', tag: 'word',
    min: 0, max: 30, unit: 'points', canFail: false, best: 30, top: 31, points: r => r.value + 1, show: r => `${r.value} pts`,
    rule: 'Each of the four words is worth 10 minus the guess you got it on. Missed words are worth 0. Finishing adds 1.',
    detect: /Daily Quordle #?\d+/i,
    parse: t => { const m = t.match(/Daily Quordle #?([\d,]+)([\s\S]*)/i); if (!m) return null; const c = m[2].match(/[1-9]\uFE0F?\u20E3|🟥/gu); return c && c.length >= 4 ? { number: int(m[1]), value: Math.min(30, c.slice(0, 4).reduce((a, x) => a + (x === '🟥' ? 0 : 10 - int(x[0])), 0)) } : null; } },
  { id: 'octordle', name: 'Octordle', by: 'Britannica', url: 'https://www.britannica.com/games/octordle/', color: '#7a4ea3', sync: 'share', tag: 'word', min: 36, max: 112, unit: 'score', canFail: false, best: 36, top: 77,
    points: r => 113 - r.value, show: r => `${r.value}`, rule: '113 minus your Octordle score, so lower is better.', detect: /Daily Octordle #?\d+/i, parse: t => { const m = t.match(/Daily Octordle #?(\d+)/i), v = t.match(/Score:\s*(\d+)/i); return m && v && { number: int(m[1]), value: int(v[1]) }; } },
  { id: 'tradle', name: 'Tradle', by: 'OEC', url: 'https://oec.world/en/games/tradle', color: '#8a6d1d', sync: 'share', tag: 'geography', ...guesses(6), detect: /#Tradle #\d+/i, parse: slash(/#Tradle #(\d+) ([1-6X])\/6/i, 6) },
  { id: 'immaculategrid', name: 'Immaculate Grid', by: 'Sports Reference', url: 'https://www.immaculategrid.com', color: '#a5342f', sync: 'share', tag: 'sports', min: 0, max: 9, unit: 'squares', canFail: false, best: 9, top: 10,
    points: r => r.value + 1, show: r => `${r.value}/9`, rule: '1 point for playing plus 1 for each square you fill.', detect: /Immaculate Grid #?\d+ \d\/9/i, parse: t => { const m = t.match(/Immaculate Grid #?(\d+) (\d)\/9/i); return m && { number: int(m[1]), value: int(m[2]) }; } },
  { id: 'nerdle', name: 'Nerdle', by: 'nerdlegame.com', url: 'https://nerdlegame.com', color: '#5d7f1f', sync: 'share', tag: 'logic', ...guesses(6),
    detect: /nerdlegame \d+/i, parse: slash(/nerdlegame (\d+) ([1-6X])\/6/i, 6) },
  { id: 'waffle', name: 'Waffle', by: 'wafflegame.net', url: 'https://wafflegame.net', color: '#c98a2b', sync: 'share', tag: 'word', min: 0, max: 5, unit: 'stars', canFail: true, best: 5, top: 7,
    points: r => r.failed ? 1 : r.value + 2, show: r => r.failed ? 'X/5' : `${r.value}/5`, rule: '2 points for finishing plus 1 for each star. Not finishing earns 1.',
    detect: /#waffle\d+/i, parse: t => { const m = t.match(/#waffle(\d+)\s+([0-5X])\/5/i); return m && { number: int(m[1]), failed: /x/i.test(m[2]), value: /x/i.test(m[2]) ? 0 : int(m[2]) }; } },
];
function strip(t, re, max) {
  const m = t.match(re), row = t.split('\n').find(l => /[🟥🟩🟨⬛⬜]/u.test(l)); if (!m || !row) return null;
  const s = [...row].filter(c => '🟥🟩🟨⬛⬜'.includes(c)), i = s.indexOf('🟩');
  return { number: int(m[1]), failed: i < 0, value: i < 0 ? max : i + 1 };
}
for (const g of G) if (!g.detect) { // the LinkedIn timed games share one format: "Queens #231 | 0:45"
  const nm = g.name.replace(' ', '\\s');
  g.detect = new RegExp(`${nm} #\\d+`, 'i');
  g.parse = t => { const n = t.match(new RegExp(`${nm} #([\\d,]+)`, 'i')), s = t.match(/(\d+:\d\d(?::\d\d)?)/); return n && s && { number: int(n[1]), value: secs(s[1]) }; };
}

export const GAMES = G;
const byId = Object.fromEntries(G.map(g => [g.id, g]));

// ---- Custom games: any daily game, described by the group ----
// def: { id, name, url, better: 'high'|'low', cap, time, pattern }
const NUM = /\d+:\d\d(?::\d\d)?|\d[\d,]*(?:\.\d+)?(?!\uFE0F?\u20E3)/g;
const num = t => Math.round(parseFloat(t.replace(/,/g, '')));
export const numbersIn = text => [...text.matchAll(NUM)].map(m => ({ text: m[0], at: m.index, time: m[0].includes(':') }));
const before = (text, at) => text.slice(0, at).split('\n').pop();
const label = (text, at) => before(text, at).replace(/[^\p{L}/ ]/gu, ' ').trim().split(/\s+/).slice(-2).join(' ').toLowerCase();
const afterWord = (text, n) => (text.slice(n.at + n.text.length).split('\n')[0].match(/^[^\p{L}\d/]{0,4}(\p{L}{2,})/u)?.[1] || '').toLowerCase().replace(/e?s$/, '');
const slashes = text => [...text.matchAll(/(?<![\d/])(\d[\d,]*|X)\s?\/\s?(\d[\d,]*)(?!\s?\/|\d)/gi)].map(m => ({ at: m.index, got: m[1], of: num(m[2]) }));
// A calendar date written anywhere in a result: 12/16/2026, 2026-12-16, December 16, Dec 16 2026.
export function findDate(t, today) {
  const i = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/), u = t.match(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d)\b/);
  const d = i ? `${i[1]}-${i[2]}-${i[3]}` : u ? `${u[3]}-${(+u[1] > 12 ? u[2] : u[1]).padStart(2, '0')}-${(+u[1] > 12 ? u[1] : u[2]).padStart(2, '0')}` : wordDate(t, today);
  return d && isDay(d) ? d : null;
}
const squares = t => { const l = t.split('\n').find(l => /[🟥🟩🟨⬛⬜🟧]/u.test(l)); return l ? [...l].filter(c => '🟥🟩🟨⬛⬜🟧'.includes(c)) : null; };
// For results that are only squares: the score is how many it took to reach the green one.
export function learnSquares(sample) { const row = squares(sample), i = row ? row.indexOf('🟩') : -1; return i < 0 || row.length < 3 ? null : { strip: true, max: row.length, value: i + 1, word: (sample.match(/[\p{L}][\p{L}.]{3,}/gu) || [''])[0].toLowerCase() }; }
// Learn from one sample which number is the score, and which is the puzzle number. Returns null if it can't be told apart.
export function learnPattern(sample, index) {
  const all = numbersIn(sample), n = all[index]; if (!n || /[/#]\s?$/.test(before(sample, n.at))) return null; // not the 6 in 3/6, not the puzzle number
  const sl = slashes(sample), k = sl.findIndex(x => x.at === n.at), same = all.filter(x => label(sample, x.at) === label(sample, n.at) && x.time === n.time);
  const word = (sample.match(/[\p{L}][\p{L}.]{3,}/gu) || [])[0] || '', id = sample.split('\n')[0].match(/^([^\d#\n]{2,40}?)\s+([\d,]{1,6})(?=\s|$|:)/u);
  const p = { index, count: all.length, time: n.time, label: label(sample, n.at), nth: same.indexOf(n), after: afterWord(sample, n), word: word.toLowerCase(), dated: !!findDate(sample, todayGuess()) };
  if (k >= 0) { p.slash = sl[k].of; p.nth = sl.filter(x => x.of === sl[k].of).indexOf(sl[k]); }
  if (id && !p.dated && sample.indexOf(id[2]) !== n.at) p.id = id[1].trim().toLowerCase();
  const back = applyPattern(p, sample); return back && back.value === (n.time ? secs(n.text) : num(n.text)) ? p : null;
}
export function applyPattern(p, text) {
  if (!p) return null;
  if (p.strip) { const row = squares(text), i = row ? row.indexOf('🟩') : -1; if (!row) return null; const h = text.match(/#\s?(\d[\d,]*)/); return { value: i < 0 ? row.length : i + 1, failed: i < 0, number: h ? num(h[1]) : null }; }
  const hash = text.match(/#\s?(\d[\d,]*)/), named = p.id && text.split('\n')[0].toLowerCase().startsWith(p.id) && text.split('\n')[0].slice(p.id.length).match(/^\s+([\d,]{1,6})/), number = hash ? num(hash[1]) : named ? num(named[1]) : null;
  if (p.slash) { const c = slashes(text).filter(x => x.of === p.slash), h = c[p.nth] || c[0]; return h ? { value: /x/i.test(h.got) ? p.slash : num(h.got), failed: /x/i.test(h.got), number } : null; }
  const c = numbersIn(text).filter(n => n.time === p.time), by = c.filter(n => p.label && label(text, n.at) === p.label);
  const hit = by.find(n => p.after && afterWord(text, n) === p.after) || by[p.nth] || c.find(n => p.after && afterWord(text, n) === p.after) || (numbersIn(text).length === p.count ? numbersIn(text)[p.index] : null);
  if (!hit || hit.time !== p.time || (number != null && hash && hit.at === hash.index + hash[0].length - hash[1].length)) return null;
  return { value: hit.time ? secs(hit.text) : num(hit.text), number };
}
export function customGame(def) {
  const win = def.better === 'win', low = def.better === 'low', p = def.pattern, of = p?.slash || (p?.strip && p.max), cap = win ? 1 : def.cap;
  const plus = low && !def.time ? (of ? 2 : 1) : 0; // x/6 games: the last guess still beats not solving it
  return {
    ...def, cap, custom: true, by: 'Custom game', color: def.color || '#4b4a63', sync: p ? 'share' : 'typed', tag: 'custom', min: 0, max: win ? 1 : low ? 999999 : cap, unit: def.time ? 'seconds' : 'score', canFail: !win, top: win ? 2 : low ? cap + plus - 1 : cap,
    points: (r, par = 1) => r.failed ? 1 : win ? 1 + r.value : low ? Math.max(1, cap * (def.time ? par : 1) + plus - r.value) : Math.max(1, r.value),
    show: r => win ? (r.value ? 'Won' : 'Lost') : of ? `${r.failed ? 'X' : r.value}/${of}` : r.failed ? 'Failed' : def.time ? clock(r.value) : r.value.toLocaleString('en-US'),
    rule: win ? '2 points for a win, 1 for playing and losing.' : def.time ? `One point for every second under ${clock(cap)}. Slower times still earn 1.` : low ? `${cap + plus - 1} points for a score of 1, one fewer for each step up.${of ? ' Not solving it earns 1.' : ' Playing always earns at least 1.'}` : `Your score is your league score, up to ${cap.toLocaleString('en-US')} a day.`,
    detect: p?.word ? { test: t => t.toLowerCase().includes(p.word) && !!applyPattern(p, t) } : { test: () => false },
    parse: (t, today) => { const r = applyPattern(p, t); return r && { ...r, date: findDate(t, today) || undefined }; },
  };
}
// The rule as it applies in one league: timed games can be given a longer clock.
export const ruleFor = (g, rules) => g.time && rules?.par > 1 ? `One point for every second under ${clock(g.cap * rules.par)}. Slower times still earn 1.` : g.rule;
export const pointsFor = (g, r, rules) => g.points(r, g.time ? rules?.par || 1 : 1);
export const getGame = (id, customs = {}) => byId[id] || (customs[id] && customGame(customs[id])) || null;

// The puzzle day a numbered result belongs to, when the numbering is known.
export const dateOfNumber = (g, n) => g.epoch && Number.isInteger(n) ? addDays(g.epoch, n) : null;
export const numberOfDate = (g, d) => g.epoch ? diffDays(g.epoch, d) : null;

export function detectGame(text, candidates) { return (candidates || G).find(g => g.detect.test(text)) || null; }

// Read pasted or shared text. Returns { ok, result, date } or { ok:false, error }.
export function readShare(game, text, today) {
  text = String(text || '').replace(/\r/g, '').slice(0, 4000);
  if (!text.trim()) return { ok: false, error: `Paste the result ${game.name} gives you when you press Share.` };
  const other = G.find(g => g.detect.test(text));
  if (other && other.id !== game.id && !game.custom) return { ok: false, error: `That looks like a ${other.name} result. This league plays ${game.name}.`, other: other.id };
  const r = game.custom || game.detect.test(text) ? game.parse(text, today) : null;
  if (game.custom && !game.pattern) return { ok: false, error: `${game.name} scores are typed in. Press Type it in.` };
  if (!r || !Number.isFinite(r.value)) return { ok: false, error: game.id === 'pips' && /pips/i.test(text) ? 'This league counts the hard Pips puzzle. Share your hard result.' : `Couldn't find a ${game.name} score in that. Paste the whole result from the Share button.` };
  if (r.value < game.min || r.value > game.max) return { ok: false, error: `${r.value.toLocaleString('en-US')} is outside the range ${game.name} can give.` };
  const date = r.date || dateOfNumber(game, r.number);
  if (game.needsDate && !date) return { ok: false, error: `That ${game.name} result has no date on it. Paste the whole result, including the first line.` };
  if (r.date && !isDay(r.date)) return { ok: false, error: 'The date in that result is not a real day.' };
  return { ok: true, date, dated: !!date, result: { value: r.value, failed: !!r.failed, number: r.number ?? null, groups: r.groups, grid: game.id === 'maptap' ? (text.match(/^[^\n]*\d+\s?[^\d\s]+\s+\d+\s?[^\d\s]+.*$/m) || [''])[0].trim().slice(0, 80) : gridOf(text).slice(0, 400) } };
}
export function checkTyped(game, b) {
  const failed = !!b.failed && game.canFail, value = failed ? game.max : Number(b.value);
  if (!Number.isInteger(value) || value < game.min || value > game.max) return { ok: false, error: `Enter a whole number from ${game.min} to ${game.max.toLocaleString('en-US')}.` };
  return { ok: true, result: { value, failed, number: null, grid: '' } };
}
export const todayGuess = () => iso(Date.now());
