CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  username VARCHAR(40) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  profile_image_url TEXT,
  total_matches INTEGER NOT NULL DEFAULT 0,
  total_wins INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_configs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(80) NOT NULL DEFAULT 'Default Config',
  max_players INTEGER NOT NULL DEFAULT 10,
  match_duration_sec INTEGER NOT NULL DEFAULT 2400,
  survivor_hp INTEGER NOT NULL DEFAULT 100,
  hunter_hp INTEGER NOT NULL DEFAULT 200,
  hunter_capture_radius_m REAL NOT NULL DEFAULT 5,
  capture_duration_sec REAL NOT NULL DEFAULT 3,
  ability_slots INTEGER NOT NULL DEFAULT 2,
  ability_respawn_sec INTEGER NOT NULL DEFAULT 120,
  hunter_starting_lock_sec INTEGER NOT NULL DEFAULT 300,
  hunter_start_tolerance_m REAL NOT NULL DEFAULT 15,
  hunter_lock_damage_per_min REAL NOT NULL DEFAULT 10,
  hunter_radar_interval_sec INTEGER NOT NULL DEFAULT 60,
  gps_reconnect_alert_sec INTEGER NOT NULL DEFAULT 15,
  gps_elimination_sec INTEGER NOT NULL DEFAULT 180,
  gps_grace_period_sec INTEGER NOT NULL DEFAULT 120,
  hunter_proximity_radio_m REAL NOT NULL DEFAULT 100,
  health_pickup_radius_m REAL NOT NULL DEFAULT 5,
  red_zone_damage_per_min REAL NOT NULL DEFAULT 5,
  final_zone_damage_per_min REAL NOT NULL DEFAULT 1,
  zone_shrink_count INTEGER NOT NULL DEFAULT 4,
  shrink_schedule_sec JSONB NOT NULL DEFAULT '[600, 1200, 1800, 2100]'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS map_configs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  radius_m DOUBLE PRECISION,
  polygon_geojson JSONB,
  meeting_point_lat DOUBLE PRECISION NOT NULL,
  meeting_point_lng DOUBLE PRECISION NOT NULL,
  meeting_tolerance_m DOUBLE PRECISION NOT NULL DEFAULT 20,
  tile_provider TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code VARCHAR(12) UNIQUE NOT NULL,
  title VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'ready_check', 'active', 'finished', 'cancelled')),
  game_config_id UUID REFERENCES game_configs(id) ON DELETE SET NULL,
  map_config_id UUID REFERENCES map_configs(id) ON DELETE SET NULL,
  config_snapshot JSONB,
  map_snapshot JSONB,
  hunter_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  winner_team VARCHAR(20) CHECK (winner_team IN ('hunter', 'survivor', 'draw')),
  current_shrink_stage INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS match_players (
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(20) CHECK (role IN ('hunter', 'survivor')),
  hp REAL NOT NULL DEFAULT 100,
  max_hp REAL NOT NULL DEFAULT 100,
  status VARCHAR(20) NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'ready', 'alive', 'eliminated', 'disconnected')),
  last_lat DOUBLE PRECISION,
  last_lng DOUBLE PRECISION,
  last_accuracy_m REAL,
  last_gps_at TIMESTAMPTZ,
  gps_lost_at TIMESTAMPTZ,
  score INTEGER NOT NULL DEFAULT 0,
  captures INTEGER NOT NULL DEFAULT 0,
  survival_seconds INTEGER NOT NULL DEFAULT 0,
  abilities_used INTEGER NOT NULL DEFAULT 0,
  is_mvp BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (match_id, user_id)
);

CREATE TABLE IF NOT EXISTS match_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  event_type VARCHAR(50) NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS match_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  item_kind VARCHAR(20) NOT NULL CHECK (item_kind IN ('health', 'ability')),
  ability_type VARCHAR(40),
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  respawn_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_match_events_match_id ON match_events(match_id);
CREATE INDEX IF NOT EXISTS idx_match_players_user_id ON match_players(user_id);
