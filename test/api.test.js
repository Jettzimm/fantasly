import test from 'node:test'; import assert from 'node:assert/strict';
import { createApp } from '../server.js'; import { zoned, addDays } from '../core/dates.js'; import { numberOfDate, getGame } from '../core/games.js';
const tz = 'America/New_York', MT = {}; let t = zoned('2026-10-19', 9, tz);
const { server, svc } = createApp({ file: ':memory:', now: () => t, shuffle: a => a, remote: { maptap: async n => MT[n.toLowerCase()] || null }, log: { info: m => mails.push(m), error: console.error } }), mails = [];
await new Promise(r => server.listen(0, r)); const base = `http://127.0.0.1:${server.address().port}`; test.after(() => { server.close(); server.closeAllConnections(); });
const client = () => { let cookie = ''; return async (m, p, b, h = {}) => { const r = await fetch(base + '/api' + p, { method: m, headers: { ...(m !== 'GET' && { 'content-type': 'application/json' }), cookie, ...h }, body: m === 'GET' ? undefined : JSON.stringify(b || {}) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { s: r.status, ...(await r.json()) }; }; };
const wordle = (d, n) => `Wordle ${numberOfDate(getGame('wordle'), d).toLocaleString('en-US')} ${n}/6\n\n🟩🟩🟩🟩🟩`;
const A = client(), B = client(), C = client(); let code, key;
test('sign up, create, join, full, start', async () => {
  for (const [c, n] of [[A, 'Ann'], [B, 'Bo'], [C, 'Cy']]) assert.equal((await c('POST', '/signup', { name: n, email: n + '@x.co', password: 'longenough', tz })).s, 200);
  assert.equal((await client()('POST', '/signup', { name: 'Z', email: 'ann@x.co', password: 'longenough' })).s, 409);
  const l = (await A('POST', '/leagues', { game: 'wordle', size: 2, name: 'Feud', tz, rules: { matchup: 'daily', weeks: 1, playoffs: 2, roundDays: 1 } })).league; code = l.code;
  assert.equal((await B('GET', `/leagues/${code}`)).s, 403); assert.equal((await B('POST', `/leagues/${code}/join`)).s, 200); assert.equal((await C('POST', `/leagues/${code}/join`)).s, 409);
  assert.equal((await B('POST', `/leagues/${code}/start`, { start: '2026-10-19' })).s, 403); assert.equal((await A('POST', `/leagues/${code}/start`, { start: '2026-10-19' })).league.status, 'live');
});
test('scores: paste, duplicate, old, future, hidden until you play', async () => {
  assert.equal((await A('POST', '/scores', { text: wordle('2026-10-19', 3) })).saved.points, 5);
  assert.equal((await A('POST', '/scores', { text: wordle('2026-10-19', 2) })).s, 409); assert.equal((await A('POST', '/scores', { text: wordle('2026-10-12', 2) })).s, 409); assert.equal((await A('POST', '/scores', { text: wordle('2026-10-25', 2) })).s, 400);
  const raw = JSON.stringify((await B('GET', `/leagues/${code}`)).league); assert.ok(raw.includes('"hidden":true')); assert.ok(!raw.includes('3/6')); assert.ok(!/"points":5/.test(raw));
  await B('POST', '/scores', { game: 'wordle', value: 4 }); const m = (await B('GET', `/leagues/${code}`)).league.rounds[0].matches[0]; assert.ok(m.done); assert.equal(m[m.a === m.winner ? 'A' : 'B'].total, 5);
});
test('sync key: scoped, corrects typed scores, on-time play counts', async () => {
  key = (await B('POST', '/me/key')).key; const h = { authorization: 'Bearer ' + key }, N = client();
  assert.equal((await N('GET', '/me', null, h)).s, 403); assert.equal((await B('POST', '/sync', { results: [] })).s, 401);
  let r = await N('POST', '/sync', { results: [{ game: 'wordle', date: '2026-10-19', value: 2, playedAt: t }, { game: 'wordle', date: '2026-10-19', value: 9 }, { game: 'maptap', date: '2026-10-19', value: 999 }] }, h);
  assert.deepEqual(r.results.map(x => x.status), ['saved', 'refused', 'refused']); assert.deepEqual(r.games.map(g => g.id), ['wordle']);
  r = await N('POST', '/sync', { text: wordle('2026-10-19', 6) }, h); assert.equal(r.results[0].status, 'kept');
  const m = (await B('GET', `/leagues/${code}`)).league.rounds[0].matches[0]; assert.equal(m[m.a === m.winner ? 'A' : 'B'].total, 6);
});
test('missed day locks as 0 at noon; commissioner can fix; log shows it', async () => {
  t = zoned('2026-10-20', 22, tz); await B('POST', '/scores', { text: wordle('2026-10-20', 5) }); t = zoned('2026-10-21', 13, tz);
  let l = (await A('GET', `/leagues/${code}`)).league; const me = l.me; assert.equal(l.standings.find(s => s.user === me).missed, 1); assert.equal(l.standings.find(s => s.user === me).l, 2);
  assert.equal((await B('POST', `/leagues/${code}/fix`, { user: me, date: '2026-10-20', value: 1 })).s, 403);
  l = (await A('POST', `/leagues/${code}/fix`, { user: me, date: '2026-10-20', value: 1, note: 'phone died' })).league; assert.equal(l.standings.find(s => s.user === me).w, 1); assert.equal(l.log[0].note, 'phone died');
});
test('season ends with a champion; run it back', async () => { t = zoned('2026-10-30', 13, tz); const l = (await A('GET', `/leagues/${code}`)).league; assert.equal(l.status, 'done'); assert.ok(l.nobody); assert.equal((await B('POST', `/leagues/${code}/again`)).league.status, 'lobby'); });
test('strict league refuses typed, custom game works, reset link', async () => {
  const s = 'Bracket City\nTotal Score: 94.0'; const g = (await C('POST', '/games', { name: 'Bracket City', url: 'https://bracket.city', better: 'high', cap: 100, sample: s, pick: 0 })).game; assert.ok(g.custom);
  const l = (await C('POST', '/leagues', { game: g.id, size: 4, name: 'BC', rules: { proof: 'strict' }, tz })).league; assert.equal((await C('POST', '/scores', { game: g.id, value: 50 })).s, 409); assert.equal((await C('POST', '/scores', { text: s.replace('94', '88') })).saved.points, 88);
  assert.equal((await C('POST', '/games', { name: 'X', url: 'javascript:alert(1)', better: 'high', cap: 5 })).s, 400);
  await C('POST', '/forgot', { email: 'cy@x.co' }); const [, u, k] = mails.at(-1).match(/#reset-(\w+)-(\w+)/); const D = client(); assert.equal((await D('POST', '/reset', { user: u, token: 'bad', password: 'newpassword' })).s, 410); assert.equal((await D('POST', '/reset', { user: u, token: k, password: 'newpassword' })).s, 200); assert.equal((await C('GET', '/me')).me, null); assert.equal((await client()('POST', '/login', { email: 'cy@x.co', password: 'newpassword' })).s, 200);
});
test('reused and mismatched puzzles, two keys, yesterday or today, typed edits, seats', async () => {
  t = zoned('2026-11-02', 20, tz); const X = client(), Y = client(), Z = client(); for (const [c, n] of [[X, 'Xi'], [Y, 'Yo'], [Z, 'Zed']]) await c('POST', '/signup', { name: n, email: n + '@y.co', password: 'longenough', tz });
  const mk = async (game, rules, who = [Y]) => { const l = (await X('POST', '/leagues', { game, size: 1 + who.length, name: 'L', tz, rules })).league; for (const w of who) await w('POST', `/leagues/${l.code}/join`); await X('POST', `/leagues/${l.code}/start`, { start: '2026-11-02' }); return l.code; };
  const q = await mk('queens', { format: 'tournament', roundDays: 1 }), f = await mk('framed', { matchup: 'daily', weeks: 1 }), w = await mk('wordle', { matchup: 'daily', weeks: 1, playoffs: 2 });
  assert.equal((await X('POST', '/scores', { game: 'queens', text: 'Queens #300 | 0:09' })).s, 409);
  await X('POST', '/scores', { game: 'framed', text: 'Framed #900\n🎥 🟥 🟩' }); await Y('POST', '/scores', { game: 'framed', text: 'Framed #700\n🎥 🟩' });
  assert.ok((await X('GET', `/leagues/${f}`)).league.rounds[0].matches[0].A.cells[0].odd);
  await X('POST', '/scores', { game: 'wordle', value: 4 }); assert.equal((await X('POST', '/scores', { game: 'wordle', value: 3 })).saved.show, '3/6');
  const k1 = (await X('POST', '/me/key', { from: 'browser' })).key, k2 = await X('POST', '/me/key', { from: 'phone' }); for (const k of [k1, k2.key]) assert.equal((await client()('POST', '/sync', {}, { authorization: 'Bearer ' + k })).s, 200); assert.equal(k2.me.keys.length, 2);
  await X('DELETE', '/me/key', { id: k2.me.keys[0].id }); assert.equal((await client()('POST', '/sync', {}, { authorization: 'Bearer ' + k1 })).s, 401);
  t = zoned('2026-11-04', 9, tz); assert.equal((await X('POST', '/scores', { game: 'framed', text: 'Framed #900\n🎥 🟩' })).s, 409); const a = await X('POST', '/scores', { game: 'framed', text: 'Framed #901\n🎥 🟩' }); assert.deepEqual(a.ask, ['2026-11-03', '2026-11-04']); assert.equal((await X('POST', '/scores', { game: 'framed', date: '2026-11-03', text: 'Framed #901\n🎥 🟩' })).saved.date, '2026-11-03');
  // locked day can't be improved by a late sync
  const h = { authorization: 'Bearer ' + k2.key }; assert.equal((await client()('POST', '/sync', { results: [{ game: 'wordle', date: '2026-11-02', value: 1, playedAt: t }] }, h)).results[0].status, 'kept');
  // removal is logged and reversible
  let l = (await X('POST', `/leagues/${w}/fix`, { user: k2.me.id, date: '2026-11-02', remove: true, note: 'oops' })).league; assert.ok(l.log[0].removed); l = (await X('POST', `/leagues/${w}/fix`, { user: k2.me.id, date: '2026-11-02', undo: true })).league; assert.equal(l.log.length, 0);
  // replacement takes over the record
  const yid = l.members.find(m => m.name === 'Yo').id; assert.equal((await Z('POST', `/leagues/${f}/join`)).s, 409); await X('POST', `/leagues/${f}/seat`, { user: yid, open: true }); assert.equal((await Z('GET', `/invite/${f}`)).invite.seat, 'Yo'); l = (await Z('POST', `/leagues/${f}/join`)).league; assert.deepEqual(l.members.map(m => m.name).sort(), ['Xi', 'Zed']); assert.equal(l.standings.find(s => s.user === l.me).w, 1); assert.equal((await Y('GET', `/leagues/${f}`)).s, 403);
  // withdrawal and handing over
  await X('POST', `/leagues/${w}/owner`, { user: yid }); l = (await X('POST', `/leagues/${w}/leave`)).league; assert.ok(l.members.find(m => m.name === 'Xi').gone); t = zoned('2026-11-20', 9, tz); l = (await Y('GET', `/leagues/${w}`)).league; assert.equal(l.champion, yid);
});
test('two time zones, bookmark in strict leagues, growing ranks, reopen, rematch with everyone', async () => {
  t = zoned('2026-12-01', 9, tz); const X = client(), Y = client(); for (const [c, n] of [[X, 'Kit'], [Y, 'Lee']]) await c('POST', '/signup', { name: n, email: n + '@z.co', password: 'longenough', tz });
  const mk = async (game, z, rules, start) => { const l = (await X('POST', '/leagues', { game, size: 2, name: 'League', tz: z, rules })).league; await Y('POST', `/leagues/${l.code}/join`); await X('POST', `/leagues/${l.code}/start`, { start }); return l.code; };
  await mk('wordle', tz, { matchup: 'daily', weeks: 1 }, '2026-12-01'); const la = await mk('wordle', 'America/Los_Angeles', { matchup: 'daily', weeks: 1 }, '2026-12-01');
  t = zoned('2026-12-02', 13, tz); assert.equal((await X('POST', '/scores', { text: wordle('2026-12-01', 3), league: la })).saved.date, '2026-12-01');
  const l1 = (await X('GET', `/leagues/${la}`)).league, m = l1.rounds[0].matches[0]; assert.equal((m.a === l1.me ? m.A : m.B).total, 5);
  const st = await mk('connections', tz, { proof: 'strict', matchup: 'table', weeks: 1, playoffs: 0 }, '2026-12-02'); assert.equal((await X('POST', '/scores', { nyt: { game: 'connections', date: '2026-12-02', value: 0 } })).s, 409);
  await mk('spellingbee', tz, {}, '2026-12-02'); await X('POST', '/scores', { game: 'spellingbee', text: 'Spelling Bee\nGreat' }); assert.equal((await X('POST', '/scores', { game: 'spellingbee', text: 'Spelling Bee\nGenius' })).saved.show, 'Genius'); assert.equal((await X('POST', '/scores', { game: 'spellingbee', text: 'Spelling Bee\nNice' })).s, 409);
  const r = (await X('POST', `/leagues/${st}/reopen`)).league; assert.equal(r.status, 'lobby'); assert.equal(r.size, 3); await X('POST', `/leagues/${st}/start`, { start: '2026-12-02' });
  await Y('POST', '/scores', { text: 'Connections\nPuzzle #' + numberOfDate(getGame('connections'), '2026-12-02') + '\n🟨🟨🟨🟨\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪' });
  t = zoned('2026-12-20', 9, tz); const n1 = (await X('POST', `/leagues/${st}/again`)).league, n2 = (await Y('POST', `/leagues/${st}/again`)).league; assert.equal(n1.code, n2.code); assert.equal(n1.members.length, 2); assert.equal(n1.name, 'League 2'); assert.equal((await X('POST', `/leagues/${la}/reopen`)).s, 409);
});
test('no peeking then editing; withdrawing keeps a decided result', async () => {
  t = zoned('2027-01-04', 9, tz); const X = client(), Y = client(); for (const [c, n] of [[X, 'Pia'], [Y, 'Quy']]) await c('POST', '/signup', { name: n, email: n + '@w.co', password: 'longenough', tz });
  const l = (await X('POST', '/leagues', { game: 'wordle', size: 2, name: 'W', tz, rules: { matchup: 'daily', weeks: 1, playoffs: 0 } })).league; await Y('POST', `/leagues/${l.code}/join`); await X('POST', `/leagues/${l.code}/start`, { start: '2027-01-04' });
  await Y('POST', '/scores', { game: 'wordle', value: 6 }); assert.equal((await Y('POST', '/scores', { game: 'wordle', value: 5 })).s, 200); await X('POST', '/scores', { game: 'wordle', value: 3 });
  assert.equal((await Y('POST', '/scores', { game: 'wordle', value: 2 })).s, 409); assert.equal((await Y('POST', '/scores', { text: wordle('2027-01-04', 1) })).s, 409);
  await Y('POST', `/leagues/${l.code}/leave`); const v = (await X('GET', `/leagues/${l.code}`)).league; assert.equal(v.standings[0].user, v.me); assert.equal(v.standings[0].w, 1);
});
test('MapTap: linked by username, checked live, only linked scores count', async () => {
  t = zoned('2027-02-01', 9, tz); const X = client(), Y = client(); for (const [c, n] of [[X, 'Ada'], [Y, 'Ben']]) await c('POST', '/signup', { name: n, email: n + '@m.co', password: 'longenough', tz });
  MT['ada maps'] = { id: 'A1', name: 'Ada Maps', scores: {} }; MT.benny = { id: 'B1', name: 'Benny', scores: { '2027-01-31': { value: 990, rounds: [] } } }; MT.shy = { id: 'S1', name: 'shy', hidden: true, scores: {} };
  const l = (await X('POST', '/leagues', { game: 'maptap', size: 2, name: 'Maps', tz, rules: { matchup: 'daily', weeks: 1, playoffs: 0 } })).league; assert.equal(l.rules.proof, 'linked'); await Y('POST', `/leagues/${l.code}/join`);
  assert.match((await X('POST', `/leagues/${l.code}/start`, { start: '2027-02-01' })).error, /Ada, Ben still need to link MapTap/);
  assert.equal((await X('POST', '/link', { game: 'maptap', username: 'nobody' })).s, 404); assert.equal((await X('POST', '/link', { game: 'maptap', username: 'shy' })).s, 409);
  await X('POST', '/link', { game: 'maptap', username: 'Ada Maps' }); assert.equal((await Y('POST', '/link', { game: 'maptap', username: 'ada maps' })).s, 409); await Y('POST', '/link', { game: 'maptap', username: 'Benny' });
  assert.equal((await X('POST', `/leagues/${l.code}/start`, { start: '2027-02-01' })).league.status, 'live');
  await X('POST', '/scores', { text: 'www.maptap.gg February 1\n100🎯\nFinal score: 999' }); let v = (await X('GET', `/leagues/${l.code}`)).league; const side = (v, u) => { const m = v.rounds[0].matches[0]; return m.a === u ? m.A : m.B; }; assert.equal(side(v, v.me).total, 0); assert.equal(side(v, v.me).cells[0].claim.show, '999');
  MT['ada maps'].scores['2027-02-01'] = { value: 812, rounds: [90, 80, 70, 80, 88] }; MT.benny.scores['2027-02-01'] = { value: 700, rounds: [] }; t += 600000;
  assert.deepEqual(await svc.poll(() => {}), { asked: 2, saved: 2 }); v = (await X('GET', `/leagues/${l.code}`)).league; assert.equal(side(v, v.me).total, 812); assert.equal(v.rounds[0].matches[0].winner, v.me); assert.deepEqual(await svc.poll(() => {}), { asked: 0, saved: 0 });
  t = zoned('2027-02-03', 13, tz); MT.benny.scores['2027-02-02'] = { value: 1000, rounds: [] }; await svc.poll(() => {}); v = (await Y('GET', `/leagues/${l.code}`)).league; const m2 = v.rounds[1].matches[0]; assert.equal((m2.a === v.me ? m2.A : m2.B).total, 0); // played after the lock
});
test("Krillion: must be the commissioner's friend, scores come from that friends list", async () => {
  t = zoned('2027-03-01', 9, tz); const X = client(), Y = client(), Z = client(); for (const [c, n] of [[X, 'Cap'], [Y, 'Dee'], [Z, 'Eli']]) await c('POST', '/signup', { name: n, email: n + '@k.co', password: 'longenough', tz });
  assert.equal((await X('POST', '/leagues', { game: 'krillion', size: 2, name: 'P', tz, rules: {} })).league.rules.proof, 'strict');
  const l = (await X('POST', '/leagues', { game: 'krillion', size: 3, name: 'Deep', tz, rules: { proof: 'linked', matchup: 'table', weeks: 1, playoffs: 0 } })).league; for (const c of [Y, Z]) await c('POST', `/leagues/${l.code}/join`);
  const key = async c => ({ authorization: 'Bearer ' + (await c('POST', '/me/key')).key }), hx = await key(X), hy = await key(Y), N = client(), list = (date, o) => ({ game: 'krillion', date, rows: Object.entries(o).map(([username, score]) => ({ username, score, self: username === 'CaptainK' })) });
  await Y('POST', '/link', { game: 'krillion', username: 'deedives' }); await Z('POST', '/link', { game: 'krillion', username: 'eel_eli' });
  await N('POST', '/friends', list('2027-03-01', { CaptainK: null, DeeDives: null }), hx);
  assert.match((await X('POST', `/leagues/${l.code}/start`, { start: '2027-03-01' })).error, /^Eli still needs to link Krillion and be your friend/);
  await N('POST', '/friends', list('2027-03-01', { CaptainK: null, DeeDives: null, eel_eli: null }), hx); assert.equal((await X('POST', `/leagues/${l.code}/start`, { start: '2027-03-01' })).league.status, 'live');
  t += 3600000; assert.equal((await N('POST', '/friends', list('2027-03-01', { CaptainK: 410, DeeDives: 300, eel_eli: null, stranger: 700 }), hx)).scores, 1);
  await N('POST', '/friends', { game: 'krillion', date: '2027-03-01', rows: [{ username: 'eel_eli', score: 0 }] }, hy); // only the commissioner's list counts
  const v = (await X('GET', `/leagues/${l.code}`)).league, tot = n => v.rounds[0].table.find(s => s.user === v.members.find(m => m.name === n).id); assert.equal(tot('Cap').total, 410); assert.equal(tot('Dee').total, 300); assert.ok(tot('Eli').cells[0].waiting);
  assert.equal((await N('POST', '/friends', list('2027-02-20', {}), hx)).s, 409); assert.equal((await X('POST', '/friends', list('2027-03-01', {}))).s, 401);
});
test('extension zip and pages serve; traversal does not', async () => { const z = await fetch(base + '/extension.zip'); assert.equal(Buffer.from(await z.arrayBuffer()).subarray(0, 2).toString(), 'PK'); for (const p of ['/..%2fserver.js', '/core/../server.js', '/package.json', '/data']) assert.equal((await fetch(base + p)).status, 404, p); });
test('the site says whether it can send email', async () => { assert.equal((await (await fetch(base + '/config.json')).json()).mail, false); });
