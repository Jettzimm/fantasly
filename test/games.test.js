import test from 'node:test'; import assert from 'node:assert/strict';
import { GAMES, getGame, readShare, detectGame, learnPattern, learnSquares, pointsFor, customGame, numbersIn, dateOfNumber } from '../core/games.js';
const T = '2026-12-16';
const cases = [
  ['wordle', 'Wordle 2,006 4/6*\n\n⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩', 4, 4, '2026-12-16'],
  ['wordle', 'Wordle 2,006 X/6\n\n⬛🟨⬛⬛⬛', 6, 1, '2026-12-16'],
  ['connections', 'Connections\nPuzzle #1284\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪', 1, 7, '2026-12-16'],
  ['connections', 'Connections\nPuzzle #1284\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟦🟩🟦\n🟦🟩🟪🟦\n🟪🟪🟪🟦', 4, 2, '2026-12-16'],
  ['krillion', 'Krillion #154 🦐\n300 points · 3,000 m\n🫧🤡🐟🦑🏮🌟⬛', 300, 300, '2026-12-16'],
  ['maptap', 'www.maptap.gg December 16\n100🎯 90🎉 97🔥 85🌟 63🤨\nFinal score: 828', 828, 828, '2026-12-16'],
  ['mini', 'I solved the 12/16/2026 New York Times Mini Crossword in 0:45!', 45, 255, '2026-12-16'],
  ['strands', 'Strands #1018\n“Theme”\n🔵💡🔵🟡\n🔵🔵', 1, 9, '2026-12-16'],
  ['worldle', '#Worldle #1790 (16.12.2026) 3/6 (100%)\n🟩🟩🟩🟩🟨⬇️', 3, 5, T],
  ['globle', '🌎 Dec 16, 2026 🌍\n🔥 1 | Avg. Guesses: 8\n🟨🟧🟥🟩 = 4\n#globle', 4, 22, '2026-12-16'],
  ['framed', 'Framed #1700\n🎥 🟥 🟥 🟩 ⬛ ⬛ ⬛\nhttps://framed.wtf', 3, 5, null],
  ['contexto', 'I played contexto.me #1550 and got it in 23 guesses.\n🟩🟩\n🟨🟨', 23, 78, T],
  ['queens', 'Queens #960 | 0:45 and flawless\nlnkd.in/queens.', 45, 255, T],
  ['timeguessr', 'TimeGuessr #930 — 43,210/50,000\n🌎🟩🟩', 43210, 43210, null],
  ['quordle', 'Daily Quordle 1787\n5️⃣7️⃣\n🟥9️⃣', 9, 10, T],
  ['waffle', '#waffle1425 3/5\n🟩🟩', 3, 5, null],
  ['crossclimb', 'Crossclimb #960 | 1:05\nlnkd.in/crossclimb.', 65, 235, T],
  ['octordle', 'Daily Octordle #1786\n4️⃣5️⃣\nScore: 60', 60, 53, null],
  ['tradle', '#Tradle #1380 3/6\n🟩🟩🟨', 3, 5, null],
  ['immaculategrid', 'Immaculate Grid 1350 8/9:\nRarity: 120', 8, 9, null],
  ['travle', '#travle #1099 +2\n✅✅🟧', 2, 8, null],
];
for (const [id, text, value, pts, date] of cases) test(`${id}: ${text.split('\n')[0]}`, () => { const g = getGame(id); assert.equal(detectGame(text)?.id, id); const r = readShare(g, text, T); assert.ok(r.ok, r.error); assert.equal(r.result.value, value); assert.equal(g.points(r.result), pts); assert.equal(r.date, date); });
test('wrong game is named', () => assert.match(readShare(getGame('wordle'), cases[4][1], T).error, /Krillion/));
test('garbage rejected', () => { for (const g of GAMES) assert.equal(readShare(g, 'hello 12', T).ok, false, g.id); });
test('impossible scores rejected', () => { assert.equal(readShare(getGame('maptap'), 'www.maptap.gg December 16\nFinal score: 1828', T).ok, false); assert.equal(readShare(getGame('krillion'), 'Krillion #154\n900', T).ok, false); });
test('January result read on Dec 31 lands in the right year', () => assert.equal(readShare(getGame('maptap'), 'www.maptap.gg January 1\nFinal score: 500', '2026-12-31').date, '2027-01-01'));
test('better results are worth more', () => { for (const g of GAMES) { const hi = g.points({ value: g.best ?? (g.time ? 1 : g.max) }), lo = g.points({ value: g.best != null ? (g.best === g.min ? g.max : g.min) : g.time ? g.max : g.min }); assert.ok(hi > lo, g.id); assert.ok(lo >= 1, g.id); assert.equal(hi, g.top, g.id); } });
test('custom game learns where the score is', () => {
  const s = 'Bracket City\nDecember 16, 2026\n\nRank: 🏆 (Mayor)\nTotal Score: 94.0\n🟩🟩', n = numbersIn(s), i = n.findIndex(x => x.text.startsWith('94'));
  const g = customGame({ id: 'c_1', name: 'Bracket City', better: 'high', cap: 100, pattern: learnPattern(s, i) });
  const r = readShare(g, 'Bracket City\nDecember 17, 2026\n\nRank: 🏆 (Mayor)\n❌ Wrong guesses: 3\nTotal Score: 71.0', T); assert.ok(r.ok, r.error); assert.equal(r.result.value, 71);
});
const shapes = [ // sample, number to tap, later result, expected value, failed, number
  ['#Tradle #900 3/6\n🟩🟩⬜', '3', '#Tradle #901 2/6\n🟩🟩', 2, false, 901], ['#Tradle #900 3/6', '3', '#Tradle #903 X/6', 6, true, 903], ['Heardle 901 4/6', '4', 'Heardle 902 1/6', 1, false, 902],
  ['Semantle 901\n✅ 60 Guesses', '60', 'Semantle 902\n✅ 7 Guesses', 7, false, 902], ['Murdle 13 4/5', '4', 'Murdle 14 5/5', 5, false, 14], ['Immaculate Grid 901 8/9:\nRarity: 120', '8', 'Immaculate Grid 902 9/9:\nRarity: 88', 9, false, 902],
  ['Immaculate Grid 901 8/9:\nRarity: 120', '120', 'Immaculate Grid 902 9/9:\nRarity: 88', 88, false, 902], ['Costcodle #40 5/6 🟥', '5', 'Costcodle #41 2/6 🟥', 2, false, 41], ['Flashback 12/16/2026\nI got 7/8', '7', 'Flashback 12/17/2026\nI got 8/8', 8, false, null], ['Score: 12\nStreak: 40', '12', 'Score: 9\nStreak: 41', 9, false, null]];
