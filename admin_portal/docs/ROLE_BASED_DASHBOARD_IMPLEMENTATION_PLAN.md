# SYNJAL — Role-based dashboards: Phase 1 inspection and plan

> Status: inspection only. No code, migration, policy, grant or data was changed for this document.
> It is based on the repository as of 3 Dec 2026 and on read-only checks of the live Supabase project.

## 0. The brief is partly out of date: please read first

The brief says migrations are unapproved, no Super Admin may be created, and policies must not be touched. That no longer matches the project:

| Brief says | Actual state |
| --- | --- |
| "Do not execute migrations / bootstrap a real Super Admin" | `0001_authority_portal.sql` **was applied** (verified: 6 tables, 2 functions, new `irrigation_requests` columns). A Super Admin profile (`rashmianand777@gmail.com`) **exists** in `authority_profiles`. |
| "`0002_authority_roles_person_codes_permission_toggles.sql` pending" | That file **no longer exists** (it altered `user_profiles`, so it was deleted). The portal never writes `user_profiles`. |
| Role lives in a profile table the portal trusts | Portal role/district/active come **only** from `authority_profiles` (service-role writes). `user_profiles.role` is client-writable and is ignored. |
| `mobile_user_profiles_all` open to anon | Still true and **deliberately untouched** (shipped APK depends on it). Deferred to mobile v1.1.0. |
| `0002_OPTIONAL_remove_client_role_policies.sql` | Drops only `audit_logs.admin_audit_logs`. Status of whether it was run: **unconfirmed**. |

Consequence: phases 2–5 can be built against the real API. Only "mock data" is not needed. I will keep respecting the freeze on farmer tables, RLS and grants.

## 1. What is already implemented

### Authentication and identity (done, tested with fakes)
- One `/login` page (Supabase email + password), plus forgot/reset password and `/access-denied`.
- `authenticate` middleware verifies the Supabase token on every protected request, loads `authority_profiles`, rejects: no profile (farmer) → 403 `ACCOUNT_NOT_AUTHORISED`, inactive → 403 `ACCOUNT_DEACTIVATED`, non-super-admin without district → 403 `NO_JURISDICTION`, unknown role → 403.
- `GET /auth/me` returns `{ id, email, fullName, role, permissions[], districtId }`.
- Authorization is by **permission** (`requirePermission`) plus **district scoping** (`canAccessDistrict`, `idsInDistrict`); out-of-district records return 404.
- Role → permission matrix in `apps/api/src/modules/auth/permissions.ts` (16 permissions).
- Dev-only mock Super Admin bypass (currently disabled in `.env`).

### Account workflow (done in code)
- `POST /authorities` (Supabase `generateLink` invitation → `authority_profiles` row → Brevo email → audit), `POST /authorities/:id/invite`, `PATCH /authorities/:id/active`, `GET /authorities`. DM limited to own district and subordinate roles. **No emailed passwords.**
- This matches the flow diagram in the brief (Super Admin → Express validates → Supabase invitation → profile → Brevo → DM sets password → common login → role + district loaded → dashboard).

### Web shell (done)
- `AppShell` (resizable/collapsible `Sidebar`, `Topbar`, `UserMenu`, `MobileNav`, `Breadcrumbs`), `NavList` filtered by `can(profile, permission)`, `AuthProvider` (session + `/auth/me`), `apiFetch` (bearer token, 401 refresh, 403 passthrough), TanStack Query hooks.
- UI kit: `StatCard`, `DataTable`, `Pagination`, `Badge`, `Dialog`, `Field`, `Select`, `SearchInput`, `Skeleton`, `EmptyState/ErrorState/IntegrationPending`. Recharts is installed and used once (`TelemetryChart`).
- Pages: dashboard, requests & tickets (tabs, detail, decisions), farmers, schemes, pumps (+telemetry), water-energy audits, escalations, reports, scheduler, audit logs, user management, profile.

### Dashboard API (minimal)
- `GET /dashboard/summary`: only 5 counts (farmers, schemes, pumps, requests, awaiting review), scoped by district.
- Equivalent data endpoints already exist and are scoped: `/schemes`, `/pumps`, `/pumps/:id/telemetry`, `/irrigation-requests` (category/escalated filters), `/escalations`, `/water-audits`, `/water-allocation/schemes/:id`, `/reports/summary`, `/audit-logs`, `/authorities`.

