import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  ssl: env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }
});

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 3,
  lazyConnect: true
});

redis.on('error', (err: Error) => {
  console.error('[Redis] connection error:', err.message);
});
