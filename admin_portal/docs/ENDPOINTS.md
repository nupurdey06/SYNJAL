# SYNJAL Authority Portal — API reference

Base path: `/api/v1` (local: `http://localhost:4000/api/v1`). Machine-readable spec: `GET /api/v1/openapi.json` (not served in production).
This file is checked by `apps/api/test/endpoints-doc.test.ts`: the test fails if a documented route is missing here.

## Conventions

- **Auth:** `Authorization: Bearer <Supabase access token>` on every endpoint except Health. The server verifies the token, then loads the caller's role, permissions and district **from `authority_profiles`** (never from the request, never from `user_profiles.role`).
- **Success:** `{ "success": true, "data": …, "meta"?: { "page", "limit", "total" } }`
- **Error:** `{ "success": false, "statusCode", "errorCode", "message", "correlationId", "timestamp" }`
- **Common statuses:** 400 validation · 401 missing/invalid token · 403 no permission or account not authorised (farmer, deactivated, no district) · 404 not found *or outside your district* · 409 conflict · 500 generic (no internals leaked).
- **Pagination:** `?page=1&limit=20` (limit max 100) on list endpoints.
- **Jurisdiction:** Super Admin sees all districts; every other role only its own district. Out-of-district records return 404, not 403.
- **Correlation ID:** every response carries one; it is also written to audit rows.

## Permissions by role

| Permission | super_admin | district_magistrate | officer | municipality | electricity_officer | contractor / operator |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| dashboard:read, districts:read, schemes:read | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| farmers:read | ✓ | ✓ | ✓ | ✓ | – | – |
| requests:read (rows scoped by role, see below) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| requests:review (decide, assign sector, verify) | ✓ | ✓ | – | – | – | – |
| requests:assign (assign a District Magistrate) | ✓ | – | – | – | – | – |
| requests:execute (complete assigned work) | ✓ | – | ✓ | ✓ | ✓ | ✓ |
| escalations:read | ✓ | ✓ | ✓ | – | – | – |
| pumps:read, monitoring:read, water_audits:read | ✓ | ✓ | ✓ | – | ✓ | – |
| reports:read | ✓ | ✓ | – | ✓ | ✓ | – |
| schedules:read | ✓ | ✓ | ✓ | – | ✓ | – |
| schedules:write | ✓ | ✓ | ✓ | – | – | – |
| audit_logs:read (scoped, see below) | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| authorities:read, authorities:create | ✓ | ✓ | – | – | – | – |
| dashboard:system (all-district rollups) | ✓ | – | – | – | – | – |

Contractor and operator have no scheme-level data access; they reach only requests handed to their sector. The matrix lives in `apps/api/src/modules/auth/permissions.ts`.

## Endpoint index

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | public | Liveness |
| GET | `/health/live` | public | Liveness (alias) |
| GET | `/health/ready` | public | Readiness (Supabase Auth reachable) |
| GET | `/auth/me` | any portal user | Caller identity, role, permissions, district |
| GET | `/dashboard/summary` | dashboard:read | KPI summary |
| GET | `/dashboard/districts` | dashboard:system | Per-district rollup (Super Admin only) |
| GET | `/districts` | districts:read | Districts |
| GET | `/schemes` | schemes:read | Schemes list |
| GET | `/schemes/{id}` | schemes:read | Scheme detail with pumps |
| GET | `/farmers` | farmers:read | Search farmers |
| GET | `/farmers/{id}` | farmers:read | Farmer detail (audited) |
| GET | `/irrigation-requests` | requests:read | Requests and tickets list |
| GET | `/irrigation-requests/{id}` | requests:read | Request / ticket detail |
| POST | `/irrigation-requests/{id}/decision` | requests:review | Approve / reject / no change |
| POST | `/irrigation-requests/{id}/workflow` | requests:read + per-action | Assign DM, assign sector, complete work, verify, send back |
| GET | `/irrigation-requests/{id}/assignable-dms` | requests:assign | District Magistrates the request can be assigned to |
| GET | `/irrigation-requests/{id}/assignable-officers` | requests:review | Sector officials the assigned DM can hand it to |
| GET | `/escalations` | escalations:read | Escalated requests |
| GET | `/pumps` | pumps:read | Pumps list |
| GET | `/pumps/{id}` | pumps:read | Pump detail |
| GET | `/pumps/{id}/telemetry` | monitoring:read | Recent telemetry |
| GET | `/water-audits` | water_audits:read | Stored water-energy audits |
| GET | `/water-allocation/schemes/{id}` | reports:read | Allocation vs rated capacity |
| GET | `/scheduler/schemes/{id}/proposal` | schedules:read | Proposed pump schedule |
| GET | `/scheduler/schemes/{id}/schedule` | schedules:read | Saved schedule |
| POST | `/scheduler/schemes/{id}/schedule` | schedules:write | Compute and save schedule |
| GET | `/reports/summary` | reports:read | Summary report |
| GET | `/reports/requests.csv` | reports:read | CSV export (audited) |
| GET | `/audit-logs` | audit_logs:read | Audit log (scoped) |
| GET | `/authorities` | authorities:read | Officials in your jurisdiction |
| POST | `/authorities` | authorities:create | Provision an official |
| POST | `/authorities/{id}/invite` | authorities:create | Resend set-password link |
| PATCH | `/authorities/{id}/active` | authorities:create | Activate / deactivate |

