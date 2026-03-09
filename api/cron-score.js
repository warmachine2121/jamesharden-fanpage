import { kv } from '@vercel/kv';

// ─────────────────────────────────────────────────────────────────
// AUTO-SCORER CRON JOB
// Triggered every 15 minutes by GitHub Actions (free)
// Logic:
//   1. Fetch today's Cavs game from ESPN
//   2. If game is finished AND not yet scored → pull Harden's box score
//   3. Score all matching predictions in KV
//   4. Write a "last_processed" key so we never double-score
// ─────────────────────────────────────────────────────────────────

const ESPN_SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard';
const ESPN_SUMMARY    = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=';
const HARDEN_ESPN_ID  = '3995'; // James Harden's ESPN athlete ID

export default async function handler(req, res) {
  // Accept secret via Authorization header (GitHub Actions)
  // OR via x-admin-key header (manual curl calls)
  const authHeader = req.headers['authorization'];
  const adminKey   = req.headers['x-admin-key'];
  const validBearer = authHeader === `Bearer ${process.env.CRON_SECRET}`;
  const validAdmin  = adminKey === process.env.ADMIN_KEY;

  if (!validBearer && !validAdmin) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const log = [];
  const stamp = new Date().toISOString();
  log.push(`[${stamp}] Cron started`);

  try {
    // ── 1. Get today's Cavs game ──────────────────────────────────
    const boardRes = await fetch(ESPN_SCOREBOARD);
    if (!boardRes.ok) throw new Error('ESPN scoreboard unreachable');
    const board = await boardRes.json();

    const cleGame = (board.events || []).find(e =>
      e.competitions?.[0]?.competitors?.some(c => c.team?.abbreviation === 'CLE')
    );

    if (!cleGame) {
      log.push('No CLE game today — nothing to do.');
      await writeLog(log);
      return res.status(200).json({ message: 'No game today', log });
    }

    const gameId    = cleGame.id;
    const state     = cleGame.status?.type?.state; // pre | in | post
    const gameName  = buildGameId(cleGame);

    log.push(`Found game: ${gameName} (ESPN id: ${gameId}) — state: ${state}`);

    if (state !== 'post') {
      log.push(`Game not finished yet (${state}) — skipping scoring.`);
      await writeLog(log);
      return res.status(200).json({ message: `Game state: ${state}`, log });
    }

    // ── 2. Check we haven't already scored this game ──────────────
    const alreadyScored = await kv.get(`scored:${gameId}`);
    if (alreadyScored) {
      log.push(`Game ${gameId} already scored — nothing to do.`);
      await writeLog(log);
      return res.status(200).json({ message: 'Already scored', log });
    }

    // ── 3. Fetch Harden's box score from ESPN summary ─────────────
    const summaryRes = await fetch(`${ESPN_SUMMARY}${gameId}`);
    if (!summaryRes.ok) throw new Error('ESPN summary unreachable');
    const summary = await summaryRes.json();

    const hardenStats = extractHardenStats(summary);
    if (!hardenStats) {
      log.push('Could not find Harden in box score — he may not have played.');
      await writeLog(log);
      return res.status(200).json({ message: 'Harden not in box score', log });
    }

    log.push(`Harden stats: ${hardenStats.pts} PTS / ${hardenStats.ast} AST / ${hardenStats.reb} REB`);

    // Determine win/loss for CLE
    const comp = cleGame.competitions[0];
    const cle  = comp.competitors.find(c => c.team.abbreviation === 'CLE');
    const actualResult = cle?.winner ? 'W' : 'L';
    log.push(`CLE result: ${actualResult}`);

    // ── 4. Score all matching predictions ────────────────────────
    const { updated, total } = await scorePredictions({
      gameId: gameName,
      actualPts: hardenStats.pts,
      actualAst: hardenStats.ast,
      actualReb: hardenStats.reb,
      actualResult,
    });

    log.push(`Scored ${updated} of ${total} predictions.`);

    // ── 5. Mark game as processed (won't re-score) ────────────────
    await kv.set(`scored:${gameId}`, {
      gameId,
      gameName,
      hardenStats,
      actualResult,
      updated,
      scoredAt: stamp,
    }, { ex: 60 * 60 * 24 * 30 }); // keep for 30 days

    // ── 6. Store last game result for the frontend to display ─────
    await kv.set('last_game_result', {
      gameName,
      hardenStats,
      actualResult,
      cleScore: cle?.score,
      oppAbbr: comp.competitors.find(c => c.team.abbreviation !== 'CLE')?.team?.abbreviation,
      oppScore: comp.competitors.find(c => c.team.abbreviation !== 'CLE')?.score,
      scoredAt: stamp,
    });

    await writeLog(log);
    return res.status(200).json({
      success: true,
      gameName,
      hardenStats,
      actualResult,
      updated,
      log,
    });

  } catch (err) {
    log.push(`ERROR: ${err.message}`);
    await writeLog(log);
    return res.status(500).json({ error: err.message, log });
  }
}

