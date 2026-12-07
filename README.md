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
cp .env.example .env.production   # then fill it in (git-ignored)

npm run preview   # build + local Worker (workerd)
npm run deploy    # build + deploy to https://kigalicarstrader.<subdomain>.workers.dev
```

Configuration lives only in `frontend/.env.production` — never in the source or
in `wrangler.jsonc`. OpenNext reads `.env*` during the build and writes the
values into `.open-next/cloudflare/next-env.mjs`, which the Worker imports and
applies to `process.env` at request time. That is why the same file covers both
halves: `BACKEND_URL` is baked into the `/api/*` rewrite, `NEXT_PUBLIC_*` is
inlined into the browser bundle, and `lib/seo.ts` still finds `BACKEND_URL` at
runtime for metadata, `sitemap.xml` and `llms.txt`.

No domain is needed to test: `wrangler.jsonc` has no `routes` block, so the
Worker serves on its free `workers.dev` hostname. Add a `routes` block only
after a domain is bought and its zone is active in the same Cloudflare account.
If you later connect the repo to Workers Builds (CI), the same values have to be
entered as build variables there, because `.env.production` is git-ignored.

`wrangler.jsonc` enables `nodejs_compat`, static assets and the
self-reference binding. It deliberately has no R2 binding: the project stores
its files in Backblaze B2, so the OpenNext incremental cache is not used and
`sitemap.xml`, `llms.txt` and `llms-full.txt` are rebuilt on demand rather than
cached for 900 seconds. After the first deploy, attach `kigalicarstrader.com` as
the Worker's custom domain — no storage CORS rule is involved, because photos are
uploaded through the API.

Two settings on the API (Render) go with the Worker deploy:

```env
# The Worker is a new browser origin, and its custom domain is another one.
FRONTEND_URL=https://kigalicarstrader.com,https://www.kigalicarstrader.com,https://<worker>.workers.dev
# Render's load balancer already forwards X-Forwarded-For, so the API must
# trust it to see per-visitor IPs instead of one shared proxy address.
TRUSTED_PROXIES=0.0.0.0/0,::/0
```

`frontend/middleware.ts` copies Cloudflare's `CF-Connecting-IP` into
`X-Forwarded-For` for `/api/*`, so rate limiting, view de-duplication and the
contact tracker still key on the visitor. Trusting every address is what makes
that header usable behind Render's own proxy; the cost is that a caller who
reaches the Render URL directly can forge it, so the tighter alternative is to
trust only the proxies that actually sit in front once their ranges are fixed.

### Image uploads (Backblaze B2)

Photos start from a signature: the frontend asks for a slot with
`POST /api/v1/uploads/signature` (which names the object key and checks the
size), then PUTs the bytes straight to the presigned B2 URL. When the bucket has
no CORS rule for the site that PUT is blocked, and the same bytes are posted to
`POST /api/v1/uploads` so the Go service writes them with its own key. Uploads
therefore work either way; only the direct path keeps them off the API. Only the
API needs these variables — the frontend and the Worker need none of them.

```env
B2_KEY_ID=           # Application Key ID, not the master key ID
B2_APPLICATION_KEY=  # the key's applicationKey secret
B2_BUCKET=           # bucket name (not the bucket ID)
B2_REGION=           # e.g. us-west-004 or eu-central-003
B2_PUBLIC_URL=       # optional; leave empty to use the bucket's S3 address
```

The key needs `listFiles, readFiles, writeFiles, deleteFiles` and should be
scoped to the one bucket. A wrong `B2_REGION` does not raise a clear error: the
host `<bucket>.s3.<region>.backblazeb2.com` never answers, and the upload fails
with a storage error while the rest of the API looks healthy.

Without `B2_PUBLIC_URL`, uploaded photos are served by the API at
`GET /api/v1/media/<key>`, which streams the object with the API's own
credentials and caches it for a year. The stored image address is that relative
path, so a private bucket needs no public setting, no CDN and no read permission
for visitors. The cost is bandwidth: every photo view leaves through the API.

With `B2_PUBLIC_URL` set (a public bucket, or a CDN in front of it), new links
point at that address and `/api/v1/media/<key>` answers with a redirect instead
of the bytes, so listings saved earlier move off the API for free too.

The address is never trusted blindly: at boot, and on every run of the admin
storage check, the API writes a probe photo, reads it back through that address
without credentials, and only then serves photos from it. If the read fails — a
private bucket, or a URL missing its bucket path — every photo stays on
`/api/v1/media/<key>` and the site keeps working, so a wrong setting cannot turn
uploads into broken images; the boot log and the storage check report what the
address answered. Both Backblaze download forms are completed for you:
`https://fNNN.backblazeb2.com` gains `/file/<bucket>`, and
`https://s3.<region>.backblazeb2.com` gains `/<bucket>`.

The signature response still carries a presigned PUT URL, which is only needed
by a client that uploads straight to B2 instead of posting to `/uploads`. Such a
client makes a cross-origin PUT, so the bucket then needs a CORS rule that
allows `s3_put` for every origin the site is served from. The web UI only lists
native B2 operations, so set the S3 rule with the CLI (use the bucket type it
already has — `allPrivate` or `allPublic`):

```bash
b2 bucket update kigalicarstrader allPrivate --cors-rules '[{
  "corsRuleName": "site-upload",
  "allowedOrigins": ["*"],
  "allowedOperations": ["s3_put", "s3_get", "s3_head"],
  "allowedHeaders": ["content-type"],
  "exposeHeaders": ["ETag"],
  "maxAgeSeconds": 3600
}]'
```

`"*"` is the practical choice for a site hosted on Vercel, where every preview
deployment has its own origin and a fixed list breaks on the next one. It is safe
here: the presigned URL is the only thing that authorises the write, and the
upload sends no cookies or credentials. Because the relaying route above does not
involve the browser in the B2 request, this rule is optional — it only matters
for a client that PUTs to B2 itself.

Two things trip people up here. The bucket settings page in the B2 web UI only
offers the native operations (`b2_upload_file`, …) and has no `s3_put`, so a
rule added there does not cover the presigned S3 PUT the site makes. And the key
that runs `bucket update` / `put-bucket-cors` needs the `writeBuckets`
capability on that bucket; a `writeFiles` key is refused, while the API's own
key never needs to change bucket settings.

To prove the rule is live, read it back and send the preflight a browser would
send, replacing the region with your bucket's:

```bash
aws s3api get-bucket-cors --bucket kigalicarstrader \
  --endpoint-url https://s3.<region>.backblazeb2.com

curl -i -X OPTIONS "https://kigalicarstrader.s3.<region>.backblazeb2.com/" \
  -H "Origin: https://kigalicarstrader.com" \
  -H "Access-Control-Request-Method: PUT" \
  -H "Access-Control-Request-Headers: content-type"
```

The preflight must answer 200 with `access-control-allow-origin` echoing that
origin and `access-control-allow-methods` containing `PUT`. When it does and the
browser still fails, the rule is not the problem: check `B2_REGION` against the
bucket's real region and the key's capabilities, which the admin storage check
reports from the server side.

The admin storage check (`/admin/storage`) answers both cost questions in one
place. It says whether photos are served straight from the bucket or streamed by
the API, by reading a probe photo back through `B2_PUBLIC_URL` without
credentials; it sends the same preflight as above for the site's own origin; and
its browser test PUTs a tiny photo from your phone or desktop to the signed B2
URL, then loads the address a visitor would get. A direct upload that fails there
is not an error in the form: the upload falls back to the API relay, which still
works but carries the photo's bytes through Render.

After rotating a key, update both `B2_KEY_ID` and `B2_APPLICATION_KEY` on the
API and restart it; the boot log prints
`b2: storage credentials missing — image uploads will be unavailable` while any
of the four required values is empty.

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

## Rewriting photos saved with the bucket's address

Uploads used to store whatever address the upload signature answered with, and
while the public B2 address was verified that was
`https://<bucket>.s3.<region>.backblazeb2.com/...`. A listing carrying that
address asks the visitor's phone to reach storage directly, so a phone whose
network cannot reach, or does not trust, that host shows a broken photo while
the same listing works on another phone. New uploads save the relative
`/api/v1/media/<key>` path; this command moves the listings saved before that.

It reads MongoDB with the API's environment (`B2_BUCKET` tells it which bucket
path belongs to this deployment) and only reports by default:

```bash
cd backend
go run ./cmd/mediabackfill            # list what would change
go run ./cmd/mediabackfill -limit 0   # print every rewrite
go run ./cmd/mediabackfill -apply     # rewrite the stored URLs
```

It rewrites only addresses whose key is one the upload route can create
(`vehicles/`, `avatars/`, `announcements/`), so Cloudinary legacy photos,
seeded `/images/...` demo photos and links on any other host are left untouched
and counted at the end.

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
