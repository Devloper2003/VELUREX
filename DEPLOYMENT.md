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

**Google Business Profile (optional, live reviews in Settings):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_BP_REDIRECT_URI = https://<your-domain>/api/settings/google/callback`. See *1b. Google Business Profile setup* below. Without them the app works normally and the Google card simply explains that sign-in is not configured yet.

`GET /api/health` is a public probe that returns `503` when the DB is unreachable — use it as the health check on every platform.

---

## 1. Cloudflare Workers (OpenNext)

Full SSR + all API routes run on Cloudflare Workers via the official [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare) adapter. Prisma talks to Neon over HTTP using the serverless driver (`@prisma/adapter-neon`), which is the only way Prisma runs inside Workers.

```bash
bunx wrangler login                 # one-time (opens browser)
bunx wrangler secret put DATABASE_URL        # Neon POOLED url
bunx wrangler secret put AUTH_SECRET
bunx wrangler secret put APP_ENCRYPTION_KEY
bunx wrangler secret put GOOGLE_CLIENT_ID        # optional — Google Business Profile
bunx wrangler secret put GOOGLE_CLIENT_SECRET    # optional — Google Business Profile
# GOOGLE_BP_REDIRECT_URI is a plain variable: wrangler.jsonc → vars (it is not a secret)
bun run deploy:cf                   # builds for Workers + deploys
```

Push the updated `wrangler.jsonc` **after** secrets exist — `wrangler deploy` reads the name from the file and never overwrites secrets.

- Config lives in [`wrangler.jsonc`](./wrangler.jsonc) (`name`, `compatibility_flags: ["nodejs_compat"]`, assets binding) and [`open-next.config.ts`](./open-next.config.ts).
- The Workers build sets `BUILD_TARGET=cloudflare`, which switches Next Image to `unoptimized` (the sharp-based optimizer cannot run in workerd).
- Local preview against real bindings: copy `.dev.vars.example` → `.dev.vars`, fill it, run `bun run preview:cf`.

**Workers limitations to know about:**

| Feature | Status on Workers | Workaround |
|---|---|---|
| Room/maintenance photo upload (`/api/uploads` writes to `public/uploads`) | ❌ Workers have no writable disk | Wire R2: create a bucket, add `r2_buckets` binding in `wrangler.jsonc`, store keys in DB and serve via the R2 public URL or a Worker route. |
| Realtime gateway (`mini-services/realtime-service`, socket.io) | ❌ long-lived sockets don't fit Workers | Deploy the mini-service on any Node host (Docker, Railway, Fly) — the app falls back to in-process events without it. |
| Worker bundle size | Prisma's query compiler adds a few MB | Free plan caps at 3 MB gzip — use the **paid Workers plan** if the deploy is rejected for size. |

The first deploy creates a `*.workers.dev` URL. Add a custom domain in the Cloudflare dashboard (Workers & Pages → velurex → Domains & Routes).

### 1a. Auto-deploy from GitHub (Workers Builds)

`bun run deploy:cf` deploys **from your machine only** — pushing to GitHub does nothing until the Worker is connected to the repo. To make every `git push` deploy automatically:

0. **Blue banner "This project is disconnected from its Git account / deploy may fail"?** The GitHub authorization was lost (app re-auth, expired grant, or the repo lost app access) — pushes are silently ignored until the Git integration is reconnected. Fix in order:
   1. Cloudflare dashboard → **Workers & Pages → velurex → Settings → Build** → **Manage** (or *Reconnect*) next to the Git repository → **re-authorize GitHub** → pick `Devloper2003/VELUREX`, branch **`main`** → Save.
   2. If the repo is not listed in the GitHub picker, open **GitHub → Settings → Applications → Installed GitHub Apps → Cloudflare Workers & Pages → Configure → Repository access** and add `VELUREX`, then repeat step 1.
   3. Builds → **Retry build** once — the first successful Git build proves the pipeline; every later push to `main` deploys on its own.
   - A **yellow banner "update wrangler.jsonc to keep settings in sync"** means the repo config's `name` differs from the dashboard project name. Keep `"name": "velurex"` in [`wrangler.jsonc`](./wrangler.jsonc) exactly equal to the Cloudflare project — a mismatch makes `npx wrangler deploy` ship a *different* Worker while the dashboard project never updates.
