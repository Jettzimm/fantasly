const m = document.getElementById('m'), ask = x => new Promise(r => chrome.runtime.sendMessage(x, r));
const el = (t, text, cls, fn) => { const e = document.createElement(t); e.textContent = text; if (cls) e.className = cls; if (fn) e.onclick = fn; m.append(e); return e; };
(async () => {
  const s = await ask({ type: 'status' }) || {};
  if (!s.linked) { el('p', 'Link this browser to your fantas.ly account to start sending scores.'); const a = el('a', 'Link on fantas.ly', 'b'); a.href = s.site + '/#account'; a.target = '_blank'; return; }
  el('p', `Linked to ${s.name || 'your account'}.`);
  if (s.state === 'signedout') { el('p', 'You’re signed out of NYT in this browser, so NYT scores can’t sync.'); const a = el('a', 'Sign in on nytimes.com', 'b'); a.href = 'https://www.nytimes.com/games/wordle/index.html'; a.target = '_blank'; }
  if (s.state === 'error') el('p', 'The last NYT check failed. It tries again every 30 minutes.');
  el('p', s.last ? `Last sent: ${s.last.game} ${s.last.show}, ${new Date(s.last.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Nothing sent yet. Play a game.');
  el('button', 'Check now', '', async e => { e.target.textContent = 'Checking…'; await ask({ type: 'nyt', force: true }); location.reload(); });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url?.startsWith('https://')) { const o = new URL(tab.url).origin, known = chrome.runtime.getManifest().content_scripts.some(c => c.matches.some(x => x.startsWith(o + '/'))); if (!known) el('button', `Watch ${new URL(o).host} for results`, 'q', async e => { if (await chrome.permissions.request({ origins: [o + '/*'] })) { await ask({ type: 'watch', origin: o }); e.target.textContent = 'Watching. Reload the game.'; } }); }
  el('button', 'Unlink', 'q', async () => { await ask({ type: 'unlink' }); location.reload(); });
})();
