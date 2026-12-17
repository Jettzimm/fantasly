// Records kept as JSON in SQLite. `prepare(sql)` returns a function that runs it and gives back the rows,
// so the same code works on Node's SQLite and on Cloudflare's.
const IDX = { users: ['email'], sessions: ['user'], leagues: ['code', 'owner', 'game'], members: ['league', 'user'], scores: ['user'], overrides: ['league'], games: ['owner'], anchors: [], links: ['user'], feeds: ['league'] };
export function makeStore(prepare) {
  const q = {}, un = r => r && JSON.parse(r.data);
  for (const [k, fields] of Object.entries(IDX)) {
    prepare(`CREATE TABLE IF NOT EXISTS ${k} (id TEXT PRIMARY KEY, data TEXT NOT NULL)`)();
    for (const f of fields) prepare(`CREATE ${k + f === 'usersemail' || f === 'code' ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${k}_${f} ON ${k}(json_extract(data,'$.${f}'))`)();
    q[k] = { get: prepare(`SELECT data FROM ${k} WHERE id=?`), put: prepare(`INSERT INTO ${k}(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data`), del: prepare(`DELETE FROM ${k} WHERE id=?`), all: prepare(`SELECT data FROM ${k}`), by: Object.fromEntries(fields.map(f => [f, prepare(`SELECT data FROM ${k} WHERE json_extract(data,'$.${f}')=?`)])) };
  }
  return { get: (k, id) => un(q[k].get(id)[0]), put: (k, id, v) => { q[k].put(id, JSON.stringify(v)); }, del: (k, id) => { q[k].del(id); }, find: (k, f, v) => q[k].by[f](v).map(un), all: k => q[k].all().map(un) };
}
