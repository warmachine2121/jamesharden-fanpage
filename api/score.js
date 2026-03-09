import { kv } from '@vercel/kv';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const adminKey = req.headers['x-admin-key'];
  if (adminKey !== process.env.ADMIN_KEY) return res.status(401).json({ error: 'Unauthorized' });

  const { gameId, actualPts, actualAst, actualReb, actualResult } = req.body;
  if (!gameId || actualPts === undefined) return res.status(400).json({ error: 'Missing fields' });

  try {
    const raw = await kv.lrange('predictions', 0, -1);
    const all = raw.map(e => typeof e === 'string' ? JSON.parse(e) : e);
    let updated = 0;

    const scored = all.map(entry => {
      if (entry.gameId !== gameId || entry.scored) return entry;
      let s = 0;
      const pd = Math.abs(entry.pts - actualPts);
      const ad = Math.abs(entry.ast - actualAst);
      const rd = Math.abs(entry.reb - actualReb);
      if (pd===0) s+=10; else if (pd<=2) s+=5; else if (pd<=5) s+=2;
      if (ad===0) s+=10; else if (ad<=2) s+=5; else if (ad<=5) s+=2;
      if (rd===0) s+=10; else if (rd<=2) s+=5; else if (rd<=5) s+=2;
      if (entry.result === actualResult) s+=5;
      updated++;
      return { ...entry, score: (entry.score||0)+s, scored: true };
    });

    await kv.del('predictions');
    for (const e of scored.reverse()) await kv.lpush('predictions', JSON.stringify(e));

    return res.status(200).json({ success: true, updated });
  } catch (err) {
    return res.status(500).json({ error: 'Server error' });
  }
}
