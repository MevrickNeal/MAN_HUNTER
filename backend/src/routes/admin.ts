import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { matchEngine } from '../engine/matchEngine.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/game-configs', async (_req, res) => {
  const result = await pool.query(`SELECT * FROM game_configs ORDER BY created_at DESC`);
  res.json({ configs: result.rows });
});

adminRouter.post('/game-configs', async (req, res) => {
  const b = req.body ?? {};
  const result = await pool.query(
    `INSERT INTO game_configs (
       name, max_players, match_duration_sec, survivor_hp, hunter_hp,
       hunter_capture_radius_m, capture_duration_sec, ability_slots, ability_respawn_sec,
       hunter_starting_lock_sec, hunter_start_tolerance_m, hunter_lock_damage_per_min,
       hunter_radar_interval_sec, gps_reconnect_alert_sec, gps_elimination_sec,
       gps_grace_period_sec, hunter_proximity_radio_m, health_pickup_radius_m,
       red_zone_damage_per_min, final_zone_damage_per_min, zone_shrink_count, shrink_schedule_sec
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
     RETURNING *`,
    [
      b.name ?? 'Custom Config',
      b.max_players ?? 10,
      b.match_duration_sec ?? 2400,
      b.survivor_hp ?? 100,
      b.hunter_hp ?? 200,
      b.hunter_capture_radius_m ?? 5,
      b.capture_duration_sec ?? 3,
      b.ability_slots ?? 2,
      b.ability_respawn_sec ?? 120,
      b.hunter_starting_lock_sec ?? 300,
      b.hunter_start_tolerance_m ?? 15,
      b.hunter_lock_damage_per_min ?? 10,
      b.hunter_radar_interval_sec ?? 60,
      b.gps_reconnect_alert_sec ?? 15,
      b.gps_elimination_sec ?? 180,
      b.gps_grace_period_sec ?? 120,
      b.hunter_proximity_radio_m ?? 100,
      b.health_pickup_radius_m ?? 5,
      b.red_zone_damage_per_min ?? 5,
      b.final_zone_damage_per_min ?? 1,
      b.zone_shrink_count ?? 4,
      JSON.stringify(b.shrink_schedule_sec ?? [600, 1200, 1800, 2100])
    ]
  );
  res.status(201).json({ config: result.rows[0] });
});

const mapSchema = z.object({
  name: z.string().min(2).max(100),
  center_lat: z.number().min(-90).max(90),
  center_lng: z.number().min(-180).max(180),
  radius_m: z.number().positive().nullable().optional(),
  polygon_geojson: z.any().nullable().optional(),
  meeting_point_lat: z.number().min(-90).max(90),
  meeting_point_lng: z.number().min(-180).max(180),
  meeting_tolerance_m: z.number().positive().default(20),
  tile_provider: z.string().nullable().optional()
});

adminRouter.get('/maps', async (_req, res) => {
  const result = await pool.query(`SELECT * FROM map_configs ORDER BY created_at DESC`);
  res.json({ maps: result.rows });
});

adminRouter.post('/maps', async (req, res) => {
  const parsed = mapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  if (!d.radius_m && !d.polygon_geojson) {
    res.status(400).json({ error: 'Either radius_m or polygon_geojson must be provided' });
    return;
  }

  const result = await pool.query(
    `INSERT INTO map_configs (
       name, center_lat, center_lng, radius_m, polygon_geojson,
       meeting_point_lat, meeting_point_lng, meeting_tolerance_m, tile_provider, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      d.name,
      d.center_lat,
      d.center_lng,
      d.radius_m ?? null,
      d.polygon_geojson ? JSON.stringify(d.polygon_geojson) : null,
      d.meeting_point_lat,
      d.meeting_point_lng,
      d.meeting_tolerance_m,
      d.tile_provider ?? null,
      req.user!.userId
    ]
  );
  res.status(201).json({ map: result.rows[0] });
});

adminRouter.post('/matches', async (req, res) => {
  const { title, game_config_id, map_config_id } = req.body ?? {};
  if (!title || !map_config_id) {
    res.status(400).json({ error: 'title and map_config_id are required' });
    return;
  }

  let configId = game_config_id;
  if (!configId) {
    const def = await pool.query(`SELECT id FROM game_configs WHERE is_default = TRUE LIMIT 1`);
    configId = def.rows[0]?.id;
  }

  const code = `MH-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
  const result = await pool.query(
    `INSERT INTO matches (code, title, game_config_id, map_config_id, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [code, title, configId, map_config_id, req.user!.userId]
  );
  res.status(201).json({ match: result.rows[0] });
});

adminRouter.post('/matches/:id/start', async (req, res) => {
  try {
    const { assignmentMode, assignedHunterUserId } = req.body ?? {};
    const live = await matchEngine.startMatch(String(req.params.id), {
      assignmentMode: assignmentMode === 'user_assigned' ? 'user_assigned' : 'computer_assigned',
      assignedHunterUserId: typeof assignedHunterUserId === 'string' ? assignedHunterUserId : undefined
    });
    res.json({
      message: 'Match started',
      matchId: live.matchId,
      startedAt: live.startedAt,
      endsAt: live.endsAt,
      hunterUserId: live.hunterUserId
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to start match';
    res.status(400).json({ error: msg });
  }
});
