// LankyBox shared leaderboard: a Cloudflare Worker with one SQLite Durable Object.
// POST /score {game, name, score}   GET /top?game=flyer   GET /all
const GAMES = {
  flyer: { lower: false, min: 1, max: 5000 },
  snow: { lower: false, min: 1, max: 200000 },
};
for (let i = 1; i <= 12; i++) GAMES['donut' + i] = { lower: true, min: 2, max: 900 };
const BAD = new Set(['ASS', 'FUK', 'FUC', 'FCK', 'SEX', 'CUM', 'DIK', 'DIC', 'COC', 'KKK', 'NIG', 'NAZ', 'FAG', 'TIT', 'PIS', 'POO', 'WTF', 'GAY', 'JEW', 'XXX', 'CNT', 'KYS', 'SHT', 'HOE', 'VAG', 'PEE']);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });

export class Board {
  constructor(state) {
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS scores (game TEXT, name TEXT, score REAL, at INTEGER)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS g ON scores (game, score)');
  }
  top(game) {
    const g = GAMES[game];
    return this.sql.exec(`SELECT name, score FROM scores WHERE game = ? ORDER BY score ${g.lower ? 'ASC' : 'DESC'}, at ASC LIMIT 10`, game).toArray();
  }
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/top') {
      const game = u.searchParams.get('game');
      if (!GAMES[game]) return json({ error: 'unknown game' }, 400);
      return json({ game, rows: this.top(game) });
    }
    if (u.pathname === '/all') {
      const out = {}; for (const k of Object.keys(GAMES)) out[k] = this.top(k);
      return json(out);
    }
    if (u.pathname === '/score' && req.method === 'POST') {
      let b; try { b = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
      const g = GAMES[b.game], name = String(b.name || '').toUpperCase(), score = Number(b.score);
      if (!g || !/^[A-Z]{3}$/.test(name) || BAD.has(name) || !isFinite(score) || score < g.min || score > g.max) return json({ error: 'rejected' }, 400);
      this.sql.exec('INSERT INTO scores (game, name, score, at) VALUES (?, ?, ?, ?)', b.game, name, Math.round(score * 10) / 10, Date.now());
      // keep the table small: only the best 200 per game
      this.sql.exec(`DELETE FROM scores WHERE game = ? AND rowid NOT IN (SELECT rowid FROM scores WHERE game = ? ORDER BY score ${g.lower ? 'ASC' : 'DESC'} LIMIT 200)`, b.game, b.game);
      return json({ ok: true, rows: this.top(b.game) });
    }
    return json({ error: 'not found' }, 404);
  }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const stub = env.BOARD.get(env.BOARD.idFromName('lankybox'));
    return stub.fetch(req);
  },
};
