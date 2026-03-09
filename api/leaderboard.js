import { kv } from '@vercel/kv';

export default async function handler(req, res) {
  // Allow CORS for the frontend
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // GET — return leaderboard
  if (req.method === 'GET') {
    try {
      const entries = await kv.lrange('predictions', 0, 49); // top 50
      const parsed = entries.map(e => typeof e === 'string' ? JSON.parse(e) : e);
      // Sort by score desc
      parsed.sort((a, b) => b.score - a.score);
      return res.status(200).json({ entries: parsed });
    } catch (err) {
      console.error('KV GET error:', err);
      return res.status(200).json({ entries: [] });
    }
  }

  // POST — submit a prediction
  if (req.method === 'POST') {
    try {
      const { name, pts, ast, reb, result, gameId } = req.body;

      // Basic validation
      if (!name || pts === undefined || ast === undefined || reb === undefined || !result) {
        return res.status(400).json({ error: 'Missing fields' });
      }
      if (name.length > 30) return res.status(400).json({ error: 'Name too long' });

      // Check for duplicate (same name + gameId)
      const dupKey = `dup:${gameId}:${name.toLowerCase().replace(/\s/g, '')}`;
      const alreadyEntered = await kv.get(dupKey);
      if (alreadyEntered) {
        return res.status(409).json({ error: 'Already entered for this game' });
      }

      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: name.trim(),
        pts: parseInt(pts),
        ast: parseInt(ast),
        reb: parseInt(reb),
        result,
        gameId: gameId || 'default',
        score: 0, // updated later when actual stats come in
        pred: `${pts}/${ast}/${reb} ${result}`,
        submittedAt: new Date().toISOString(),
      };

      // Push to list, mark duplicate key (expires after 48 hours)
      await kv.lpush('predictions', JSON.stringify(entry));
      await kv.set(dupKey, '1', { ex: 172800 }); // 48hr expiry

      return res.status(200).json({ success: true, entry });
    } catch (err) {
      console.error('KV POST error:', err);
      return res.status(500).json({ error: 'Server error' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
