
## Update — Phase A results (policies, grants, pump statuses)
- anon/authenticated hold ALL privileges (incl. DELETE, TRUNCATE) on every public table; RLS policies are the only gate. New portal tables now also REVOKE these grants; `audit_logs` gets a TRUNCATE block.
- `audit_logs` has only `admin_audit_logs` (SELECT if `user_profiles.role='admin'`). That role is client-writable, so any signed-in user could self-promote and read audit logs. Fix drafted as optional `0002_OPTIONAL_remove_client_role_policies.sql` (needs approval). `officer_*` policies on `farmer_profiles`/`irrigation_requests` are redundant with the `mobile_*_all` policies (the known deferred anon-write issue).
- Pump statuses live: `fault`, `running`, `idle` (matches the scheduler's unavailable list). `irrigation_requests` is empty, so status/urgency values are still unverified.
- Still missing from the export: check constraints and triggers (queries 1 and 2) and the RLS-enabled list (first query of 3).

## Update — constraints, triggers, RLS state (Phase A complete)
- `irrigation_requests_status_check` allows submitted/under_review/approved/rejected/scheduled/fulfilled; urgency allows only routine/urgent/critical; `pumps_status_check` = running/idle/fault/maintenance/offline; `user_profiles_role_check` = farmer/officer/operator/admin (never touched). No triggers exist in `public`. RLS is on for every table.
- `0001_authority_portal.sql` is compatible with all of the above. Scheduler urgency order is now critical > urgent > routine.
- Remaining check (test, not inspect): the farmer app reads notifications by `recipient_user_id = farmer_id`.

## Update — electricity tickets (request_category)
- Farmer app writes tickets (`tkt_*`, `request_category='electricity'`, placeholders 1 h / 0 L) into `irrigation_requests`. Portal: category tabs (All / Water / Tickets / Escalated) via `?category=` and `?escalated=true`; tickets show issue type + `appeal_details`, never water volume; decision panel says "Accept ticket" and sends no allocation.
- Migration `0003_electricity_tickets_decisions.sql` (NOT applied yet) replaces `portal_decide_request`: tickets approve with NULL allocation; notifications use `success`/`warning`. `portal_escalate_request` already covers both categories.
- Scheduler, water allocation and the allocation totals exclude tickets; reports add `byCategory` and the CSV adds `category`, `appeal_details`.
- Open question: if a ticket is stored with `scheme_id = NULL`, district-scoped officials cannot see it (scope is derived through the scheme). Verify with a real ticket.

## Update — role dashboard foundation (plan: docs/ROLE_BASED_DASHBOARD_IMPLEMENTATION_PLAN.md)
- `/dashboard` renders by the verified role through a registry (`components/dashboards/registry.tsx`). Dedicated: Super Admin (`GET /dashboard/districts`, permission `dashboard:system`, held only by super_admin). Other roles use the interim district dashboard until their phases land; widgets without a data model show an explicit "not available" card.
- Only a Super Admin can open the Super Admin dashboard (API 403 for everyone else) and only a Super Admin gets the "View dashboard as" preview (`/dashboard?view=<role>`); the query string is ignored for other roles. Preview changes layout only: data still comes from the previewer's own token.
- Decisions: municipality stays district-scoped; officers keep seeing all requests in their district.

## Update — request workflow (Super Admin → DM → sector → verify)
- Flow for BOTH water requests and tickets: farmer submits → Super Admin `ASSIGN_DM` → DM decides (approve/reject) → DM `ASSIGN_SECTOR` (a sector = one of the existing roles) → sector officer `COMPLETE_WORK` → DM `VERIFY` (or `SEND_BACK`) → resolved. Endpoint: `POST /irrigation-requests/:id/workflow`; decisions still use `/decision` but now require the request to be assigned to that DM.
- Farmer-visible `status` only uses existing allowed values: `under_review` (assigned), `approved`, `rejected`, `fulfilled` (resolved). `workflow_stage` is portal-internal.
- Draft migration `0004_request_workflow.sql` (NOT applied; it also replaces `portal_decide_request`, so it supersedes `0003`): new nullable columns on `irrigation_requests`, new `request_workflow_events` table, `portal_workflow_step()`.
- **Behaviour changes:** District Magistrates see only requests assigned to them (plus escalated ones in their district); sector roles (municipality, contractor, officer, electricity_officer, operator) see only requests handed to their sector; `officer` no longer holds `requests:review`; reports and CSV follow the same scope. The 8 existing live requests are unassigned and invisible to DMs until a Super Admin assigns them.
- Known limitation: an escalated but unassigned request is visible to the district's DM but cannot be decided until assigned (`409 NOT_ASSIGNED`).

## Update — assignment form and named-officer assignment
- "Assign District Magistrate" and "Assign official" open one form: pick an eligible official; Name, Email and Role fill in read-only; Subject (prefilled, editable) becomes the email subject and the history note. Eligible lists: `GET /irrigation-requests/:id/assignable-dms` (Super Admin) and `.../assignable-officers` (the assigned DM).
- The DM now assigns a **named officer** (`ASSIGN_SECTOR {officerId, subject}`); the sector role is read from that officer's profile in the database. Only that officer sees and completes the request (older rows without a named officer fall back to role-based access). The assignee is emailed through Brevo (audited).
- Draft migration `0005_named_officer_assignment.sql` (NOT applied; run after `0004`): `irrigation_requests.assigned_officer_id`, `request_workflow_events.subject`, and a replacement `portal_workflow_step` with a new signature.

## Update — assign form creates the account
- The assign form now has editable Name and Email and a fixed Role dropdown (District Magistrate for the Super Admin step; Electricity Officer, Officer, Municipality, Contractor, Operator for the DM step) plus Subject. If no account exists the API creates it for the request's district and emails an invitation link, then assigns and emails the assignee. Existing matching accounts are reused; mismatches return 409 `EMAIL_IN_USE`. 210 API tests pass; typecheck and lint clean.
- Still needed from you: run `0004` then `0005` in the Supabase SQL Editor before the assign step can work.
- The assign form also shows **District** and **Address**, filled in read-only from the request. `GET /irrigation-requests/:id` now returns `location {district, block, village, address}`: the district comes from the request's scheme (the same value the server uses when creating the account); block, village and the farmer's address are returned only to roles with `requests:assign` or `requests:review`.
