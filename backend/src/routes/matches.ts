import { Router } from 'express';
import { AccessToken } from 'livekit-server-sdk';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { haversineDistanceMeters } from '../engine/geo.js';
import { matchEngine } from '../engine/matchEngine.js';

export const matchesRouter = Router();

matchesRouter.get('/', requireAuth, async (_req, res) => {
  const result = await pool.query(
    `SELECT m.*, mc.name as map_name, mc.center_lat, mc.center_lng, mc.radius_m,
            mc.meeting_point_lat, mc.meeting_point_lng, mc.meeting_tolerance_m,
            (SELECT COUNT(*)::int FROM match_players mp WHERE mp.match_id = m.id) as player_count
     FROM matches m
     LEFT JOIN map_configs mc ON mc.id = m.map_config_id
     ORDER BY m.created_at DESC
     LIMIT 30`
  );
  res.json({ matches: result.rows });
});

matchesRouter.get('/leaderboard', requireAuth, async (_req, res) => {
  const result = await pool.query(
    `SELECT id, username, profile_image_url, total_matches, total_wins, total_score
     FROM users
     WHERE role = 'player'
     ORDER BY total_score DESC, total_wins DESC
     LIMIT 50`
  );
  res.json({ leaderboard: result.rows });
});

matchesRouter.get('/history/me', requireAuth, async (req, res) => {
  const result = await pool.query(
    `SELECT m.id, m.code, m.title, m.status, m.winner_team, m.started_at, m.ended_at,
            mp.role, mp.hp, mp.score, mp.captures, mp.survival_seconds, mp.is_mvp
     FROM match_players mp
     JOIN matches m ON m.id = mp.match_id
     WHERE mp.user_id = $1
     ORDER BY m.created_at DESC
     LIMIT 30`,
    [req.user!.userId]
  );
  res.json({ history: result.rows });
});

matchesRouter.get('/:id', requireAuth, async (req, res) => {
  const matchRes = await pool.query(
    `SELECT m.*, mc.name as map_name, mc.center_lat, mc.center_lng, mc.radius_m, mc.polygon_geojson,
            mc.meeting_point_lat, mc.meeting_point_lng, mc.meeting_tolerance_m, mc.tile_provider
     FROM matches m
     LEFT JOIN map_configs mc ON mc.id = m.map_config_id
     WHERE m.id = $1`,
    [req.params.id]
  );
  if (matchRes.rowCount === 0) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const playersRes = await pool.query(
    `SELECT mp.*, u.username, u.profile_image_url
     FROM match_players mp
     JOIN users u ON u.id = mp.user_id
     WHERE mp.match_id = $1`,
    [req.params.id]
  );

  res.json({ match: matchRes.rows[0], players: playersRes.rows });
});

matchesRouter.post('/:id/join', requireAuth, async (req, res) => {
  const matchId = String(req.params.id);
  const matchRes = await pool.query(
    `SELECT m.status, gc.max_players
     FROM matches m
     LEFT JOIN game_configs gc ON gc.id = m.game_config_id
     WHERE m.id = $1`,
    [matchId]
  );

  if (matchRes.rowCount === 0) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const { status, max_players } = matchRes.rows[0];
  if (status !== 'lobby' && status !== 'ready_check') {
    res.status(400).json({ error: 'Match is no longer accepting players' });
    return;
  }

  const countRes = await pool.query(`SELECT COUNT(*)::int as cnt FROM match_players WHERE match_id = $1`, [matchId]);
  if (countRes.rows[0].cnt >= (max_players ?? 10)) {
    res.status(400).json({ error: 'Match is full' });
    return;
  }

  await pool.query(
    `INSERT INTO match_players (match_id, user_id, status)
     VALUES ($1, $2, 'joined')
     ON CONFLICT (match_id, user_id) DO NOTHING`,
    [matchId, req.user!.userId]
  );
  res.json({ joined: true, matchId });
});

matchesRouter.post('/:id/gps', requireAuth, async (req, res) => {
  const matchId = String(req.params.id);
  const { lat, lng, accuracyM } = req.body ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    res.status(400).json({ error: 'lat and lng numbers are required' });
    return;
  }

  await pool.query(
    `UPDATE match_players
     SET last_lat = $1, last_lng = $2, last_accuracy_m = $3, last_gps_at = NOW()
     WHERE match_id = $4 AND user_id = $5`,
    [lat, lng, accuracyM ?? 10, matchId, req.user!.userId]
  );

  matchEngine.updatePlayerGps(matchId, req.user!.userId, lat, lng, accuracyM ?? 10);

  const mpRes = await pool.query(
    `SELECT mc.meeting_point_lat, mc.meeting_point_lng, mc.meeting_tolerance_m
     FROM matches m
     JOIN map_configs mc ON mc.id = m.map_config_id
     WHERE m.id = $1`,
    [matchId]
  );

  let atMeetingPoint = false;
  let distanceToMeetingM = null;
  if (mpRes.rowCount && mpRes.rowCount > 0) {
    const mp = mpRes.rows[0];
    distanceToMeetingM = Math.round(haversineDistanceMeters(lat, lng, mp.meeting_point_lat, mp.meeting_point_lng));
    atMeetingPoint = distanceToMeetingM <= mp.meeting_tolerance_m;
  }

  res.json({ ok: true, atMeetingPoint, distanceToMeetingM });
});

matchesRouter.post('/:id/voice-token', requireAuth, async (req, res) => {
  const matchId = String(req.params.id);
  const memberRes = await pool.query(
    `SELECT role, status FROM match_players WHERE match_id = $1 AND user_id = $2`,
    [matchId, req.user!.userId]
  );
  if (memberRes.rowCount === 0) {
    res.status(403).json({ error: 'You are not a participant in this match' });
    return;
  }
  const member = memberRes.rows[0];
  if (member.status === 'eliminated') {
    res.status(403).json({ error: 'Eliminated players cannot join active voice channels' });
    return;
  }

  const requestedChannel = req.body?.channel === 'proximity' ? 'proximity' : 'team';
  const channel =
    requestedChannel === 'team' && member.role === 'hunter' ? 'hunter' : requestedChannel;
  const roomName = `manhunter-${matchId}-${channel}`;

  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: req.user!.userId,
    name: req.user!.username
  });
  at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });

  const token = await at.toJwt();
  res.json({ token, url: env.LIVEKIT_URL, roomName });
});
