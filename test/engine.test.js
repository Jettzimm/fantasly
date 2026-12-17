import test from 'node:test'; import assert from 'node:assert/strict';
import { compute, plan, roundRobin, bracketOrder, cleanRules, lockTime } from '../core/engine.js';
import { addDays, dayIn, zoned } from '../core/dates.js';
const tz = 'America/New_York', start = '2026-10-19';
const L = (n, r) => ({ rules: cleanRules(r, n), start, tz, order: Array.from({ length: n }, (_, i) => 'u' + i) });
const fill = (lg, f) => { const P = plan(lg.rules, lg.order.length, start), out = []; for (const r of [...P.reg, ...P.post]) for (const d of r.days) lg.order.forEach((u, i) => { const p = f(i, d); if (p != null) out.push({ user: u, date: d, points: p, at: zoned(d, 10, tz), source: 'share' }); }); return out; };
const after = lg => zoned(addDays(plan(lg.rules, lg.order.length, start).end, 3), 12, tz);

test('zoned handles DST', () => { assert.equal(dayIn(zoned('2026-11-02', 0, tz), tz), '2026-11-02'); assert.equal(new Date(zoned('2026-11-01', 12, tz)).toISOString(), '2026-11-01T17:00:00.000Z'); assert.equal(new Date(zoned('2026-07-01', 12, tz)).toISOString(), '2026-07-01T16:00:00.000Z'); });
test('round robin: everyone meets everyone once per cycle', () => { for (const n of [2, 3, 4, 5, 8, 11, 12]) { const ids = [...Array(n).keys()], c = n % 2 ? n : n - 1, seen = new Set(); for (const r of roundRobin(ids, c)) { const flat = r.flat().filter(x => x != null); assert.equal(new Set(flat).size, n); for (const [a, b] of r) if (a != null && b != null) seen.add([a, b].sort((x, y) => x - y).join()); } assert.equal(seen.size, n * (n - 1) / 2, 'n=' + n); } });
test('bracket order', () => assert.deepEqual(bracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]));
test('8 weeks weekly + top 4, best player wins', () => {
  const lg = L(8, { matchup: 'weekly', weeks: 8, playoffs: 4 }), v = compute(lg, fill(lg, i => 10 - i), after(lg));
  assert.equal(v.rounds.length, 8); assert.equal(v.champion, 'u0'); assert.equal(v.standings[0].w, 8); assert.equal(v.bracket.rounds.length, 2); assert.equal(v.status, 'done');
  assert.equal(v.standings.reduce((a, s) => a + s.w, 0), 32);
});
test('missed day is 0 and costs the matchup', () => {
  const lg = L(2, { matchup: 'daily', weeks: 1, playoffs: 0 });
  const v = compute(lg, fill(lg, (i, d) => i === 0 && d === start ? null : i === 0 ? 7 : 2), after(lg));
  const m = v.rounds[0].matches[0], me = m.a === 'u0' ? m.A : m.B; assert.equal(me.total, 0); assert.ok(me.cells[0].missed); assert.equal(m.winner, 'u1');
  assert.equal(v.standings[0].user, 'u0'); assert.equal(v.standings[0].missed, 1);
});
test('a score after the noon lock does not count, unless synced and played on time', () => {
  const lg = L(2, { matchup: 'weekly', weeks: 1, playoffs: 0 }), late = lockTime(start, tz) + 60000, now = late + 60000;
  const at = s => compute(lg, [{ user: 'u0', date: start, points: 5, at: late, ...s }], now).rounds[0].matches[0];
  const side = m => m.a === 'u0' ? m.A : m.B;
  assert.equal(side(at({ source: 'share' })).total, 0); assert.equal(side(at({ source: 'sync', playedAt: zoned(start, 20, tz) })).total, 5);
  assert.equal(side(at({ source: 'sync', playedAt: late })).total, 0); assert.equal(side(at({ source: 'share', override: true })).total, 5);
});
test('tournaments of every size crown one champion, byes to top seeds', () => { for (let n = 2; n <= 32; n++) { const lg = L(n, { format: 'tournament', roundDays: 1 }), v = compute(lg, fill(lg, i => 100 - i), after(lg)); assert.equal(v.champion, 'u0', 'n=' + n); const byes = v.bracket.rounds[0].matches.filter(m => m.bye); assert.equal(byes.length, 2 ** Math.ceil(Math.log2(n)) - n); } });
test('dead-even knockout goes to better seed when chosen', () => { const lg = L(4, { format: 'tournament', roundDays: 3, tie: 'seed' }), v = compute(lg, fill(lg, () => 4), after(lg)); assert.equal(v.champion, 'u0'); assert.equal(v.bracket.rounds[0].matches[0].by, 'better seed'); });
test('everyone missing still resolves', () => { const lg = L(5, { weeks: 2, playoffs: 4 }), v = compute(lg, [], after(lg)); assert.equal(v.status, 'done'); assert.ok(v.nobody); const t = compute(L(2, { format: 'tournament', roundDays: 1 }), [], after(lg)); assert.ok(t.nobody); assert.equal(t.champion, null); });
test('points table', () => { const lg = L(3, { matchup: 'table', weeks: 1, playoffs: 2, roundDays: 1 }), v = compute(lg, fill(lg, i => i), after(lg)); assert.equal(v.champion, 'u2'); assert.equal(v.standings[0].pf, 14); });
test('weekends off', () => { const lg = L(4, { matchup: 'daily', weeks: 2, days: 'weekdays', playoffs: 4, roundDays: 3 }), P = plan(lg.rules, 4, start); assert.equal(P.reg.length, 10); assert.deepEqual(P.post[0].days, ['2026-11-02', '2026-11-03', '2026-11-04']); });
test('all sizes x formats run mid-season', () => { for (const n of [2, 3, 5, 6, 7, 10]) for (const matchup of ['daily', 'weekly', 'table']) for (const playoffs of [0, 2, 4, 6, 8]) { const lg = L(n, { matchup, weeks: 3, playoffs, roundDays: 3 }); const s = fill(lg, (i, d) => (i * 7 + +d.slice(-2)) % 5 ? (i * 3 + +d.slice(-2)) % 8 : null); for (let k = -1; k < 40; k += 3) { const now = zoned(addDays(start, k), 15, tz); const v = compute(lg, s.filter(x => x.at <= now), now); assert.ok(['soon', 'live', 'done'].includes(v.status)); assert.ok(v.current >= 0); } assert.ok(compute(lg, s, after(lg)).champion); } });
test('byes do not hurt the tiebreak, head to head settles it, missed ignores byes', () => {
  const lg = L(5, { matchup: 'weekly', weeks: 5, playoffs: 2 }), v = compute(lg, fill(lg, () => 4), after(lg)); assert.equal(new Set(v.standings.map(s => s.per)).size, 1); assert.ok(v.standings.every(s => s.missed === 0));
  const k = L(4, { format: 'tournament', roundDays: 1 }), P = plan(k.rules, 4, start), s = fill(k, (i, d) => d === start || i < 2 ? 9 - i : null); assert.ok(compute(k, s, after(k)).standings.every(x => x.missed === 0));
});
test('withdrawn players give byes and free knockout wins', () => { const lg = { ...L(4, { matchup: 'weekly', weeks: 3, playoffs: 4, roundDays: 1 }), gone: { u0: addDays(start, 7) } }, v = compute(lg, fill(lg, i => 9 - i), after(lg)); assert.equal(v.standings.at(-1).user, 'u0'); assert.equal(v.champion, 'u1'); assert.ok(v.rounds[1].matches.some(m => m.bye)); });
test('sudden death: the next day settles a level knockout, even after the final', () => {
  const lg = L(2, { format: 'tournament', roundDays: 1 }), sc = (d, a, b) => [['u0', a], ['u1', b]].map(([user, points]) => ({ user, date: d, points, at: zoned(d, 10, tz), source: 'share' })), d2 = addDays(start, 1);
  let v = compute(lg, sc(start, 4, 4), zoned(d2, 11, tz)); assert.equal(v.status, 'live'); assert.equal(v.champion, null); assert.ok(v.days.includes(d2)); assert.equal(v.bracket.rounds[0].matches[0].extra[0].day, d2);
  v = compute(lg, [...sc(start, 4, 4), ...sc(d2, 3, 5)], zoned(d2, 11, tz)); assert.equal(v.champion, 'u1'); assert.equal(v.bracket.rounds[0].matches[0].by, 'sudden death');
  const four = L(4, { format: 'tournament', roundDays: 1 }); v = compute(four, fill(four, () => 4).concat([3, 4, 5, 6, 7, 8, 9, 10].flatMap(k => four.order.map(user => ({ user, date: addDays(start, k), points: 4, at: zoned(addDays(start, k), 9, tz), source: 'share' })))), zoned(addDays(start, 14), 12, tz)); assert.equal(v.champion, 'u0');
  const wait = compute(four, fill(four, () => 4).filter(s => s.date === start), zoned(addDays(start, 1), 9, tz)); assert.equal(wait.bracket.rounds[1].days[0], addDays(start, 2)); // the final waits for sudden death
});
test('points table: level on everything shares the title, otherwise best day decides', () => {
  const lg = L(3, { matchup: 'table', weeks: 1, playoffs: 0 }); let v = compute(lg, fill(lg, () => 4), after(lg)); assert.equal(v.co.length, 3);
  v = compute(lg, fill(lg, (i, d) => i === 2 ? (d === start ? 7 : d === addDays(start, 1) ? 1 : 4) : 4), after(lg)); assert.equal(v.co, null); assert.equal(v.champion, 'u2');
});
test('lock hour is the league\'s own', () => { const lg = L(2, { matchup: 'daily', weeks: 1, lock: 0 }), v = compute(lg, [], zoned(addDays(start, 1), 1, tz)); assert.ok(v.rounds[0].matches[0].done); });
