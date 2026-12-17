// Calendar helpers. Days are 'YYYY-MM-DD' strings so no time zone can shift them.
const DAY = 86400000;
const utc = d => Date.parse(d + 'T00:00:00Z');
export const isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(utc(d)) && iso(utc(d)) === d;
export const iso = ms => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d, n) => iso(utc(d) + n * DAY);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
export const weekday = d => new Date(utc(d)).getUTCDay();
export const isWeekend = d => [0, 6].includes(weekday(d));

const fmts = new Map();
function parts(ms, tz) {
  if (!fmts.has(tz)) fmts.set(tz, new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  return Object.fromEntries(fmts.get(tz).formatToParts(ms).map(p => [p.type, p.value]));
}
export const validTz = tz => { try { parts(0, tz); return true; } catch { return false; } };
export const dayIn = (ms, tz) => { const p = parts(ms, tz); return `${p.year}-${p.month}-${p.day}`; };
export const hourIn = (ms, tz) => +parts(ms, tz).hour;
// The instant at which a wall clock in tz reads `hour`:00 on `day`.
export function zoned(day, hour, tz) {
  const want = utc(day) + hour * 3600000;
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = parts(t, tz);
    t += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return t;
}
