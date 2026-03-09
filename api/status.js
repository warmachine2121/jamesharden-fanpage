import { kv } from '@vercel/kv';

// GET /api/status
// Returns: last game result, cron log, leaderboard summary
// Protected by admin key

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const adminKey = req.headers['x-admin-key'];
  if (adminKey !== process.env.ADMIN_KEY) {
    // Public endpoint — only return last game result, no logs
    try {
      const lastGame = await kv.get('last_game_result');
      return res.status(200).json({ lastGame: lastGame || null });
    } catch {
      return res.status(200).json({ lastGame: null });
    }
  }

  // Admin view — return everything
  try {
    const [lastGame, cronLog, predCount] = await Promise.all([
      kv.get('last_game_result'),
      kv.lrange('cron_log', 0, 19),
      kv.llen('predictions'),
    ]);

    return res.status(200).json({
      lastGame: lastGame || null,
      cronLog: cronLog || [],
      totalPredictions: predCount || 0,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
