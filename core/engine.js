// League engine. Everything shown (schedule, results, standings, bracket) is worked out
// from the rules, the members and their scores, so a corrected score corrects everything after it.
import { addDays, dayIn, isWeekend, zoned } from './dates.js';

export const LOCK_HOUR = 12; // unless a league picks another hour, a day's scores can come in until noon the next day
export const lockTime = (day, tz, hour = LOCK_HOUR) => zoned(addDays(day, 1), hour, tz);
export const lockWords = h => h === 0 ? 'midnight' : h === 9 ? '9 am the next day' : 'noon the next day';

export const SIZES = { min: 2, max: 32 };
export const DEFAULT_RULES = { format: 'season', matchup: 'weekly', weeks: 8, playoffs: 4, roundDays: 7, days: 'all', scoring: 'total', proof: 'open', hide: true, lock: 12, par: 1, tie: 'extra', seeding: 'random' };

export function cleanRules(r = {}, size = 32) {
  const pick = (v, list, d) => list.includes(v) ? v : d, D = DEFAULT_RULES;
  const out = {
    format: pick(r.format, ['season', 'tournament'], D.format),
    matchup: pick(r.matchup, ['daily', 'weekly', 'table'], D.matchup),
    weeks: Math.min(26, Math.max(1, Math.round(+r.weeks) || D.weeks)),
    playoffs: pick(+r.playoffs, [0, 2, 4, 6, 8, 16], D.playoffs),
    roundDays: pick(+r.roundDays, [1, 3, 5, 7], D.roundDays),
    days: pick(r.days, ['all', 'weekdays'], D.days),
    scoring: pick(r.scoring, ['total', 'days'], D.scoring),
    proof: pick(r.proof, ['open', 'strict', 'linked'], D.proof),
    hide: r.hide !== false,
    lock: pick(r.lock == null ? 12 : +r.lock, [0, 9, 12], D.lock), par: pick(+r.par, [1, 2, 4], D.par),
    tie: pick(r.tie, ['extra', 'seed'], D.tie), seeding: pick(r.seeding, ['random', 'joined'], D.seeding),
  };
  out.playoffs = [16, 8, 6, 4, 2, 0].find(p => p <= Math.min(out.playoffs, size));
  return out;
}

const playable = (d, rules) => rules.days === 'all' || !isWeekend(d);
function takeDays(from, n, rules) { const out = []; for (let d = from; out.length < n; d = addDays(d, 1)) if (playable(d, rules)) out.push(d); return out; }

// Circle method. An odd group gets one bye per round.
export function roundRobin(ids, rounds) {
  const a = ids.length % 2 ? [...ids, null] : [...ids], n = a.length, out = [];
  for (let r = 0; r < rounds; r++) {
    const rot = [a[0], ...a.slice(1).map((_, i, s) => s[(i + r) % s.length])], lap = Math.floor(r / (n - 1));
    out.push(Array.from({ length: n / 2 }, (_, i) => (r + lap) % 2 ? [rot[n - 1 - i], rot[i]] : [rot[i], rot[n - 1 - i]]));
  }
  return out;
}
// Seeds in bracket order, e.g. 8 -> 1v8, 4v5, 2v7, 3v6, so the top two can only meet in the final.
export function bracketOrder(size) { let o = [1]; while (o.length < size) o = o.flatMap(s => [s, o.length * 2 + 1 - s]); return o; }
const ROUND_NAME = left => ({ 1: 'Final', 2: 'Semifinals', 4: 'Quarterfinals' }[left] || `Round of ${left * 2}`);

export function plan(rules, size, start) {
  const reg = [], post = []; let next = start;
  if (rules.format === 'season') {
    const end = addDays(start, rules.weeks * 7);
    for (let w = 0; w < rules.weeks; w++) {
      const days = Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)).filter(d => playable(d, rules));
      if (rules.matchup === 'daily') days.forEach((d, i) => reg.push({ label: `Day ${reg.length + 1}`, week: w + 1, days: [d] }));
      else reg.push({ label: `Week ${w + 1}`, week: w + 1, days });
    }
    next = end;
  }
  const entrants = rules.format === 'tournament' ? size : Math.min(rules.playoffs, size);
  if (entrants > 1) for (let left = 2 ** Math.ceil(Math.log2(entrants)) / 2; left >= 1; left /= 2) {
    const days = takeDays(next, rules.roundDays, rules);
    post.push({ label: ROUND_NAME(left), days }); next = addDays(days.at(-1), 1);
  }
  const all = [...reg, ...post];
  return { reg, post, end: all.at(-1).days.at(-1), entrants: entrants > 1 ? entrants : 0 };
}

