import { Server } from 'socket.io';
import { pool } from '../db/pool.js';
import { haversineDistanceMeters, isInsidePlayableZone, MapSnapshot } from './geo.js';

export interface GameConfigSnapshot {
  max_players: number;
  match_duration_sec: number;
  survivor_hp: number;
  hunter_hp: number;
  hunter_capture_radius_m: number;
  capture_duration_sec: number;
  ability_slots: number;
  ability_respawn_sec: number;
  hunter_starting_lock_sec: number;
  hunter_start_tolerance_m: number;
  hunter_lock_damage_per_min: number;
  hunter_radar_interval_sec: number;
  gps_reconnect_alert_sec: number;
  gps_elimination_sec: number;
  gps_grace_period_sec: number;
  hunter_proximity_radio_m: number;
  health_pickup_radius_m: number;
  red_zone_damage_per_min: number;
  final_zone_damage_per_min: number;
  zone_shrink_count: number;
  shrink_schedule_sec: number[];
}

export interface LivePlayerState {
  userId: string;
  username: string;
  profileImageUrl: string | null;
  role: 'hunter' | 'survivor';
  hp: number;
  maxHp: number;
  status: 'alive' | 'eliminated' | 'disconnected';
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  lastGpsAt: number;
  gpsLostAt: number | null;
  gpsAlertSent: boolean;
  score: number;
  captures: number;
  survivalSeconds: number;
  abilitiesUsed: number;
  shieldUntil: number;
  speedBoostUntil: number;
  ghostUntil: number;
  fakePinUntil: number;
  fakeLat: number | null;
  fakeLng: number | null;
  outOfZoneSince: number | null;
  captureProgress: Record<string, number>; // survivorId -> accumulated seconds
}

export interface LiveMatchState {
  matchId: string;
  code: string;
  title: string;
  config: GameConfigSnapshot;
  map: MapSnapshot;
  startedAt: number;
  endsAt: number;
  currentShrinkStage: number;
  hunterUserId: string;
  hunterReleasedAnnounced: boolean;
  lastAnnouncedTenMinMark: number;
  lastRadarAt: number;
  players: Map<string, LivePlayerState>;
  timer?: NodeJS.Timeout;
}

class MatchEngine {
  private activeMatches = new Map<string, LiveMatchState>();
  private io: Server | null = null;

  attachIO(io: Server) {
    this.io = io;
  }

  getLiveMatch(matchId: string): LiveMatchState | undefined {
    return this.activeMatches.get(matchId);
  }

