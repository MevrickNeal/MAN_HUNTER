import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';

export const authRouter = Router();

const uploadDir = process.env.VERCEL ? '/tmp/uploads' : env.UPLOAD_DIR;
try {
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
} catch {
  // Ignore read-only fs errors in serverless environments
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `${req.user?.userId ?? 'anon'}-${Date.now()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: env.MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
      return;
    }
    cb(null, true);
  }
});

const registerSchema = z.object({
  username: z.string().min(3).max(40),
  email: z.string().email(),
  password: z.string().min(6)
});

authRouter.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { username, email, password } = parsed.data;
  const hash = await bcrypt.hash(password, 10);

  try {
    const result = await pool.query(
      `INSERT INTO users (username, email, password_hash, role)
       VALUES ($1, $2, $3, 'player')
       RETURNING id, username, email, role, profile_image_url, total_matches, total_wins, total_score`,
      [username, email, hash]
    );
    const user = result.rows[0];
    const token = jwt.sign({ userId: user.id, username: user.username, role: user.role }, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn']
    });
    res.status(201).json({ token, user });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    res.status(409).json({ error: msg.includes('unique') ? 'Username or email already exists' : msg });
  }
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const result = await pool.query(`SELECT * FROM users WHERE email = $1`, [email]);
  if (result.rowCount === 0) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const user = result.rows[0];
  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const token = jwt.sign({ userId: user.id, username: user.username, role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn']
  });

  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      profile_image_url: user.profile_image_url,
      total_matches: user.total_matches,
      total_wins: user.total_wins,
      total_score: user.total_score
    }
  });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const result = await pool.query(
    `SELECT id, username, email, role, profile_image_url, total_matches, total_wins, total_score, created_at
     FROM users WHERE id = $1`,
    [req.user!.userId]
  );
  if (result.rowCount === 0) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: result.rows[0] });
});

authRouter.post('/avatar', requireAuth, upload.single('avatar'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No image file uploaded' });
    return;
  }
  const imageUrl = `/uploads/${req.file.filename}`;
  await pool.query(`UPDATE users SET profile_image_url = $1 WHERE id = $2`, [imageUrl, req.user!.userId]);
  res.json({ profile_image_url: imageUrl });
});
