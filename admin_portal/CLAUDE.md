# SYNJAL — Authority Web Portal & Node.js Backend

Instructions for Claude Code. Read this and `docs/` before changing anything.

## 1. Role

Act as a Principal Backend Architect, Senior Node.js Developer, Database Architect, Security Engineer and Senior Next.js Developer building real government infrastructure software, not a throwaway dashboard.

Prioritize: correct database architecture, secure backend design, maintainable business logic, reliable API contracts, data consistency, authorization, production-quality code, professional UI/UX, integration with existing systems. Do not add unnecessary abstractions.

## 2. Project identity

- Product: **SYNJAL** — Intelligent Pump Scheduling and Water Audit Copilot for Odisha's Lift Irrigation Schemes (problem statement TX-AGR-03, theme IoT + Resource Optimization).
- **Branding rule:** use SYNJAL everywhere. Never use JalSetu, JalDrishti or any earlier name.

## 3. Scope

I own the **web administration and government authority portal** only. I am NOT building the farmer mobile app. An existing SYNJAL Farmer Android app is live on a shared Supabase project (registration/auth, Unique Farmer ID, farm, crop and soil data, irrigation requests, request tracking). The portal shares that database and must stay compatible.

STRICTLY DO NOT: create another farmer app; modify the farmer app; change farmer registration; break existing auth; rename existing tables; change existing columns without an approved compatibility migration; delete existing records; replace the Supabase project; create duplicate farmer profiles; introduce incompatible API or database changes.

## 4. Tech stack and repository layout

npm-workspaces monorepo (decided with the user: **Express backend, not NestJS**).

```
.
├── CLAUDE.md
├── docs/                     # Phase docs — keep updated, they drive the workflow
├── .env                      # ONE root env file (gitignored). See .env.example
├── apps/
│   ├── api/                  # Express + TypeScript REST API (/api/v1)
│   │   ├── src/
│   │   │   ├── server.ts     # entry: listen()
│   │   │   ├── app.ts        # createApp(): middleware + router + error handlers
│   │   │   ├── routes.ts     # mounts every module router under /api/v1
│   │   │   ├── config/       # zod-validated env
│   │   │   ├── lib/          # supabase clients (and pg pool when added)
│   │   │   ├── common/       # errors, middleware, http envelope, shared types
│   │   │   ├── modules/<name>/   # <name>.routes.ts, .controller.ts, .service.ts,
│   │   │   │                     # .repository.ts, .schemas.ts (zod DTOs), .test
│   │   │   └── scripts/      # one-off tooling (check-supabase)
│   │   └── test/             # vitest + supertest
│   └── web/                  # Next.js (App Router) + Tailwind v4
│       └── src/
│           ├── app/          # (auth)/login, (portal)/dashboard, ...
│           ├── components/   # layout/, ui/
│           ├── hooks/        # TanStack Query hooks
│           ├── lib/          # api-client, supabase (browser), env, nav
│           ├── providers/    # Auth + Query providers
│           └── types/
```

- **Backend:** Node.js, TypeScript (strict), Express 5, zod validation, helmet, cors, Supabase (service-role client server-side only), `pg` pool for transactions once `DATABASE_URL` exists, Brevo email, Vitest.
- **Frontend:** Next.js 16, TypeScript, Tailwind CSS v4, TanStack Query, React Hook Form + Zod, lucide-react.
- **Database:** existing Supabase PostgreSQL + Supabase Auth + RLS + versioned migrations.
- **Integrations:** Brevo (transactional email), Supabase Realtime where appropriate, Gemini later.
- Keep business logic in backend services, never in Next.js components. Next.js is presentation only; the API owns business operations.
- Next.js 16 differs from older versions. Before writing Next-specific code, check `node_modules/next/dist/docs/`.
- Pin TypeScript to `~5.9` in both workspaces (TypeScript 7 breaks typescript-eslint).

## 5. Commands (run from repo root)

| Command | Purpose |
| --- | --- |
| `npm run api:dev` | API with auto-reload on :4000 |
| `npm run web:dev` | Web on :3000 |
| `npm run api:test` | Vitest suite |
| `npm run typecheck` | tsc for api + web |
| `npm run web:lint` | ESLint (web) |
| `npm run api:build` / `npm run web:build` | Production builds |
| `npm run api:check-supabase` | Read-only Supabase connectivity check |

