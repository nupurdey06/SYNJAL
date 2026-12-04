-- DRY RUN COPY (generated): identical to 0001 but ends in ROLLBACK. Safe to run: it validates every statement and keeps nothing.
-- DRAFT — NOT APPLIED. Supersedes the earlier 0001/0002 drafts (which altered user_profiles; that approach is dropped).
-- Shared production database (farmer app v1.0.0 APK). Do not run until the user explicitly approves, after:
--   1. read-only export of pg_policies / constraints / triggers for irrigation_requests, notifications, audit_logs,
--   2. a run on a staging copy, 3. a backup.
--
-- Guarantees: purely additive. No DROP/TRUNCATE/DELETE/rename. user_profiles, farmer_profiles, farms, plots,
-- farm_crops, notifications, districts, blocks, schemes, pumps and ALL their RLS policies/grants are NOT touched.
-- No triggers on farmer-written tables. No policies reference auth.users. Added columns on irrigation_requests
-- are nullable or have defaults, so the APK's select('*') and upserts keep working.
-- New tables have RLS enabled with NO policies => anon/authenticated are denied; only the service role (API) can use them.

BEGIN;

-- 1. Portal identity. The ONLY source of portal role/jurisdiction/activation.
CREATE TABLE IF NOT EXISTS public.authority_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id),
  email text,
  full_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('super_admin','district_magistrate','municipality','contractor','officer','electricity_officer','operator')),
  district_id text REFERENCES public.districts(id),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.authority_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (role = 'super_admin' OR district_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS authority_profiles_email_key ON public.authority_profiles (lower(email)) WHERE email IS NOT NULL;

-- 2. Role -> permission mapping (optional DB source; the API matrix in code is the default until seeded).
CREATE TABLE IF NOT EXISTS public.role_permissions (
  role text NOT NULL,
  permission text NOT NULL,
  PRIMARY KEY (role, permission)
);

-- 3. Scheme assignments (operators/contractors/officers).
CREATE TABLE IF NOT EXISTS public.authority_assignments (
  authority_id uuid NOT NULL REFERENCES public.authority_profiles(id),
  scheme_id text NOT NULL REFERENCES public.schemes(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (authority_id, scheme_id)
);

-- 4. audit_logs already exists (verified live). Add context columns only, then make it append-only.
-- (actor_user_id / actor_role / actor_name already exist; actor_user_id is NOT NULL text with no FK and holds the authority id or 'system'.)
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS district_id text REFERENCES public.districts(id);  -- scoping for DM view
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS ip_address text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS correlation_id text;
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END $$;
CREATE OR REPLACE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();
-- Checked live: audit_logs has only a SELECT policy (no INSERT/UPDATE/DELETE policy), so anon cannot write it through RLS. See 0002 for the SELECT policy.

-- 5. irrigation_requests: portal columns. All nullable or defaulted. officer_id (FK -> user_profiles) is NOT used by the portal.
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS request_category text DEFAULT 'water';
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS appeal_details text;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS review_note text;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS authority_officer_id uuid REFERENCES public.authority_profiles(id);
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS escalation_level smallint DEFAULT 0;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS escalated_to_role text;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS sla_l1_due_at timestamptz;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS sla_l2_due_at timestamptz;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS escalated_at timestamptz;
-- The SLA due dates are NOT set by a trigger (no triggers on farmer-written tables). The escalation worker computes them
-- from created_at + SLA_L1_MINUTES / SLA_L2_MINUTES and stamps them when it first sees a request.

-- 6. Decision history and escalation history (new tables; idempotent per level).
CREATE TABLE IF NOT EXISTS public.request_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL REFERENCES public.irrigation_requests(id),
  decision text NOT NULL CHECK (decision IN ('APPROVED','REJECTED','REVIEWED_NO_CHANGE')),
  reviewer_id uuid NOT NULL REFERENCES public.authority_profiles(id),
  reviewer_role text NOT NULL,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (decision <> 'REJECTED' OR coalesce(btrim(remarks), '') <> '')
);
CREATE TABLE IF NOT EXISTS public.request_escalations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL REFERENCES public.irrigation_requests(id),
  level smallint NOT NULL CHECK (level IN (1,2)),
  escalated_to_role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  UNIQUE (request_id, level)
);

