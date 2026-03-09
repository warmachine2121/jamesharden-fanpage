// api/predictions.js
// GET  /api/predictions        → returns leaderboard
// POST /api/predictions        → submit a prediction

import { kv } from '@vercel/kv';

const GAME_KEY = 'current_game'; // set this when you start a new game
const LB_KEY   = 'leaderboard';

export default async function handler(req, res) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  // ── GET: return leaderboard ──────────────────────
  if (req.method === 'GET') {
    try {
      const entries = await kv.lrange(LB_KEY, 0, 49); // top 50
      const parsed  = entries.map(e => typeof e === 'string' ? JSON.parse(e) : e);
      // sort by score desc
      parsed.sort((a, b) => b.score - a.score);
      return res.status(200).json({ ok: true, entries: parsed });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // ── POST: submit prediction ──────────────────────
  if (req.method === 'POST') {
    const { name, pts, ast, reb, result, gameId } = req.body || {};

    // Validate
    if (!name || name.length > 30)
      return res.status(400).json({ ok: false, error: 'Invalid name' });
    if (typeof pts !== 'number' || typeof ast !== 'number' || typeof reb !== 'number')
      return res.status(400).json({ ok: false, error: 'Invalid stats' });
    if (!['W', 'L'].includes(result))
      return res.status(400).json({ ok: false, error: 'Invalid result' });

    // Rate limit: one entry per IP per game
    const ip     = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'unknown';
    const ipKey  = `ip:${ip}:${gameId || 'default'}`;
    const exists = await kv.get(ipKey);
    if (exists) {
      return res.status(429).json({ ok: false, error: 'Already predicted this game!' });
    }

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
      name: name.trim(),
      pts, ast, reb, result,
      pred: `${pts}/${ast}/${reb} ${result}`,
      score: 0, // scored later when you post actual stats
      submittedAt: new Date().toISOString(),
      gameId: gameId || 'default',
    };

    // Store entry
    await kv.lpush(LB_KEY, JSON.stringify(entry));
    // Mark IP as used for this game (expires in 24hrs)
    await kv.set(ipKey, 1, { ex: 86400 });

    return res.status(201).json({ ok: true, entry });
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}