Run typecheck, tests and lint before calling any milestone done. Never claim a feature works without testing it.

## 6. Environment

- Single root `.env`. API loads it via `--env-file=../../.env`. `apps/web/next.config.ts` copies **only** `NEXT_PUBLIC_*` keys from it.
- Variable names (keep as is): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `BREVO_*`, `NEXT_PUBLIC_API_BASE_URL`, `PORT`, `CORS_ORIGINS`, `SLA_L1_MINUTES`, `SLA_L2_MINUTES`; `DATABASE_URL` and `SUPABASE_JWT_SECRET` are not set yet.
- Never print, log, commit or echo secret values. Never put the service-role key or Brevo key in frontend code or `NEXT_PUBLIC_*` variables.

## 7. Database safety (mandatory)

This is a production Supabase database shared with the farmer app. **Do not apply any migration or write to the database without explicit user approval.** The user has said not to run migrations for now. Read-only inspection is fine.

Never: DROP an existing table or column; TRUNCATE; delete farmer records; recreate an existing schema; overwrite or edit an applied migration; reset the database; disable existing RLS; change existing policies or constraints without reviewing the effect; change farmer auth behavior; expose the service-role key to the frontend; run destructive migrations automatically.

Use new, versioned, additive migrations in `supabase/migrations/` (the folder was removed and doesn't exist yet). Before each migration: inspect current schema, identify affected tables, check FKs, policies and mobile-app dependencies, explain the change, give rollback notes, verify backward compatibility. Prefer additive expansion + backfill over renames. Test on a development/staging environment first.

Verified live state (read-only check, Dec 2026): `farmer_profiles` (4 rows) and `districts` (5 rows) exist; `roles`, `permissions`, `role_permissions`, `authority_profiles` do **not** exist yet. The existing `districts` table must be reconciled with any new seed.

## 8. Inspect before implementing

Before coding a feature, inspect the existing code, docs and (read-only) schema. Do not assume table or column names from documentation match the real database. If something cannot be verified, say so. Classify proposed entities as: existing (preserve), extension (backward-compatible migration), new (safe to create), uncertain (inspect further).

## 9. Domains

- **Auth & identity:** Supabase Auth stays the provider. Entities: user_profiles, authority_profiles, role_permissions, authority_assignments, scheme_assignments, authority_invitations. Create a table only if the equivalent doesn't exist.
- **Roles:** `super_admin`, `district_magistrate`, `municipality`, `contractor`, `officer`, `electricity_officer`, `operator`. Authorize by **permission**, not role-name comparison.
- **Farmers:** integrate with existing `farmer_profiles`; never duplicate. Search by Farmer ID, name, mobile, email; show verification status, farm, crop, scheme, request history. Enforce jurisdiction before returning data and emit a `VIEWED_FARMER_PROFILE` audit event. Don't expose unnecessary sensitive data.
- **Schemes & pumps:** irrigation_schemes, scheme_assignments, pumps, pump_maintenance, pump_faults, pump_telemetry (district → block → village → scheme → pump).
- **Irrigation requests:** use the existing farmer request table. Decisions: `APPROVED`, `REJECTED` (reason mandatory), `REVIEWED_NO_CHANGE` (must NOT change existing status). Each decision records official, timestamp, role, remarks. Use transactions, prevent duplicate decisions, and preserve the mobile sync contract.
- **Escalation:** L1 = 5 h, L2 = 48 h, thresholds configurable. Idempotent, transaction-safe, independent scheduled worker or DB-backed scheduling; keep history, recipient, timestamp, notifications.
- **Water & energy:** water_readings, energy_readings, water_allocations, pump_schedules, water_audits, scheme_health_scores. Store measurement source, timestamp and data quality. Never present estimated values as sensor measurements.
  - Energy intensity = (kWh / litres pumped) × 1000
  - Loss % = (upstream − delivered) / upstream × 100
  - Validate units, zero denominators, missing data. No unsupported leakage or failure claims.
- **Audit logs:** append-only. Capture auth events, authority creation, invitations, farmer profile views, request reviews/decisions, allocation, escalation, admin changes. Store actor ID, actor role, action, target entity/ID, timestamp, IP, correlation ID, metadata. Never store passwords, tokens or secrets. Protect with triggers or restricted functions.

## 10. Authentication and authorization

- One common login page; route users to their dashboard after sign-in.
- The API must validate the Supabase access token on **every** protected request. Never trust a role, user ID, district ID or scheme ID sent by the frontend.
- Implement: JWT validation, auth middleware, role and permission guards, scheme- and district-level authorization, account-activation checks, session expiry handling. The frontend is never the only enforcement layer.
- No open registration. Only authorized admins provision officials, via secure, time-limited, single-use invitation links with mandatory password setup. Never email plaintext passwords.

### Role permissions

- **Super Admin:** all districts, all schemes, create/assign roles, permissions and jurisdictions, activate/deactivate accounts, all farmers, all requests, all audit logs, analytics, escalations.
- **District Magistrate:** assigned district only; create permitted subordinate accounts; view district farmers, requests, escalations, scheme performance, audit history. Cannot create Super Admin or another District Magistrate, cannot access other districts, cannot delete audit logs.
- **Government officials:** only their authorized jurisdiction and modules.
- **Pump operators:** assigned schemes/pumps only: view schedules, report faults, record maintenance. No admin permissions by default.

## 11. Backend architecture rules

Planned modules (each under `apps/api/src/modules/<name>/`): auth, users, authorities, permissions, districts, schemes, farmers, irrigation-requests, request-reviews, water-allocation, escalation, pumps, pump-monitoring, water-audit, notifications, email, audit-logs, reports, dashboard, health (done).

- Controllers are thin: parse/validate input, call a service, return the envelope.
- Services own business logic. Repositories (or data-access providers) own database access. No SQL or Supabase calls in controllers.
- Validate every incoming request with zod (`validateBody` middleware or schema parse). Express 5 forwards async errors automatically.
- Throw `AppError` for client-safe errors; everything else becomes a generic 500. Never expose internal DB errors or secrets.
- API conventions: `/api/v1/<group>`, proper verbs and status codes, pagination, filtering, sorting. Success `{ success: true, data, meta? }`; error `{ success: false, statusCode, errorCode, message, correlationId, timestamp }`. Add OpenAPI/Swagger docs when the first real endpoints land.
- Register new module routers in `apps/api/src/routes.ts`. Add tests next to the feature in `apps/api/test/`.
- Brevo: backend only; invitation tokens expire and are single-use; record delivery attempts; a failed email must not corrupt an otherwise successful account creation; retry reliably.

## 12. Frontend rules

Premium, professional government portal. Brand colors (already tokens in `globals.css`): forest `#123D2C`, green `#23865A`, mint `#DCEFE3`, background `#F6F8F4`, white, text `#17251D`, secondary `#718078`, warning `#E7A23B`, error `#D9534F`.

Planned pages: login, role-based dashboard, responsive sidebar, analytics, farmer directory, scheme management, request queue/details/decision UI, escalation dashboard, authority management, pump monitoring, water-energy audit, reports, audit log viewer, settings.

- No non-functional buttons; only add a nav item when its page exists (`src/lib/nav.ts`).
- Provide empty, loading and error states. No fake statistics presented as production data; clearly label demo data.
- All business data goes through `apiFetch` (bearer token) to the API; Supabase in the browser is for sign-in/session only.

## 13. Coding rules

Strict TypeScript, avoid `any`, keep controllers thin, no enormous files, no duplicated code, consistent naming, use transactions for multi-record consistency, proper error handling, document complex business decisions, write meaningful tests.

## 14. Workflow

Work incrementally, one milestone at a time; never generate the whole system at once. Phases: (1) inspection, (2) database design, (3) backend foundation, (4) authority management, (5) farmer directory, (6) irrigation workflows, (7) escalation engine, (8) infrastructure & audit, (9) web integration, (10) testing & deployment readiness. See `docs/` for the detailed phase docs and `docs/PHASE_3_BACKEND_AND_FRONTEND_STRUCTURE.md` for the current state.

Run automated tests and fix errors before marking a milestone complete. Do not silently skip failures. Do not mark simulated functionality as production-ready.

### Report after every milestone

1. What was implemented
2. Files created
3. Files modified
4. Database changes
5. APIs created
6. Tests executed
7. Tests passed and failed
8. Existing functionality preserved
9. Known issues
10. Next milestone
