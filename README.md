# KIGALI CAR'S TRADE

Mobile-first automotive marketplace for Kigali: discover and compare cars, with
seller analytics and moderation.

- **`frontend/`** — Next.js (App Router) + React + TypeScript + Tailwind CSS + Framer Motion + Lucide
- **`backend/`** — Go + Gin + MongoDB (official driver) + JWT + WebSockets + Cloudinary

The Go service owns all business logic and database access. The Next.js app only renders
and calls `/api/v1/*` (proxied to the Go API by a rewrite, so the httpOnly session cookie
stays same-origin). There are no Next.js API routes duplicating backend logic.

## Features

- Home (hero, search, category tiles, featured cars, sell banner), All Cars with filter sheet
  (brand, condition, price range, year, fuel, body type, location, sorting, pagination)
- Car detail with gallery, specs, seller card, comments, contact actions, share
- Admin-only sell wizard with signed Cloudinary uploads and progress
- Admin login, forgot password and session context (accounts are created by an
  administrator from the admin console)
- Favorites, notifications, account dashboard, edit profile
- Public seller profile with reviews, rating summary and review form
- Seller analytics (views trend, top vehicles, contacts, favourites, success rate)
- Admin dashboard with users, listings and moderation actions

## Structure

```
backend/
  cmd/api            server entrypoint
  cmd/seed           demo data
  internal/          config, database, models, repositories, services,
                     handlers, middleware, routes, websocket, cloudinary, utils
  migrations/        index reference
  Dockerfile
  docker-compose.yml
frontend/
  app/               routes (App Router)
  components/        UI pieces
  lib/               api client, auth context, realtime hook, types, formatters
  public/images/     demo photography
```

## Run locally

### 1. MongoDB

Use MongoDB Atlas (free tier) or a local `mongod`. With Docker:

```bash
cd backend && docker compose up mongo
```

### 2. API

```bash
cd backend
cp .env.example .env      # fill MONGODB_URI, JWT_SECRET, Cloudinary keys
go run ./cmd/api          # http://localhost:8080
go run ./cmd/seed         # optional demo data
```

`JWT_SECRET` must be at least 32 characters. Without Cloudinary credentials the server
still runs; only the upload-signature endpoint answers `503`.

Administrator accounts are created at `/signup`, which asks for the super key set as
`ADMIN_SUPER_KEY` in this backend environment. Leave it empty and registration answers
`503` — visitors can never create an account.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev               # http://localhost:3000
```

Environment (`frontend/.env.local`), both optional:

```
BACKEND_URL=http://localhost:8080                  # server-side proxy target
NEXT_PUBLIC_WS_URL=ws://localhost:8080/api/v1/ws   # browser WebSocket endpoint
```

If `NEXT_PUBLIC_WS_URL` is unset the client derives it from the page host on port 8080,
which is what local development needs. When the API is deployed on another origin, set
`NEXT_PUBLIC_WS_URL` to its `wss://` URL.

### Demo account (after `go run ./cmd/seed`)

Only administrators can sign in; the seeded seller and buyer records exist as
listing data.

| Role | Phone | Password |
| --- | --- | --- |
| Admin | `+250788000000` | `Password123!` |

## Configuration

Backend `.env` (see `backend/.env.example`):

```
PORT=8080
MONGODB_URI=
MONGODB_DATABASE=kigalicarstrader
JWT_SECRET=
JWT_TTL_HOURS=168
# Super key required to register a new administrator. Empty keeps /signup closed.
ADMIN_SUPER_KEY=
# Gemini key for the Add-a-car AI auto-fill (server-side only; empty disables it)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
# Vercel monitoring for /admin/vercel-monitor (server-side only; empty disables it).
# A personal account uses the token + project id only; VERCEL_TEAM_ID stays empty.
VERCEL_API_TOKEN=
VERCEL_PROJECT_ID=
VERCEL_TEAM_ID=
# Backblaze B2 (server-side only) serves new listing photos and avatars.
B2_KEY_ID=
B2_APPLICATION_KEY=
B2_BUCKET=
B2_REGION=
# Public base for image links; empty falls back to the bucket's S3 address.
B2_PUBLIC_URL=
# Only for deleting photos uploaded before the B2 move.
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
FRONTEND_URL=http://localhost:3000
# Proxies allowed to set X-Forwarded-For (the Next.js server). Without this every
# visitor shares one rate-limit bucket, because all /api traffic is proxied.
TRUSTED_PROXIES=127.0.0.1,::1
```

Never commit real secrets; `.env` files are git-ignored.

## Deploying the frontend on Cloudflare Workers

The Next.js app builds for Cloudflare with OpenNext (`@opennextjs/cloudflare` +
Wrangler). The Go API, MongoDB and WebSockets stay where they are: the Worker
proxies `/api/*` to `BACKEND_URL` and the browser connects to `NEXT_PUBLIC_WS_URL`
directly. There is no PostgreSQL anywhere — guest favourites live in the
`device_favorites` collection behind `/api/v1/device-favorites`.

