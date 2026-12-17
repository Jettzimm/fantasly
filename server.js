// fantas.ly on your own computer or any Node host: Node's http and SQLite, no packages to install.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite'; import { fileURLToPath } from 'node:url';
import { createSite } from './host/app.js'; import { makeStore } from './host/store.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(ROOT, ...p);
export function sqliteStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=4000;');
  return { ...makeStore(sql => { const s = db.prepare(sql); return /^SELECT/.test(sql) ? (...a) => s.all(...a) : (...a) => { s.run(...a); return []; }; }), close: () => db.close() };
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

export function createApp({ file = process.env.DB_FILE || './data/fantasly.db', site = process.env.SITE_URL || '', log = console, ...rest } = {}) {
  const store = sqliteStore(file), app = createSite({ store, site, log, env: process.env, ...rest, files: {
    index: () => fs.readFileSync(at('public/index.html'), 'utf8'), extension: () => fs.readdirSync(at('extension')).map(f => [f, fs.readFileSync(at('extension', f))]) } });
  const jobs = [[app.tidy, 3600000], [app.nag, 600000], [app.pull, 600000]].map(([f, ms]) => { const i = setInterval(f, ms); i.unref(); return i; });
  const server = http.createServer(async (req, res) => {
    try {
      const secure = req.headers['x-forwarded-proto'] === 'https' || site.startsWith('https'), p = new URL(req.url, 'http://x').pathname;
      const out = await app.handle({ method: req.method, path: p, head: n => req.headers[n], secure, origin: site || `${secure ? 'https' : 'http'}://${req.headers.host}`,
        ip: (process.env.TRUST_PROXY !== '0' && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress,
        body: async max => { let n = 0; const c = []; for await (const x of req) { n += x.length; if (n > max) return null; c.push(x); } return Buffer.concat(c).toString(); } });
      if (out) { res.writeHead(out.status, out.headers); return res.end(out.body); }
      const f = /^\/core\/[a-z]+\.js$/.test(p) ? at(p) : /^\/[\w.-]+$/.test(p) ? at('public', p) : null, found = f && fs.existsSync(f);
      res.writeHead(found ? 200 : 404, { 'content-type': found ? TYPES[path.extname(f)] || 'application/octet-stream' : 'text/plain', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'cache-control': 'no-cache' }); res.end(found ? fs.readFileSync(f) : 'Not found');
    } catch (e) { log.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
  });
  server.on('close', () => { jobs.forEach(clearInterval); store.close(); });
  return { server, store, svc: app.svc };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000, { server } = createApp();
  server.listen(port, () => console.log(`fantas.ly is running at http://localhost:${port}`));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
}
