// On the fantas.ly site only: lets the Account page see the extension and hand it a key with one click.
const say = m => window.postMessage({ fantasly: 'ext', ...m }, location.origin);
const status = () => chrome.runtime.sendMessage({ type: 'status' }, s => { void chrome.runtime.lastError; say({ status: s || {} }); });
window.addEventListener('message', e => {
  if (e.source !== window || e.data?.fantasly !== 'page') return;
  if (e.data.ask === 'status') status();
  if (e.data.ask === 'link') chrome.runtime.sendMessage({ type: 'link', key: e.data.key }, () => { void chrome.runtime.lastError; status(); });
  if (e.data.ask === 'krillion') chrome.runtime.sendMessage({ type: 'krillion' }, () => { void chrome.runtime.lastError; status(); });
  if (e.data.ask === 'sync') chrome.runtime.sendMessage({ type: 'nyt', force: true }, () => { void chrome.runtime.lastError; status(); });
});