0b. **Failed build: "The build token selected for this build has been deleted or rolled"?** Workers Builds uses its own auto-generated API token (visible under *My Profile → API Tokens* as `Workers Builds - <worker>`). If it was deleted or rolled — often while cleaning up/rotating tokens — every build fails with this message until a new one is created:
   1. Cloudflare dashboard → **Workers & Pages → velurex → Settings → Build → Build token** → **Update build token** (Cloudflare generates a fresh one automatically — no values to copy anywhere).
   2. **Deployments (Builds) → failed build → Retry build**, or push any commit touching `src`/`prisma`/`public`.
   - Tip: never delete `Workers Builds` tokens from the API Tokens page; roll them from the Worker's Build settings so a replacement is generated in the same step. While the token is broken, `npx wrangler deploy` (CLI) still works and can ship updates in the meantime.
1. Cloudflare dashboard → **Workers & Pages → velurex → Settings → Build → Connect Git** (or *Create → Workers → Import a repository* if the Worker doesn't exist yet).
2. Authorize GitHub, pick `Devloper2003/VELUREX`, branch **`main`**.
3. Build settings (the dashboard shows `npm run build:cf` + `npx wrangler deploy` — keep those; they match `package.json` and `wrangler.jsonc`):
   - **Build command:** `bun install && bun run build:cf` (same as `build.command` in `wrangler.jsonc` — keep them identical or Workers Builds asks you to "update wrangler.jsonc")
   - **Deploy command:** `npx wrangler deploy`
   - Watch paths: `src`, `prisma`, `public` (builds skip when other files change).
4. Add the same variables as Production environment variables (or keep `wrangler secret put` values — they persist): `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`.
5. Save, then *Retry build* once — the first Git build proves the pipeline.

**If a push does NOT auto-deploy, check in this order** (Builds → Deployment history shows the reason):

| Symptom | Cause → fix |
|---|---|
| No build appears at all | Git integration disconnected (blue banner on Settings) or Worker only ever deployed via CLI — reconnect as in step 0 above. |
| "The build token ... deleted or rolled" | Build token was deleted/rolled (e.g. during token rotation) — Settings → Build → Build token → **Update build token**, then Retry build (see step 0b above). |
| Build runs but deploy fails | Missing `DATABASE_URL`/`AUTH_SECRET`/`APP_ENCRYPTION_KEY` in the build's environment — add them in Builds → Settings → Variables. |
| Build fails at `prisma generate` | The `postinstall` needs network — make sure *Skip builds* is off and the install step completes (Workers Builds installs dependencies before the build command). |
| Push to a different branch | Only the watched branch auto-deploys — set Branch control to `main` (and enable Preview builds for others if wanted). |
| "You have triggered too many builds" | Free plan build-minute limit — wait or upgrade. |
| Old version still live | The deploy succeeded but served from cache — hard-refresh; check the deployment timestamp in Builds history. |

### 1b. Google Business Profile setup (live reviews & replies in Settings)

1. **Google Cloud Console** → create (or pick) a project → *APIs & Services → Library* → enable **Google Business Profile API**, **Business Information API** and **Account Management API**.
2. *APIs & Services → OAuth consent screen*: External, fill app name/support email, add your Google account as a **Test user** (in *Testing* mode refresh tokens expire after 7 days — publish the app to *In production* for stable tokens; the `business.manage` scope needs Google verification for other users, but you only need it for your own account).
3. *APIs & Services → Credentials → Create credentials → OAuth client ID* → **Web application** → *Authorised redirect URI*: `https://<your-domain>/api/settings/google/callback`.
4. Store the client id/secret as **secrets** (never in source):
   ```bash
   bunx wrangler secret put GOOGLE_CLIENT_ID
   bunx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
   and set the redirect URI as a Worker variable in the dashboard (`GOOGLE_BP_REDIRECT_URI`) — the app also derives it from the request origin when the variable is absent.
5. In the hotel dashboard → **Settings → Google Business Profile → Continue with Google** → sign in with the account that manages the listing. Reviews, rating and replies then appear live and refresh every 60 seconds (and instantly on every sync/reply).

Redirect round-trip works from a custom domain or the `*.workers.dev` URL — the redirect URI must exactly match what is registered in Google.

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
