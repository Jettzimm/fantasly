// Bundles the site into one page with a made-up league, for showing people without a server.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const root = path.resolve(import.meta.dirname, '..'), p = f => path.join(root, f); fs.mkdirSync(p('dist'), { recursive: true });
fs.writeFileSync(p('dist/app.tmp.js'), fs.readFileSync(p('public/app.js'), 'utf8').replace("'./api.js'", "'../scripts/demo-api.js'").replaceAll("'/core/", "'../core/").replace("'./themes.js'", "'../public/themes.js'"));
execFileSync('npx', ['-y', 'esbuild@0.25.0', p('dist/app.tmp.js'), '--bundle', '--minify-syntax', '--charset=utf8', '--format=iife', '--target=es2022', `--outfile=${p('dist/app.js')}`], { stdio: 'inherit' });
const js = fs.readFileSync(p('dist/app.js'), 'utf8').replaceAll('</script', '<\\/script');
let h = fs.readFileSync(p('public/index.html'), 'utf8').replace('<!--og-->', '').replace(/<link rel="(icon|manifest)".*\n/, '').replace(/<meta name="description".*\n/, '<meta name="claude:search" content="fantas.ly, a fantasy-league style website for daily games such as Wordle, Connections, Krillion and MapTap. This is a playable demo with made-up friends: set up a season or tournament, post results, skip ahead days, and watch matchups, standings and playoff brackets. Yellow boxing-poster look with red and blue corners.">\n');
h = h.replace('<link rel="stylesheet" href="/style.css">', () => `<style>${fs.readFileSync(p('public/style.css'), 'utf8')}</style>`).replace('<script type="module" src="/app.js"></script>', () => `<script>${js}</script>`);
fs.writeFileSync(p('dist/demo.html'), h); fs.rmSync(p('dist/app.tmp.js')); fs.rmSync(p('dist/app.js')); console.log('dist/demo.html', h.length);
