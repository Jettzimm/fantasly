// Reads your finished puzzles from NYT's own saved-game data, using the sign-in this browser already has.
// NYT does not publish or support this data feed, so if they change it, this file is the one to update.
const NYT = 'https://www.nytimes.com';
export const SOURCES = { wordle: ['wordle', 'wordleV2'], connections: ['connections', 'connections'], mini: ['crossword_mini', 'crossword_mini'], spellingbee: [null, 'spelling_bee'] };
const RANKS = ['Beginner', 'Good Start', 'Moving Up', 'Good', 'Solid', 'Nice', 'Great', 'Amazing', 'Genius', 'Queen Bee'];

export function readState(game, d, ts) {
  const at = Number.isFinite(ts) && ts > 1.6e9 ? (ts > 1e12 ? ts : ts * 1000) : null;
  if (!d) return null;
  if (game === 'wordle') { if (d.status !== 'WIN' && d.status !== 'FAIL') return null; const n = (d.boardState || []).filter(Boolean).length || d.currentRowIndex; return { value: d.status === 'WIN' ? n : 6, failed: d.status === 'FAIL', playedAt: at }; }
  if (game === 'connections') {
    if (!d.puzzleComplete && !d.puzzleWon) return null;
    const right = (d.guesses || []).filter(g => Array.isArray(g.cards) && g.cards.length === 4 && g.cards.every(c => c.level != null && c.level === g.cards[0].level)).length;
    return { value: d.puzzleWon ? d.mistakes ?? 0 : 4, failed: !d.puzzleWon, groups: d.puzzleWon ? 4 : right, playedAt: at };
  }
  if (game === 'mini') { if (!(d.firstSolve > 0) || ('firstSolveDate' in d && d.firstSolveDate == null) || d.firstSolveUsedAid || d.revealed || !(d.playTimeSeconds > 0)) return null; return { value: Math.round(d.playTimeSeconds), failed: false, playedAt: d.firstSolve > 1.6e9 ? d.firstSolve * 1000 : at }; }
  if (game === 'spellingbee') { const i = RANKS.indexOf(d.rank); return i < 0 || d.isRevealed ? null : { value: i, failed: false, playedAt: at }; }
  return null;
}
async function get(path) {
  const r = await fetch(NYT + path, { credentials: 'include', headers: { accept: 'application/json' } });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('signed out'), { signedOut: true });
  if (!r.ok) throw new Error(`NYT answered ${r.status}`);
  return r.json();
}
const day = n => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function readNyt(game) {
  const [arch, api] = SOURCES[game], dates = new Map(), first = day(-7), last = day(0);
  let q = '';
  if (arch) {
    const list = await get(`/svc/games/v1/archive/${arch}/${first}/${last}`);
    for (const p of Array.isArray(list) ? list : list.results || []) { const id = Number(p.id ?? p.puzzle_id), d = String(p.print_date).slice(0, 10); if (Number.isFinite(id) && ![...dates.values()].includes(d)) dates.set(id, d); }
    if (!dates.size) return []; q = '?puzzle_ids=' + [...dates.keys()].join(',');
  }
  const data = await get(`/svc/games/state/${api}/latests${q}`), out = [];
  for (const s of data.states || []) {
    const date = dates.get(Number(s.puzzle_id)) || (arch ? null : String(s.print_date || '').slice(0, 10)); if (!date || date < first) continue;
    const r = readState(game, s.game_data, s.timestamp); if (r) out.push({ game, date, ...r });
  }
  return out;
}
