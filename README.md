<div align="center">

<img src="frontend/src/assets/navora-logo.svg" width="72" alt="Navora logo" />

# Navora

**Discover places. Plan better journeys.**

A city exploration and trip-planning platform for Dhaka: find landmarks and community favourites, save them, and turn them into a day-by-day itinerary that fits your time, budget and travel mode.

[**Open the app →**](https://navora-pi.vercel.app) &nbsp;·&nbsp; [API health](https://navora-api-rouge.vercel.app/health) &nbsp;·&nbsp; [API contract](backend/docs/openapi.yaml)

[![Backend CI](https://github.com/MinazurRahman/Navora/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/MinazurRahman/Navora/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/MinazurRahman/Navora/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/MinazurRahman/Navora/actions/workflows/frontend-ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PostGIS-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)

<img src="docs/screenshots/home.jpg" alt="Navora home page" width="900" />

</div>

---

## Features

| | |
|---|---|
| **Explore** | Browse 82 approved places in and around Dhaka with categories, tags, ratings, opening hours and photo galleries. |
| **Search and map** | Full-text search, "near me" radius search with PostGIS, category, fee and rating filters, and a Leaflet map with "search this area". |
| **Save places** | Bookmark places to your profile. |
| **Plan trips** | Save a trip's dates, budget, interests, travel mode and accessibility needs. |
| **Itineraries** | Generate day-by-day plans with travel times, feasibility checks (opening hours, visit length, travel time, getting back in time) and route optimisation. |
| **Community** | Anyone signed in can submit a place. Submissions start as *pending*; moderators approve or reject them with a reason. |
| **Reviews** | Rate and review places. |
| **Accounts** | Email and password (argon2id), password reset, and optional Google sign-in. |
| **AI trip assistant** | Optional and off by default: explains an itinerary using only the plan's own data, via Ollama. |

<table>
  <tr>
    <td><img src="docs/screenshots/explore.jpg" alt="Explore places with a map" /></td>
    <td><img src="docs/screenshots/place.jpg" alt="Place detail with photo gallery" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Explore with search, filters and a map</sub></td>
    <td align="center"><sub>Place details with credited photos</sub></td>
  </tr>
</table>

## Architecture

One repository, two Vercel projects:

| Project | Directory | What it is |
|---|---|---|
| `navora-web` | [`frontend/`](frontend) | React 19 + Vite single-page app (static) |
| `navora-api` | [`backend/`](backend) | Express 5 REST API under `/api/v1`, run as a Vercel Function |

The backend is organised into feature modules (`auth`, `places`, `reviews`, `savedPlaces`, `trips`, `itineraries`, `routing`, `recommendations`, `assistant`, `health`). Each has its own routes, schemas, service and repository. External services sit behind small integration layers (maps, AI, mail, Redis), so a provider can be swapped without touching the modules. [`backend/docs/openapi.yaml`](backend/docs/openapi.yaml) is the authoritative API contract, and contract tests keep the code in line with it.

## Tech stack

| Area | Tools |
|---|---|
| Backend | Node.js 22 (ESM), Express 5, Knex, Zod, pino |
| Data | PostgreSQL with PostGIS, `pg_trgm` and `citext` (Neon in production), Upstash Redis for caching and rate limits |
| Auth and security | argon2id password hashing, HS256 JWT access and refresh tokens, helmet, explicit CORS allow-list, per-route rate limits |
| Routing | OpenRouteService for road routing, or a built-in distance estimate that needs no key |
| Frontend | React 19, Vite, React Router, TanStack Query, Leaflet / React Leaflet, lucide icons, CSS Modules |
| Testing | Vitest and supertest (unit, API, integration, OpenAPI contract), Playwright end-to-end |
| CI and hosting | GitHub Actions (backend and frontend), Vercel |

## Getting started

**Prerequisites:** Node.js 22.12 or later, Docker (for local PostgreSQL + PostGIS), and a free [Upstash](https://upstash.com) Redis database.

### Backend

```bash
cd backend
npm ci
cp .env.example .env        # set DATABASE_URL, JWT_SECRET, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
docker compose up -d        # PostgreSQL + PostGIS
npm run migrate:latest      # tables and extensions
npm run seed                # categories and tags
npm run seed:demo           # optional: demo places with photos
npm run dev                 # http://localhost:3000/ready → "ready"
```

Generate a JWT secret (32+ characters):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Frontend

```bash
cd frontend
npm ci
cp .env.example .env        # VITE_API_BASE_URL=http://localhost:3000/api/v1
npm run dev                 # http://localhost:5173
```

Road routing defaults to a built-in estimate, so no maps key is needed. Google sign-in and the AI assistant are optional; see [`backend/.env.example`](backend/.env.example).

## Testing

```bash
# backend/
npm test                    # unit, API and contract tests (no database needed)
# integration tests need a disposable TEST_DATABASE_URL with PostGIS (they wipe it)

# frontend/
npm test                    # unit tests
npm run test:e2e            # Playwright end-to-end
```

## Deployment

Production runs on **Vercel** (API and web), **Neon** (PostgreSQL with PostGIS) and **Upstash** (Redis). Migrations are never run on deploy; run them yourself against the production database first. Full steps are in [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Roles

| Role | Can |
|---|---|
| `user` | Register, sign in, submit places, review, save places, plan trips |
| `moderator` | Everything a user can, plus approve or reject submitted places |
| `admin` | Full access |

Promote an account from `backend/` with `npm run set-role -- you@example.com moderator`.

## Security

- Secrets only in environment variables; `.env` is never committed.
- Passwords hashed with argon2id; short-lived access tokens with refresh-token rotation.
- Every request body validated with Zod; CORS is an explicit allow-list; helmet sets the security headers.
- Rate limits per route, backed by Redis, so they hold across serverless instances.
- Health probes (`/health`, `/ready`) sit outside `/api/v1` and are never rate limited.

## Documentation

| Doc | What it covers |
|---|---|
| [`backend/README.md`](backend/README.md) | Architecture, modules, endpoints, caching, rate limits, auth |
| [`backend/docs/openapi.yaml`](backend/docs/openapi.yaml) | OpenAPI 3.1 contract |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Neon, Upstash and Vercel setup, environment variables |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Setup, workflow and pull request checklist |

## Project structure

```
Navora/
├── backend/          Express API: src/ (config, middleware, modules, integrations),
│                     migrations/, seeds/, scripts/, tests/, docs/openapi.yaml
├── frontend/         React app: src/ (features, components, pages, api), e2e/
├── .github/workflows CI for backend and frontend
├── DEPLOYMENT.md
└── CONTRIBUTING.md
```

## Credits

Place photos come from Wikimedia Commons; each photo is credited with its author and licence on the place's page.

## License

Private project. All rights reserved.

## Author

**Minazur Rahman Minhaz** · [GitHub](https://github.com/MinazurRahman) · [LinkedIn](https://www.linkedin.com/in/minazur-rahman-290131239/)
