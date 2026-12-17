// The whole app behind one function: handle(method, path, body, userId).
// The server runs it on SQLite; the browser demo runs the same code on an in-memory store.
import { GAMES, getGame, readShare, checkTyped, detectGame, learnPattern, dateOfNumber, learnSquares, pointsFor, ruleFor } from './games.js';
import { compute, plan, cleanRules, describe, lockTime, lockWords, SIZES } from './engine.js';
import { LINKS, linkable, defaultProof } from './links.js';
import { addDays, dayIn, diffDays, isDay, validTz, hourIn } from './dates.js';

export class Oops extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const need = (ok, msg, status = 400) => { if (!ok) throw new Oops(status, msg); };
const text = (v, max, name) => { v = String(v ?? '').replace(/[\u0000-\u001f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim(); need(v, `Add ${name}.`); need([...v].length <= max, `Keep ${name} under ${max + 1} characters.`); return v; };
const SRC = { friend: 3, sync: 3, share: 2, bookmark: 1.5, typed: 1 }, STRICT = new Set(['sync', 'share', 'friend']);
const COLORS = ['#e0262e', '#1f4fd8', '#0f8a5f', '#a03bb0', '#d9730d', '#0b8296', '#c2276f', '#5b4bd0', '#6d7a12', '#8a4b2a'];

export function createService({ store, now = Date.now, auth, mail = async () => {}, shuffle, remote = {} }) {
  const id = n => auth.random(n || 12);
  const user = uid => store.get('users', uid);
  const members = lid => store.find('members', 'league', lid).sort((a, b) => a.joined - b.joined);
  const customs = () => new Proxy({}, { get: (_, k) => typeof k === 'string' ? store.get('games', k) || undefined : undefined });
  const gameOf = gid => getGame(gid, customs());
  const leagueBy = code => { const l = store.find('leagues', 'code', String(code || '').toUpperCase())[0]; need(l, 'No league has that code. Check the invite link.', 404); return l; };
  const mine = (l, uid) => { need(uid, 'Sign in first.', 401); need(store.find('members', 'league', l.id).some(m => m.user === uid), 'You are not in this league.', 403); };
  const boss = (l, uid) => { mine(l, uid); need(l.owner === uid, 'Only the commissioner can do that.', 403); };
  const person = u => ({ id: u.id, name: u.name, color: u.color });
  const gameView = g => g && ({ id: g.id, name: g.name, by: g.by, url: g.url || null, color: g.color, rule: g.rule, top: g.top, custom: !!g.custom, sync: g.sync, def: g.custom ? store.get('games', g.id) : undefined });

  // ---- scores ----
  const keyOf = (uid, gid, date) => `${uid}|${gid}|${date}`;
  const scoresFor = (l, ms) => {
    const g = gameOf(l.game), out = [], strict = l.rules.proof === 'strict', linked = l.rules.proof === 'linked';
    const fed = new Map(store.find('feeds', 'league', l.id).map(f => [f.user + '|' + f.date, f]));
    const over = new Map(store.find('overrides', 'league', l.id).map(o => [o.user + '|' + o.date, o]));
    // Someone who took over a spot keeps the results of whoever had it before them.
    const holder = (u, d) => { for (const x of [...(l.subs || [])].reverse()) if (x.in === u && d < x.from) u = x.out; return u; };
    const chain = u => { const c = [u]; for (const x of [...(l.subs || [])].reverse()) if (x.in === c.at(-1)) c.push(x.out); return c; };
    for (const m of ms) for (const who of chain(m.user)) for (const s of store.find('scores', 'user', who)) {
      if (holder(m.user, s.date) !== who || s.game !== l.game || s.date < l.start || over.has(m.user + '|' + s.date) || (strict && !STRICT.has(s.source))) continue;
      const key = m.user + '|' + s.date; if (fed.has(key) && s.source !== 'sync') continue; if (s.source === 'sync') fed.delete(key);
      if (linked && s.source !== 'sync') { out.push({ user: m.user, date: s.date, pending: true, claim: { show: g.show(s.result), value: s.result.value, failed: !!s.result.failed } }); continue; }
      out.push({ user: m.user, date: s.date, points: pointsFor(g, s.result, l.rules), show: g.show(s.result), grid: s.result.grid, number: s.result.number, source: s.source, at: s.at, playedAt: s.playedAt, edited: s.edited, repeat: s.repeat });
    }
    for (const f of fed.values()) if (f.date >= l.start && !over.has(f.user + '|' + f.date) && ms.some(m => m.user === f.user)) out.push({ user: f.user, date: f.date, points: pointsFor(g, f.result, l.rules), show: g.show(f.result), grid: '', source: 'friend', at: f.at });
    for (const o of over.values()) if (!o.cleared) out.push({ user: o.user, date: o.date, points: pointsFor(g, o.result, l.rules), show: g.show(o.result), source: 'commissioner', by: o.by, at: 0, override: true });
    // Numbered puzzles with no known calendar: flag anyone whose number differs from the rest of the league that day.
    const days = {}; for (const s of out) if (s.number != null) ((days[s.date] ||= {})[s.number] ||= []).push(s);
    for (const d of Object.values(days)) { const sets = Object.values(d).sort((a, b) => b.length - a.length); if (sets.length > 1) (sets[0].length > sets[1].length ? sets.slice(1) : sets).flat().forEach(s => { s.odd = true; }); }
    return out;
  };
  // Until you've played a day, or it locks, you can see who has played but not how they did.
  function veil(l, scores, viewer, t) {
    if (!l.rules.hide || !viewer) return scores;
    const seen = new Set(scores.filter(s => s.user === viewer && !s.pending).map(s => s.date));
    return scores.filter(s => !s.pending || s.user === viewer || l.owner === viewer).map(s => s.pending || seen.has(s.date) || t >= lockTime(s.date, l.tz, l.rules.lock) ? s : { user: s.user, date: s.date, hidden: true, source: s.source });
  }
  // Is this player's score needed on this day? Not if they're knocked out or have a bye.
  function inPlay(v, uid, day) {
    const all = [...v.rounds, ...(v.bracket?.rounds || [])], r = all.find(r => r.days.includes(day)) || { matches: [] }; if (r.table) return true;
    if (v.bracket && v.bracket.rounds.some(q => q.matches.some(m => m.done && !m.bye && m.winner !== uid && (m.a === uid || m.b === uid)))) return false; // knocked out
    const m = r.matches.find(m => m.a === uid || m.b === uid); if (all.some(q => q.matches?.some(m => m.extra?.some(x => x.day === day) && (m.a === uid || m.b === uid)))) return true; return m ? !m.bye || !!m.tbd : r.matches.some(m => m.tbd);
  }
  const live = (l, viewer, t = now()) => { const ms = members(l.id); return compute(l, veil(l, scoresFor(l, ms), viewer, t), t); };

  // ---- linked game accounts ----
  const linkOf = (uid, gid) => user(uid)?.links?.[gid] || null;
  function linkState(l, uid) {
    if (!linkable(l.game)) return null; const k = linkOf(uid, l.game); if (!k) return { ok: false, name: null };
    return { name: k.name, ok: LINKS[l.game].how === 'username' || uid === l.owner || !!l.seen?.[uid] };
  }
  const openDays = (uid, gid) => { const t = now(), ds = new Set(clocks(uid, gid).flatMap(c => { const d = dayIn(t, c.tz); return [addDays(d, -1), d]; })); return [...ds].filter(d => t < openUntil(uid, gid, d)); };
  function claimLink(uid, gid, key, name, extra = {}) {
    const k = `${gid}|${key}`, held = store.get('links', k); need(!held || held.user === uid, `${name} is already linked to another fantas.ly account. If that's you, unlink it there first.`, 409);
    const u = user(uid), old = u.links?.[gid]; if (old && old.key !== k) store.del('links', old.key);
    store.put('links', k, { user: uid }); u.links = { ...u.links, [gid]: { name, key: k, ...extra } }; store.put('users', uid, u);
  }
  const keepDays = (uid, p) => { const g = getGame('maptap'); let n = 0; for (const d of openDays(uid, 'maptap')) if (p.scores[d]) { const s = p.scores[d], r = saveScore(uid, g, d, { value: s.value, failed: false, number: null, grid: s.rounds.join('  ') }, 'sync'); if (r.status !== 'kept') n++; } return n; };
  async function pullMaptap(uid, gap = 120000) {
    const k = linkOf(uid, 'maptap'); if (!k) return { status: 'unlinked' }; if (now() - (k.checked || 0) < gap) return { status: 'recent' };
    let u = user(uid); u.links.maptap.checked = now(); store.put('users', uid, u);
    let p; try { p = await remote.maptap(k.name); } catch { return { status: 'error' }; }
    if (!p || p.id !== k.id) return { status: 'gone' }; // renamed or deleted
    if (p.hidden) return { status: 'hidden' };
    const n = keepDays(uid, p); u = user(uid); u.lastSync = now(); store.put('users', uid, u); return { status: n ? 'saved' : 'none' };
  }

  const rulesOf = (l, n) => { const g = gameOf(l.game).name, k = LINKS[l.game]; return [...describe(l.rules, n), ...(l.rules.proof === 'linked' && k ? [k.how === 'friend' ? `You must be friends with ${user(l.owner).name} on ${g}. Scores are read from that friends list.` : `Everyone links their ${g} username. Scores are read from each ${g} profile, so nobody posts their own.`] : [])]; };
  function leagueView(l, uid) {
    const ms = members(l.id), g = gameOf(l.game), base = {
      code: l.code, name: l.name, size: l.size, tz: l.tz, owner: l.owner, status: l.status, start: l.start || null, rules: l.rules, startOn: l.startOn || null,
      rulesText: rulesOf(l, l.status === 'lobby' ? l.size : ms.length), game: { ...gameView(g), rule: ruleFor(g, l.rules) }, lockWords: lockWords(l.rules.lock), how: LINKS[l.game]?.how || null, next: l.next && store.find('leagues', 'code', l.next).length ? l.next : null,
      members: ms.map(m => ({ ...person(user(m.user)), synced: !!user(m.user).lastSync, link: linkState(l, m.user), gone: l.gone?.[m.user] || null, open: !!l.open?.includes(m.user) })), subs: (l.subs || []).map(x => ({ ...x, outName: user(x.out)?.name })), me: uid, created: l.created,
    };
    if (l.status === 'lobby') return { ...base, today: dayIn(now(), l.tz) };
    const v = live(l, uid);
    return { ...base, ...v, status: v.status, canReopen: now() < lockTime(l.start, l.tz, l.rules.lock), lockAt: new Date(lockTime(addDays(v.today, -1), l.tz, l.rules.lock)).toISOString(), missing: ms.filter(m => !(l.gone?.[m.user] <= v.today) && inPlay(v, m.user, v.today) && !scoresFor(l, [m]).some(s => s.date === v.today)).map(m => m.user),
      log: store.find('overrides', 'league', l.id).map(o => ({ user: o.user, date: o.date, by: o.by, at: o.at, note: o.note, removed: !!o.cleared })) };
  }

  function saveScore(uid, g, date, result, source, extra = {}) {
    const t = now(), k = keyOf(uid, g.id, date), old = store.get('scores', k);
    const lock = openUntil(uid, g.id, date), onTime = t < lock || (extra.playedAt && extra.playedAt <= lock);
    if (old) {
      if (SRC[old.source] > SRC[source]) return { status: 'kept', date };
      if (old.result.value === result.value && !!old.result.failed === result.failed) {
        if (SRC[source] > SRC[old.source]) { store.put('scores', k, { ...old, source, result: { ...result, grid: result.grid || old.result.grid }, playedAt: extra.playedAt || old.playedAt }); return { status: 'confirmed', date }; }
        return { status: 'kept', date };
      }
      // Once you can see a rival's score for the day, your own typed score is final. Only a sync can correct it.
      if (source !== 'sync' && leaguesOf(uid).some(l => l.game === g.id && l.status === 'live' && date >= l.start && members(l.id).some(m => m.user !== uid && store.get('scores', keyOf(m.user, g.id, date))))) throw new Oops(409, `You already have ${g.show(old.result)} in for ${pretty(date)}, and you can now see other scores. Ask your commissioner if it needs changing.`);
      if (!onTime) return { status: 'kept', date }; // a locked day can't be improved later
      const newer = source === 'share' && result.number != null && old.result.number != null && result.number > old.result.number;
      if (source === 'share' && old.source === 'share' && !newer && !(g.grows && result.value > old.result.value)) throw new Oops(409, `You already have ${g.show(old.result)} in for ${pretty(date)}. Ask your commissioner if it needs changing.`);
    }
    const past = store.find('scores', 'user', uid).filter(s => s.game === g.id && s.date !== date);
    if (result.number != null && !g.epoch) { const dup = past.find(s => s.result.number === result.number || (s.date < date && s.result.number > result.number)); if (dup) throw new Oops(409, dup.result.number === result.number ? `You already used puzzle #${result.number} on ${pretty(dup.date)}.` : `That's puzzle #${result.number}, which is older than the one you posted on ${pretty(dup.date)}.`); learnNumber(g, result.number, date, uid); }
    const repeat = !!extra.sig && result.number == null && past.some(s => s.sig === extra.sig);
    store.put('scores', k, { id: k, user: uid, game: g.id, date, result, source, at: old ? old.at : t, playedAt: extra.playedAt || null, ...(source === 'typed' && old && { edited: true }), ...(extra.sig && { sig: extra.sig }), ...(repeat && { repeat }) });
    return { status: 'saved', date };
  }
  const pretty = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const leaguesOf = uid => store.find('members', 'user', uid).map(m => store.get('leagues', m.league)).filter(Boolean);
  // A player can be in leagues with different clocks. A day is open while any of their leagues for that game still takes it;
  // each league then applies its own cutoff when it adds up.
  const clocks = (uid, gid) => { const c = leaguesOf(uid).filter(l => l.game === gid).map(l => ({ tz: l.tz, lock: l.rules.lock ?? 12, code: l.code })); return c.length ? c : [{ tz: user(uid).tz || 'America/New_York', lock: 12 }]; };
  const openUntil = (uid, gid, date) => Math.max(...clocks(uid, gid).map(c => lockTime(date, c.tz, c.lock)));
  const clockFor = (uid, gid, code) => { const c = clocks(uid, gid); return c.find(x => x.code === code) || c[0]; };
  const userTz = (uid, gid, code) => clockFor(uid, gid, code).tz;

  // Games whose numbering isn't built in: once three people agree on which number goes with which day, hold everyone to it.
  function learnNumber(g, number, date, uid) { const a = store.get('anchors', g.id) || { id: g.id, by: {} }, o = number - diffDays('2020-01-01', date), list = a.by[o] ||= []; if (list.length < 5 && !list.includes(uid)) { list.push(uid); store.put('anchors', g.id, a); } }
  function dateOf(g, number) {
    if (number == null || g.epoch) return dateOfNumber(g, number);
    const top = Object.entries(store.get('anchors', g.id)?.by || {}).sort((a, b) => b[1].length - a[1].length); return top[0]?.[1].length >= 3 && top[0][1].length > (top[1]?.[1].length || 0) ? addDays('2020-01-01', number - top[0][0]) : null;
  }
  // A result with no date, posted before noon with yesterday still empty, could be for either day. Ask rather than guess.
  function askDay(uid, g, code) {
    const tz = userTz(uid, g.id, code), today = dayIn(now(), tz), y = addDays(today, -1); if (now() >= openUntil(uid, g.id, y) || store.get('scores', keyOf(uid, g.id, y))) return;
    if (leaguesOf(uid).some(l => l.game === g.id && l.status === 'live' && l.start <= y && inPlay(live(l, uid), uid, y))) throw new Oops(409, 'Which day is this from?', { ask: [y, today] });
  }
  // Work out which day a result is for and whether that day is still open.
  function dayFor(uid, g, wanted, dated, source, code) {
    const today = wanted ? clocks(uid, g.id).map(c => dayIn(now(), c.tz)).sort().at(-1) : dayIn(now(), userTz(uid, g.id, code)), ahead = dayIn(now(), 'Pacific/Kiritimati'), date = dated || wanted || today;
    need(isDay(date), 'Pick a real date.');
    if (dated && wanted && dated !== wanted) throw new Oops(409, `That result is the ${pretty(dated)} puzzle, not ${pretty(wanted)}.`);
    need(date <= (dated ? ahead : today), `The ${pretty(date)} puzzle isn't out yet.`);
    if (source === 'sync') need(diffDays(date, today) <= 31, 'That result is too old.', 409);
    else need(now() < openUntil(uid, g.id, date), dated ? `That's the ${pretty(date)} puzzle. That day has locked.` : `${pretty(date)} has locked.`, 409);
    return date;
  }
  const ptsOf = (uid, g, r, code) => { const ls = leaguesOf(uid).filter(l => l.game === g.id); return pointsFor(g, r, (ls.find(l => l.code === code) || ls[0])?.rules); };
  function submitText(uid, body, t, ask) {
    const mineCustom = [...new Set(leaguesOf(uid).map(l => l.game))].filter(x => x.startsWith('c_')).map(gameOf);
    const g = body.game ? gameOf(body.game) : detectGame(t, [...GAMES, ...mineCustom]);
    // The same custom game added by two different groups is two entries here, so a shared result goes to both.
    if (!body.game && g?.custom) for (const x of mineCustom) if (x.id !== g.id && x.detect.test(t)) try { submitText(uid, { ...body, game: x.id }, t); } catch (e) { if (!(e instanceof Oops)) throw e; }
    need(g, "Couldn't tell which game that's from. Open the league and paste it there.", 422);
    const tz = userTz(uid, g.id), r = readShare(g, t, dayIn(now(), tz));
    if (!r.ok) throw new Oops(422, r.error);
    r.date ||= dateOf(g, r.result.number); if (!r.date && !body.date && ask) askDay(uid, g, body.league);
    const date = dayFor(uid, g, body.date, r.date, 'share', body.league);
    return { ...saveScore(uid, g, date, r.result, 'share', { sig: auth.digest(t.replace(/\s+/g, ' ').trim()) }), game: gameView(g), show: g.show(r.result), points: ptsOf(uid, g, r.result, body.league), leagues: leaguesOf(uid).filter(l => l.game === g.id).map(l => l.code) };
  }
  // Results read by the extension straight from the player's own signed-in game account.
  function submitSynced(uid, r) {
    const g = getGame(r?.game); need(g && g.sync === 'account', 'Unknown game.');
    const c = checkTyped(g, { value: r.value, failed: r.failed }); need(c.ok, c.error);
    if (g.id === 'connections' && r.failed) c.result.groups = Math.max(0, Math.min(3, r.groups | 0));
    c.result.grid = String(r.grid || '').slice(0, 400); c.result.number = Number.isInteger(r.number) ? r.number : null;
    const playedAt = Number.isFinite(r.playedAt) && r.playedAt > 1.6e12 && r.playedAt <= now() + 60000 ? r.playedAt : null;
    const date = dayFor(uid, g, null, r.date, 'sync');
    return { ...saveScore(uid, g, date, c.result, 'sync', { playedAt }), game: g.id, show: g.show(c.result), points: g.points(c.result) };
  }

  const summary = (l, uid) => {
    const g = gameOf(l.game), out = { code: l.code, name: l.name, game: gameView(g), status: l.status, count: members(l.id).length, size: l.size, owner: l.owner === uid };
    if (l.status === 'lobby') return out;
    const v = live(l, uid), all = [...v.rounds, ...(v.bracket?.rounds || [])], r = all[v.current];
    const m = r.matches?.find(m => m.a === uid || m.b === uid), opp = m && (m.a === uid ? m.b : m.a);
    const my = scoresFor(l, [{ user: uid }]).find(s => s.date === v.today && !s.pending), plays = !(l.gone?.[uid] <= v.today) && inPlay(v, uid, v.today);
    return { ...out, status: v.status, start: v.start, round: r.label, rank: v.standings.findIndex(s => s.user === uid) + 1, rec: v.standings.find(s => s.user === uid),
      opponent: opp ? person(user(opp)) : null, mine: m?.A && (m.a === uid ? m.A : m.B).score, theirs: m?.A && (m.a === uid ? m.B : m.A).score,
      today: v.status === 'live' && plays ? (my ? { done: true, show: my.show, points: my.points } : { done: false, linked: l.rules.proof === 'linked' }) : null,
      table: l.rules.matchup === 'table' && l.rules.format === 'season', knockout: l.rules.format === 'tournament', out: [...(v.bracket?.rounds || [])].reverse().find(r => r.matches.some(m => m.done && !m.bye && m.winner !== uid && (m.a === uid || m.b === uid)))?.label || null, champion: v.champion ? person(user(v.champion)) : null, co: v.co?.map(u => user(u).name) || null };
  };
  const meView = uid => { const u = user(uid); return u && { ...person(u), email: u.email, tz: u.tz, remind: u.remind !== false, links: Object.fromEntries(Object.entries(u.links || {}).map(([k, v]) => [k, v.name])), keys: (u.keys || []).map(k => ({ id: k.id, from: k.from, made: k.made })), lastSync: u.lastSync || null, syncFrom: u.syncFrom || null }; };

  const fit = (rules, gid, size) => { const r = cleanRules(rules, size), g = gameOf(gid); if (rules?.proof == null) r.proof = defaultProof(gid); if (r.proof === 'linked' && !linkable(gid)) r.proof = 'open'; if (g.custom && !g.pattern) r.proof = 'open'; return r; }; // a typed-only game can't demand pasted proof
  const newCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; for (;;) { const c = auth.pick(A, 6); if (!store.find('leagues', 'code', c).length) return c; } };
  function startLeague(l, start) {
    const ms = members(l.id); need(ms.length >= 2, 'You need at least two players to start.', 409);
    if (l.rules.proof === 'linked') { const bad = ms.filter(m => !linkState(l, m.user).ok).map(m => user(m.user).name), g = gameOf(l.game).name; need(!bad.length, `${bad.join(', ')} still ${bad.length > 1 ? 'need' : 'needs'} to ${LINKS[l.game].how === 'friend' ? `link ${g} and be your friend there` : `link ${g}`}. Or change how scores come in.`, 409); }
    const today = dayIn(now(), l.tz); need(isDay(start) && start >= today && diffDays(today, start) <= 60, 'Pick a start date from today to 60 days out.');
    const ids = ms.map(m => m.user); l.order = l.rules.seeding === 'joined' && l.rules.format === 'tournament' ? ids : (shuffle || auth.shuffle)(ids); l.start = start; l.status = 'live'; l.size = ms.length; l.rules = cleanRules(l.rules, ms.length); store.put('leagues', l.id, l);
  }

  function takeSeat(l, out, uid) {
    const today = dayIn(now(), l.tz), from = store.get('scores', keyOf(out, l.game, today)) ? addDays(today, 1) : today;
    l.order = l.order.map(u => u === out ? uid : u); l.subs = [...(l.subs || []), { out, in: uid, from }]; l.open = l.open.filter(u => u !== out); if (l.gone) delete l.gone[out];
    for (const o of store.find('overrides', 'league', l.id)) if (o.user === out) { store.del('overrides', `${l.id}|${out}|${o.date}`); store.put('overrides', `${l.id}|${uid}|${o.date}`, { ...o, user: uid }); }
    for (const f of store.find('feeds', 'league', l.id)) if (f.user === out) { store.del('feeds', `${l.id}|${out}|${f.date}`); store.put('feeds', `${l.id}|${uid}|${f.date}`, { ...f, user: uid }); }
    store.del('members', `${l.id}|${out}`); store.put('members', `${l.id}|${uid}`, { league: l.id, user: uid, joined: now() }); store.put('leagues', l.id, l);
  }
  const routes = [
    ['POST', /^\/signup$/, async (b) => {
      const name = text(b.name, 24, 'your name'), email = String(b.email || '').trim().toLowerCase();
      need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length < 200, 'Enter a full email address.'); need(String(b.password || '').length >= 8, 'Use at least 8 characters for your password.');
      need(!store.find('users', 'email', email).length, 'That email already has an account. Sign in instead.', 409);
      const uid = id(), hash = await auth.hash(b.password);
      need(!store.find('users', 'email', email).length, 'That email already has an account. Sign in instead.', 409);
      store.put('users', uid, { id: uid, name, email, hash, tz: validTz(b.tz) ? b.tz : 'America/New_York', color: COLORS[[...uid].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length], created: now() });
      return { login: uid, me: meView(uid) };
    }],
    ['POST', /^\/login$/, async b => { const u = store.find('users', 'email', String(b.email || '').trim().toLowerCase())[0]; const ok = await auth.verify(String(b.password || ''), u?.hash); need(u && ok, "That email and password don't match.", 401); return { login: u.id, me: meView(u.id) }; }],
    ['POST', /^\/logout$/, async () => ({ logout: true })],
    ['POST', /^\/forgot$/, async b => {
      const u = store.find('users', 'email', String(b.email || '').trim().toLowerCase())[0];
      if (u) { const tok = id(32); u.reset = { hash: auth.digest(tok), until: now() + 3600000 }; store.put('users', u.id, u); mail(u.email, 'Reset your fantas.ly password', `Use this link within an hour to set a new password:\n\n{site}/#reset-${u.id}-${tok}\n\nIf you didn't ask for it, ignore this email.`); }
      return { ok: true };
    }],
    ['POST', /^\/reset$/, async b => { const u = user(String(b.user || '')); need(u?.reset && u.reset.until > now() && auth.digest(String(b.token || '')) === u.reset.hash, 'That reset link has expired. Ask for a new one.', 410); need(String(b.password || '').length >= 8, 'Use at least 8 characters for your password.'); u.hash = await auth.hash(b.password); delete u.reset; u.epoch = (u.epoch || 0) + 1; store.put('users', u.id, u); return { login: u.id, revoke: u.id, me: meView(u.id) }; }],
    ['GET', /^\/me$/, async (b, uid) => uid && user(uid) ? { me: meView(uid), leagues: leaguesOf(uid).map(l => summary(l, uid)).sort((a, b) => ['live', 'lobby', 'soon', 'done'].indexOf(a.status) - ['live', 'lobby', 'soon', 'done'].indexOf(b.status)) } : { me: null, leagues: [] }],
    ['PATCH', /^\/me$/, async (b, uid) => { const u = user(uid); need(u, 'Sign in first.', 401); if (b.name != null) u.name = text(b.name, 24, 'your name'); if (b.remind != null) u.remind = !!b.remind; if (COLORS.includes(b.color)) u.color = b.color; store.put('users', uid, u); return { me: meView(uid) }; }],
    // One key per browser or phone, so linking one never unlinks another.
    ['POST', /^\/me\/key$/, async (b, uid) => { const u = user(uid); need(u, 'Sign in first.', 401); const tok = id(32); u.keys = [...(u.keys || []).slice(-9), { id: id(6), hash: auth.digest(tok), from: b.from === 'phone' ? 'phone' : 'browser', made: now() }]; store.put('users', uid, u); return { key: `${uid}.${tok}`, me: meView(uid) }; }],
    ['DELETE', /^\/me\/key$/, async (b, uid) => { const u = user(uid); need(u, 'Sign in first.', 401); u.keys = (u.keys || []).filter(k => k.id !== b.id); store.put('users', uid, u); return { me: meView(uid) }; }],

    // Link a game account by username. MapTap is checked on the spot; Krillion is proved by showing up in the commissioner's friends.
    ['POST', /^\/link$/, async (b, uid) => {
      const u = user(uid); need(u, 'Sign in first.', 401); const k = LINKS[b.game]; need(k, 'That game has no account to link.'); const name = text(b.username, 40, `your ${k.label}`).replace(/^@/, '');
      if (b.game === 'maptap') {
        let p; try { p = await remote.maptap(name); } catch { throw new Oops(502, "MapTap isn't answering right now. Try again in a minute."); }
        need(p, `MapTap has no player called ${name}. Check the spelling on your MapTap profile.`, 404); need(!p.hidden, 'Your MapTap profile is hidden. Make it public in MapTap settings, then link again.', 409);
        claimLink(uid, 'maptap', p.id, p.name, { id: p.id, checked: now() }); keepDays(uid, p);
      } else claimLink(uid, b.game, name.toLowerCase(), name);
      return { me: meView(uid) };
    }],
    ['DELETE', /^\/link$/, async (b, uid) => { const u = user(uid); need(u, 'Sign in first.', 401); const k = u.links?.[b.game]; if (k) { store.del('links', k.key); delete u.links[b.game]; store.put('users', uid, u); for (const l of leaguesOf(uid)) if (l.game === b.game && l.seen?.[uid]) { delete l.seen[uid]; store.put('leagues', l.id, l); } } return { me: meView(uid) }; }],
    ['POST', /^\/pull$/, async (b, uid) => { need(user(uid), 'Sign in first.', 401); return b.game === 'maptap' ? pullMaptap(uid, 20000) : { status: 'friend' }; }],
    // The commissioner's extension sends the friends list that Krillion shows them: usernames and today's scores, nothing else.
    ['POST', /^\/friends$/, async (b, uid) => {
      const u = user(uid); need(u, 'That key is no longer valid. Link again from fantas.ly.', 401); need(b.game === 'krillion' && isDay(b.date) && Array.isArray(b.rows), 'Nothing to read.');
      const g = getGame('krillion'), rows = new Map(); for (const r of b.rows.slice(0, 500)) { const v = r?.score; rows.set(String(r?.username || '').toLowerCase(), Number.isInteger(v) && v >= 0 && v <= 700 ? v : null); }
      const today = dayIn(now(), 'America/New_York'); need(b.date === today || b.date === addDays(today, -1), 'That list is from another day.', 409);
      const own = b.rows.find(r => r?.self); if (own?.username) { try { claimLink(uid, 'krillion', String(own.username).toLowerCase(), String(own.username).slice(0, 40)); } catch (e) { if (!(e instanceof Oops)) throw e; } }
      const mineNow = user(uid).links?.krillion, mv = mineNow && rows.get(mineNow.name.toLowerCase()); if (own && mv != null && now() < openUntil(uid, 'krillion', b.date)) saveScore(uid, g, b.date, { value: mv, failed: false, number: null, grid: '' }, 'sync');
      let seen = 0, scores = 0;
      for (const l of leaguesOf(uid)) if (l.game === 'krillion' && l.owner === uid) {
        for (const m of members(l.id)) { if (m.user === uid) continue; const k = linkOf(m.user, 'krillion'); if (!k || !rows.has(k.name.toLowerCase())) continue;
          seen++; if (!l.seen?.[m.user]) l.seen = { ...l.seen, [m.user]: now() };
          const v = rows.get(k.name.toLowerCase()), id_ = `${l.id}|${m.user}|${b.date}`; if (v == null || l.status === 'lobby' || b.date < l.start || now() >= lockTime(b.date, l.tz, l.rules.lock) || store.get('feeds', id_)) continue;
          store.put('feeds', id_, { league: l.id, user: m.user, date: b.date, result: { value: v, failed: false }, at: now() }); scores++; }
        store.put('leagues', l.id, l);
      }
      return { seen, scores };
    }],

    ['POST', /^\/games$/, async (b, uid) => {
      need(uid, 'Sign in first.', 401); const name = text(b.name, 30, 'the game’s name'), url = String(b.url || '').trim();
      need(!url || /^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/.test(url), 'The link should start with https://.'); need(['high', 'low', 'win'].includes(b.better), 'Say which score wins.');
      const cap = b.better === 'win' ? 1 : Math.round(+b.cap); need(cap >= 1 && cap <= 1000000, 'Enter the best possible score, from 1 to 1,000,000.');
      let pattern = null; if (b.better !== 'win' && b.sample && b.squares) { pattern = learnSquares(String(b.sample).slice(0, 2000)); need(pattern, "Couldn't find a row of squares with a green one in it."); }
      else if (b.better !== 'win' && b.sample) { const s = String(b.sample).slice(0, 2000); pattern = learnPattern(s, b.pick | 0); need(pattern, "Couldn't learn from that number. Tap your score itself, not the number after a slash."); }
      const gid = 'c_' + id(10); store.put('games', gid, { id: gid, name, url: url || null, better: b.better, cap, time: pattern ? pattern.time : !!b.time, pattern, owner: uid }); return { game: gameView(gameOf(gid)) };
    }],
    ['POST', /^\/leagues$/, async (b, uid) => {
      need(uid && user(uid), 'Sign in first.', 401); const g = gameOf(b.game); need(g, 'Pick a game.');
      const size = Math.round(+b.size); need(size >= SIZES.min && size <= SIZES.max, `A league can have ${SIZES.min} to ${SIZES.max} players.`);
      need(store.find('leagues', 'owner', uid).length < 50, 'You already run 50 leagues.');
      const l = { id: id(), code: newCode(), name: text(b.name || `${g.name} league`, 40, 'a league name'), game: g.id, size, rules: fit(b.rules, g.id, size), owner: uid, status: 'lobby', tz: validTz(b.tz) ? b.tz : user(uid).tz, created: now() };
      store.put('leagues', l.id, l); store.put('members', `${l.id}|${uid}`, { league: l.id, user: uid, joined: now() }); return { league: leagueView(l, uid) };
    }],
    ['GET', /^\/invite\/(\w+)$/, async (b, uid, c) => { const l = leagueBy(c), ms = members(l.id); return { invite: { code: l.code, name: l.name, game: gameView(gameOf(l.game)), size: l.size, count: ms.length, status: l.status, from: user(l.owner).name, names: ms.map(m => person(user(m.user))), rulesText: rulesOf(l, l.size), joined: ms.some(m => m.user === uid), seat: l.status === 'live' && l.open?.length ? user(l.open[0])?.name : null } }; }],
    ['POST', /^\/leagues\/(\w+)\/join$/, async (b, uid, c) => {
      need(uid && user(uid), 'Sign in first.', 401); const l = leagueBy(c), ms = members(l.id);
      if (!ms.some(m => m.user === uid) && l.status === 'live' && l.open?.length) takeSeat(l, l.open[0], uid);
      else if (!ms.some(m => m.user === uid)) { need(l.status === 'lobby', 'This league has already started.', 409); need(ms.length < l.size, 'This league is full. Ask the commissioner to add a spot.', 409); store.put('members', `${l.id}|${uid}`, { league: l.id, user: uid, joined: now() }); }
      return { league: leagueView(l, uid) };
    }],
    ['GET', /^\/leagues\/(\w+)$/, async (b, uid, c) => { const l = leagueBy(c); mine(l, uid); return { league: leagueView(l, uid) }; }],
    ['PATCH', /^\/leagues\/(\w+)$/, async (b, uid, c) => {
      const l = leagueBy(c); boss(l, uid); if (b.name != null) l.name = text(b.name, 40, 'a league name');
      if (b.size != null || b.rules || b.game) { need(l.status === 'lobby', "Rules can't change once the league has started.", 409); const n = members(l.id).length;
        if (b.size != null) { const s = Math.round(+b.size); need(s >= Math.max(2, n) && s <= SIZES.max, `Choose ${Math.max(2, n)} to ${SIZES.max} players.`); l.size = s; }
        if (b.game) { need(gameOf(b.game), 'Pick a game.'); if (b.game !== l.game) delete l.seen; l.game = b.game; } l.rules = fit({ ...l.rules, ...b.rules }, l.game, l.size); }
      store.put('leagues', l.id, l); return { league: leagueView(l, uid) };
    }],
    ['POST', /^\/leagues\/(\w+)\/start$/, async (b, uid, c) => { const l = leagueBy(c); boss(l, uid); need(l.status === 'lobby', 'This league has already started.', 409); startLeague(l, b.start); return { league: leagueView(l, uid) }; }],
    ['POST', /^\/leagues\/(\w+)\/leave$/, async (b, uid, c) => { const l = leagueBy(c); mine(l, uid); const who = b.user || uid; need(who === uid || l.owner === uid, 'Only the commissioner can do that.', 403); need(who !== l.owner, 'Hand the commissioner job to someone else first.', 409); need(members(l.id).some(m => m.user === who), 'They are not in this league.');
      if (l.status !== 'lobby') { need(live(l, uid).status !== 'done', 'This league is finished.', 409); const day = dayIn(now(), l.tz); l.gone = { ...l.gone, [who]: store.get('scores', keyOf(who, l.game, day)) ? addDays(day, 1) : day }; l.open = (l.open || []).filter(u => u !== who); store.put('leagues', l.id, l); return { league: leagueView(l, uid) }; }
      store.del('members', `${l.id}|${who}`); return who === uid ? { left: true } : { league: leagueView(l, uid) }; }],
    // Offer a player's spot to whoever opens the invite link next, take the offer back, or hand over the league.
    ['POST', /^\/leagues\/(\w+)\/seat$/, async (b, uid, c) => { const l = leagueBy(c); boss(l, uid); need(l.status === 'live', 'The league has not started yet.', 409); need(members(l.id).some(m => m.user === b.user) && b.user !== l.owner, 'Pick another player.'); need(live(l, uid).status !== 'done', 'This league is finished.', 409); l.open = (l.open || []).filter(u => u !== b.user); if (b.open) { l.open.push(b.user); } store.put('leagues', l.id, l); return { league: leagueView(l, uid) }; }],
    ['POST', /^\/leagues\/(\w+)\/owner$/, async (b, uid, c) => { const l = leagueBy(c); boss(l, uid); need(members(l.id).some(m => m.user === b.user) && !l.gone?.[b.user], 'Pick a player who is still in the league.'); if (l.owner !== b.user) delete l.seen; l.owner = b.user; store.put('leagues', l.id, l); return { league: leagueView(l, uid) }; }],
    ['DELETE', /^\/leagues\/(\w+)$/, async (b, uid, c) => { const l = leagueBy(c); boss(l, uid); for (const f of store.find('feeds', 'league', l.id)) store.del('feeds', `${l.id}|${f.user}|${f.date}`);
      for (const k of ['members', 'overrides']) for (const r of store.find(k, 'league', l.id)) store.del(k, k === 'members' ? `${l.id}|${r.user}` : `${l.id}|${r.user}|${r.date}`); store.del('leagues', l.id); return { deleted: true }; }],
    // Until the first day locks, the commissioner can reopen sign-ups to add someone or move the start.
    ['POST', /^\/leagues\/(\w+)\/reopen$/, async (b, uid, c) => {
      const l = leagueBy(c); boss(l, uid); need(l.status === 'live' && now() < lockTime(l.start, l.tz, l.rules.lock), 'The first day has already locked.', 409);
      l.status = 'lobby'; l.size = Math.min(SIZES.max, Math.max(l.size, members(l.id).length + 1)); for (const k of ['start', 'order', 'gone', 'open', 'subs']) delete l[k]; store.put('leagues', l.id, l); return { league: leagueView(l, uid) };
    }],
    // One rematch per league. Everyone who finished comes along, and anyone can leave before it starts.
    ['POST', /^\/leagues\/(\w+)\/again$/, async (b, uid, c) => {
      const l = leagueBy(c); mine(l, uid); const next = l.next && store.find('leagues', 'code', l.next)[0];
      if (next) { if (!store.find('members', 'league', next.id).some(m => m.user === uid) && next.status === 'lobby' && members(next.id).length < next.size) store.put('members', `${next.id}|${uid}`, { league: next.id, user: uid, joined: now() }); mine(next, uid); return { league: leagueView(next, uid) }; }
      need(l.status !== 'lobby' && live(l, uid).status === 'done', 'Finish this one first.', 409);
      const ids = [uid, ...members(l.id).map(m => m.user).filter(u => u !== uid && !l.gone?.[u])], s = l.name.match(/^(.*) (\d+)$/), nm = s ? `${s[1]} ${+s[2] + 1}` : `${[...l.name].slice(0, 37).join('')} 2`;
      const n = { ...l, id: id(), code: newCode(), name: nm, owner: uid, status: 'lobby', created: now(), size: Math.max(l.size, 2) }; for (const k of ['start', 'order', 'gone', 'open', 'subs', 'next', 'seen']) delete n[k];
      store.put('leagues', n.id, n); ids.forEach((u, i) => store.put('members', `${n.id}|${u}`, { league: n.id, user: u, joined: now() + i })); store.put('leagues', l.id, { ...l, next: n.code }); return { league: leagueView(n, uid) };
    }],
    ['POST', /^\/leagues\/(\w+)\/fix$/, async (b, uid, c) => {
      const l = leagueBy(c); boss(l, uid); need(l.status !== 'lobby', 'Nothing to fix yet.'); need(members(l.id).some(m => m.user === b.user), 'Pick a player.'); need(isDay(b.date) && b.date >= l.start && b.date <= dayIn(now(), l.tz), 'Pick a day that has been played.');
      const k = `${l.id}|${b.user}|${b.date}`, base = { league: l.id, user: b.user, date: b.date, by: uid, at: now(), note: String(b.note || '').slice(0, 120) };
      if (b.undo) store.del('overrides', k); else if (b.remove) store.put('overrides', k, { ...base, cleared: true });
      else { const r = checkTyped(gameOf(l.game), b); need(r.ok, r.error); store.put('overrides', k, { ...base, result: r.result }); }
      return { league: leagueView(l, uid) };
    }],
    ['POST', /^\/scores$/, async (b, uid) => {
      need(uid && user(uid), 'Sign in first.', 401);
      if (b.text != null) return { saved: submitText(uid, b, String(b.text), true) };
      if (b.nyt) { const r = { ...b.nyt, playedAt: null }, g = getGame(r.game); need(g?.sync === 'account' && isDay(r.date), 'That link is incomplete. Press the fantas.ly button on the game page again.'); const in_ = leaguesOf(uid).filter(l => l.game === g.id); need(!in_.length || in_.some(l => l.rules.proof !== 'strict'), 'This league only takes auto-synced or shared results. Press Share in the game and paste that instead.', 409); const c = checkTyped(g, r); need(c.ok, c.error); if (r.failed) c.result.groups = Math.max(0, Math.min(3, r.groups | 0)); return { saved: { ...saveScore(uid, g, dayFor(uid, g, null, r.date, 'bookmark'), c.result, 'bookmark'), game: gameView(g), show: g.show(c.result), points: g.points(c.result), leagues: leaguesOf(uid).filter(l => l.game === g.id).map(l => l.code) } }; }
      const g = gameOf(b.game); need(g, 'Pick a game.'); const r = checkTyped(g, b); need(r.ok, r.error);
      const inL = leaguesOf(uid).filter(l => l.game === g.id); need(!inL.length || inL.some(l => l.rules.proof !== 'strict'), 'This league only takes auto-synced or pasted results.', 409);
      if (!b.date) askDay(uid, g, b.league);
      return { saved: { ...saveScore(uid, g, dayFor(uid, g, b.date, null, 'typed', b.league), r.result, 'typed'), game: gameView(g), show: g.show(r.result), points: ptsOf(uid, g, r.result, b.league) } };
    }],
    // Called by the browser extension and phone shortcut with a personal key.
    ['POST', /^\/sync$/, async (b, uid) => {
      const u = user(uid); need(u, 'That key is no longer valid. Link again from fantas.ly.', 401);
      const list = Array.isArray(b.results) ? b.results.slice(0, 60) : [], out = [];
      for (const r of list) { try { out.push(submitSynced(uid, r)); } catch (e) { if (!(e instanceof Oops)) throw e; out.push({ status: 'refused', game: r?.game, date: r?.date, error: e.message }); } }
      if (b.text != null) out.push(submitText(uid, {}, String(b.text)));
      const f = user(uid); f.lastSync = now(); f.syncFrom = b.from === 'phone' ? 'phone' : 'browser'; store.put('users', uid, f);
      const games = [...new Set(leaguesOf(uid).map(l => l.game))].map(gameOf);
      return { results: out, games: games.map(g => ({ id: g.id, name: g.name, url: g.url })), watch: leaguesOf(uid).some(l => l.game === 'krillion' && l.owner === uid) ? ['krillion'] : [], name: f.name };
    }],
  ];

  return {
    async handle(method, path, body = {}, uid = null, scope = 'session') {
      for (const [m, re, fn] of routes) { const x = m === method && path.match(re); if (x) { if (scope === 'key' && path !== '/sync' && path !== '/friends') return { status: 403, data: { error: 'This key can only send scores.' } };
        try { const { login, logout, revoke, ...data } = await fn(body && typeof body === 'object' ? body : {}, uid, x[1]); return { status: 200, data, login, logout, revoke }; }
        catch (e) { if (e instanceof Oops) return { status: e.status, data: { error: e.message, ...e.extra } }; throw e; } } }
      return { status: 404, data: { error: 'Not found.' } };
    },
    userForKey(key) { const [uid, tok] = String(key || '').split('.'); const u = uid && tok && user(uid); const h = u && auth.digest(tok); return u?.keys?.some(k => k.hash === h) ? uid : null; },
    invite: code => { const l = store.find('leagues', 'code', String(code).toUpperCase())[0]; return l && { name: l.name, game: gameOf(l.game).name, from: user(l.owner)?.name }; },
    // Every few minutes: fetch MapTap scores for linked players who still have an open day with nothing in.
    async poll(wait = ms => new Promise(r => setTimeout(r, ms))) {
      const g = 'maptap', due = new Set(); for (const l of store.find('leagues', 'game', g)) if (l.status === 'live' && live(l, null).status === 'live') for (const m of members(l.id)) if (linkOf(m.user, g) && openDays(m.user, g).some(d => d >= l.start && store.get('scores', keyOf(m.user, g, d))?.source !== 'sync')) due.add(m.user);
      let n = 0; for (const uid of due) { if ((await pullMaptap(uid)).status === 'saved') n++; await wait(700); } return { asked: due.size, saved: n };
    },
    // Who still has to play today: used for one evening reminder per person.
    reminders() {
      const out = new Map(), t = now();
      for (const l of store.all('leagues')) if (l.status === 'live') { const day = dayIn(t, l.tz), h = hourIn(t, l.tz); if (h < 19 || h > 21 || day < l.start) continue; const ms = members(l.id), sc = scoresFor(l, ms), v = compute(l, sc, t); if (v.status !== 'live' || !v.days.includes(day)) continue;
        for (const m of ms) { const u = user(m.user); if (u.remind === false || l.gone?.[m.user] || u.reminded === day || !inPlay(v, m.user, day) || sc.some(s => s.user === m.user && s.date === day)) continue; if (!out.has(u.id)) out.set(u.id, { user: u, day, games: new Set() }); out.get(u.id).games.add(gameOf(l.game).name); } }
      for (const r of out.values()) store.put('users', r.user.id, { ...r.user, reminded: r.day });
      return [...out.values()].map(r => ({ email: r.user.email, name: r.user.name, games: [...r.games] }));
    },
  };
}

// In-memory store with the same shape as the SQLite one.
export function memoryStore(saved) {
  const T = saved || {}; const t = k => T[k] ||= {};
  const copy = x => x && structuredClone(x);
  return { get: (k, id) => copy(t(k)[id]), put: (k, id, v) => { t(k)[id] = copy(v); }, del: (k, id) => { delete t(k)[id]; }, find: (k, f, v) => Object.values(t(k)).filter(x => x[f] === v).map(copy), all: k => Object.values(t(k)).map(copy), dump: () => T };
}
