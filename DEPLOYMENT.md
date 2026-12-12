# Gurukrupa Bakery — Vercel + PostgreSQL Launch Runbook

This app runs out-of-the-box on **Vercel** with any managed **PostgreSQL 14+** database (Vercel Postgres / Neon / Supabase / Railway / RDS) and supports **Postgres MCP** inspection and management.

---

## 1. Architecture Summary

- **Frontend (Static SPA)**: Built with `vite build` into `dist/`. `vercel.json` rewrites SPA routes (`/adminmama`, etc.) to `/index.html`.
- **Backend API (Vercel Serverless Function)**: `/api/index.ts` mounts the shared Express app (`/src/server/app.ts`) for all `/api/*` requests.
- **Database Layer (`/src/server/db.ts`)**:
  - Automatically connects to PostgreSQL via `pg.Pool` when `DATABASE_URL`, `POSTGRES_URL`, or `POSTGRES_PRISMA_URL` is set.
  - Fails fast (`503`) if deployed on Vercel (`VERCEL=1`) without a PostgreSQL connection string (never crashes with read-only filesystem errors).
  - Auto-bootstraps schema and seeds all 84 Gurukrupa Bakery items (118 variants, 0% GST) safely on cold start using `pg_advisory_lock(84396408)`.
  - Stores admin sessions (SHA-256 hashed Bearer tokens), login rate-limit counters, and catalog sync versions in PostgreSQL so `/adminmama` works seamlessly across serverless invocations.

---

## 2. Connecting PostgreSQL (via Postgres MCP or Vercel Storage)

1. Provision a PostgreSQL database (Neon, Supabase, or Vercel Postgres) and copy its pooled connection string (`DATABASE_URL` or `POSTGRES_URL`).
2. **Optional — Inspect / Pre-apply DDL via Postgres MCP**:
   - The complete, idempotent schema lives in `/db/schema.postgres.sql`.
   - You can apply `/db/schema.postgres.sql` directly through your Postgres MCP connection, OR run:
     ```bash
     DATABASE_URL="postgres://..." npm run db:migrate
     ```
   - `npm run db:migrate` creates all 8 tables + indexes and seeds all 84 menu items idempotently (`ON CONFLICT DO NOTHING`).
   - Even if skipped, the first API request automatically initializes the schema and catalog under a PostgreSQL advisory lock.

---

## 3. Required & Optional Vercel Environment Variables

Configure these in **Vercel Project Settings → Environment Variables** (Production & Preview):

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` (or `POSTGRES_URL`) | **Required** | Pooled PostgreSQL connection string (SSL enabled automatically for cloud hosts) |
| `ADMIN_PASSCODE` | Recommended | Strong passcode for `/adminmama`. If omitted, the first visit to `/adminmama` prompts you to claim an initial passcode stored as a salted `scrypt` hash in PostgreSQL. |
| `RAZORPAY_KEY_ID` | For Live Payments | Razorpay Live/Test Key ID (`rzp_live_...` or `rzp_test_...`). Leave unset for built-in sandbox testing. |
| `RAZORPAY_KEY_SECRET` | For Live Payments | Razorpay Key Secret (server-only). |
| `RAZORPAY_WEBHOOK_SECRET` | For Live Payments | Razorpay Webhook signing secret for HMAC-SHA256 verification. |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Optional | Set to `false` only if your Postgres provider uses a self-signed certificate. |
| `SEED_DEMO_ORDERS` | Optional | Default `false` in production so the kitchen board starts clean. Set `true` only on staging/preview if you want 3 sample orders seeded. |

---

## 4. Configuring Razorpay Webhooks

In your Razorpay Dashboard → **Account & Settings → Webhooks → Add New Webhook**:

- **Webhook URL**: `https://<your-vercel-domain>/api/webhooks/razorpay`
- **Secret**: Same value as `RAZORPAY_WEBHOOK_SECRET` in Vercel.
- **Active Events**:
  - `order.paid`
  - `payment.failed`
  - `refund.processed`

All webhook events are verified with timing-safe HMAC-SHA256 against the raw request body and deduplicated in the `webhook_events` table.

---

## 5. Post-Deploy Smoke Test

After deploying to Vercel:

1. `GET https://<your-domain>/api/health` → expect `200 OK` with `{"ok":true,"database":"postgres","catalogItems":84,...}`.
2. Visit `https://<your-domain>/` → verify 84 menu items load with zero GST, phone `+91 92900 88397`, and Chirala address.
3. Visit `https://<your-domain>/adminmama` → sign in with `ADMIN_PASSCODE` (or claim initial password), update one variant price, and confirm the storefront reflects the updated rate.
4. Place a test order and verify it appears in `/adminmama` → Kitchen Orders once payment completes.

---

## 6. Rollback Plan

- **Application Rollback**: In Vercel Dashboard → **Deployments**, click **Promote to Production** on the previous healthy deployment (instant zero-downtime rollback).
- **Database Safety**: All DDL statements in `/db/schema.postgres.sql` are additive (`CREATE TABLE IF NOT EXISTS`, `ON CONFLICT DO NOTHING`) and never drop tables or overwrite admin-edited prices. Always take a database snapshot/branch in Neon/Supabase before running manual SQL changes via Postgres MCP.
