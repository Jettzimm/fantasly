// A look for each game's league: our own drawings and colours, based on what the game is about.
// None of it is the games' own logos, characters or artwork.
const r = (x, y, w, h, f, o = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${o}/>`;
const c = (x, y, q, f, o = '') => `<circle cx="${x}" cy="${y}" r="${q}" fill="${f}" ${o}/>`;
const p = (d, f, o = '') => `<path d="${d}" fill="${f}" ${o}/>`;
const svg = (w, h, b, x = 0) => `<svg class="motif" viewBox="${x} 0 ${w - x} ${h}" aria-hidden="true" preserveAspectRatio="xMaxYMax meet">${b}</svg>`;
const letters = s => ([...String(s || 'FANTASLY').toUpperCase().replace(/[^A-Z0-9]/g, '')].slice(0, 5).join('') + 'FANTA').slice(0, 5);

const MOTIF = {
  // rows of letter tiles that spell the league's own name
  tiles: (t, n) => { const w = letters(n), P = [[2, 2, 0, 2, 1], [0, 1, 0, 2, 2], [0, 0, 1, 0, 0]], F = [t.off, t.b, t.a]; return svg(300, 180, P.slice().reverse().map((row, y) => row.map((k, x) => r(x * 60 + 2, y * 60 + 2, 54, 54, F[y === 2 ? 2 : k], 'rx="4"') + (y === 2 ? `<text x="${x * 60 + 29}" y="${y * 60 + 42}" text-anchor="middle" font-family="Libre Franklin,sans-serif" font-weight="800" font-size="36" fill="#fff">${w[x]}</text>` : '')).join('')).join('')); },
  // four sorted groups
  bands: t => svg(300, 180, t.four.map((f, y) => y < 3 ? r(2, y * 45 + 2, 296, 40, f, 'rx="8"') : [0, 1, 2, 3].map(x => r(x * 75 + 2, y * 45 + 2, 69, 40, t.four[(x * 3 + 1) % 4], 'rx="8"')).join('')).join('')),
  // a pixel submarine going down through the water
  ocean: () => { const S = ['......pp........', '......pp........', '.....pppp.......', '..yyyyyyyyyyy...', '.yyyyyyyyyyyyy.k', 'yyywwyywwyyyyykk', 'yyywwyywwyyyyykk', '.yyyyyyyyyyyyy.k', '..yyyyyyyyyyy...'], C = { y: '#ff7a6b', p: '#c94f5c', w: '#baf5f0', k: '#8cc7d9' }, u = 8; return svg(300, 200, S.map((l, y) => [...l].map((k, x) => C[k] ? r(110 + x * u, 60 + y * u, u + .4, u + .4, C[k]) : '').join('')).join('') + [[96, 40], [84, 20], [262, 30], [60, 110], [280, 120]].map(([x, y], i) => r(x, y, i % 2 ? 6 : 10, i % 2 ? 6 : 10, '#7fe0e0', 'opacity=".8"')).join('') + p('M90 116 L0 96 L0 168 Z', '#baf5f0', 'opacity=".16"') + [0, 24, 48, 80, 112, 136, 168, 200, 232, 264, 288].map((x, i) => r(x, 200 - [16, 24, 12, 32, 20, 12, 28, 16, 36, 20, 12][i], 24, 40, '#0a3a52')).join('') + [[20, 5], [150, 4], [240, 6]].map(([x, k]) => Array.from({ length: k }, (_, i) => r(x + (i % 2) * 8, 192 - i * 8, 8, 8, '#2fa7a0')).join('')).join('')); },
  // a globe with grid lines, a flight path and two pins
  globe: t => svg(300, 200, c(190, 110, 96, t.off) + `<g fill="none" stroke="${t.line}" stroke-width="2"><ellipse cx="190" cy="110" rx="34" ry="96"/><ellipse cx="190" cy="110" rx="72" ry="96"/><path d="M94 110h192M106 64h168M106 156h168"/></g>` + p('M140 56q26-18 46 0t30 10q-6 30-34 26t-28 22q-28-8-26-30t12-28z', t.a, 'opacity=".9"') + p('M214 124q28-8 44 8t-6 40q-22 16-36-4t-2-44z', t.a, 'opacity=".9"') + `<path d="M128 96Q176 10 246 138" fill="none" stroke="${t.fi}" stroke-width="3" stroke-dasharray="7 7"/>` + [[128, 96], [246, 138]].map(([x, y]) => p(`M${x} ${y}c-18-22-14-40 0-40s18 18 0 40z`, t.b) + c(x, y - 26, 5, '#fff')).join(''), 84),
  crossword: t => svg(300, 180, [0, 1, 2, 3, 4].map(y => [0, 1, 2, 3, 4].map(x => { const b = [0, 4, 20, 24, 12].includes(y * 5 + x); return r(120 + x * 36, y * 36, 34, 34, b ? t.ink : y === 1 ? t.b : '#fff') + (!b && (y === 0 || x === 0) ? `<text x="${123 + x * 36}" y="${y * 36 + 11}" font-size="10" font-weight="700" font-family="Libre Franklin,sans-serif" fill="${t.ink}">${x + y + 1}</text>` : ''); }).join('')).join(''), 118),
  // words found by joining letters
  path: t => svg(300, 180, (P => `<path d="${P.map(([x, y], i) => (i ? 'L' : 'M') + (30 + x * 48) + ' ' + (24 + y * 44)).join('')}" fill="none" stroke="${t.b}" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/>` + Array.from({ length: 24 }, (_, i) => [i % 6, i / 6 | 0]).map(([x, y]) => c(30 + x * 48, 24 + y * 44, 16, P.some(q => q[0] === x && q[1] === y) ? t.b : t.off)).join(''))([[0, 2], [1, 1], [2, 1], [3, 2], [4, 1], [5, 0], [4, 3]].slice(0, 6))),
  hex: t => { const h = (x, y, f) => p(Array.from({ length: 6 }, (_, i) => (i ? 'L' : 'M') + (x + 42 * Math.cos(i * Math.PI / 3)).toFixed(1) + ' ' + (y + 42 * Math.sin(i * Math.PI / 3)).toFixed(1)).join('') + 'Z', f); return svg(300, 230, h(170, 115, t.a) + [0, 1, 2, 3, 4, 5].map(i => h(170 + 78 * Math.cos(Math.PI / 6 + i * Math.PI / 3), 115 + 78 * Math.sin(Math.PI / 6 + i * Math.PI / 3), t.off)).join('')); },
  domino: t => { const d = (x, y, a, b, rot) => `<g transform="rotate(${rot} ${x + 60} ${y + 30})">${r(x, y, 120, 60, '#fff', 'rx="10"')}<path d="M${x + 60} ${y + 8}v44" stroke="${t.b}" stroke-width="3"/>${[[a, x], [b, x + 60]].map(([n, q]) => [[30, 30], [16, 16], [44, 44], [16, 44], [44, 16], [16, 30], [44, 30]].slice(n % 2 ? 0 : 1, n % 2 ? n : n + 1).map(([u, v]) => c(q + u, y + v, 5.5, t.ink)).join('')).join('')}</g>`; return svg(300, 190, d(40, 20, 3, 5, -10) + d(150, 66, 5, 2, 8) + d(56, 118, 4, 1, -4)); },
  // coloured regions with one marker in each
  regions: t => { const M = ['aabbb', 'aacbb', 'dccce', 'ddcee', 'ddeee'], F = { a: t.a, b: t.b, c: '#f4d35e', d: '#7cc6a4', e: '#c9a3e0' }, K = [1, 8, 12, 15, 24]; return svg(300, 190, M.map((l, y) => [...l].map((k, x) => r(110 + x * 38, y * 38, 38, 38, F[k], `stroke="${t.ink}" stroke-width="2"`) + (K.includes(y * 5 + x) ? p(`M${129 + x * 38} ${9 + y * 38}l10 10-10 10-10-10z`, t.ink) : '')).join('')).join(''), 108); },
  film: t => svg(300, 180, `<g transform="rotate(-8 150 90)">${r(-20, 40, 360, 110, t.ink)}${Array.from({ length: 18 }, (_, i) => r(-14 + i * 20, 46, 10, 10, t.y) + r(-14 + i * 20, 134, 10, 10, t.y)).join('')}${[t.a, t.b, t.off, t.a].map((f, i) => r(-10 + i * 86, 64, 78, 62, f)).join('')}</g>`),
  wave: t => svg(300, 180, Array.from({ length: 22 }, (_, i) => { const h = 20 + Math.abs(Math.sin(i * .9) * 90 + Math.sin(i * 2.1) * 50); return r(i * 13.6, 90 - h / 2, 8, h, i < 12 ? t.b : t.off, 'rx="4"'); }).join('')),
  nine: t => svg(300, 190, Array.from({ length: 9 }, (_, i) => r(110 + (i % 3) * 63, (i / 3 | 0) * 63, 58, 58, [0, 2, 3, 4, 7].includes(i) ? t.a : t.off, 'rx="3"')).join(''), 108),
};
// y field colour, fi ink on the field, a and b the two corners, off a quiet shade of the field
const T = {
  word: { m: 'tiles', y: '#e9efe6', fi: '#1c2a1e', a: '#3d7d45', b: '#a07a12', off: '#9aa39b', font: 'Zilla Slab', k: .74 },
  map: { m: 'globe', y: '#103a5c', fi: '#f2fbff', a: '#1f8a70', b: '#e0582f', off: '#1d5f8f', line: '#6fb4d6', font: 'Saira Condensed', k: .82 },
  logic: { m: 'regions', y: '#f7e6dc', fi: '#33201a', a: '#c2452d', b: '#2c6cb0', font: 'Saira Condensed', k: .82 },
};
const G = {
  wordle: { ...T.word }, quordle: { ...T.word, y: '#dcebf2', fi: '#10303f', a: '#1f6f8f', b: '#b0641a' }, octordle: { ...T.word, y: '#e8def4', fi: '#2c1746', a: '#6d3fa0', b: '#17786f' }, nerdle: { ...T.word, y: '#e4edcf', fi: '#26330a', a: '#55761a', b: '#8a3f6d' }, waffle: { ...T.word, y: '#f9e3b8', fi: '#44290a', a: '#9c5f14', b: '#3d7d45' },
  connections: { m: 'bands', y: '#dcd0f2', fi: '#2a1a45', a: '#7a4fa8', b: '#3565b0', four: ['#f2cf4a', '#8fb96a', '#8fb0ea', '#a077c2'], font: 'Zilla Slab', k: .74 },
  krillion: { m: 'ocean', y: '#08273d', fi: '#d8fbff', a: '#c43c58', b: '#0e7486', font: 'Pixelify Sans', k: .72, dark: ['#04121f', '#0a2233', '#1b4257'] },
  maptap: { ...T.map, y: '#0a1f3c', off: '#15477a', dark: ['#071427', '#0f2442', '#21406b'] }, worldle: { ...T.map, y: '#d9efe4', fi: '#0e3325', off: '#8cc7ae', line: '#4c9a7c', a: '#26775a', b: '#b5482a' }, globle: { ...T.map, y: '#f7d9c9', fi: '#46180a', off: '#eba98b', line: '#c9734f', a: '#a8442a', b: '#1f6a86' }, travle: { ...T.map, y: '#e0edcf', fi: '#22350f', off: '#a9cb85', line: '#739b4c', a: '#4d7d2c', b: '#b0521f' }, timeguessr: { ...T.map, y: '#ecdcc0', fi: '#3b2711', off: '#c8a878', line: '#94744a', a: '#7a5426', b: '#27647a' }, tradle: { ...T.map, y: '#f3e4ac', fi: '#3b2f06', off: '#d9bd58', line: '#a58a2b', a: '#7d6414', b: '#2b6e8c' },
  mini: { m: 'crossword', y: '#bfe0f7', fi: '#0c2438', a: '#1f6fa8', b: '#a8622a', font: 'Zilla Slab', k: .74 },
  strands: { m: 'path', y: '#c5e6e8', fi: '#0c3336', a: '#1d7a83', b: '#a8741a', off: '#eef9f9', font: 'Zilla Slab', k: .74 },
  spellingbee: { m: 'hex', y: '#f9d649', fi: '#33270a', a: '#9a6a00', b: '#3d5c8c', off: '#fff3bf', font: 'Zilla Slab', k: .74 },
  pips: { m: 'domino', y: '#f3c9dc', fi: '#421228', a: '#a83f6e', b: '#4a5bb0', font: 'Zilla Slab', k: .74 },
  queens: { ...T.logic }, tango: { ...T.logic, y: '#fbe3bd', fi: '#402607', a: '#b5650f', b: '#33659e' }, zip: { ...T.logic, m: 'path', y: '#ffd9cc', fi: '#45160a', a: '#c2401f', b: '#33659e', off: '#fff' }, minisudoku: { ...T.logic, m: 'nine', y: '#d5e1ec', fi: '#14283a', a: '#42678a', b: '#a8552a', off: '#fff' },
  pinpoint: { ...T.logic, m: 'bands', y: '#d3e2f7', fi: '#122746', a: '#33659e', b: '#a3542a', four: ['#9cc0ee', '#6f9fdd', '#4a7fc4', '#2f5f9e'] }, crossclimb: { ...T.logic, m: 'bands', y: '#cfe8ea', fi: '#0e3438', a: '#26747b', b: '#a35a22', four: ['#a5d6d9', '#77bcc1', '#4b9ba1', '#2b7a80'] },
  framed: { m: 'film', y: '#f1c9c2', fi: '#3c0e12', a: '#8c2f39', b: '#2f6075', off: '#d8897d', font: 'League Gothic', k: 1 }, guessthegame: { m: 'film', y: '#d6d0f5', fi: '#1f164d', a: '#5547ad', b: '#a34a1f', off: '#9d92dd', font: 'Pixelify Sans', k: .72 },
  bandle: { m: 'wave', y: '#efcdec', fi: '#3d0f38', a: '#963f8f', b: '#2c6ab0', off: '#d896d1', font: 'League Gothic', k: 1 }, contexto: { m: 'bands', y: '#c9e9e2', fi: '#0b352d', a: '#1f7a6d', b: '#a3542a', four: ['#e58a7a', '#f0c96b', '#8ccf9c', '#4fae8e'], font: 'Zilla Slab', k: .74 },
  immaculategrid: { m: 'nine', y: '#dfe9d5', fi: '#1d2c14', a: '#4c7a35', b: '#a5342f', off: '#fff', font: 'League Gothic', k: 1 },
};
export const themeOf = id => G[id] || null;
export function themeVars(id) {
  const t = G[id]; if (!t) return {};
  const v = { '--yellow': t.y, '--fi': t.fi, '--red': t.a, '--blue': t.b, '--dis': `"${t.font}"`, '--k': t.k, '--w': t.font === 'League Gothic' ? 400 : 700 };
  if (t.dark) Object.assign(v, { 'color-scheme': 'dark', '--bg': t.dark[0], '--soft': t.dark[1], '--line': t.dark[2], '--foot': '#020a12' });
  return v;
}
export const motif = (id, name) => { const t = G[id]; return t ? MOTIF[t.m]({ ...t, ink: t.fi }, name) : ''; };
export const motifName = id => G[id]?.m || '';
