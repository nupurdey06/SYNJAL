# Deploying SYNJAL (web on Vercel, API on Render)

Why: Vercel is built for Next.js. The API is a long-running Express process with an in-process escalation worker, so it needs an always-on service (Render "Starter" or similar), not serverless. No domain is required: both hosts give you HTTPS URLs; add a custom domain later.

## 0. Prerequisites
- Put the project in a Git repository (GitHub) and push. `.env` is gitignored; never commit it.
- Database: migrations `0001`, `0004`, `0005` are applied (they are, on the live project). Optional `0002_OPTIONAL_remove_client_role_policies.sql`.
- Rotate any key that was ever pasted into chat or a ticket before going live (Supabase service-role key, Brevo key).

## 1. API on Render
1. Render → New → Blueprint → select the repo (it reads `render.yaml`).
2. Fill the variables marked `sync: false`:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (from Supabase → Project Settings → API).
   - `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (a sender verified in Brevo).
   - `WEB_BASE_URL` and `CORS_ORIGINS`: the Vercel URL from step 2 (e.g. `https://synjal.vercel.app`, no trailing slash). Deploy once, create the Vercel project, then update these two and redeploy.
3. In production the API refuses to start if `WEB_BASE_URL`/`CORS_ORIGINS` point to localhost or `*`, or if Brevo is not configured. `ENABLE_DEV_AUTH_BYPASS` must stay unset.
4. Check `https://<api>.onrender.com/api/v1/health/ready` returns `ok` (Supabase reachable).

## 2. Web on Vercel
1. Vercel → Add New Project → same repo. **Root Directory: `apps/web`**. Framework: Next.js (auto).
2. Environment variables (Production):
   - `NEXT_PUBLIC_API_BASE_URL` = `https://<api>.onrender.com/api/v1` (the build fails if it is missing or local)
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` = the Vercel URL
   - Do NOT set `SUPABASE_SERVICE_ROLE_KEY`, Brevo keys, or `NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS`.
3. Deploy, then put the final Vercel URL into Render's `WEB_BASE_URL` and `CORS_ORIGINS`.

## 3. Supabase Auth settings (required for invitation links)
Authentication → URL Configuration: set **Site URL** to the Vercel URL and add `https://<vercel-url>/reset-password` (and `/**`) to **Redirect URLs**. Without this, invitation/reset links are rejected.

## 4. Escalation worker
It runs inside the API process (`ESCALATION_WORKER_ENABLED=true`). Run exactly one API instance (do not scale to 2+), and keep the plan always-on. SLA: L1 = 300 min, L2 = 2880 min.

## 5. Post-deploy smoke test
1. `/api/v1/health/ready` is `ok`; the Vercel site loads over HTTPS.
2. Sign in as Super Admin. (If the password is unknown, use "Forgot password"; the email link must land on `/reset-password`.)
3. Assign a District Magistrate to a ticket; confirm the invitation email arrives and the link works.
4. Confirm the API rejects an unauthenticated call: `GET /api/v1/irrigation-requests` → 401.

## What is hardened in code
Helmet, strict CORS, request body limit, per-IP rate limit (300/min, production only), trusted-proxy IPs for audit logs, graceful SIGTERM shutdown, production config validation, web security headers (HSTS, frame deny, nosniff), build guard against the dev auth bypass and local API URLs.

## Known limits (be honest before launch)
- The shipped farmer APK still needs the open `mobile_*_all` policies and anon grants; this remains the deferred database security issue until mobile v1.1.0.
- Brevo "sent" means accepted by Brevo, not delivered. Verify the sender domain (SPF/DKIM) in Brevo for reliable inbox delivery.
- Single API instance only (worker). Moving the worker to a scheduled job is the path to scaling out.
