# Velurex HMS — Deployment Guide

The app is a standard **Next.js 16 (App Router) + Prisma/PostgreSQL** project, so it runs anywhere Node runs. This guide covers every supported target and what each needs.

## 0. One-time prerequisites (every platform)

The app needs a PostgreSQL database and 2 stable secrets:

| Variable | Where to get it |
|---|---|
| `DATABASE_URL` | **Neon** (free tier): console.neon.tech → project → *Connection Details* → **pooled** string. Any Postgres 14+ also works (Docker, RDS, Supabase, local). |
| `DIRECT_URL` | Neon **direct** (non-pooler) string. On non-Neon hosts set it to the same value as `DATABASE_URL`. |
| `AUTH_SECRET` | `openssl rand -base64 48` |
| `APP_ENCRYPTION_KEY` | `openssl rand -hex 32` — keep it **stable**; rotating makes existing encrypted rows unreadable |

Optional keys: `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` (real payments; mock mode without them) and `WHATSAPP_TOKEN`/`WHATSAPP_PHONE_ID` (Meta Cloud API; simulated mode without them).

`GET /api/health` is a public probe that returns `503` when the DB is unreachable — use it as the health check on every platform.

---

## 1. Cloudflare Workers (OpenNext)

Full SSR + all API routes run on Cloudflare Workers via the official [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare) adapter. Prisma talks to Neon over HTTP using the serverless driver (`@prisma/adapter-neon`), which is the only way Prisma runs inside Workers.

```bash
bunx wrangler login                 # one-time (opens browser)
bunx wrangler secret put DATABASE_URL        # Neon POOLED url
bunx wrangler secret put AUTH_SECRET
bunx wrangler secret put APP_ENCRYPTION_KEY
bun run deploy:cf                   # builds for Workers + deploys
```

- Config lives in [`wrangler.jsonc`](./wrangler.jsonc) (`name`, `compatibility_flags: ["nodejs_compat"]`, assets binding) and [`open-next.config.ts`](./open-next.config.ts).
- The Workers build sets `BUILD_TARGET=cloudflare`, which switches Next Image to `unoptimized` (the sharp-based optimizer cannot run in workerd).
- Local preview against real bindings: copy `.dev.vars.example` → `.dev.vars`, fill it, run `bun run preview:cf`.

**Workers limitations to know about:**

| Feature | Status on Workers | Workaround |
|---|---|---|
| Room/maintenance photo upload (`/api/uploads` writes to `public/uploads`) | ❌ Workers have no writable disk | Wire R2: create a bucket, add `r2_buckets` binding in `wrangler.jsonc`, store keys in DB and serve via the R2 public URL or a Worker route. |
| Realtime gateway (`mini-services/realtime-service`, socket.io) | ❌ long-lived sockets don't fit Workers | Deploy the mini-service on any Node host (Docker, Railway, Fly) — the app falls back to in-process events without it. |
| Worker bundle size | Prisma's query compiler adds a few MB | Free plan caps at 3 MB gzip — use the **paid Workers plan** if the deploy is rejected for size. |

The first deploy creates a `*.workers.dev` URL. Add a custom domain in the Cloudflare dashboard (Workers → velurex-hms → Domains & Routes).

---

## 2. Vercel (original target)

1. Import the repo — framework auto-detects Next.js.
2. Set the 4 env vars from section 0.
3. Deploy. `vercel.json` pins functions to `sin1` (Singapore, colocated with Neon `ap-southeast-1`).

## 3. Docker (any VPS / PaaS)

One image, any host:

```bash
docker build -t velurex-hms .
docker run -p 3000:3000 --env-file .env velurex-hms
```

Or the full stack (app + PostgreSQL) with compose:

```bash
cp .env.example .env     # fill AUTH_SECRET + APP_ENCRYPTION_KEY
docker compose up -d     # → http://localhost:3000
```

The image entrypoint runs `prisma db push --skip-generate` before boot (idempotent, refuses destructive changes). Set `SKIP_DB_PUSH=1` to manage migrations yourself.

Works unchanged on **Render** ([`render.yaml`](./render.yaml) blueprint — just set the two DB variables), **Railway**, **Fly.io**, **Google Cloud Run**, **Azure Container Apps**, **AWS App Runner**, or plain `docker` on any VPS behind the provided `Caddyfile`.

## 4. Bare Node (no Docker)

```bash
bun install             # postinstall runs prisma generate
cp .env.example .env    # fill in
bun run db:push         # sync schema
bun run build
bun run start           # standalone server on :3000 (plain `node`, no bun needed at runtime)
```

---

## Platform matrix

| Target | Config file | Command | Notes |
|---|---|---|---|
| Cloudflare Workers | `wrangler.jsonc` + `open-next.config.ts` | `bun run deploy:cf` | Neon driver adapter; see limitations above |
| Vercel | `vercel.json` | dashboard import | region `sin1` |
| Docker/Compose | `Dockerfile`, `docker-compose.yml` | `docker compose up -d` | includes PostgreSQL |
| Render | `render.yaml` | Blueprint deploy | Docker runtime |
| Any Node host | — | `bun run build && bun run start` | standalone output |

## Realtime service (optional)

`mini-services/realtime-service` (socket.io gateway, port 3003) is a separate Node process. Run it only if you want cross-tab live updates at scale:

```bash
cd mini-services/realtime-service && bun install && bun run index.ts
```

Deploy it on the same Docker host via `docker compose --profile realtime up -d`, or on Railway/Fly. Set `REALTIME_TOKEN` + the app's realtime URL env in that case.
