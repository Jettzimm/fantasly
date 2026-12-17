export const DEMO = null;
export async function api(method, path, body) {
  let r; try { r = await fetch('/api' + path, { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) }); }
  catch { throw Object.assign(new Error("Can't reach fantas.ly. Check your connection and try again."), { status: 0 }); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { status: r.status, ask: d.ask }); return d;
}
