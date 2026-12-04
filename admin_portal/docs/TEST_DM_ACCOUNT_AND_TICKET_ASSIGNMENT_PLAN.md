# Test District Magistrate account and ticket-assignment verification: Phase 1 plan

> Status: inspection only. Nothing was created or changed except this document. Live checks were read-only.
> Date of inspection: 4 Dec 2026.

## 1. Where the brief and the project disagree (read first)

| Brief assumes | What is actually true |
| --- | --- |
| The test DM is a `user_profiles` row with `district_magistrate` role, `assigned_district_id`, `is_active` | **The portal never uses `user_profiles` for officials.** Officials live in `authority_profiles` (applied via migration 0001): `auth_user_id` (unique FK to `auth.users`), `role` (CHECK: the seven authority roles), `district_id` (FK to `districts`), `is_active`. `user_profiles` is only the farmer app's table (live: 2 rows, both `farmer`). |
| Role constraint on `user_profiles` must be widened; protect role/`is_active` columns from self-edit | Not needed. Widening `user_profiles_role_check` would touch the farmer app's table for no benefit. A farmer who edits their own `user_profiles.role` gains **nothing** in the portal, because the API reads role, district and activation only from `authority_profiles`, which anon/authenticated cannot reach (RLS on, no policies, grants revoked in 0001). The brief's protections are met by isolation, not by restricting `user_profiles`. |
| Migration `0002_authority_roles_person_codes_permission_toggles.sql` exists and needs review | **The file does not exist.** It was an early draft that altered `user_profiles` (role check, `person_code`, trigger, `is_active`); it was deleted when the design moved to `authority_profiles`. Its useful ideas survive elsewhere (`person_code` was dropped as unnecessary; permission overrides were not built). The only 0002 now is `0002_OPTIONAL_remove_client_role_policies.sql` (drops one audit-log policy). |
| District is Khordha | **There is no Khordha district.** Live `districts`: Sambalpur, Bargarh, Cuttack, Puri, Ganjam. Schemes exist only in Sambalpur (`scheme_hirakud_01`), Bargarh (`scheme_attabira_02`), Cuttack (`scheme_banki_01`). **All 9 live requests belong to `scheme_hirakud_01`, i.e. Sambalpur.** A Khordha DM could never see or be assigned any real ticket. |
| `example.com` email | Cannot receive mail, so the invitation link could never be opened. A real inbox is needed. |
| Provisioning, dropdown and assignment must be implemented | **Already implemented** (see §3). Remaining gaps are small. |
| No authority users exist | One exists: the Super Admin (`authority_profiles`, `super_admin`, active). No District Magistrate yet. |

## 2. Findings from the inspection

### Database (read-only checks)
- `authority_profiles`: 1 row (super_admin). Migration 0001 applied.
- **Migration 0004 (workflow) is NOT applied:** `request_workflow_events`, `irrigation_requests.workflow_stage/assigned_dm_id/...` and `portal_workflow_step()` are missing (verified: PGRST205 / 42703 / PGRST202). Assignment cannot be tested until it is applied.
- `user_profiles`: Sushant Singh and Kishan Singh (farmers). They are not referenced by any portal code path that writes; `authenticate` only reads `authority_profiles`, and `POST /authorities` refuses any email already in `user_profiles` or `authority_profiles` (409 `EMAIL_IN_USE`), so a farmer can never be promoted.
- Farmers: Sambalpur 3, Bargarh 2, Cuttack 1. Legacy `authority_invitations`: 0 rows, unused by the new flow (the portal uses Supabase `generateLink` instead of a custom token table).
- Policies/grants (from your export): `mobile_user_profiles_all` and the other `mobile_*_all` policies are `USING true / WITH CHECK true` for anon and authenticated, with full table privileges. This is the known, **deferred** farmer-app issue; it is deliberately untouched because the shipped APK needs it. `user_profiles.is_active` does not exist and is not needed.

### Code (reusable as is)
- **Provisioning:** `POST /authorities` (Super Admin; DM limited to own district and subordinate roles). Flow: validate caller → reject duplicate/farmer email → `auth.admin.generateLink(invite)` (single-use, expiring, no stored password) → insert `authority_profiles` (deletes the new Auth user if this fails) → audit `AUTHORITY_CREATED` → Brevo email → audit `INVITATION_SENT` / `INVITATION_FAILED`. `POST /authorities/:id/invite` resends. Role and district come from the authenticated caller's request body and are checked server-side against the caller's own role and district.
- **Assignment:** `GET /irrigation-requests/:id/assignable-dms` (permission `requests:assign`, Super Admin only) returns `id, full_name, email` of active `district_magistrate` rows whose `district_id` equals the request's scheme district. `POST /irrigation-requests/:id/workflow {action: ASSIGN_DM}` re-validates in SQL (`portal_workflow_step`: role, `is_active`, same district; otherwise `INVALID_TARGET`), then stores `assigned_dm_id`, writes a timeline event, an audit row and a farmer notification.
- **Web:** the request page already has "Assign District Magistrate" with a dropdown fed by that endpoint.
- **Auth:** common `/login`; `GET /auth/me` returns the trusted profile from `authority_profiles`.

### Gaps against the brief's requirements (Phase 4/5 work)
1. Dropdown shows name only; **district and email are not displayed** (email is returned, district is not).
2. Empty state text differs from the requested "No active District Magistrate found for this district."
3. Eligibility "valid linked Supabase Auth identity" is guaranteed structurally (`auth_user_id` NOT NULL + FK) but not re-checked at assignment time (for example a deleted/banned Auth user). Optional hardening: verify through `auth.admin.getUserById` in the service before the RPC.
4. No automated test for "a DM of another district is not offered / cannot be assigned" at the HTTP level (the SQL function enforces it; only the service-level path is covered).
5. No notification email to the DM when a ticket is assigned (only the farmer is notified, in-app). The Brevo module exists; adding a DM email is small.
6. `INVITATION_SENT` is recorded when Brevo returns HTTP success. That means accepted by Brevo, not delivered; the UI and any report must say "sent", never "delivered".

