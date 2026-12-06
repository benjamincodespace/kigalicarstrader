# Kigali Car's Trade — Go API

Gin + MongoDB (official driver) + JWT + gorilla/websocket + Cloudinary. This is the
only backend; the Next.js app is a client of it.

## Layout

```
cmd/api            HTTP server entrypoint (graceful shutdown)
cmd/seed           demo accounts + listings
internal/config    environment loading and validation
internal/database  MongoDB connection, indexes, validators
internal/models    document models
internal/repositories  every MongoDB query (incl. aggregation pipelines)
internal/services  business rules (auth, vehicles, social, notifications, analytics, admin)
internal/handlers  HTTP translation only
internal/routes    route table
internal/middleware auth, CORS, rate limit, security headers
internal/websocket hub, client pumps, heartbeat
internal/cloudinary signed uploads + deletion
internal/utils     responses, JWT, bcrypt, validation
migrations         index reference (also created at boot)
```

## Configuration

Copy `.env.example` to `.env`:

| Variable | Purpose |
| --- | --- |
| `PORT` | API port (default 8080) |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `MONGODB_DATABASE` | Database name |
| `MONGO_MAX_POOL_SIZE` | Concurrent DB connections (default 25; keep it small on a 512 MB instance) |
| `JWT_SECRET` | 32+ char signing secret |
| `JWT_TTL_HOURS` | Session lifetime |
| `WS_TICKET_TTL_SECONDS` | Lifetime of the WebSocket ticket |
| `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET`, `B2_REGION` | B2 uploads and deletes |
| `B2_PUBLIC_URL` | Public URL or CDN that serves photos; set it so image bytes skip the API |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | legacy image storage |
| `FRONTEND_URL` | comma-separated allowed browser origins |

## Run

```bash
cd backend
go mod download
go run ./cmd/api        # http://localhost:8080
go run ./cmd/seed       # creates demo data (password: Password123!)
```

Demo account: `+250788000000` (admin). Only administrators can sign in; the seeded
seller and buyer records are listing data.

`go test ./...` runs the unit tests (JWT, bcrypt, phone normalisation, Cloudinary
signatures, WebSocket routing) — none of them need a database.

## API

All responses use `{ "success": true, "data": ..., "meta": ... }` or
`{ "success": false, "error": { "code", "message" } }`.

Auth: `POST /api/v1/auth/login|logout|forgot-password|reset-password`,
`GET /api/v1/auth/ws-ticket`, `GET /api/v1/users/me`, `PATCH /api/v1/users/me`,
`GET /api/v1/users/:id`. Public signup is closed; administrators create accounts
with `POST /api/v1/admin/users`.

Vehicles: `GET/POST /api/v1/vehicles`, `GET/PATCH/DELETE /api/v1/vehicles/:id`,
`PATCH /api/v1/vehicles/:id/sold`, `POST /api/v1/vehicles/:id/contact`,
`GET/POST /api/v1/vehicles/:id/comments`, `GET /api/v1/users/me/vehicles`.

Favorites: `GET /api/v1/favorites`, `POST|DELETE /api/v1/favorites/:vehicleId`.

Notifications: `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`,
`PATCH /api/v1/notifications/read-all`, `GET /api/v1/unread`.

Reviews: `GET /api/v1/users/:id/reviews`, `POST /api/v1/users/:id/reviews`,
`GET /api/v1/users/:id/reviews/summary`.

Analytics: `GET /api/v1/analytics/overview`, `GET /api/v1/analytics/vehicles/:id`.

Uploads: `POST /api/v1/uploads/signature`, `DELETE /api/v1/uploads`.

Admin: `GET /api/v1/admin/dashboard|users|vehicles`, `POST /api/v1/admin/users`,
`PATCH /api/v1/admin/vehicles/:id/status`.

Health: `GET /api/v1/health`.

## WebSocket

1. `GET /api/v1/auth/ws-ticket` returns a 60-second JWT with `scope=ws`.
2. Connect to `ws://host:8080/api/v1/ws?ticket=<ticket>`.

The socket is server-to-client only: the API pushes `notification` frames for the
signed-in account. One account can have several sockets (tabs). Ping/pong every
54 s; clients reconnect with a fresh ticket.

## Security

bcrypt hashes, HS256 JWTs (session cookie is httpOnly/SameSite=Lax, Secure in
production), scoped WebSocket tickets, role-checked admin routes, per-IP rate
limiting, CORS allow-list, security headers, server-side validation, MongoDB
schema validators and unique indexes (phone, favourite pairs, one review per
seller).

## Notes

- Cloudinary uploads are signed server-side; the browser posts directly to
  Cloudinary. Without credentials the signature endpoint returns 503.
- Password-reset emails are not wired to a provider. In development the endpoint
  returns the token; in production it only acknowledges the request. Add an email
  provider before relying on it.
- The in-process rate limiter is per instance; use a shared limiter when scaling.
- Vehicle image URLs are validated as https (Cloudinary). The seeder stores
  `/images/...` paths from the frontend for local demo data only.