ALTER TABLE public.authority_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authority_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_escalations ENABLE ROW LEVEL SECURITY;

-- 7. Atomic decision function. One transaction: lock request, guard against double decisions, update, review row,
--    farmer notification, audit row. Callable by the service role only.
--    VERIFIED live: irrigation_requests_status_check allows submitted/under_review/approved/rejected/scheduled/fulfilled; no triggers exist;
--    notifications columns/id type match. STILL TO CONFIRM by test: the APK reads notifications by recipient_user_id = farmer_id.
CREATE OR REPLACE FUNCTION public.portal_decide_request(
  p_request_id text, p_decision text, p_authority_id uuid, p_authority_name text, p_role text,
  p_reason text, p_note text, p_allocated_hours numeric, p_allocated_volume numeric, p_ip text, p_correlation_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.irrigation_requests%ROWTYPE; new_status text;
BEGIN
  IF p_decision NOT IN ('APPROVED','REJECTED','REVIEWED_NO_CHANGE') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
  IF p_decision = 'REJECTED' AND coalesce(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  SELECT * INTO r FROM public.irrigation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'ALREADY_DECIDED'; END IF;

  IF p_decision = 'APPROVED' THEN
    new_status := 'approved';
    UPDATE public.irrigation_requests SET status = new_status, decision_reason = p_reason, officer_name = p_authority_name,
      reviewed_at = now(), allocated_hours = p_allocated_hours, allocated_volume_litres = p_allocated_volume,
      authority_officer_id = p_authority_id WHERE id = p_request_id;
  ELSIF p_decision = 'REJECTED' THEN
    new_status := 'rejected';
    UPDATE public.irrigation_requests SET status = new_status, decision_reason = p_reason, officer_name = p_authority_name,
      reviewed_at = now(), authority_officer_id = p_authority_id WHERE id = p_request_id;
  ELSE
    new_status := r.status;  -- REVIEWED_NO_CHANGE never changes status
    UPDATE public.irrigation_requests SET review_note = p_note, authority_officer_id = p_authority_id WHERE id = p_request_id;
  END IF;

  INSERT INTO public.request_reviews (request_id, decision, reviewer_id, reviewer_role, remarks)
    VALUES (p_request_id, p_decision, p_authority_id, p_role, coalesce(p_reason, p_note));

  IF p_decision <> 'REVIEWED_NO_CHANGE' THEN
    INSERT INTO public.notifications (id, recipient_user_id, recipient_role, title, message, type, read)
    VALUES (gen_random_uuid()::text, r.farmer_id, 'farmer',
      CASE WHEN p_decision = 'APPROVED' THEN 'Irrigation request approved' ELSE 'Irrigation request rejected' END,
      CASE WHEN p_decision = 'APPROVED' THEN 'Your request was approved: ' || p_allocated_hours || ' h allocated.'
           ELSE 'Your request was rejected: ' || p_reason END,
      'request_decision', false);
  END IF;

  INSERT INTO public.audit_logs (id, timestamp, actor_user_id, actor_role, actor_name, action, target_entity, target_id, details, ip_address, correlation_id, district_id)
  VALUES (gen_random_uuid()::text, now(), p_authority_id::text, p_role, p_authority_name, p_decision, 'irrigation_request', p_request_id,
          jsonb_build_object('previous_status', r.status, 'new_status', new_status), p_ip, p_correlation_id,
          (SELECT district_id FROM public.schemes WHERE id = r.scheme_id));

  RETURN jsonb_build_object('status', new_status, 'decision', p_decision);
END $$;
REVOKE ALL ON FUNCTION public.portal_decide_request FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_decide_request TO service_role;
-- audit_logs.id / timestamp column types are unverified (the API inserts a uuid string and ISO timestamp); confirm before apply.

-- 8. Idempotent escalation. One row per (request, level) (UNIQUE); returns created=false if already escalated or no longer open.
--    Never touches status, so the farmer app sees no change; it only stamps the portal columns added in section 5.
CREATE OR REPLACE FUNCTION public.portal_escalate_request(p_request_id text, p_level smallint, p_to_role text, p_l1_due timestamptz, p_l2_due timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.irrigation_requests%ROWTYPE; n int; d text;
BEGIN
  SELECT * INTO r FROM public.irrigation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR r.status NOT IN ('submitted','under_review') OR r.reviewed_at IS NOT NULL THEN RETURN jsonb_build_object('created', false); END IF;
  INSERT INTO public.request_escalations (request_id, level, escalated_to_role) VALUES (p_request_id, p_level, p_to_role) ON CONFLICT (request_id, level) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN jsonb_build_object('created', false); END IF;
  UPDATE public.irrigation_requests SET escalation_level = greatest(coalesce(escalation_level, 0), p_level), escalated_to_role = p_to_role,
    escalated_at = now(), sla_l1_due_at = coalesce(sla_l1_due_at, p_l1_due), sla_l2_due_at = coalesce(sla_l2_due_at, p_l2_due) WHERE id = p_request_id;
  SELECT district_id INTO d FROM public.schemes WHERE id = r.scheme_id;
  INSERT INTO public.audit_logs (id, timestamp, actor_user_id, actor_role, actor_name, action, target_entity, target_id, details, district_id)
  VALUES (gen_random_uuid()::text, now(), 'system', 'system', 'escalation-worker', 'REQUEST_ESCALATED', 'irrigation_request', p_request_id,
          jsonb_build_object('level', p_level, 'to_role', p_to_role), d);
  RETURN jsonb_build_object('created', true);
END $$;
REVOKE ALL ON FUNCTION public.portal_escalate_request FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_escalate_request TO service_role;

-- 9. Saved pump schedules (new table; the existing pump_schedules table is left alone because its columns are unverified).
CREATE TABLE IF NOT EXISTS public.scheduled_pump_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id text NOT NULL REFERENCES public.schemes(id),
  schedule_date date NOT NULL,
  request_id text NOT NULL REFERENCES public.irrigation_requests(id),
  pump_id text NOT NULL REFERENCES public.pumps(id),
  start_minute smallint NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute smallint NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  created_by uuid REFERENCES public.authority_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_minute > start_minute),
  UNIQUE (scheme_id, schedule_date, request_id)
);
ALTER TABLE public.scheduled_pump_slots ENABLE ROW LEVEL SECURITY;

-- 10. Defence in depth (verified live: anon/authenticated hold ALL privileges on every public table by default).
--     New tables are service-role only, so remove those default grants as well as relying on RLS-with-no-policies.
REVOKE ALL ON public.authority_profiles, public.role_permissions, public.authority_assignments,
  public.request_reviews, public.request_escalations, public.scheduled_pump_slots FROM anon, authenticated;
-- audit_logs: also block TRUNCATE (the row trigger above does not fire for it). Applies to everyone, including the service role.
CREATE OR REPLACE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_audit_log_mutation();

ROLLBACK;  -- DRY RUN: nothing is kept

-- ROLLBACK (manual, after backup): DROP FUNCTION portal_decide_request; DROP FUNCTION portal_escalate_request; DROP TABLE scheduled_pump_slots, request_escalations, request_reviews, authority_assignments, role_permissions,
-- authority_profiles (in that order after dropping the irrigation_requests/audit_logs columns that reference authority_profiles);
-- ALTER TABLE irrigation_requests DROP COLUMN the nine added columns; ALTER TABLE audit_logs DROP COLUMN the added audit_logs columns (district_id, ip_address, correlation_id);
-- DROP TRIGGER audit_logs_append_only; DROP TRIGGER audit_logs_no_truncate; DROP FUNCTION prevent_audit_log_mutation.
