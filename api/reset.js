// api/reset.js
// POST /api/reset
// Body: { adminKey, gameId }
// Call this before each new game to set the active game ID
// The leaderboard persists all-time scores across games

import { kv } from '@vercel/kv';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'POST') return res.status(405).end();

  const { adminKey, gameId, opponent, gameTime } = req.body || {};

  if (adminKey !== process.env.ADMIN_KEY) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  // Set the active game info (shown on the prediction form)
  await kv.set('active_game', JSON.stringify({
    gameId: gameId || `game-${Date.now()}`,
    opponent: opponent || 'TBD',
    gameTime: gameTime || 'TBD',
    openedAt: new Date().toISOString(),
  }));

  return res.status(200).json({ ok: true, message: 'New game set. Predictions are open!' });
}
