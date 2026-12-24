import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { env } from './config/env.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { matchesRouter } from './routes/matches.js';
import { matchEngine } from './engine/matchEngine.js';
import { AuthPayload } from './middleware/auth.js';

const app = express();
const server = http.createServer(app);

const allowedOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim());

const helmetMiddleware = ((helmet as unknown as { default?: unknown }).default ?? helmet) as (opts: Record<string, unknown>) => express.RequestHandler;
app.use(helmetMiddleware({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(path.resolve(env.UPLOAD_DIR)));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'man-hunter-backend', time: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/matches', matchesRouter);

const io = new Server(server, {
  cors: { origin: allowedOrigins, credentials: true }
});

matchEngine.attachIO(io);

io.use((socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined;
  if (!token) {
    next(new Error('Authentication required'));
    return;
  }
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthPayload;
    socket.data.user = decoded;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  const user = socket.data.user as AuthPayload;
  socket.join(`user:${user.userId}`);

  socket.on('match:join_room', (matchId: string) => {
    if (typeof matchId === 'string') {
      socket.join(`match:${matchId}`);
    }
  });

  socket.on('gps:update', (payload: { matchId: string; lat: number; lng: number; accuracyM?: number }) => {
    if (!payload?.matchId || typeof payload.lat !== 'number' || typeof payload.lng !== 'number') return;
    matchEngine.updatePlayerGps(payload.matchId, user.userId, payload.lat, payload.lng, payload.accuracyM ?? 10);
  });

  socket.on('disconnect', () => {
    // Disconnection handled by GPS timeout/grace period in MatchEngine
  });
});

server.listen(env.PORT, () => {
  console.log(`[MAN HUNTER] Backend listening on port ${env.PORT}`);
});