## 3. Migration review

| Item | Decision |
| --- | --- |
| Widen `user_profiles` role check / add `is_active`, `assigned_district_id` columns | **Do not.** Not needed; it would modify a farmer-app table and invite compatibility risk. |
| Replace `mobile_user_profiles_all` and the other open policies | **Do not now.** The shipped APK registers and syncs via the anon key; tightening breaks it. Deferred to mobile v1.1.0 (move registration behind server APIs). |
| `0001_authority_portal.sql` | Applied, safe. |
| `0004_request_workflow.sql` | **Pending: needs your approval and a run.** Additive: nullable columns, one new table, two functions. Rollback is in the file (restore 0003, drop the new objects). |
| `0002_OPTIONAL_remove_client_role_policies.sql` | Recommended, still unconfirmed whether it was run. It only closes the self-promotion route to read audit logs (`admin_audit_logs`). Rollback statement is in the file. |
| Recovery | Take a table-level export of `irrigation_requests` before running 0004 if any real farmer data matters; otherwise the file-level rollback suffices because 0004 adds, never removes. |

**No new migration is required for the test DM itself.**

## 4. Proposed test-account process (after approval; no SQL needed)

1. Pick the district: **Sambalpur** (only district with live requests), or confirm you want a Khordha district and scheme created first (a write to `districts`/`schemes`; additive but a data decision for you).
2. Pick a real inbox. A plus-address works and stays separate from your Super Admin login, for example `rashmianand777+dm@gmail.com`. Different address from the Super Admin, so no collision with `EMAIL_IN_USE`.
3. Run migration 0004 (and optionally the 0002 policy drop).
4. Sign in as Super Admin → User Management → Add official: name "Test DM Sambalpur", the email, role District Magistrate, district Sambalpur. The system creates the Auth user via the Admin API with an invitation link (no permanent password), inserts the single `authority_profiles` row (unique `auth_user_id` prevents duplicates), audits it, and emails the link through Brevo.
5. Open the link, set a password, sign in on the common `/login` as the DM.

No dev-only provisioning path or auth bypass is added. Nothing touches Sushant Singh or Kishan Singh.

## 5. Planned code changes (Phase 4, after approval)

- `assignableDms`: return `districtId`, `districtName`, `full_name`, `email`; optionally confirm each Auth user exists.
- `WorkflowPanel`: show "Name · email · District" and the empty-state text "No active District Magistrate found for this district."
- Optional: Brevo email to the assigned DM (`REQUEST_ASSIGNED` audit on send), recorded like the invitation emails.
- Tests: other-district DM not offered and rejected on assignment; inactive DM not offered; assigned DM sees the request, another DM and out-of-district roles get 404; assignment writes the audit row.

## 6. Test plan (maps to your 13 checks)

| # | Check | How |
| --- | --- | --- |
| 1–3 | Auth user exists; profile linked; role and district correct | Read-only script comparing `auth.users` and `authority_profiles` (no secrets printed) |
| 4–5 | DM logs in on `/login`; `/auth/me` returns the trusted profile | **Manual by you** (I cannot sign in: the Super Admin password in `.env` is not the live one and I may not reset it) |
| 6–7 | Dropdown shows the DM for a Sambalpur ticket and not for another district | Automated API tests (now) + manual UI check; needs a second DM in another district to see the negative case |
| 8–9 | Assignment succeeds and persists | After 0004: UI action, then read-only check of `assigned_dm_id`, stage and the event row |
| 10–11 | DM sees the ticket; cannot reach other tickets | Automated visibility tests (exist) + manual |
| 12 | Brevo email | Only "accepted by Brevo" (HTTP status) can be confirmed from the API; actual delivery needs you to check the inbox / Brevo logs |
| 13 | Audit history | Read-only query of `audit_logs` for `REQUEST_ASSIGN_DM` and `AUTHORITY_CREATED` |

## 7. Risks and rollback

- **Wrong district:** a Khordha DM would be useless with current data. Mitigation: use Sambalpur or create Khordha deliberately.
- **Unreachable email:** invitation links are single-use and expire; resend is available (`POST /authorities/:id/invite`).
- **0004 not applied** blocks everything workflow-related; the request detail page already degrades gracefully (empty history), but actions will error.
- **Rollback of the test user:** deactivate through User Management (`PATCH /authorities/:id/active`). Deleting the Auth user and profile is manual SQL/Admin API, only if you ask. Audit rows are append-only and stay.
- **Security posture unchanged:** the open farmer policies and anon grants remain the deferred issue; the test account does not depend on or worsen them.

## 8. Decisions needed from you before Phase 2+

1. District for the test DM: **Sambalpur** (recommended) or create Khordha?
2. Test email address (a real inbox you control).
3. Approve running `0004_request_workflow.sql`, and say whether `0002_OPTIONAL…` has been run or should be.
4. Should assignment also email the DM (Brevo)?

## 9. Decisions received (4 Dec 2026) and what was done
- District: derived from the farmer's request (scheme district). Test DM account is created by the Super Admin in User Management with the email the user configures; no account was created by Claude.
- Migration 0004: approved, to be run by the user in the SQL Editor.
- DM email on assignment: approved and implemented (Phase 4 items 1, 2, 3 and 5 done; tests added: 204 passing). The test DM still needs 0004 applied and a real inbox to complete checks 4-13 manually.
