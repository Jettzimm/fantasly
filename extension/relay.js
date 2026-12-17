// Passes shared results to the extension, and asks it to check NYT while you're playing there.
const send = m => { try { chrome.runtime.sendMessage(m, r => { void chrome.runtime.lastError; if (r?.toast) toast(r.toast, r.ok); }); } catch { /* extension was updated; the next page load reconnects */ } };
window.addEventListener('message', e => { if (e.source === window && e.data?.fantasly === 'share') send({ type: 'share', text: e.data.text }); if (e.source === window && e.data?.fantasly === 'friends') send({ type: 'friends', date: e.data.date, rows: e.data.rows, out: e.data.out }); });
if (location.hostname === 'www.nytimes.com') {
  const check = () => document.visibilityState === 'visible' && send({ type: 'nyt' });
  setInterval(check, 20000); addEventListener('pagehide', () => send({ type: 'nyt' }));
}
function toast(text, ok) {
  const d = document.createElement('div'); d.textContent = text; d.setAttribute('role', 'status');
  d.style.cssText = `position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);padding:12px 18px;font:600 15px/1.3 "Libre Franklin",system-ui,sans-serif;background:${ok ? '#ffd21a' : '#17133a'};color:${ok ? '#17133a' : '#fff'};border-radius:4px;box-shadow:0 2px 0 #17133a;max-width:88vw`;
  document.documentElement.append(d); setTimeout(() => d.remove(), 4000);
}
