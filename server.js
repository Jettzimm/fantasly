// fantas.ly server: Node's own http and SQLite, no packages to install.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import crypto from 'node:crypto'; import { promisify } from 'node:util'; import { DatabaseSync } from 'node:sqlite'; import { fileURLToPath } from 'node:url';
import { createService } from './core/service.js'; import { maptapProfile } from './core/maptap.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), scrypt = promisify(crypto.scrypt);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

export function sqliteStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=4000;');
  const IDX = { users: ['email'], sessions: ['user'], leagues: ['code', 'owner', 'game'], members: ['league', 'user'], scores: ['user'], overrides: ['league'], games: ['owner'], anchors: [], links: ['user'], feeds: ['league'] }, q = {};
  for (const [k, fs_] of Object.entries(IDX)) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${k} (id TEXT PRIMARY KEY, data TEXT NOT NULL)`);
    for (const f of fs_) db.exec(`CREATE ${k + f === 'usersemail' || f === 'code' ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${k}_${f} ON ${k}(json_extract(data,'$.${f}'))`);
    q[k] = { get: db.prepare(`SELECT data FROM ${k} WHERE id=?`), put: db.prepare(`INSERT INTO ${k}(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data`), del: db.prepare(`DELETE FROM ${k} WHERE id=?`), all: db.prepare(`SELECT data FROM ${k}`), by: Object.fromEntries(fs_.map(f => [f, db.prepare(`SELECT data FROM ${k} WHERE json_extract(data,'$.${f}')=?`)])) };
  }
  const un = r => r && JSON.parse(r.data);
  return { get: (k, id) => un(q[k].get.get(id)), put: (k, id, v) => { q[k].put.run(id, JSON.stringify(v)); }, del: (k, id) => { q[k].del.run(id); }, find: (k, f, v) => q[k].by[f].all(v).map(un), all: k => q[k].all.all().map(un), close: () => db.close() };
}

export const auth = {
  random: n => { const b = crypto.randomBytes(n); return [...b].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); },
  pick: (A, n) => Array.from({ length: n }, () => A[crypto.randomInt(A.length)]).join(''),
  shuffle: a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  digest: sha,
  hash: async pw => { const s = crypto.randomBytes(16); return `${s.toString('hex')}:${(await scrypt(String(pw), s, 32)).toString('hex')}`; },
  verify: async (pw, h) => { const [s, k] = (h || '00:' + '00'.repeat(32)).split(':'); return crypto.timingSafeEqual(await scrypt(pw, Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex')) && !!h; },
};

// A plain zip writer, so the extension can be downloaded already pointed at this site.
function zip(files) {
  const out = [], dir = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(zlib.crc32(data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    out.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...out, d, e]);
}
export function extensionFiles(site) {
  const dir = path.join(ROOT, 'extension'), host = new URL(site).origin;
  return fs.readdirSync(dir).map(f => { let d = fs.readFileSync(path.join(dir, f)); if (/\.(js|json|html)$/.test(f)) d = Buffer.from(d.toString().replaceAll('https://fantasly.example', host.replace(/:\d+$/, f === 'manifest.json' ? '' : '$&'))); return [f, d]; });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

export function createApp({ file = process.env.DB_FILE || './data/fantasly.db', site = process.env.SITE_URL || '', now = Date.now, shuffle, log = console, remote = { maptap: maptapProfile } } = {}) {
  const store = sqliteStore(file), from = process.env.MAIL_FROM || 'fantas.ly <onboarding@resend.dev>';
  let seenSite = site;
  async function mail(to, subject, body) {
    const text = body.replaceAll('{site}', seenSite);
    if (!process.env.RESEND_API_KEY) return log.info(`[mail not set up] to ${to}: ${subject}\n${text}`);
    try { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from, to, subject, text }) }); if (!r.ok) log.error('mail failed', r.status, await r.text()); } catch (e) { log.error('mail failed', e.message); }
  }
  const svc = createService({ store, now, auth, mail, shuffle, remote });
  const hits = new Map(); // simple per-address limits on the endpoints worth guessing at
  const limited = (key, max, ms) => { const t = Date.now(), h = (hits.get(key) || []).filter(x => t - x < ms); h.push(t); hits.set(key, h); return h.length > max; };
  const tidy = setInterval(() => { const t = Date.now(); for (const [k, h] of hits) if (t - h.at(-1) > 3600000) hits.delete(k); for (const s of store.all('sessions')) if (s.until < now()) store.del('sessions', s.id); }, 3600000);
  const nag = setInterval(() => { if (process.env.RESEND_API_KEY) for (const r of svc.reminders()) mail(r.email, `You haven't played ${r.games.join(' or ')} today`, `${r.name}, a day with no score counts as 0.\n\nPlay ${r.games.join(' and ')} before midnight, then post your result: {site}/#home\n\nTurn these off under Account: {site}/#account`); }, 600000);
  let polling = false; const pull = setInterval(async () => { if (polling) return; polling = true; try { await svc.poll(); } catch (e) { log.error('poll failed', e.message); } polling = false; }, 600000);
  pull.unref(); tidy.unref(); nag.unref();

  const server = http.createServer(async (req, res) => {
    const secure = req.headers['x-forwarded-proto'] === 'https' || site.startsWith('https'), origin = site || `${secure ? 'https' : 'http'}://${req.headers.host}`; seenSite = origin;
    const send = (status, body, type = 'application/json', extra = {}) => { res.writeHead(status, { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', ...extra }); res.end(body); };
    const json = (s, d, extra) => send(s, JSON.stringify(d), 'application/json', { 'cache-control': 'no-store', ...extra });
    try {
      const url = new URL(req.url, 'http://x'), p = url.pathname, ip = (process.env.TRUST_PROXY !== '0' && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
      if (p === '/healthz') return send(200, 'ok', 'text/plain');
      if (p.startsWith('/api/')) {
        const route = p.slice(4); let body = {};
        if (req.method !== 'GET') {
          if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(415, { error: 'Send JSON.' });
          let n = 0; const chunks = []; for await (const c of req) { n += c.length; if (n > 64000) return json(413, { error: 'That is too long.' }); chunks.push(c); }
          try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { return json(400, { error: 'That was not valid JSON.' }); }
        }
        if (/^\/(login|signup|forgot|reset)$/.test(route) && (limited(ip + route, 30, 900000) || limited('who' + route + String(body.email || body.user).toLowerCase(), 10, 900000))) return json(429, { error: 'Too many tries. Wait 15 minutes and try again.' });
        if (limited(ip, 600, 60000)) return json(429, { error: 'Slow down for a minute.' });
        let uid = null, scope = 'session', sid = null; const key = (req.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];
        if (key) { uid = svc.userForKey(key); scope = 'key'; if (!uid) return json(401, { error: 'That key is no longer valid. Link again from fantas.ly.' }); }
        else { sid = (req.headers.cookie || '').match(/(?:^|; )fantasly=([a-z0-9]+)/)?.[1]; const s = sid && store.get('sessions', sha(sid)); if (s && s.until > now()) uid = s.user; if (route === '/sync' || route === '/friends') uid = null; }
        const r = await svc.handle(req.method, route, body, uid, scope), head = {};
        const cookie = (v, age) => `fantasly=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
        if (r.revoke) for (const s of store.find('sessions', 'user', r.revoke)) store.del('sessions', s.id);
        if (r.login) { const tok = auth.random(40), h = sha(tok); store.put('sessions', h, { id: h, user: r.login, until: now() + 180 * 86400000 }); head['set-cookie'] = cookie(tok, 180 * 86400); }
        if (r.logout && sid) { store.del('sessions', sha(sid)); head['set-cookie'] = cookie('', 0); }
        return json(r.status, r.data, head);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed', 'text/plain');
      if (p === '/config.json') return json(200, Object.fromEntries([['store', 'STORE_URL'], ['shortcut', 'SHORTCUT_URL']].map(([k, v]) => [k, /^https:\/\//.test(process.env[v] || '') ? process.env[v] : null])));
      if (p === '/extension.zip') return send(200, zip(extensionFiles(origin)), 'application/zip', { 'content-disposition': 'attachment; filename="fantasly-sync.zip"' });
      let file = p === '/' || p === '/share' || p.startsWith('/j/') ? 'public/index.html' : /^\/core\/[a-z]+\.js$/.test(p) ? p.slice(1) : /^\/[\w.-]+$/.test(p) ? 'public' + p : null;
      file &&= path.join(ROOT, file);
      if (!file || !fs.existsSync(file)) return send(404, 'Not found', 'text/plain');
      let data = fs.readFileSync(file);
      if (file.endsWith('index.html')) {
        const i = p.startsWith('/j/') && svc.invite(p.slice(3, 12)), t = i ? `${i.from} wants you in ${i.name}` : 'fantas.ly', d = i ? `A ${i.game} league. Join and play.` : 'Start a league for any daily game with your friends.';
        data = data.toString().replace('<!--og-->', `<meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(d)}"><meta property="og:image" content="${esc(origin)}/og.png"><meta name="twitter:card" content="summary_large_image">`);
        return send(200, data, TYPES['.html'], { 'content-security-policy': CSP, 'cache-control': 'no-cache' });
      }
      send(200, data, TYPES[path.extname(file)] || 'application/octet-stream', { 'cache-control': 'no-cache' });
    } catch (e) { log.error(e); if (!res.headersSent) json(500, { error: 'Something broke on our side. Try again.' }); else res.end(); }
  });
  server.on('close', () => { clearInterval(tidy); clearInterval(nag); clearInterval(pull); store.close(); });
  return { server, store, svc };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000, { server } = createApp();
  server.listen(port, () => console.log(`fantas.ly is running at http://localhost:${port}`));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
}
