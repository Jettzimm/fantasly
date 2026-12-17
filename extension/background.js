import { readNyt, SOURCES } from './nyt.js';
const SITE = 'https://fantasly.example';
const load = () => chrome.storage.local.get(['key', 'sent', 'games', 'last', 'state', 'name', 'checked', 'gamesAt', 'watch', 'friendsAt', 'friends', 'triedAt']);

async function post(body, path = '/api/sync') {
  const { key } = await load(); if (!key) return { error: 'Not linked yet.', status: 0 };
  let r; try { r = await fetch(SITE + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body) }); } catch { return { error: "Couldn't reach fantas.ly.", status: -1 }; }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) await chrome.storage.local.set({ key: null, state: 'unlinked' });
  if (r.ok && path === '/api/sync') await chrome.storage.local.set({ games: d.games, name: d.name, watch: d.watch || [], gamesAt: Date.now() });
  return r.ok ? d : { error: d.error || 'Something went wrong.', status: r.status };
}

let busy = null;
function checkNyt(force) {
  return busy ||= (async () => {
    const s = await load(); if (!s.key) return;
    if (!force && Date.now() - (s.checked || 0) < 15000) return;
    await chrome.storage.local.set({ checked: Date.now() });
    if (force || !s.games || Date.now() - (s.gamesAt || 0) > 180000) await post({}); // learn which games your leagues play
    const { games = [], sent = {} } = await load(), want = games.map(g => g.id).filter(id => SOURCES[id]);
    let state = 'ok'; const results = [], keys = [];
    for (const g of want) try { for (const r of await readNyt(g)) { const k = `${g}|${r.date}`, v = `${r.value}${r.failed}`; if (sent[k] !== v) { results.push(r); keys.push([k, v]); } } } catch (e) { state = e.signedOut ? 'signedout' : 'error'; }
    if (results.length) {
      const d = await post({ results });
      if (d.results) { d.results.forEach((r, i) => { sent[keys[i][0]] = keys[i][1]; }); const ok = d.results.filter(r => r.status === 'saved' || r.status === 'confirmed').at(-1); await chrome.storage.local.set({ sent, ...(ok && { last: { game: d.games?.find(g => g.id === ok.game)?.name || ok.game, show: ok.show, at: Date.now() } }) }); }
      else if (d.error) state = 'error';
    }
    await chrome.storage.local.set({ state: want.length ? state : 'ok' });
  })().finally(() => { busy = null; });
}

// If you run a Krillion league, open your Krillion Friends page in a background tab about once an hour, read it, and close it.
let tabId = null;
async function checkFriends(force) {
  const s = await load(); if (!s.key || tabId != null || (!force && (!s.watch?.includes('krillion') || Date.now() - Math.max(s.friendsAt || 0, s.triedAt || 0) < 3000000))) return; tabId = -1;
  await chrome.storage.local.set({ triedAt: Date.now() });
  try { const t = await chrome.tabs.create({ url: 'https://krillion.io/friends', active: false }); tabId = t.id; for (let i = 0; i < 25 && tabId === t.id; i++) await new Promise(r => setTimeout(r, 1000)); await chrome.tabs.remove(t.id).catch(() => {}); } finally { tabId = null; }
}
async function friends(m, from) {
  const mine = from.tab?.id === tabId; let r = {};
  if (m.out) await chrome.storage.local.set({ friends: { state: 'signedout' } });
  else { r = await post({ game: 'krillion', date: m.date, rows: m.rows }, '/api/friends'); await chrome.storage.local.set({ friendsAt: Date.now(), friends: r.error ? { state: 'error', error: r.error } : { state: 'ok', seen: r.seen, scores: r.scores } }); }
  if (mine) tabId = null; return {};
}
const asked = new Map();
async function share(text) {
  if (asked.get(text) > Date.now() - 5000) return {}; asked.set(text, Date.now());
  const { key } = await load(); if (!key) return {};
  const d = await post({ text });
  if (d.error) return d.status === 422 ? {} : { toast: `fantas.ly: ${d.error}`, ok: false };
  const r = d.results[0]; await chrome.storage.local.set({ last: { game: r.game.name, show: r.show, at: Date.now() } });
  return { toast: r.status === 'saved' ? `${r.game.name} ${r.show} sent to fantas.ly` : `fantas.ly already has your ${r.game.name} result`, ok: true };
}

chrome.runtime.onMessage.addListener((m, from, reply) => {
  (async () => {
    if (m.type === 'share') return share(m.text);
    if (m.type === 'friends') return (await load()).key ? friends(m, from) : {};
    if (m.type === 'krillion') { await checkFriends(true); return {}; }
    if (m.type === 'nyt') { await checkNyt(m.force); return {}; }
    if (m.type === 'link' && from.url?.startsWith(SITE)) { await chrome.storage.local.set({ key: m.key, sent: {}, games: null, state: null }); await checkNyt(true); return {}; }
    if (m.type === 'unlink') { await chrome.storage.local.clear(); return {}; }
    if (m.type === 'status') { const s = await load(); return { linked: !!s.key, state: s.state, last: s.last, friends: s.friends, friendsAt: s.friendsAt, watch: s.watch, name: s.name, games: s.games, site: SITE }; }
    if (m.type === 'watch') { await chrome.scripting.registerContentScripts([{ id: 'h' + m.origin.replace(/\W/g, ''), matches: [m.origin + '/*'], js: ['hook.js'], world: 'MAIN', runAt: 'document_start' }, { id: 'r' + m.origin.replace(/\W/g, ''), matches: [m.origin + '/*'], js: ['relay.js'], runAt: 'document_start' }]).catch(() => {}); return {}; }
  })().then(reply, () => reply({})); return true;
});
chrome.alarms.create('nyt', { periodInMinutes: 30, delayInMinutes: 1 });
chrome.alarms.onAlarm.addListener(() => checkNyt().then(() => checkFriends()));
chrome.runtime.onStartup.addListener(() => checkNyt().then(() => checkFriends()));