## 2. Gap analysis against the brief

### Roles and dashboards
The current `/dashboard` is **one generic page for every role** (five stat cards and a system-status box). The brief wants a role-specific dashboard under one route. Nothing role-specific exists yet.

| Role | Intended dashboard | Data that exists today | Missing |
| --- | --- | --- | --- |
| super_admin | state-wide KPIs, district performance, escalations, audit, accounts | counts, `/escalations`, `/audit-logs`, `/authorities`, `/reports/summary`, `/districts` | per-district breakdown endpoint, "system health" beyond `/health/ready`, permission management UI |
| district_magistrate | district summary, schemes, farmers, pending, L1/L2, officer activity, reports | summary, schemes, requests, escalations, reports, `/authorities`, audit (district scoped) | officer-activity aggregate (derivable from `audit_logs` by actor), L1 vs L2 counts split |
| municipality | assigned schemes, local requests, issues, water/energy, maintenance, reports | schemes, requests (read), reports | **no municipality concept in the data** (see §4), maintenance tracking has no table |
| officer | assigned requests, inspections, pending, escalations, history | requests + decisions, escalations, own audit events | **no assignment of requests to an officer** (only `authority_officer_id` set on decision); no inspection/task model |
| contractor | work orders, assigned pump faults, repair progress | nothing | **no work-order, fault or maintenance tables** |
| electricity_officer | consumption, pump-wise energy, efficiency, anomalies, audits | `/pumps/:id/telemetry` (cumulative kWh, power_kw), `/water-audits` | per-pump/period energy aggregate; "abnormal consumption" needs an agreed, non-invented rule |
| operator | pump status, telemetry, running hours, faults, maintenance requests, schedule | pumps, telemetry, `scheduled_pump_slots` | **no scheme assignment data** (operators/contractors currently have *no* permissions), fault + maintenance tables, running-hours definition |

### Contract differences with the brief's sample `/auth/me`
- Brief: `isActive`, `jurisdiction: { districtId, municipalityId, schemeIds }`, dotted permissions (`dashboard.view`).
- Actual: flat `districtId`, colon permissions (`dashboard:read`). Inactive accounts never reach `/me` (403), so `isActive` is redundant. `municipalityId` and `schemeIds` have no backing data.
- **Recommendation:** keep the existing colon permission names (changing them would touch every route, the OpenAPI list, nav and tests for no benefit). Add a `jurisdiction` object as an *additive* field when scheme assignments exist, and keep `districtId` for compatibility.

### Other findings
- Dashboard summary counts "awaiting review" as `reviewed_at IS NULL`; the live status vocabulary is now verified (`submitted`/`under_review`/...), so pending/resolved can be reported by status.
- No dashboard aggregation for energy/water beyond stored audits; no trend/time-series endpoint (needed for charts).
- Notification centre: the web has no bell; the API has farmer notifications only (writes), no portal inbox.
- The sidebar is a flat permission filter; there is no per-role label/identity (title, jurisdiction chip).
- No web tests exist (unit or e2e).

## 3. What can be reused (almost everything)
`AppShell`, `NavList`, `AuthProvider`, `apiFetch`, UI kit, all list/detail pages, the permission matrix and guards, `/dashboard/summary`, reports and escalation endpoints, `TelemetryChart`.

## 4. What is blocked or needs a product decision

