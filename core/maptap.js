// Reads a player's public MapTap profile: the same data anyone sees at maptap.gg/u/NAME.
// MapTap does not document this for other sites, so if they change it, this file is the one to update.
const URL_ = 'https://us-central1-jjexperiment-12af6.cloudfunctions.net/getPublicProfile';
export async function maptapProfile(nickname, get = fetch) {
  const r = await get(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: { nickname: String(nickname).replace(/_/g, ' ') } }), signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`MapTap answered ${r.status}`);
  const u = (await r.json()).result?.user; if (!u?.userId) return null;
  if (u.leaderboardVisible === false) return { id: u.userId, name: u.nickname, hidden: true, scores: {} };
  const scores = {};
  for (const [d, g] of Object.entries(u.gameHistory || {})) { const v = Number(g?.finalScore ?? g?.totalScore), n = (g?.rounds || []).length; if (/^\d{4}-\d\d-\d\d$/.test(d) && Number.isInteger(v) && v > 0 && v <= 1000 && (!n || n >= 5)) scores[d] = { value: v, rounds: (g.rounds || []).map(x => Math.round(x.score)).slice(0, 5) }; }
  return { id: u.userId, name: u.nickname, scores };
}