/* league: { rules, start, tz, order:[userId] }
   scores: [{ user, date, points, at, playedAt, source, override }]
   viewer: results the viewer should not see yet are passed in as { hidden: true } */
export function compute(league, scores, now) {
  const { rules, start, tz, order, gone = {} } = league, P = plan(rules, order.length, start), today = dayIn(now, tz);
  const map = new Map(); for (const s of scores) map.set(s.user + '|' + s.date, s);
  const lock = {}; const shut = d => lock[d] ??= lockTime(d, tz, rules.lock), locked = d => now >= shut(d);
  // A synced result carries the time it was played, so it can arrive late as long as it was played on time.
  const valid = (s, d, roundEnd) => s && (s.override || s.hidden || s.at <= shut(d) ||
    (s.source === 'sync' && s.playedAt && s.playedAt <= shut(d) && s.at <= shut(roundEnd)));
  const cell = (u, d, roundEnd) => {
    const s = map.get(u + '|' + d);
    if (s?.pending) return { ...(locked(d) ? { missed: true, points: 0 } : { waiting: true }), claim: s.claim }; // pasted, but the linked account hasn't confirmed it
    if (valid(s, d, roundEnd)) return s.hidden ? { hidden: true } : s;
    return locked(d) ? { missed: true, points: 0 } : d <= today ? { waiting: true } : { future: true };
  };
  function side(u, days) {
    const cells = days.map(d => cell(u, d, days.at(-1)));
    return { user: u, cells, total: cells.reduce((a, c) => a + (c.points || 0), 0), best: Math.max(0, ...cells.map(c => c.points || 0)), settled: cells.every(c => c.points != null) };
  }
  const left = (u, days) => u != null && gone[u] && gone[u] <= days[0]; // withdrawn before this round began
  function match(a, b, days, knockout) {
    if (left(a, days)) a = null; if (left(b, days)) b = null;
    const m = { a, b, days };
    if (a == null || b == null) return { ...m, bye: true, done: knockout, winner: knockout ? a ?? b : null };
    const A = side(a, days), B = side(b, days);
    A.won = B.won = 0; A.cells.forEach((c, i) => { const x = c.points, y = B.cells[i].points; if (x != null && y != null) x > y ? A.won++ : y > x && B.won++; });
    const done = days.every(locked) || (A.settled && B.settled);
    const main = rules.scoring === 'days' ? 'won' : 'total', alt = main === 'won' ? 'total' : 'won';
    A.score = A[main]; B.score = B[main];
    let winner = null, by = null, extra = null;
    const beat = (x, y, why) => { winner = x > y ? a : b; by = why; };
    if (done) if (A[main] !== B[main]) beat(A[main], B[main], null); else if (knockout && A[alt] !== B[alt]) beat(A[alt], B[alt], alt === 'won' ? 'more days won' : 'more total points');
    // Sudden death: a dead-even knockout is settled by the next day's scores, up to three times. Then best day, then seed.
    if (done && knockout && winner == null) {
      if (rules.tie === 'extra' && A.total + B.total > 0) { extra = []; for (let d = days.at(-1); extra.length < 3 && winner == null;) { do d = addDays(d, 1); while (!playable(d, rules)); const x = cell(a, d, d), y = cell(b, d, d), set = x.points != null && y.points != null; extra.push({ day: d, a: x, b: y }); if (!set) return { ...m, A, B, extra, done: false, winner: null, tie: false }; if (x.points !== y.points) beat(x.points, y.points, 'sudden death'); } }
      if (winner == null && A.best !== B.best) beat(A.best, B.best, 'best single day');
      if (winner == null) by = 'better seed';
    }
    return { ...m, A, B, done, winner, by, extra, tie: done && winner == null };
  }
  const live = days => days.at(0) <= today && !days.every(locked);

  // Regular season
  const pairs = rules.matchup === 'table' ? null : roundRobin(order, P.reg.length);
  const rounds = P.reg.map((r, i) => {
    if (pairs) { const ms = pairs[i].map(([a, b]) => match(a, b, r.days, false)); return { ...r, i, matches: ms, done: r.days.every(locked) || ms.every(m => m.bye || m.done), live: live(r.days) }; }
    const sides = order.map(u => side(u, r.days));
    return { ...r, i, table: sides, done: r.days.every(locked) || sides.every(s => s.settled), live: live(r.days) };
  });
  const rec = Object.fromEntries(order.map(u => [u, { user: u, w: 0, l: 0, t: 0, pf: 0, pa: 0, vs: {}, played: 0, missed: 0, best: null, form: [] }]));
  for (const r of rounds) {
    if (r.matches) for (const m of r.matches) if (!m.bye && m.done) {
      const a = rec[m.a], b = rec[m.b];
      a.pf += m.A.total; b.pf += m.B.total; a.pa += m.B.total; b.pa += m.A.total; const pa = m.tie ? .5 : m.winner === m.a ? 1 : 0; a.vs[m.b] = (a.vs[m.b] || 0) + pa; b.vs[m.a] = (b.vs[m.a] || 0) + 1 - pa;
      if (m.tie) { a.t++; b.t++; a.form.push('T'); b.form.push('T'); }
      else { const [w, l] = m.winner === m.a ? [a, b] : [b, a]; w.w++; l.l++; w.form.push('W'); l.form.push('L'); }
    }
    if (r.table) for (const s of r.table) rec[s.user].pf += s.total;
    if (r.table && r.done) { const top = Math.max(...r.table.map(s => s.total)); for (const s of r.table) if (s.total === top && top > 0) rec[s.user].w++; }
  }
  const pct = r => { const g = r.w + r.l + r.t; return g ? (r.w + r.t / 2) / g : 0; };
  // Win rate, then points per matchup (so a bye doesn't hurt you), then results between the tied players.
  const table = rules.matchup === 'table', row = Object.values(rec).map(r => ({ ...r, pct: pct(r), per: r.pf / Math.max(1, r.w + r.l + r.t), gone: gone[r.user] || null }));
  const main = (a, b) => !!a.gone - !!b.gone || (table ? b.pf - a.pf || b.w - a.w : b.pct - a.pct || b.per - a.per);
  for (const r of row) { r.h2h = table ? 0 : row.filter(x => x !== r && main(x, r) === 0).reduce((t, x) => t + (r.vs[x.user] || 0) - (x.vs[r.user] || 0), 0); const c = rounds.flatMap(q => (q.table || []).filter(x => x.user === r.user).flatMap(x => x.cells)); r.top = Math.max(0, ...c.map(x => x.points || 0)); r.miss = c.filter(x => x.missed).length; }
  const full = (a, b) => main(a, b) || b.h2h - a.h2h || (table ? b.top - a.top || a.miss - b.miss : 0);
  const standings = row.sort((a, b) => full(a, b) || order.indexOf(a.user) - order.indexOf(b.user));
  const regDone = rounds.every(r => r.done);

  // Playoffs or tournament
  let bracket = null, champion = null, co = null, nobody = false;
  if (P.entrants) {
    const seeds = rules.format === 'tournament' ? order : regDone ? standings.filter(s => !s.gone).slice(0, P.entrants).map(s => s.user) : null;
    const size = 2 ** Math.ceil(Math.log2(P.entrants)), o = bracketOrder(size);
    const seedOf = u => seeds ? seeds.indexOf(u) + 1 : 0;
    let slots = o.map(s => s <= P.entrants ? { seed: s, user: seeds ? seeds[s - 1] ?? null : undefined } : { seed: s, user: null });
    let after = null; // last day the round before this one needed, sudden death included
    bracket = { seeds, rounds: P.post.map((plan_, ri) => {
      const r = after && after >= plan_.days[0] ? { ...plan_, days: takeDays(addDays(after, 1), rules.roundDays, rules) } : plan_;
      const ms = []; const nextSlots = [];
      for (let i = 0; i < slots.length; i += 2) {
        const x = slots[i], y = slots[i + 1];
        let m;
        if (x.user === undefined || y.user === undefined) m = { tbd: true, a: x.user, b: y.user, seedA: x.seed, seedB: y.seed, days: r.days, bye: x.user === null || y.user === null };
        else { m = match(x.user, y.user, r.days, true); if (!m.bye && m.done && m.by === 'better seed') m.winner = seedOf(m.a) < seedOf(m.b) ? m.a : m.b; m.tie = false; m.seedA = seedOf(m.a) || x.seed; m.seedB = seedOf(m.b) || y.seed; }
        ms.push(m); nextSlots.push({ user: m.done ? m.winner : undefined, seed: null });
      }
      slots = nextSlots; after = [r.days.at(-1), ...ms.flatMap(m => (m.extra || []).map(x => x.day))].sort().at(-1);
      return { ...r, i: rounds.length + ri, stage: 'playoff', matches: ms, done: ms.every(m => m.done), live: live(r.days) };
    }) };
    const f = bracket.rounds.at(-1), fm = f.matches[0]; champion = slots[0].user ?? null;
    if (f.done && (champion == null || (fm.A && fm.A.total + fm.B.total === 0))) { champion = null; nobody = true; } // nobody turned up for the final
  } else if (regDone) {
    if (standings.every(s => !s.pf)) nobody = true;
    else { champion = standings[0].user; const level = standings.filter(s => full(s, standings[0]) === 0); if (level.length > 1) co = level.map(s => s.user); }
  }

  const all = [...rounds, ...(bracket?.rounds || [])];
  // Personal numbers, from days that counted: byes and days after a knockout are left out.
  const by = Object.fromEntries(standings.map(s => [s.user, s]));
  for (const r of all) for (const x of r.table || r.matches.flatMap(m => [m.A, m.B])) if (x) x.cells.forEach((c, i) => { const s = by[x.user]; if (c.missed) s.missed++; else if (c.points != null) { s.played++; s.sum = (s.sum || 0) + c.points; if (!s.best || c.points > s.best.points) s.best = { points: c.points, show: c.show, date: r.days[i] }; } });
  for (const s of standings) { s.avg = s.played ? s.sum / s.played : 0; delete s.vs; delete s.miss; }
  const over = champion != null || nobody;
  const current = over ? all.at(-1) : all.find(r => r.days.includes(today)) || all.find(r => !r.done && r.days[0] <= today) || all.find(r => !r.done) || all.at(-1);
  return { today, start, end: all.at(-1).days.at(-1), rounds, bracket, standings, champion, co, nobody, regDone, current: current.i, days: [...new Set(all.flatMap(r => [...r.days, ...(r.matches || []).flatMap(m => (m.extra || []).map(x => x.day))]))], status: over ? 'done' : today < start ? 'soon' : 'live' };
}