**Blocked by missing data model (needs new, additive migrations and your approval; none drafted yet):**
1. **Municipality jurisdiction.** `schemes` has `district_id` and `block_id`; there is no municipality table or column. Options: treat municipality as a district-scoped role (today's behaviour), or add `authority_profiles.block_id`/a `municipalities` table. Needs a decision.
2. **Scheme assignments** (`authority_assignments` exists, unused). Required before operator, contractor and an "assigned" officer view can see anything. Needs the API to load assigned scheme ids into the auth context and scope every scheme-linked query by them.
3. **Work orders / pump faults / maintenance** (contractor and operator dashboards). Tables do not exist. `pump_schedules` exists but is unrelated.
4. **Officer task assignment / inspections.** No model.

**Not blocked by the database security review:** the `mobile_*_all` policies and the anon grants stay as they are. None of the dashboard work needs them changed.

**Product decisions needed before building:** definition of "abnormal consumption", "energy efficiency" and "running hours"; what "resolved" means (approved + rejected + fulfilled?); whether officers see all district requests or only ones assigned to them; whether municipality stays district-wide.

## 5. Proposed architecture (no duplication)

### Frontend
- Keep the single `/dashboard` route. Replace the page body with a **registry**: `role → component` (`SuperAdminDashboard`, `DistrictDashboard`, `MunicipalityDashboard`, `OfficerDashboard`, `ContractorDashboard`, `ElectricityDashboard`, `OperatorDashboard`). Unknown role renders the access-denied state (the API already refuses it).
- Shared dashboard kit under `components/dashboards/`: `DashboardHeader` (title + jurisdiction chip), `KpiGrid`, `ChartCard` (Recharts wrapper with empty/error states), `RecentTable`, `NotAvailableCard` (for widgets whose data model is blocked; no fake numbers).
- Keep `nav.ts` as the single navigation source filtered by permission; add an optional per-role ordering/label override rather than seven nav files.
- Do not move existing routes (`/irrigation-requests`, `/farmers`, …). The brief's suggested folder names are optional; renaming would churn working pages for no gain.

### Backend
- Keep `/dashboard/summary` as is (compatible). Add scoped, permission-guarded aggregate endpoints only where a widget needs them, each computed in SQL/PostgREST counts, never by shipping tables to the browser:
  - `GET /dashboard/districts` (super admin: per-district counts and pending/escalated)
  - `GET /dashboard/requests` (counts by status/category/escalation level, last N days series)
  - `GET /dashboard/energy` (stored audit aggregates using the specified formulas; `null` on bad denominators)
  - `GET /dashboard/activity` (officer activity from `audit_logs`, district scoped)
- Permission names: reuse existing ones (`dashboard:read`, `reports:read`, `escalations:read`, `monitoring:read`). Add new ones only with the blocked tables.
- Add a small `jurisdiction` field to `/auth/me` additively when scheme assignments land.

## 6. Phased implementation (after approval)

| Phase | Work | DB change |
| --- | --- | --- |
| 2 | Common login/context polish: surface role + jurisdiction in `Topbar`/`UserMenu`, role-aware `/dashboard` registry skeleton, unknown-role/inactive/missing-profile states, session-expiry UX | none |
| 3 | Shared dashboard kit + **Super Admin dashboard** (summary, district performance, escalations, audit overview, accounts); new `/dashboard/districts` and `/dashboard/requests` | none |
| 4a | **District Magistrate** and **Officer** dashboards (data already exists) | none |
| 4b | **Electricity Officer** dashboard (energy aggregates from stored audits/telemetry; no invented anomaly rule) | none |
| 4c | **Municipality** dashboard (district-scoped version using existing data; widgets for maintenance marked unavailable) | none, pending your decision on municipality |
| 4d | **Operator** and **Contractor** dashboards | **needs approval**: scheme assignments in the auth context; fault/maintenance/work-order tables |
| 5 | Backend authorization tests per role × endpoint × district/scheme (extends `role-matrix.test.ts`) | none |
| 6 | Account workflow | **already built**; remaining: notification centre + invitation delivery tracking/retry table |
| 7 | Tests: API (Vitest) plus Playwright for login, role dashboards, inactive/unknown/missing profile, expired session, direct URL/API access, cross-district; responsive checks | none |

## 7. Risks
- Sign-in is not yet verified against the live project from this machine (the Super Admin login's password differs from `.env`; resetting it was not permitted). Role dashboards cannot be browser-tested until a real session exists.
- Seven dashboards from the *current* data would mostly be empty for municipality/contractor/operator. Shipping widgets with fabricated numbers is not acceptable; blocked widgets must show an explicit "not available yet" state.
- Changing permission naming or the `/auth/me` shape would break the current web and tests; additive changes only.

## 8. Recommended first task
**Phase 2 + the Super Admin dashboard skeleton, without any database change:** (1) introduce the role→dashboard registry on `/dashboard` with the shared `DashboardHeader`/`KpiGrid`/`NotAvailableCard` components, (2) show role and jurisdiction in the shell, (3) cover unknown/inactive/missing-profile states, then (4) build `GET /dashboard/districts` and the Super Admin dashboard on top of it. This reuses all existing data and unblocks every later role.

Before that, I need two answers: (a) is municipality district-scoped for now, and (b) may officers see all requests in their district (today's behaviour) or only assigned ones?
