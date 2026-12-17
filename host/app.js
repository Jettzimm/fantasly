// Everything the site answers apart from plain files. server.js runs it on Node, host/worker.js on Cloudflare.
import { createService } from '../core/service.js'; import { maptapProfile } from '../core/maptap.js'; import { auth, sha } from './auth.js'; import { zip } from './zip.js'; import { Buffer } from 'node:buffer';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

// files: { index: () => html text, extension: () => [[name, Buffer]] }
export function createSite({ store, files, env = {}, site = '', now = Date.now, shuffle, log = console, remote = { maptap: maptapProfile } }) {
  const from = env.MAIL_FROM || 'fantas.ly <onboarding@resend.dev>'; let seen = site, polling = false;
  async function mail(to, subject, body) {
    const text = body.replaceAll('{site}', seen);
    if (!env.RESEND_API_KEY) return log.info(`[mail not set up] to ${to}: ${subject}\n${text}`);
    try { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from, to, subject, text }) }); if (!r.ok) log.error('mail failed', r.status, await r.text()); } catch (e) { log.error('mail failed', e.message); }
  }
  const svc = createService({ store, now, auth, mail, shuffle, remote });
  const hits = new Map(); // simple per-address limits on the endpoints worth guessing at
  const limited = (key, max, ms) => { const t = Date.now(), h = (hits.get(key) || []).filter(x => t - x < ms); h.push(t); hits.set(key, h); return h.length > max; };

  // req: { method, path, head(name), ip, origin, secure, body(max) => text, or null when it is too long }
  async function handle({ method, path: p, head, ip, origin, secure, body: read }) {
    seen = origin;
    const send = (status, body, type = 'application/json', extra = {}) => ({ status, body, headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', ...extra } });
    const json = (s, d, extra) => send(s, JSON.stringify(d), 'application/json', { 'cache-control': 'no-store', ...extra });
    try {
      if (p === '/healthz') return send(200, 'ok', 'text/plain');
      if (p.startsWith('/api/')) {
        const route = p.slice(4); let body = {};
        if (method !== 'GET') {
          if (!/^application\/json/.test(head('content-type') || '')) return json(415, { error: 'Send JSON.' });
          const raw = await read(64000); if (raw == null) return json(413, { error: 'That is too long.' });
          try { body = JSON.parse(raw || '{}'); } catch { return json(400, { error: 'That was not valid JSON.' }); }
        }
        if (/^\/(login|signup|forgot|reset)$/.test(route) && (limited(ip + route, 30, 900000) || limited('who' + route + String(body.email || body.user).toLowerCase(), 10, 900000))) return json(429, { error: 'Too many tries. Wait 15 minutes and try again.' });
        if (limited(ip, 600, 60000)) return json(429, { error: 'Slow down for a minute.' });
        let uid = null, scope = 'session', sid = null; const key = (head('authorization') || '').match(/^Bearer (.+)$/)?.[1];
        if (key) { uid = svc.userForKey(key); scope = 'key'; if (!uid) return json(401, { error: 'That key is no longer valid. Link again from fantas.ly.' }); }
        else { sid = (head('cookie') || '').match(/(?:^|; )fantasly=([a-z0-9]+)/)?.[1]; const s = sid && store.get('sessions', sha(sid)); if (s && s.until > now()) uid = s.user; if (route === '/sync' || route === '/friends') uid = null; }
        const r = await svc.handle(method, route, body, uid, scope), out = {};
        const cookie = (v, age) => `fantasly=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
        if (r.revoke) for (const s of store.find('sessions', 'user', r.revoke)) store.del('sessions', s.id);
        if (r.login) { const tok = auth.random(40), h = sha(tok); store.put('sessions', h, { id: h, user: r.login, until: now() + 180 * 86400000 }); out['set-cookie'] = cookie(tok, 180 * 86400); }
        if (r.logout && sid) { store.del('sessions', sha(sid)); out['set-cookie'] = cookie('', 0); }
        return json(r.status, r.data, out);
      }
      if (method !== 'GET' && method !== 'HEAD') return send(405, 'Method not allowed', 'text/plain');
      if (p === '/config.json') return json(200, { mail: !!env.RESEND_API_KEY, ...Object.fromEntries([['store', 'STORE_URL'], ['shortcut', 'SHORTCUT_URL']].map(([k, v]) => [k, /^https:\/\//.test(env[v] || '') ? env[v] : null])) });
      if (p === '/extension.zip') return send(200, zip(pointed(files.extension(), origin)), 'application/zip', { 'content-disposition': 'attachment; filename="fantasly-sync.zip"' });
      if (p === '/' || p === '/share' || p === '/index.html' || p.startsWith('/j/')) {
        const i = p.startsWith('/j/') && svc.invite(p.slice(3, 12)), t = i ? `${i.from} wants you in ${i.name}` : 'fantas.ly', d = i ? `A ${i.game} league. Join and play.` : 'Start a league for any daily game with your friends.';
        const og = `<meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(d)}"><meta property="og:image" content="${esc(origin)}/og.png"><meta name="twitter:card" content="summary_large_image">`;
        return send(200, files.index().replace('<!--og-->', () => og), 'text/html; charset=utf-8', { 'content-security-policy': CSP, 'cache-control': 'no-cache' });
      }
      return null; // a plain file, or nothing
    } catch (e) { log.error(e); return json(500, { error: 'Something broke on our side. Try again.' }); }
  }

  return { svc, handle,
    tidy() { const t = Date.now(); for (const [k, h] of hits) if (t - h.at(-1) > 3600000) hits.delete(k); for (const s of store.all('sessions')) if (s.until < now()) store.del('sessions', s.id); },
    async nag() { if (env.RESEND_API_KEY) for (const r of svc.reminders()) await mail(r.email, `You haven't played ${r.games.join(' or ')} today`, `${r.name}, a day with no score counts as 0.\n\nPlay ${r.games.join(' and ')} before midnight, then post your result: {site}/#home\n\nTurn these off under Account: {site}/#account`); },
    async pull() { if (polling) return; polling = true; try { await svc.poll(); } catch (e) { log.error('poll failed', e.message); } polling = false; },
  };
}

// The extension ships with a placeholder address. This points it at the site it was downloaded from.
const pointed = (list, site) => { const host = new URL(site).origin; return list.map(([f, d]) => [f, /\.(js|json|html)$/.test(f) ? Buffer.from(d.toString().replaceAll('https://fantasly.example', host.replace(/:\d+$/, f === 'manifest.json' ? '' : '$&'))) : d]); };
