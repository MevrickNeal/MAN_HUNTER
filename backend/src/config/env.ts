import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().default(process.env.POSTGRES_URL || 'postgresql://postgres:postgres@localhost:5432/man_hunter'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(8).default('dev-jwt-secret-change-in-production'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:5174,capacitor://localhost,http://localhost'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_BYTES: z.coerce.number().default(5 * 1024 * 1024),
  LIVEKIT_URL: z.string().default('wss://your-livekit-host'),
  LIVEKIT_API_KEY: z.string().default('devkey'),
  LIVEKIT_API_SECRET: z.string().default('secret'),
  MAP_TILE_PROVIDER: z.string().default('https://demotiles.maplibre.org/style.json'),
  MAPBOX_ACCESS_TOKEN: z.string().default('')
});

export const env = envSchema.parse(process.env);