---

## Health

### GET /health, GET /health/live
No auth. `200 { status: "ok", service, uptimeSeconds, timestamp }`.

### GET /health/ready
No auth. `200` when Supabase Auth answers within 10 s, otherwise `503`. Body adds `checks: { supabaseAuth: "up" | "down" }`.

## Auth

### GET /auth/me
Returns `{ id, email, fullName, role, permissions: string[], districtId | null }`. The web app uses it for menu gating only. Errors: `403 ACCOUNT_NOT_AUTHORISED` (no active `authority_profiles` row, e.g. a farmer), `403 ACCOUNT_DEACTIVATED`, `403 NO_JURISDICTION` (non-super-admin without a district).

## Dashboard, districts, schemes

### GET /dashboard/summary
KPI counts scoped to the caller's district. "Awaiting review" means `reviewed_at IS NULL`.

### GET /dashboard/districts
Super Admin only (`dashboard:system`; every other role gets 403). Counts from stored records, computed by the database:
`{ basis, totals: { districts, schemes, pumps, farmers, requests, openRequests, escalatedL1, escalatedL2 }, districts: [{ districtId, name, schemes, pumps, farmers, requests, openRequests, escalatedL1, escalatedL2 }] }`, ordered by most open requests. "Open" = status `submitted` or `under_review`; L1 and L2 are the request's current escalation level.

### GET /districts
`[{ id, name, odia_name }]`, scoped to the caller's district (all for Super Admin).

### GET /schemes — query: `page`, `limit`
Paginated schemes.

### GET /schemes/{id}
Scheme with its pumps. 404 if outside the district.

## Farmers

### GET /farmers — query: `page`, `limit`, `q` (name, Farmer ID, mobile or email; max 100 chars), `status` (verification status)
List in the caller's district. Mobile numbers are masked in the list.

### GET /farmers/{id}
`{id}` is the Unique Farmer ID (e.g. `JAL-OD-XXXXXX`). Returns `{ farmer, farms, crops, requests }`. Jurisdiction is checked first, then a `VIEWED_FARMER_PROFILE` audit event is written; **if the audit write fails no data is returned**.

## Requests and tickets

`irrigation_requests` holds two kinds of rows, told apart by `request_category`:
- `water` (or NULL): `requested_hours`, `estimated_volume_litres`, crop fields.
- `electricity` (ticket, id `tkt_*`): `crop_name` = subject, `crop_stage` = issue type, `appeal_details` = description. `requested_hours = 1` and `estimated_volume_litres = 0` are placeholders and must not be read as water.

### GET /irrigation-requests — query: `page`, `limit`, `status`, `schemeId`, `category` (`water` | `electricity`), `stage` (a `workflow_stage`, or `new`), `escalated` (`true`), `from`, `to` (ISO datetime with offset)
Scoped through each request's scheme. Rows include `request_category`, `appeal_details`, `review_note`, `escalation_level`.

### GET /irrigation-requests/{id}
Detail plus `scheme: { id, name, code }`.

### Request lifecycle (applies to water requests and tickets)