// One plain sentence per rule, used in setup, the lobby and the rules tab.
export function describe(rules, size) {
  const n = { 1: 'one day', 3: 'three days', 5: 'five days', 7: 'a week' }[rules.roundDays], out = [];
  const how = rules.scoring === 'days' ? 'Whoever wins more days takes the matchup.' : 'Whoever has more points takes the matchup.';
  if (rules.format === 'tournament') {
    const r = Math.ceil(Math.log2(size)), byes = 2 ** r - size;
    out.push(`Single elimination, ${r} round${r > 1 ? 's' : ''}. Each round lasts ${n}.`);
    if (rules.roundDays > 1) out.push(how);
    out.push(rules.tie === 'extra' ? 'A tie goes to sudden death: the next day decides it, and the following round waits.' : 'A dead-even tie goes to the better seed.');
    out.push(`${rules.seeding === 'joined' ? 'Seeds follow the order people joined.' : 'Seeds are drawn at random.'}${byes ? ` The top ${byes === 1 ? 'seed gets' : `${byes} seeds get`} a first-round bye.` : ''}`);
  } else {
    const w = `${rules.weeks} week${rules.weeks > 1 ? 's' : ''}`;
    if (rules.matchup === 'table') out.push(`Everyone against everyone for ${w}. Every point you score counts.`);
    else out.push(rules.matchup === 'daily' ? `A new opponent every day for ${w}.` : `A new opponent every week for ${w}. ${how}`);
    if (rules.matchup !== 'table' && size % 2) out.push('With an odd number of players, one person has a bye each round.');
    const p = Math.min(rules.playoffs, size);
    out.push(p > 1 ? `Then the top ${p} go to knockout playoffs, ${n} per round.${rules.tie === 'extra' ? ' A tie there goes to sudden death the next day.' : ''}` : rules.matchup === 'table' ? 'No playoffs. Most points wins, then weeks won, best single day and fewest missed. Still level? They share it.' : 'No playoffs. First place in the standings wins.');
  }
  if (rules.days === 'weekdays') out.push('Weekends off.');
  return out;
}