// ─────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────

function buildGameId(espnGame) {
  // Builds a readable ID like "PHI-Mar9" matching what the frontend uses
  const comp  = espnGame.competitions[0];
  const opp   = comp.competitors.find(c => c.team.abbreviation !== 'CLE');
  const abbr  = opp?.team?.abbreviation || 'OPP';
  const d     = new Date(espnGame.date);
  const month = d.toLocaleString('en-US', { month: 'short' });
  const day   = d.getDate();
  return `${abbr}-${month}${day}`;
}

function extractHardenStats(summary) {
  // Walk through ESPN summary boxscore to find Harden's line
  try {
    const players = summary?.boxscore?.players || [];
    for (const teamPlayers of players) {
      const stats = teamPlayers?.statistics?.[0]; // first stats object = standard
      if (!stats) continue;

      const athlete = stats.athletes?.find(a =>
        a.athlete?.id === HARDEN_ESPN_ID ||
        a.athlete?.displayName?.toLowerCase().includes('harden')
      );

      if (!athlete) continue;

      // ESPN stat keys: PTS, REB, AST (indices depend on the game)
      // We find them by label name to be robust
      const keys   = stats.labels || [];
      const values = athlete.stats || [];

      const idx = (label) => keys.findIndex(k => k.toUpperCase() === label);
      const val = (label) => {
        const i = idx(label);
        return i !== -1 ? parseInt(values[i]) || 0 : 0;
      };

      return {
        pts: val('PTS'),
        ast: val('AST'),
        reb: val('REB'),
        tpm: val('3PM'),   // 3-pointers made (bonus for stat card)
        min: values[idx('MIN')] || '0',
        dnp: athlete.didNotPlay || false,
      };
    }
    return null;
  } catch (e) {
    return null;
  }
}

async function scorePredictions({ gameId, actualPts, actualAst, actualReb, actualResult }) {
  const raw = await kv.lrange('predictions', 0, -1);
  const all = raw.map(e => typeof e === 'string' ? JSON.parse(e) : e);
  let updated = 0;

  const scored = all.map(entry => {
    if (entry.gameId !== gameId || entry.scored) return entry;

    let s = 0;
    const pd = Math.abs(entry.pts - actualPts);
    const ad = Math.abs(entry.ast - actualAst);
    const rd = Math.abs(entry.reb - actualReb);

    // Points
    if (pd === 0)      s += 10;
    else if (pd <= 2)  s += 5;
    else if (pd <= 5)  s += 2;

    // Assists
    if (ad === 0)      s += 10;
    else if (ad <= 2)  s += 5;
    else if (ad <= 5)  s += 2;

    // Rebounds
    if (rd === 0)      s += 10;
    else if (rd <= 2)  s += 5;
    else if (rd <= 5)  s += 2;

    // Win/Loss bonus
    if (entry.result === actualResult) s += 5;

    updated++;
    return { ...entry, score: (entry.score || 0) + s, scored: true };
  });

  // Rewrite KV list with scored entries
  await kv.del('predictions');
  for (const e of scored.reverse()) {
    await kv.lpush('predictions', JSON.stringify(e));
  }

  return { updated, total: all.length };
}

async function writeLog(lines) {
  try {
    // Keep the last 50 cron log lines in KV for debugging
    const logEntry = lines.join('\n');
    await kv.lpush('cron_log', logEntry);
    await kv.ltrim('cron_log', 0, 49);
  } catch (_) {}
}