```
Farmer submits → [Super Admin] ASSIGN_DM → [DM] decision (approve/reject) → [DM] ASSIGN_SECTOR
   → [sector officer] COMPLETE_WORK → [DM] VERIFY → resolved        ([DM] SEND_BACK returns it to the sector)
```
| `workflow_stage` | Meaning | Farmer-visible `status` |
| --- | --- | --- |
| NULL (`new`) | Submitted, not yet assigned | `submitted` |
| `assigned_to_dm` | With a District Magistrate for review | `under_review` |
| `dm_approved` | Approved, waiting for the DM to pick a sector | `approved` |
| `rejected` | Rejected (terminal) | `rejected` |
| `sector_assigned` | Handed to a sector (a role) | `approved` |
| `work_done` | Sector reports completion, waiting for DM verification | `approved` |
| `resolved` | Verified (terminal) | `fulfilled` |

A sector is the role of the named official the DM assigns: `municipality`, `contractor`, `officer`, `electricity_officer` or `operator`. The role is read from that official's own profile in the database, never from the request.
**Who sees which requests** (district limits always apply too): Super Admin all · District Magistrate those assigned to them, plus escalated ones in their district · every other role only requests assigned to them by name (or, for older rows with no named officer, to their role) at stage `sector_assigned`, `work_done` or `resolved`. Anything else returns 404. The detail response includes `events` (the step history).
Decisions require the request to be `assigned_to_dm` and made by its assigned DM (or a Super Admin): `409 NOT_ASSIGNED` otherwise, `403 NOT_ASSIGNED_TO_YOU` for another DM's request.

### POST /irrigation-requests/{id}/workflow
Body (one shape):
```json
{ "action": "ASSIGN_DM", "fullName": "Name", "email": "dm@example.org", "subject": "optional, max 150" }
{ "action": "ASSIGN_SECTOR", "fullName": "Name", "email": "off@example.org", "role": "electricity_officer|officer|municipality|contractor|operator", "subject": "optional, max 150" }
// Alternative for an existing account: "districtMagistrateId" / "officerId" (uuid) instead of fullName + email.
{ "action": "COMPLETE_WORK", "note": "what was done (min 3 chars)" }
{ "action": "VERIFY", "note": "optional" }
{ "action": "SEND_BACK", "note": "what must be redone (min 3 chars)" }
```
Permissions: `ASSIGN_DM` needs `requests:assign`; `ASSIGN_SECTOR`, `VERIFY`, `SEND_BACK` need `requests:review` and the caller must be the assigned DM; `COMPLETE_WORK` needs `requests:execute` and the caller must be the named officer. Each step is one database transaction (`portal_workflow_step`) that writes the stage, a timeline event, an audit row (`REQUEST_<ACTION>`) and, for ASSIGN_DM and VERIFY, a farmer notification. `subject` becomes the email subject and is stored in the request history (control characters are stripped). With a typed name and email, the server reuses the active account with that email if its role and district match the request, otherwise creates it through the normal invitation flow (single-use link emailed, no password; audits `AUTHORITY_CREATED` and `INVITATION_SENT`/`INVITATION_FAILED`) in the request's district. The role for `ASSIGN_DM` is always District Magistrate, and `ASSIGN_SECTOR` accepts sector roles only. An email owned by a farmer, a deactivated account, or an official of another role/district returns `409 EMAIL_IN_USE`; the stage is checked before any account is created. The response then includes `accountCreated` and `invitationSent`. After `ASSIGN_DM` or `ASSIGN_SECTOR` is saved, the assigned official is also emailed through Brevo (best effort; the audit log records `ASSIGNMENT_EMAIL_SENT` or `ASSIGNMENT_EMAIL_FAILED`; "sent" means Brevo accepted it, not that it was delivered). Errors: `409 INVALID_STAGE` · `400 INVALID_TARGET` / `NOTE_REQUIRED` · `403 FORBIDDEN_ACTION` · `404`.

### GET /irrigation-requests/{id}/assignable-dms
Super Admin only. `[{ id, full_name, email, role, districtId, districtName }]`: active District Magistrates of the request's district (the district comes from the request's scheme, i.e. from where the farmer's request was raised). Accounts whose Supabase Auth login no longer exists are left out. An empty list means no eligible DM; the portal shows "No active District Magistrate found for this district." Eligibility is re-checked in the database when the assignment is submitted.

