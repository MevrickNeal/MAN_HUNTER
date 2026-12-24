import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from '../src/config/env.js';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db/pool.js';
import { authRouter } from '../src/routes/auth.js';
import { adminRouter } from '../src/routes/admin.js';
import { matchesRouter } from '../src/routes/matches.js';

const app = express();

const helmetMiddleware = ((helmet as unknown as { default?: unknown }).default ?? helmet) as (opts: Record<string, unknown>) => express.RequestHandler;
app.use(helmetMiddleware({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'man-hunter-backend', env: env.NODE_ENV, time: new Date().toISOString() });
});

app.post('/api/bootstrap', async (_req, res) => {
  try {
    const schemaPath = path.join(process.cwd(), 'src', 'db', 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf-8');
    await pool.query(sql);

    const adminHash = await bcrypt.hash('admin1234', 10);
    const adminRes = await pool.query(
      `INSERT INTO users (username, email, password_hash, role)
       VALUES ('admin', 'admin@manhunter.local', $1, 'admin')
       ON CONFLICT (email) DO UPDATE SET username = EXCLUDED.username
       RETURNING id`,
      [adminHash]
    );
    const adminId = adminRes.rows[0].id;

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

    res.json({ ok: true, message: 'Database migrated and seeded!' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Bootstrap failed' });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/matches', matchesRouter);

export default app;
