// Gathers the files Cloudflare needs into dist/cloudflare. Wrangler runs this before every deploy.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'dist/cloudflare'), at = (...p) => path.join(root, ...p);
fs.rmSync(out, { recursive: true, force: true }); fs.cpSync(at('public'), path.join(out, 'public'), { recursive: true }); fs.cpSync(at('core'), path.join(out, 'public/core'), { recursive: true });
fs.rmSync(path.join(out, 'public/index.html')); // the worker sends this one, with the invite preview filled in
fs.writeFileSync(path.join(out, 'public/_headers'), '/*\n  x-content-type-options: nosniff\n  referrer-policy: same-origin\n');
fs.writeFileSync(path.join(out, 'files.js'), `export const index = ${JSON.stringify(fs.readFileSync(at('public/index.html'), 'utf8'))};\nexport const extension = ${JSON.stringify(fs.readdirSync(at('extension')).map(f => [f, fs.readFileSync(at('extension', f)).toString('base64')]))};\n`);
console.log('Cloudflare files ready');