### GET /irrigation-requests/{id}/assignable-officers
Needs `requests:review` and must be the request's assigned DM (404 otherwise). `[{ id, full_name, email, role, districtId, districtName }]`: active municipality, contractor, officer, electricity-officer and operator accounts of the request's district whose Supabase login still exists. Feeds the "Assign sector" form.

### POST /irrigation-requests/{id}/decision
Body (exactly one shape):
```json
{ "decision": "APPROVED", "allocatedHours": 4, "allocatedVolumeLitres": 20000, "remarks": "optional" }
{ "decision": "REJECTED", "reason": "required, min 3 chars" }
{ "decision": "REVIEWED_NO_CHANGE", "note": "optional" }
```
- Approved water request: allocation defaults to the requested hours/volume; must be positive.
- Approved ticket: no allocation (stored as NULL); allocation fields are ignored.
- `REVIEWED_NO_CHANGE` never changes `status`; it stores `review_note`, records a review row and an audit event, and sends no notification.
- Approve/reject sets `status` (`approved`/`rejected`), `decision_reason`, `officer_name`, `reviewed_at`, `authority_officer_id`, writes a farmer notification (`type` `success`/`warning`) and an audit row, all in one database transaction (`portal_decide_request`).
- Responses: `200 { status, decision }` · `404` outside district or unknown · `409 ALREADY_DECIDED` (status is not `submitted`/`under_review`) · `400` invalid body/allocation.

## Escalations

### GET /escalations — query: `page`, `limit`
Requests with `escalation_level > 0` in the caller's district: `id, farmer_id, farmer_name, scheme_id, status, submitted_at, escalation_level, escalated_to_role, escalated_at, sla_l1_due_at, sla_l2_due_at`.
Escalation itself is done by the worker (`ESCALATION_WORKER_ENABLED=true`): Level 1 after `SLA_L1_MINUTES` (default 300 = 5 h) → district magistrate; Level 2 after `SLA_L2_MINUTES` (default 2880 = 48 h) → district magistrate + super admin. Applies to water requests and tickets in `submitted`/`under_review`; idempotent per (request, level); never changes `status`.

## Pumps and monitoring

### GET /pumps — query: `page`, `limit`
### GET /pumps/{id}
### GET /pumps/{id}/telemetry — query: `limit` (1–500, default 100)
Telemetry rows carry `dataOrigin` (`SIMULATED` | `MEASURED` | `UNSPECIFIED`); simulated values are never presented as measurements. Requires `monitoring:read`.

## Water, energy and allocation

### GET /water-audits — query: `page`, `limit`, `schemeId`
Stored audit records only; nothing is recomputed.

### GET /water-allocation/schemes/{id} — query: `from`, `to`
`{ schemeId, approvedRequests, allocatedHours, allocatedVolumeLitres, nameplateCapacityLitres, allocatedShareOfNameplate, basis: "APPROVED_ALLOCATIONS_AND_RATED_DISCHARGE" }`. Capacity is rated discharge × allocated hours (a nameplate figure, not a measurement). Tickets are excluded.

## Scheduler

Deterministic first-fit planner: approved **water** requests, ordered critical → urgent → routine then submission time, placed back-to-back on available pumps (not `fault`/`maintenance`/`offline`) between 06:00 and 22:00. It schedules hours a person already approved; it makes no efficiency or saving claim.

### GET /scheduler/schemes/{id}/proposal — query: `date` (`YYYY-MM-DD`, required)
`{ schemeId, date, basis: "PROPOSED_FROM_APPROVED_REQUESTS", pumps, requests, slots: [{ requestId, pumpId, startMinute, endMinute }], unscheduled: [{ requestId, reason }] }`. Not persisted. `reason`: `NO_PUMP_AVAILABLE`, `EXCEEDS_DAY_WINDOW`, `INVALID_HOURS`.

### GET /scheduler/schemes/{id}/schedule — query: `date`
Saved slots for that date.