```bash
cd frontend
npm ci
npx wrangler login   # once, on your machine

# Local Worker (workerd): the preview script builds first
BACKEND_URL=https://api.kigalicarstrader.com NEXT_PUBLIC_SITE_URL=https://kigalicarstrader.com npm run preview

# Deploy
BACKEND_URL=https://api.kigalicarstrader.com NEXT_PUBLIC_SITE_URL=https://kigalicarstrader.com npm run deploy
```

`BACKEND_URL` and `NEXT_PUBLIC_SITE_URL` are read while building, so set them on
every build, not just at runtime. `wrangler.jsonc` enables `nodejs_compat`,
static assets and the self-reference binding. It deliberately has no R2 binding:
the project stores its files in Backblaze B2, so the OpenNext incremental cache
is not used and `sitemap.xml`, `llms.txt` and `llms-full.txt` are rebuilt on
demand rather than cached for 900 seconds. After the first deploy, attach
`kigalicarstrader.com` as the Worker's custom domain and add the new origin to
the B2 CORS rule.

## Data retention

Atlas only charges for what it keeps, so old rows are expired instead of stored
forever. The indexes in `backend/internal/database/indexes.go` are created on
every boot, and four of them are TTL indexes:

| Collection | Kept |
| --- | --- |
| `vehicle_views` | 180 days |
| `contact_events` | 365 days |
| `notifications` | 90 days |
| `device_favorites` | 180 days after the last save from that browser |

A background job (every 6 hours, alongside the expiry warnings) also deletes
listings that expired more than 30 days ago, with their stored photos and the
favourites, comments, views and notifications that point at them. Sold cars are
kept, because the seller dashboard counts them as history. Nothing users see
changes: expired listings were already hidden from the feed, and totals on the
dashboard count what is still stored.

To see what would be removed before it happens, run the dry run. It uses the same
query as the job and prints each car with the photos that would go with it,
deleting nothing:

```bash
cd backend
go run ./cmd/expiryclean
```

It reads the same `MONGODB_URI` as the API and needs no storage credentials.

## Cleaning up orphaned photos

Photos removed before the delete-on-edit fixes, or replaced avatars, can leave
objects in the B2 bucket that nothing points at any more. The audit compares the
bucket with MongoDB and only reports by default:

```bash
cd backend
go run ./cmd/b2clean                # list orphans, delete nothing
go run ./cmd/b2clean -delete        # delete exactly what that report listed
go run ./cmd/b2clean -min-age 72h   # be more cautious about fresh uploads
go run ./cmd/b2clean -prefix vehicles/   # audit one prefix (default vehicles/,avatars/)
```

It needs the same environment as the API (`MONGODB_URI`, `JWT_SECRET`, `B2_*`)
and refuses to run without B2 credentials. Objects younger than `-min-age`
(default 24h) are never reported, because a photo is uploaded before the listing
that uses it is saved.

## Testing status

Verified in this workspace against a real MongoDB 7 instance and the built frontend:

- `go build ./...`, `go vet ./...`, `go test ./...` pass.
- Seeded data, health, list/detail vehicles, phone+password admin login, session cookie,
  `users/me`, favorites, comments, reviews, seller analytics aggregation,
  notification/unread counters.
- Status codes: `401` unauthenticated, `403` non-admin on `/admin/*`, `503` upload
  signature without Cloudinary keys.
- WebSocket: ticket authentication and notification delivery to a signed-in account;
  unauthorized sockets are rejected.
- `next build` and `tsc --noEmit` pass; pages render live MongoDB data and the login form
  signs in through the proxy.

Not verified here:

- **Cloudinary uploads** — no account credentials in this environment, so uploads were not
  executed end to end. The signature is unit-tested against Cloudinary's documented
  parameter ordering; set the three keys to enable real uploads.
- **Password reset email delivery** — no email provider is wired. The endpoint creates a
  token; in development it is returned in the response, in production only the request is
  acknowledged.
- **WebSocket through the cloud preview host** — the preview exposes only port 3000, so the
  browser cannot reach `:8080`; notification push works against a directly reachable API
  and in local development. Deploy the API behind `wss://` and set `NEXT_PUBLIC_WS_URL`.
- Rate limiting is in-process (per instance), and `docker compose` images were not built
  in this environment.

### AI auto-fill accuracy

The Add-a-car auto-fill has a golden-advert eval that scores make, model, year, price,
fuel, transmission and condition on twelve adverts written as sellers paste them
(Kinyarwanda, French, English, terse WhatsApp forwards). It skips without a key and
calls the live model when one is set, so a prompt or model change has a number attached:

```bash
cd backend
GEMINI_API_KEY=... go test ./internal/services -run TestGoldenAdverts -v
```

It passes at 85% of scored fields and prints every mismatch. Each run spends Gemini quota.

The Go API contract is documented in [`backend/README.md`](backend/README.md).
