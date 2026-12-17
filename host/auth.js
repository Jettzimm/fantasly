// Passwords, random codes and digests. Node's crypto, which Cloudflare also provides.
import crypto from 'node:crypto'; import { promisify } from 'node:util';
const scrypt = promisify(crypto.scrypt);
export const sha = s => crypto.createHash('sha256').update(s).digest('hex');

export const auth = {
  random: n => { const b = crypto.randomBytes(n); return [...b].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); },
  pick: (A, n) => Array.from({ length: n }, () => A[crypto.randomInt(A.length)]).join(''),
  shuffle: a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  digest: sha,
  hash: async pw => { const s = crypto.randomBytes(16); return `${s.toString('hex')}:${(await scrypt(String(pw), s, 32)).toString('hex')}`; },
  verify: async (pw, h) => { const [s, k] = (h || '00:' + '00'.repeat(32)).split(':'); return crypto.timingSafeEqual(await scrypt(pw, Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex')) && !!h; },
};
