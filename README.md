# MAN HUNTER — Real-World GPS Multiplayer Survival Game

A production-ready MVP of **MAN HUNTER**, an outdoor GPS-based multiplayer infection/survival game with a server-authoritative Node.js/TypeScript match engine, PostgreSQL + PostGIS, Redis, Socket.IO, LiveKit WebRTC voice, a React Admin Dashboard, and a Capacitor Android Player App.

## Architecture

- `backend/` — Express + Socket.IO + PostgreSQL/PostGIS + Redis + LiveKit token server + Server-authoritative Match Engine
- `admin/` — React + TypeScript + Vite + MapLibre GL Admin Command Dashboard (deployable to GitHub Pages)
- `mobile/` — Capacitor + React + TypeScript + Vite + MapLibre GL Android Player App

## Quick Start

1. **Start PostgreSQL (PostGIS) & Redis**:
   ```bash
   docker compose up -d
   ```
2. **Configure environment**:
   ```bash
   cp .env.example backend/.env
   ```
3. **Run migrations & seed data**:
   ```bash
   cd backend
   npm install
   npm run migrate
   npm run seed
   npm run dev
   ```
4. **Start Admin Dashboard**:
   ```bash
   cd admin
   npm install
   npm run dev
   ```
5. **Start Mobile Player App (Web / Android)**:
   ```bash
   cd mobile
   npm install
   npm run dev
   # For Android:
   npm run build && npx cap add android && npx cap sync android
   ```

## Testing

```bash
cd backend
npm test
npm run build
```

## Deployment

- **Admin Dashboard**: Build with `npm run build` in `admin/` and deploy `admin/dist/` to GitHub Pages.
- **Backend**: Host `backend/` on Railway, Render, Fly.io, or a VPS with managed PostgreSQL (PostGIS) and Redis.
