// Runs in the game's page. When the game's own Share button copies or shares a result, pass a copy of that text along.
(() => {
  if (window.__fantasly) return; window.__fantasly = true;
  const tell = t => { if (typeof t === 'string' && t.length > 5 && t.length < 4000) window.postMessage({ fantasly: 'share', text: t }, location.origin); };
  // On Krillion, read the friends list the page itself loads. Only usernames and scores are kept.
  if (location.hostname.endsWith('krillion.io')) {
    const f = window.fetch; window.fetch = async (...a) => {
      const r = await f(...a); try { const u = new URL(a[0]?.url || a[0], location.href), m = (a[1]?.method || a[0]?.method || 'GET').toUpperCase();
        if (u.pathname === '/api/friends' && m === 'GET') { if (!r.ok) window.postMessage({ fantasly: 'friends', out: true }, location.origin); else r.clone().json().then(d => Array.isArray(d.leaderboard) && window.postMessage({ fantasly: 'friends', date: d.date, rows: d.leaderboard.map(x => ({ username: x.username, score: x.score ?? null, self: !!x.self })) }, location.origin)).catch(() => {}); } } catch { /* leave the page alone */ }
      return r;
    };
  }
  const c = navigator.clipboard;
  if (c) {
    const w = c.writeText?.bind(c); if (w) c.writeText = t => { tell(t); return w(t); };
    const wr = c.write?.bind(c); if (wr) c.write = items => { for (const i of items) if (i.types.includes('text/plain')) i.getType('text/plain').then(b => b.text()).then(tell).catch(() => {}); return wr(items); };
  }
  if (navigator.share) { const s = navigator.share.bind(navigator); navigator.share = d => { tell([d?.text, d?.url].filter(Boolean).join('\n')); return s(d); }; }
  document.addEventListener('copy', e => setTimeout(() => tell(e.clipboardData?.getData('text/plain') || String(getSelection())), 0));
})();
