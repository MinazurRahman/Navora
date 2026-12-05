# Navora

**City Explore & Travel Planning Platform**

Navora is a full-stack web app for discovering places, saving trips, and building day-by-day itineraries. It is split into two Vercel projects from the same repository:

| Project | Directory | What it is |
|---------|-----------|------------|
| `navora-api` | `backend/` | Express 5 REST API (Vercel Function) |
| `navora-web` | `frontend/` | React 19 + Vite SPA (static) |

**Live:** API at `https://navora-api-rouge.vercel.app` — the frontend is deployed on Vercel from `main`.

---

## 🗺️ What Navora does

- **Explore places** — community-submitted locations with categories, tags, ratings, reviews, opening hours, and photos
- **Search & filter** — full-text search, nearby search (PostGIS radius), category/fee/rating filters
- **Save places** — bookmark approved places to your profile
- **Plan trips** — save trip requirements (budget, dates, interests, accessibility needs)
- **Generate itineraries** — day-by-day plans with travel times, feasibility checks, and route optimisation
- **Moderation workflow** — submitted places start `PENDING`; moderators approve/reject with reasons
- **Google sign-in** — OAuth via Google Cloud Console (optional)
- **AI Trip Assistant** — optional rule-grounded AI explanations of your itinerary (off by default)

---

## 🧱 Stack

**Backend** (`backend/`)
- Node.js ≥ 22.12 (ESM), Express 5
- PostgreSQL + PostGIS (Neon in production), Knex query builder
- Upstash Redis (cache + rate limiting, REST API)
- zod validation, argon2id passwords, HS256 JWT, pino logging
- Vitest + supertest + OpenAPI contract tests

**Frontend** (`frontend/`)
- React 19, Vite, React Router
- TanStack Query, Leaflet (maps), Lucide icons
- Vitest + Playwright (E2E)

---

## 📚 Documentation

| Doc | Location | What it covers |
|-----|----------|----------------|
| Contributing guide | `CONTRIBUTING.md` | Ground rules, backend setup, daily workflow, PR checklist |
| Deployment guide | `DEPLOYMENT.md` | Creating Neon + Upstash services, Vercel deployment steps, env vars |
| Backend reference | `backend/README.md` | Architecture, modules, endpoints, caching, rate limits, auth |
| API contract | `backend/docs/openapi.yaml` | OpenAPI 3.1 spec — authoritative frontend contract |
| Engineering instructions | `CLAUDE.md` | Detailed architecture and coding rules for AI-assisted work |

---

## 🚀 Quick start (backend)

```bash
cd backend
npm ci
cp .env.example .env   # edit values; never commit .env
```

You need:
- PostgreSQL 15+ with PostGIS (Docker: `docker compose up -d` in `backend/`)
- An Upstash Redis database (free tier)
- Optional: OpenRouteService key for real road routing (default is `estimate`, no key needed)

Then:

```bash
npm run migrate:latest   # creates tables + PostGIS/pg_trgm/citext extensions
npm run seed             # categories and tags
npm run seed:demo        # optional: 82 demo places with photos
npm test
npm run dev              # http://localhost:3000/ready → "ready"
```

Required `.env` variables: `DATABASE_URL`, `JWT_SECRET` (≥ 32 chars), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

### Generate a JWT secret

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

---

## 🌐 Deploy on Vercel

See `DEPLOYMENT.md` for the full steps. Summary:

1. **Database:** create a Neon PostgreSQL project (PostGIS, `pg_trgm`, `citext` supported). Copy the **pooled** connection string ending in `?sslmode=require`.
2. **Redis:** create an Upstash Redis database; copy its REST URL and REST token.
3. **API project** (`navora-api`): import this repo, Root Directory `backend`, framework **Other**. Add env vars:

| Variable | Production value |
|----------|------------------|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Neon pooled connection string |
| `DB_POOL_MAX` | `3` |
| `JWT_SECRET` | ≥ 32 random chars |
| `UPSTASH_REDIS_REST_URL` | from Upstash |
| `UPSTASH_REDIS_REST_TOKEN` | from Upstash |
| `TRUST_PROXY` | `1` |
| `CORS_ORIGINS` | your web app URL (no trailing slash) |
| `APP_BASE_URL` | same as `CORS_ORIGINS` |


4. **Web project** (`navora-web`): same repo, Root Directory `frontend`, Vite detected automatically. Add:

| Variable | Production value |
|----------|------------------|
| `VITE_API_BASE_URL` | `https://<your-api-url>/api/v1` |
| `VITE_GOOGLE_CLIENT_ID` | same as backend `GOOGLE_CLIENT_ID` |

5. Redeploy both after changing env vars. Verify: `https://<api-url>/health` and `/ready`.

---

## 🗄️ Prepare the production database

Once Neon is created, run from `backend/` (pointing `DATABASE_URL` at Neon):

```powershell
# PowerShell (Windows)
$env:DATABASE_URL = "postgresql://...neon.tech/navora?sslmode=require"
npm run migrate:latest   # tables + extensions
npm run seed             # categories and tags
npm run seed:demo        # optional: demo places
```

```bash
# macOS / Linux
DATABASE_URL="postgresql://...?sslmode=require" npm run migrate:latest
```

Migrations are **never** run automatically on deploy — run them yourself before deploying code that needs new tables.

---
---

## 🔐 Security

- Never commit `.env` or real secrets (`.gitignore` covers it; only `.env.example` is tracked).
- Rotate any credential that was accidentally committed — deleting the commit is not enough.
- CORS is an explicit allow-list; the web app's origin must be in `CORS_ORIGINS` on the API.
- Password reset links use `MAIL_PROVIDER=log` (writes to server logs) until a mail provider is added.
- Google sign-in: add your live web URL to Google Cloud Console → OAuth client → **Authorized JavaScript origins**.

---

## 👥 Roles

| Role | Can do |
|------|--------|
| `user` | Register, log in, submit places, review, save places, plan trips |
| `moderator` | Approve/reject places, view moderation queue |
| `admin` | Full access |

To make yourself a moderator on the live site:

1. Register an account on the deployed frontend
2. From `backend/`, run:
   ```powershell
   $env:DATABASE_URL = "<neon-pooled-connection-string>"
   npm run set-role -- you@example.com moderator
   ```

---

## 🧪 Testing

Backend (from `backend/`):

```bash
npm test            # all tests
npm run test:watch  # watch mode
```

Unit and API tests need no database. Integration tests need a disposable `TEST_DATABASE_URL` (PostGIS) — they wipe it.

Frontend (from `frontend/`):

```bash
npm test      # unit tests
npm run test:e2e  # Playwright E2E
```

---

## 📂 Repository structure

```
Navora/
├── backend/              # Express 5 API (Vercel root directory)
│   ├── src/              # app.js, server.js, config, middleware, modules, integrations, shared
│   ├── migrations/       # Knex migrations (ESM, raw SQL for PostGIS)
│   ├── seeds/            # reference data (categories, tags)
│   ├── scripts/          # seed:demo, set-role
│   ├── tests/            # unit, api, integration, contract
│   ├── docs/             # openapi.yaml (API contract)
│   ├── vercel.json       # Vercel Function config
│   ├── package.json
│   └── README.md         # backend details
├── frontend/             # React + Vite SPA (Vercel root directory)
│   ├── src/              # components, pages, features, lib
│   ├── vercel.json
│   └── package.json
├── .github/workflows/    # CI (backend + frontend)
├── CLAUDE.md             # AI coding agent instructions
├── CONTRIBUTING.md       # contributor guide
├── DEPLOYMENT.md         # Vercel + Neon + Upstash deployment
└── README.md             # this file
```

---

## 📄 License

Private project — all rights reserved.