  async startMatch(
    matchId: string,
    options?: { assignmentMode?: 'computer_assigned' | 'user_assigned'; assignedHunterUserId?: string }
  ): Promise<LiveMatchState> {
    if (this.activeMatches.has(matchId)) {
      throw new Error('Match is already active');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const matchRes = await client.query(
        `SELECT m.*, gc.*, mc.id as mc_id, mc.name as mc_name, mc.center_lat, mc.center_lng,
                mc.radius_m, mc.polygon_geojson, mc.meeting_point_lat, mc.meeting_point_lng,
                mc.meeting_tolerance_m, mc.tile_provider
         FROM matches m
         JOIN game_configs gc ON gc.id = m.game_config_id
         JOIN map_configs mc ON mc.id = m.map_config_id
         WHERE m.id = $1 FOR UPDATE`,
        [matchId]
      );

      if (matchRes.rowCount === 0) {
        throw new Error('Match not found');
      }

      const row = matchRes.rows[0];
      if (row.status !== 'lobby' && row.status !== 'ready_check') {
        throw new Error(`Match cannot start from status: ${row.status}`);
      }

      if (!row.radius_m && !row.polygon_geojson) {
        throw new Error('Match cannot start without an explicit playable radius or polygon boundary');
      }

      const playersRes = await client.query(
        `SELECT mp.*, u.username, u.profile_image_url
         FROM match_players mp
         JOIN users u ON u.id = mp.user_id
         WHERE mp.match_id = $1`,
        [matchId]
      );

      if (playersRes.rows.length < 2) {
        throw new Error('At least 2 players are required to start a match');
      }

      const now = Date.now();
      for (const p of playersRes.rows) {
        if (p.last_lat == null || p.last_lng == null || !p.last_gps_at) {
          throw new Error(`Player ${p.username} has no valid GPS fix`);
        }
        const gpsAgeSec = (now - new Date(p.last_gps_at).getTime()) / 1000;
        if (gpsAgeSec > 30) {
          throw new Error(`Player ${p.username} GPS fix is stale (${Math.round(gpsAgeSec)}s old)`);
        }
        if (typeof p.last_accuracy_m === 'number' && p.last_accuracy_m > 50) {
          throw new Error(`Player ${p.username} GPS accuracy is too low (±${Math.round(p.last_accuracy_m)}m; max ±50m)`);
        }
        const dist = haversineDistanceMeters(p.last_lat, p.last_lng, row.meeting_point_lat, row.meeting_point_lng);
        if (dist > row.meeting_tolerance_m) {
          throw new Error(`Player ${p.username} is ${Math.round(dist)}m from meeting point (max ${row.meeting_tolerance_m}m)`);
        }
      }

      // Select Hunter: admin-assigned in user_assigned mode, otherwise random
      let hunterRow = playersRes.rows[Math.floor(Math.random() * playersRes.rows.length)];
      if (options?.assignmentMode === 'user_assigned' && options.assignedHunterUserId) {
        const found = playersRes.rows.find((p) => p.user_id === options.assignedHunterUserId);
        if (!found) {
          throw new Error('Assigned Hunter is not in this match lobby');
        }
        hunterRow = found;
      }

      const configSnapshot: GameConfigSnapshot = {
        max_players: row.max_players,
        match_duration_sec: row.match_duration_sec,
        survivor_hp: row.survivor_hp,
        hunter_hp: row.hunter_hp,
        hunter_capture_radius_m: row.hunter_capture_radius_m,
        capture_duration_sec: row.capture_duration_sec,
        ability_slots: row.ability_slots,
        ability_respawn_sec: row.ability_respawn_sec,
        hunter_starting_lock_sec: row.hunter_starting_lock_sec,
        hunter_start_tolerance_m: row.hunter_start_tolerance_m,
        hunter_lock_damage_per_min: row.hunter_lock_damage_per_min,
        hunter_radar_interval_sec: row.hunter_radar_interval_sec,
        gps_reconnect_alert_sec: row.gps_reconnect_alert_sec,
        gps_elimination_sec: row.gps_elimination_sec,
        gps_grace_period_sec: row.gps_grace_period_sec,
        hunter_proximity_radio_m: row.hunter_proximity_radio_m,
        health_pickup_radius_m: row.health_pickup_radius_m,
        red_zone_damage_per_min: row.red_zone_damage_per_min,
        final_zone_damage_per_min: row.final_zone_damage_per_min,
        zone_shrink_count: row.zone_shrink_count,
        shrink_schedule_sec: Array.isArray(row.shrink_schedule_sec)
          ? row.shrink_schedule_sec
          : [600, 1200, 1800, 2100]
      };

      const mapSnapshot: MapSnapshot = {
        id: row.mc_id,
        name: row.mc_name,
        center_lat: row.center_lat,
        center_lng: row.center_lng,
        radius_m: row.radius_m,
        polygon_geojson: row.polygon_geojson,
        meeting_point_lat: row.meeting_point_lat,
        meeting_point_lng: row.meeting_point_lng,
        meeting_tolerance_m: row.meeting_tolerance_m,
        tile_provider: row.tile_provider
      };

      const startedAt = now;
      const endsAt = startedAt + configSnapshot.match_duration_sec * 1000;

      await client.query(
        `UPDATE matches
         SET status = 'active',
             hunter_user_id = $1,
             config_snapshot = $2,
             map_snapshot = $3,
             started_at = to_timestamp($4 / 1000.0),
             current_shrink_stage = 0
         WHERE id = $5`,
        [hunterRow.user_id, JSON.stringify(configSnapshot), JSON.stringify(mapSnapshot), startedAt, matchId]
      );

      const livePlayers = new Map<string, LivePlayerState>();
      for (const p of playersRes.rows) {
        const isHunter = p.user_id === hunterRow.user_id;
        const role = isHunter ? 'hunter' : 'survivor';
        const hp = isHunter ? configSnapshot.hunter_hp : configSnapshot.survivor_hp;

        await client.query(
          `UPDATE match_players SET role = $1, hp = $2, max_hp = $2, status = 'alive' WHERE match_id = $3 AND user_id = $4`,
          [role, hp, matchId, p.user_id]
        );

        livePlayers.set(p.user_id, {
          userId: p.user_id,
          username: p.username,
          profileImageUrl: p.profile_image_url,
          role,
          hp,
          maxHp: hp,
          status: 'alive',
          lat: p.last_lat,
          lng: p.last_lng,
          accuracyM: p.last_accuracy_m,
          lastGpsAt: now,
          gpsLostAt: null,
          gpsAlertSent: false,
          score: 0,
          captures: 0,
          survivalSeconds: 0,
          abilitiesUsed: 0,
          shieldUntil: 0,
          speedBoostUntil: 0,
          ghostUntil: 0,
          fakePinUntil: 0,
          fakeLat: null,
          fakeLng: null,
          outOfZoneSince: null,
          captureProgress: {}
        });
      }

      await client.query(
        `INSERT INTO match_events (match_id, event_type, actor_user_id, payload)
         VALUES ($1, 'match_started', $2, $3)`,
        [matchId, hunterRow.user_id, JSON.stringify({ hunterUsername: hunterRow.username })]
      );

      await client.query('COMMIT');

      const liveState: LiveMatchState = {
        matchId,
        code: row.code,
        title: row.title,
        config: configSnapshot,
        map: mapSnapshot,
        startedAt,
        endsAt,
        currentShrinkStage: 0,
        hunterUserId: hunterRow.user_id,
        hunterReleasedAnnounced: false,
        lastAnnouncedTenMinMark: -1,
        lastRadarAt: startedAt,
        players: livePlayers
      };

      liveState.timer = setInterval(() => {
        this.tickMatch(matchId).catch((err) => console.error(`[MatchEngine] tick error (${matchId}):`, err));
      }, 1000);

      this.activeMatches.set(matchId, liveState);

      this.io?.to(`match:${matchId}`).emit('match:started', {
        matchId,
        startedAt,
        endsAt,
        hunter: {
          userId: hunterRow.user_id,
          username: hunterRow.username,
          profileImageUrl: hunterRow.profile_image_url
        },
        config: configSnapshot,
        map: mapSnapshot
      });

      return liveState;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  updatePlayerGps(matchId: string, userId: string, lat: number, lng: number, accuracyM: number) {
    const match = this.activeMatches.get(matchId);
    if (!match) return;
    const player = match.players.get(userId);
    if (!player || player.status === 'eliminated') return;

    player.lat = lat;
    player.lng = lng;
    player.accuracyM = accuracyM;
    player.lastGpsAt = Date.now();
    if (player.gpsLostAt !== null) {
      player.gpsLostAt = null;
      player.gpsAlertSent = false;
      this.io?.to(`match:${matchId}`).emit('player:gps_restored', { userId, username: player.username });
    }
  }

  /** Grants 5-minute (300s) invisibility from the Hunter's radar */
  activateGhost(matchId: string, userId: string, durationSec = 300) {
    const match = this.activeMatches.get(matchId);
    if (!match) return;
    const player = match.players.get(userId);
    if (!player || player.status !== 'alive' || player.role !== 'survivor') return;

    player.ghostUntil = Date.now() + durationSec * 1000;
    player.abilitiesUsed += 1;
    this.io?.to(`user:${userId}`).emit('player:ghost_activated', {
      ghostUntil: player.ghostUntil,
      durationSec
    });
  }

  /** Grants 30-second Fake Pin spoofed location on Hunter's radar */
  activateFakePin(matchId: string, userId: string, fakeLat: number, fakeLng: number, durationSec = 30) {
    const match = this.activeMatches.get(matchId);
    if (!match) return;
    const player = match.players.get(userId);
    if (!player || player.status !== 'alive' || player.role !== 'survivor') return;

    player.fakePinUntil = Date.now() + durationSec * 1000;
    player.fakeLat = fakeLat;
    player.fakeLng = fakeLng;
    player.abilitiesUsed += 1;
    this.io?.to(`user:${userId}`).emit('player:fake_pin_activated', {
      fakePinUntil: player.fakePinUntil,
      fakeLat,
      fakeLng,
      durationSec
    });
  }

  private async tickMatch(matchId: string) {
    const match = this.activeMatches.get(matchId);
    if (!match) return;

    const now = Date.now();
    const elapsedSec = Math.floor((now - match.startedAt) / 1000);

    // 1. Check match timer expiry
    if (now >= match.endsAt) {
      const aliveSurvivors = Array.from(match.players.values()).filter(
        (p) => p.role === 'survivor' && p.status === 'alive'
      );
      await this.endMatch(matchId, aliveSurvivors.length > 0 ? 'survivor' : 'hunter', 'time_expired');
      return;
    }

    // 2. Check zone shrink schedule (4 shrink events)
    const schedule = match.config.shrink_schedule_sec;
    if (
      match.currentShrinkStage < match.config.zone_shrink_count &&
      elapsedSec >= (schedule[match.currentShrinkStage] ?? Number.MAX_SAFE_INTEGER)
    ) {
      match.currentShrinkStage += 1;
      this.io?.to(`match:${matchId}`).emit('zone:shrunk', {
        stage: match.currentShrinkStage,
        totalStages: match.config.zone_shrink_count
      });
    }

    // 2.5 Hunter release & 10-minute remaining announcements
    const isHunterLocked = elapsedSec < match.config.hunter_starting_lock_sec;
    if (!isHunterLocked && !match.hunterReleasedAnnounced) {
      match.hunterReleasedAnnounced = true;
      this.io?.to(`match:${matchId}`).emit('match:hunter_released', {
        hunterUserId: match.hunterUserId,
        rewardsVisible: true
      });
    }

    const remainingSecTotal = Math.max(0, Math.floor((match.endsAt - now) / 1000));
    const remainingMin = Math.floor(remainingSecTotal / 60);
    if (remainingMin > 0 && remainingMin % 10 === 0 && remainingMin !== match.lastAnnouncedTenMinMark && elapsedSec > 30) {
      match.lastAnnouncedTenMinMark = remainingMin;
      this.io?.to(`match:${matchId}`).emit('match:time_milestone', { remainingMin });
    }

    // 3. Hunter radar pulse (excludes Ghosted players, uses Fake Pin coords if active)
    if (!isHunterLocked && now - match.lastRadarAt >= match.config.hunter_radar_interval_sec * 1000) {
      match.lastRadarAt = now;
      const survivorPings = Array.from(match.players.values())
        .filter(
          (p) =>
            p.role === 'survivor' &&
            p.status === 'alive' &&
            p.lat != null &&
            p.lng != null &&
            now >= p.ghostUntil
        )
        .map((p) => {
          const isSpoofed = now < p.fakePinUntil && p.fakeLat != null && p.fakeLng != null;
          return {
            userId: p.userId,
            username: p.username,
            lat: isSpoofed ? p.fakeLat : p.lat,
            lng: isSpoofed ? p.fakeLng : p.lng
          };
        });
      for (const hp of match.players.values()) {
        if (hp.role === 'hunter') {
          this.io?.to(`user:${hp.userId}`).emit('hunter:radar_ping', { survivors: survivorPings });
        }
      }
    }

    const hunter = match.players.get(match.hunterUserId);

    // 4. Per-player updates: GPS loss, Red Zone damage, Hunter lock damage, Proximity radio
    for (const player of match.players.values()) {
      if (player.status !== 'alive') continue;

      if (player.role === 'survivor') {
        player.survivalSeconds += 1;
      }

      // GPS loss detection
      const gpsSilentSec = (now - player.lastGpsAt) / 1000;
      if (gpsSilentSec >= match.config.gps_reconnect_alert_sec) {
        if (player.gpsLostAt === null) {
          player.gpsLostAt = now;
        }
        if (!player.gpsAlertSent) {
          player.gpsAlertSent = true;
          this.io?.to(`user:${player.userId}`).emit('alert:gps_lost', {
            graceRemainingSec: match.config.gps_elimination_sec
          });
        }
        if (elapsedSec > match.config.gps_grace_period_sec && gpsSilentSec >= match.config.gps_elimination_sec) {
          player.hp = 0;
          player.status = 'eliminated';
          this.io?.to(`match:${matchId}`).emit('player:eliminated', {
            userId: player.userId,
            username: player.username,
            reason: 'gps_timeout'
          });
          continue;
        }
      }

      if (player.lat == null || player.lng == null) continue;

      // Hunter starting lock check (first 5 minutes)
      if (player.role === 'hunter' && isHunterLocked) {
        const distFromStart = haversineDistanceMeters(
          player.lat,
          player.lng,
          match.map.meeting_point_lat,
          match.map.meeting_point_lng
        );
        if (distFromStart > match.config.hunter_start_tolerance_m) {
          player.hp = Math.max(0, player.hp - match.config.hunter_lock_damage_per_min / 60);
          this.io?.to(`user:${player.userId}`).emit('alert:hunter_lock_violation', {
            hp: Math.round(player.hp),
            distanceM: Math.round(distFromStart)
          });
        }
      }

      // Red Zone / Out-of-Bounds warning (60s grace before HP drain)
      const inside = isInsidePlayableZone(
        player.lat,
        player.lng,
        match.map,
        match.currentShrinkStage,
        match.config.zone_shrink_count
      );
      if (!inside) {
        if (player.outOfZoneSince === null) {
          player.outOfZoneSince = now;
        }
        const outsideSec = Math.floor((now - player.outOfZoneSince) / 1000);
        this.io?.to(`user:${player.userId}`).emit('alert:out_of_zone', {
          outsideSec,
          damaging: outsideSec >= 60,
          hp: Math.round(player.hp),
          maxHp: player.maxHp
        });
        if (outsideSec >= 60) {
          const dmgPerMin =
            match.currentShrinkStage >= match.config.zone_shrink_count
              ? match.config.final_zone_damage_per_min
              : match.config.red_zone_damage_per_min;
          player.hp = Math.max(0, player.hp - dmgPerMin / 60);
          if (player.hp <= 0) {
            player.role = 'hunter';
            player.hp = match.config.hunter_hp;
            player.maxHp = match.config.hunter_hp;
            player.status = 'alive';
            player.outOfZoneSince = null;
            this.io?.to(`match:${matchId}`).emit('player:infected', {
              userId: player.userId,
              username: player.username,
              reason: 'red_zone'
            });
            continue;
          }
        }
      } else {
        player.outOfZoneSince = null;
      }

      // Hunter capture, 50m radio eavesdrop & 100m→10m static proximity alert
      if (player.role === 'survivor' && hunter && hunter.status === 'alive' && hunter.lat != null && hunter.lng != null) {
        const distToHunter = haversineDistanceMeters(player.lat, player.lng, hunter.lat, hunter.lng);

        if (distToHunter <= match.config.hunter_proximity_radio_m) {
          const staticIntensity = Math.min(1, Math.max(0, (100 - distToHunter) / 90));
          this.io?.to(`user:${player.userId}`).emit('alert:hunter_proximity', {
            distanceM: Math.round(distToHunter),
            staticIntensity: Number(staticIntensity.toFixed(2)),
            radioIntercepted: distToHunter <= 50
          });
        }

        if (!isHunterLocked && distToHunter <= match.config.hunter_capture_radius_m && now > player.shieldUntil) {
          const prev = hunter.captureProgress[player.userId] ?? 0;
          const next = prev + 1;
          hunter.captureProgress[player.userId] = next;

          if (next >= match.config.capture_duration_sec) {
            // Infection rule: eliminated Survivor becomes a Hunter
            player.role = 'hunter';
            player.hp = match.config.hunter_hp;
            player.maxHp = match.config.hunter_hp;
            player.status = 'alive';
            hunter.captures += 1;
            hunter.score += 250;
            delete hunter.captureProgress[player.userId];
            this.io?.to(`match:${matchId}`).emit('player:infected', {
              userId: player.userId,
              username: player.username,
              hunterId: hunter.userId,
              reason: 'captured'
            });
          }
        } else {
          delete hunter.captureProgress[player.userId];
        }
      }
    }

    // 5. Check win condition: all survivors eliminated
    const aliveSurvivors = Array.from(match.players.values()).filter(
      (p) => p.role === 'survivor' && p.status === 'alive'
    );
    if (aliveSurvivors.length === 0) {
      await this.endMatch(matchId, 'hunter', 'all_survivors_eliminated');
      return;
    }

    // Broadcast compact state snapshot every tick
    this.io?.to(`match:${matchId}`).emit('match:tick', {
      elapsedSec,
      remainingSec: Math.max(0, Math.floor((match.endsAt - now) / 1000)),
      currentShrinkStage: match.currentShrinkStage,
      isHunterLocked,
      players: Array.from(match.players.values()).map((p) => ({
        userId: p.userId,
        username: p.username,
        role: p.role,
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        status: p.status,
        score: p.score
      }))
    });
  }

  async endMatch(matchId: string, winnerTeam: 'hunter' | 'survivor' | 'draw', reason: string) {
    const match = this.activeMatches.get(matchId);
    if (!match) return;

    if (match.timer) clearInterval(match.timer);
    this.activeMatches.delete(matchId);

    // Finalize scores & MVP
    let mvpUserId: string | null = null;
    let highestScore = -1;

    for (const p of match.players.values()) {
      if (p.role === 'survivor') {
        p.score += Math.floor(p.survivalSeconds / 10) * 5;
        if (p.status === 'alive' && winnerTeam === 'survivor') p.score += 300;
      } else if (p.role === 'hunter' && winnerTeam === 'hunter') {
        p.score += 400;
      }

      if (p.score > highestScore) {
        highestScore = p.score;
        mvpUserId = p.userId;
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE matches SET status = 'finished', winner_team = $1, ended_at = NOW(), current_shrink_stage = $2 WHERE id = $3`,
        [winnerTeam, match.currentShrinkStage, matchId]
      );

      for (const p of match.players.values()) {
        const isMvp = p.userId === mvpUserId;
        const won = p.role === winnerTeam;
        await client.query(
          `UPDATE match_players
           SET hp = $1, status = $2, score = $3, captures = $4, survival_seconds = $5, is_mvp = $6
           WHERE match_id = $7 AND user_id = $8`,
          [Math.round(p.hp), p.status, p.score, p.captures, p.survivalSeconds, isMvp, matchId, p.userId]
        );
        await client.query(
          `UPDATE users
           SET total_matches = total_matches + 1,
               total_wins = total_wins + $1,
               total_score = total_score + $2
           WHERE id = $3`,
          [won ? 1 : 0, p.score, p.userId]
        );
      }

      await client.query(
        `INSERT INTO match_events (match_id, event_type, payload) VALUES ($1, 'match_ended', $2)`,
        [matchId, JSON.stringify({ winnerTeam, reason, mvpUserId })]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[MatchEngine] endMatch DB error:', err);
    } finally {
      client.release();
    }

    this.io?.to(`match:${matchId}`).emit('match:ended', {
      matchId,
      winnerTeam,
      reason,
      mvpUserId,
      standings: Array.from(match.players.values()).sort((a, b) => b.score - a.score)
    });
  }
}

export const matchEngine = new MatchEngine();