### POST /scheduler/schemes/{id}/schedule
Body: `{ "date": "YYYY-MM-DD" }`. The server recomputes the plan (client-supplied slots are ignored) and stores it in `scheduled_pump_slots`. `201 { saved, unscheduled }` · `409 NOTHING_TO_SCHEDULE` · `409 ALREADY_SCHEDULED`. Writes a `SCHEDULE_SAVED` audit event.

## Reports

### GET /reports/summary — query: `from`, `to`, `schemeId`
```json
{ "basis": "STORED_RECORDS", "truncated": false,
  "requests": { "total", "byCategory": { "water", "electricity" }, "byStatus": {}, "decided", "approvalRate", "avgHoursToDecision", "escalated" },
  "allocation": { "approvedRequests", "allocatedHours", "allocatedVolumeLitres" },
  "waterEnergy": { "audits", "waterPumpedLitres", "waterDeliveredLitres", "energyKwh", "energyIntensityKwhPer1000L", "lossPercent", "skippedInvalidAudits" } }
```
Energy intensity = kWh ÷ litres pumped × 1000. Loss % = (pumped − delivered) ÷ pumped × 100. Audits with a zero/missing denominator or delivered > pumped are excluded and counted in `skippedInvalidAudits`; values are `null` rather than invented. Limited to the latest 5,000 requests (`truncated`).

### GET /reports/requests.csv — query: `from`, `to`, `schemeId`
`text/csv` download of requests in scope. Cells starting with `= + - @` are prefixed with `'` (formula-injection guard). Writes a `REPORT_EXPORTED` audit event.

## Audit logs

### GET /audit-logs — query: `page`, `limit`, `action`, `actorUserId`, `from`, `to`
Append-only. Scope comes from the caller: Super Admin sees all, District Magistrate their district, everyone else only their own actions. Rows: `id, timestamp, actor_user_id, actor_role, actor_name, action, target_entity, target_id, details, district_id, ip_address, correlation_id`. Events include `VIEWED_FARMER_PROFILE`, `APPROVED`, `REJECTED`, `REVIEWED_NO_CHANGE`, `REQUEST_ESCALATED`, `ESCALATION_NOTIFIED`, `ESCALATION_NOTIFY_FAILED`, `AUTHORITY_CREATED`, `AUTHORITY_ACTIVATED`, `AUTHORITY_DEACTIVATED`, `INVITATION_SENT`, `INVITATION_FAILED`, `SCHEDULE_SAVED`, `REPORT_EXPORTED`. Never contains passwords, tokens or links.

## Authorities (user management)

No public sign-up: officials exist only if provisioned here.

### GET /authorities — query: `page`, `limit`
`[{ id, auth_user_id, email, full_name, role, district_id, is_active, created_at }]` in the caller's district (all for Super Admin).

### POST /authorities
```json
{ "email": "name@dept.gov.in", "fullName": "Full Name", "role": "officer", "districtId": "required for Super Admin unless role is super_admin" }
```
- Roles: `super_admin`, `district_magistrate`, `municipality`, `contractor`, `officer`, `electricity_officer`, `operator`.
- **Super Admin:** any role, any district.
- **District Magistrate:** only `municipality`, `contractor`, `officer`, `electricity_officer`, `operator`, always in their own district (a supplied `districtId` is ignored). Creating `super_admin` or `district_magistrate` → `403 ROLE_NOT_ALLOWED`.
- Creates the Supabase login with a **single-use, expiring set-password link** emailed through Brevo. No password is generated or emailed.
- `201 { id, email, role, districtId, invitationSent, invitationFailure }`. If the email fails the account still exists (`invitationSent: false`); retry with the invite endpoint.
- `409 EMAIL_IN_USE` (existing official or farmer email) · `409 AUTH_USER_NOT_CREATED` · `400 DISTRICT_REQUIRED`. If saving the profile fails the new login is removed.

### POST /authorities/{id}/invite
Sends a fresh set-password link. `200 { invitationSent, invitationFailure }`. 404 outside the caller's district; 403 for roles the caller may not manage.

### PATCH /authorities/{id}/active
Body: `{ "isActive": true | false }`. `200 { id, isActive }`. A deactivated account is refused on its next request. Cannot target yourself (`400 SELF_CHANGE`); a District Magistrate cannot target a Super Admin, another District Magistrate, or another district.