for (const [a, tap, b, v, f, num] of shapes) test(`custom game: ${b.split('\n')[0]}`, () => { const i = numbersIn(a).findIndex(x => x.text === tap), p = learnPattern(a, i); assert.ok(p); const r = customGame({ id: 'c', name: 'T', better: 'low', cap: 500, pattern: p }).parse(b, T); assert.deepEqual([r.value, !!r.failed, r.number], [v, f, num]); });
test('tapping the number after a slash is refused', () => { const s = '#Tradle #900 3/6'; assert.equal(learnPattern(s, numbersIn(s).findIndex(x => x.text === '6')), null); assert.equal(learnPattern(s, 0), null); });
test('6/6 beats X/6 in custom games', () => { const s = 'Foo #9 3/6', g = customGame({ id: 'c', name: 'Foo', better: 'low', cap: 6, pattern: learnPattern(s, 1) }); assert.equal(g.points(g.parse('Foo #10 6/6', T)), 2); assert.equal(g.points(g.parse('Foo #10 X/6', T)), 1); assert.equal(g.points(g.parse('Foo #10 1/6', T)), g.top); });
test('Spelling Bee ranks and fast Quordles', () => { assert.equal(readShare(getGame('spellingbee'), 'Spelling Bee\nGood Start', T).result.value, 1); assert.equal(readShare(getGame('quordle'), 'Daily Quordle 1787\n3️⃣5️⃣\n6️⃣7️⃣', T).result.value, 19); });
test('Krillion numbering', () => { assert.equal(dateOfNumber(getGame('krillion'), 139), '2026-12-01'); assert.equal(dateOfNumber(getGame('wordle'), 2006), '2026-12-16'); });
test('squares-only, win or lose, and long-clock games', () => {
  const g = customGame({ id: 'c', name: 'Heardle', better: 'low', cap: 6, pattern: learnSquares('Heardle 901\n🔉🟥🟥🟩⬜⬜⬜') }); assert.equal(g.show(readShare(g, 'Heardle 902\n🔉🟥🟩⬜⬜⬜⬜', T).result), '2/6'); assert.ok(readShare(g, 'Heardle 903\n🔉🟥🟥🟥🟥🟥🟥', T).result.failed); assert.equal(learnSquares('no squares'), null);
  const w = customGame({ id: 'w', name: 'W', better: 'win', cap: 1 }); assert.deepEqual([w.points({ value: 1 }), w.points({ value: 0 }), w.top], [2, 1, 2]);
  assert.equal(pointsFor(getGame('mini'), { value: 400 }, { par: 2 }), 200); assert.equal(pointsFor(getGame('mini'), { value: 400 }, { par: 1 }), 1);
  const o = customGame({ id: 'o', name: 'Octordle', better: 'low', cap: 110 }); assert.equal(o.points({ value: 1 }), o.top); assert.match(o.rule, /^110 points for a score of 1/);
});
