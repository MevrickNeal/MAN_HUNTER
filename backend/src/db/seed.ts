import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

async function seed() {
  console.log('[Seed] Seeding default admin, players, game config, and sample map...');

  const adminHash = await bcrypt.hash('admin1234', 10);
  const playerHash = await bcrypt.hash('player1234', 10);

  const adminRes = await pool.query(
    `INSERT INTO users (username, email, password_hash, role)
     VALUES ('admin', 'admin@manhunter.local', $1, 'admin')
     ON CONFLICT (email) DO UPDATE SET username = EXCLUDED.username
     RETURNING id`,
    [adminHash]
  );
  const adminId = adminRes.rows[0].id;

  const samplePlayers = [
    ['alex_runner', 'alex@manhunter.local'],
    ['maya_scout', 'maya@manhunter.local'],
    ['leo_shadow', 'leo@manhunter.local'],
    ['zara_swift', 'zara@manhunter.local']
  ];

  for (const [username, email] of samplePlayers) {
    await pool.query(
      `INSERT INTO users (username, email, password_hash, role)
       VALUES ($1, $2, $3, 'player')
       ON CONFLICT (email) DO NOTHING`,
      [username, email, playerHash]
    );
  }

  await pool.query(
    `INSERT INTO game_configs (name, is_default)
     SELECT 'Standard 40m Outdoor', TRUE
     WHERE NOT EXISTS (SELECT 1 FROM game_configs WHERE is_default = TRUE)`
  );

  await pool.query(
    `INSERT INTO map_configs (name, center_lat, center_lng, radius_m, meeting_point_lat, meeting_point_lng, meeting_tolerance_m, created_by)
     SELECT 'Central Park Demo Arena', 40.7829, -73.9654, 500, 40.7829, -73.9654, 25, $1
     WHERE NOT EXISTS (SELECT 1 FROM map_configs WHERE name = 'Central Park Demo Arena')`,
    [adminId]
  );

  console.log('[Seed] Completed successfully.');
  await pool.end();
}

seed().catch((err) => {
  console.error('[Seed] Failed:', err);
  process.exit(1);
});
