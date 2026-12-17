// fantas.ly on Cloudflare's free plan. Plain files are served by Cloudflare itself; everything else goes to one
// Durable Object, which holds the SQLite database and wakes itself every 10 minutes for score pulls and reminders.
import { DurableObject } from 'cloudflare:workers'; import { Buffer } from 'node:buffer';
import { createSite } from './app.js'; import { makeStore } from './store.js'; import { index, extension } from '../dist/cloudflare/files.js';

const EVERY = 600000, files = { index: () => index, extension: () => extension.map(([f, b]) => [f, Buffer.from(b, 'base64')]) };
export class League extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.site = env.SITE_URL || await ctx.storage.get('site') || '';
      this.app = createSite({ store: makeStore(sql => (...a) => ctx.storage.sql.exec(sql, ...a).toArray()), files, env, site: this.site });
      if (await ctx.storage.getAlarm() == null) await ctx.storage.setAlarm(Date.now() + EVERY);
    });
  }
  async fetch(req) {
    const url = new URL(req.url), origin = this.env.SITE_URL || url.origin;
    if (origin !== this.site) { this.site = origin; await this.ctx.storage.put('site', origin); } // links in emails need it
    const out = await this.app.handle({ method: req.method, path: url.pathname, head: n => req.headers.get(n), ip: req.headers.get('cf-connecting-ip') || 'local', origin, secure: origin.startsWith('https'),
      body: async max => { const b = await req.arrayBuffer(); return b.byteLength > max ? null : new TextDecoder().decode(b); } });
    return out ? new Response(req.method === 'HEAD' ? null : out.body, { status: out.status, headers: out.headers }) : new Response('Not found', { status: 404 });
  }
  async alarm() { await this.ctx.storage.setAlarm(Date.now() + EVERY); this.app.tidy(); await this.app.pull(); await this.app.nag(); }
}
export default { fetch: (req, env) => env.LEAGUE.get(env.LEAGUE.idFromName('main')).fetch(req) };
