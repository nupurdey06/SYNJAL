-- DRAFT — NOT APPLIED. Run AFTER 0001 and 0003. Additive: new nullable columns + one new table + two functions.
-- Does not touch farmer policies/grants/triggers. Safe to re-run.
--
-- Flow: farmer submits -> Super Admin assigns a District Magistrate -> DM approves/rejects -> DM picks a sector (a role)
-- -> a sector officer executes and reports -> DM verifies -> resolved.
-- Farmer-visible status only ever uses values the app's check constraint already allows:
--   assigned to DM -> under_review | DM approves -> approved | DM rejects -> rejected | verified -> fulfilled.
-- workflow_stage is portal-internal; NULL means 'new' (unassigned), so existing rows and new farmer submissions need no default.
BEGIN;

ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS workflow_stage text
  CHECK (workflow_stage IS NULL OR workflow_stage IN ('assigned_to_dm','dm_approved','sector_assigned','work_done','resolved','rejected'));
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS assigned_dm_id uuid REFERENCES public.authority_profiles(id);
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS assigned_at timestamptz;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS sector_role text
  CHECK (sector_role IS NULL OR sector_role IN ('municipality','contractor','officer','electricity_officer','operator'));
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS sector_assigned_at timestamptz;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS executed_by uuid REFERENCES public.authority_profiles(id);
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS executed_at timestamptz;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS execution_notes text;
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES public.authority_profiles(id);
ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS verified_at timestamptz;

-- Append-only history of every workflow step (the portal timeline). Service role only.
CREATE TABLE IF NOT EXISTS public.request_workflow_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL REFERENCES public.irrigation_requests(id),
  action text NOT NULL,
  from_stage text,
  to_stage text,
  actor_id uuid NOT NULL REFERENCES public.authority_profiles(id),
  actor_name text NOT NULL,
  actor_role text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS request_workflow_events_request_idx ON public.request_workflow_events (request_id, created_at);
ALTER TABLE public.request_workflow_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.request_workflow_events FROM anon, authenticated;

-- Step function: ASSIGN_DM | ASSIGN_SECTOR | COMPLETE_WORK | VERIFY | SEND_BACK. One transaction, row-locked, guarded.
-- Authorisation (permission, district) is decided by the API; this function re-checks the state machine and, defensively,
-- the actor's identity against the request (assigned DM, sector role, district) so a bug in the API cannot skip a stage.
CREATE OR REPLACE FUNCTION public.portal_workflow_step(
  p_request_id text, p_action text, p_actor_id uuid, p_actor_name text, p_actor_role text, p_actor_district text,
  p_target_dm uuid, p_sector text, p_note text, p_ip text, p_correlation_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.irrigation_requests%ROWTYPE; d text; from_stage text; to_stage text; new_status text; notify text;
BEGIN
  SELECT * INTO r FROM public.irrigation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  SELECT district_id INTO d FROM public.schemes WHERE id = r.scheme_id;
  IF p_actor_district IS NOT NULL AND d IS DISTINCT FROM p_actor_district THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  from_stage := coalesce(r.workflow_stage, 'new');

  IF p_action = 'ASSIGN_DM' THEN
    IF p_actor_role <> 'super_admin' THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    IF from_stage NOT IN ('new','assigned_to_dm') OR r.status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'INVALID_STAGE'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.authority_profiles WHERE id = p_target_dm AND role = 'district_magistrate' AND is_active AND district_id = d) THEN
      RAISE EXCEPTION 'INVALID_TARGET';
    END IF;
    to_stage := 'assigned_to_dm'; new_status := 'under_review';
    UPDATE public.irrigation_requests SET workflow_stage = to_stage, status = new_status, assigned_dm_id = p_target_dm, assigned_at = now() WHERE id = p_request_id;
    notify := 'info|Request under review|Your ' || CASE WHEN coalesce(r.request_category,'water') = 'electricity' THEN 'ticket' ELSE 'request' END || ' is now with the District Magistrate for review.';

  ELSIF p_action = 'ASSIGN_SECTOR' THEN
    IF p_actor_role <> 'district_magistrate' OR r.assigned_dm_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    IF from_stage <> 'dm_approved' THEN RAISE EXCEPTION 'INVALID_STAGE'; END IF;
    IF p_sector NOT IN ('municipality','contractor','officer','electricity_officer','operator') THEN RAISE EXCEPTION 'INVALID_TARGET'; END IF;
    to_stage := 'sector_assigned'; new_status := r.status;
    UPDATE public.irrigation_requests SET workflow_stage = to_stage, sector_role = p_sector, sector_assigned_at = now() WHERE id = p_request_id;

  ELSIF p_action = 'COMPLETE_WORK' THEN
    IF r.sector_role IS DISTINCT FROM p_actor_role THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    IF from_stage <> 'sector_assigned' THEN RAISE EXCEPTION 'INVALID_STAGE'; END IF;
    IF coalesce(btrim(p_note), '') = '' THEN RAISE EXCEPTION 'NOTE_REQUIRED'; END IF;
    to_stage := 'work_done'; new_status := r.status;
    UPDATE public.irrigation_requests SET workflow_stage = to_stage, executed_by = p_actor_id, executed_at = now(), execution_notes = p_note WHERE id = p_request_id;

  ELSIF p_action = 'VERIFY' THEN
    IF p_actor_role <> 'district_magistrate' OR r.assigned_dm_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    IF from_stage <> 'work_done' THEN RAISE EXCEPTION 'INVALID_STAGE'; END IF;
    to_stage := 'resolved'; new_status := 'fulfilled';
    UPDATE public.irrigation_requests SET workflow_stage = to_stage, status = new_status, verified_by = p_actor_id, verified_at = now() WHERE id = p_request_id;
    notify := 'success|Resolved|Your ' || CASE WHEN coalesce(r.request_category,'water') = 'electricity' THEN 'ticket' ELSE 'request' END || ' has been completed and verified.';

  ELSIF p_action = 'SEND_BACK' THEN
    IF p_actor_role <> 'district_magistrate' OR r.assigned_dm_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    IF from_stage <> 'work_done' THEN RAISE EXCEPTION 'INVALID_STAGE'; END IF;
    IF coalesce(btrim(p_note), '') = '' THEN RAISE EXCEPTION 'NOTE_REQUIRED'; END IF;
    to_stage := 'sector_assigned'; new_status := r.status;
    UPDATE public.irrigation_requests SET workflow_stage = to_stage, executed_by = NULL, executed_at = NULL WHERE id = p_request_id;

  ELSE
    RAISE EXCEPTION 'INVALID_ACTION';
  END IF;

  INSERT INTO public.request_workflow_events (request_id, action, from_stage, to_stage, actor_id, actor_name, actor_role, note)
    VALUES (p_request_id, p_action, from_stage, to_stage, p_actor_id, p_actor_name, p_actor_role, coalesce(p_note, p_sector));
  IF notify IS NOT NULL THEN
    INSERT INTO public.notifications (id, recipient_user_id, recipient_role, title, message, type, read)
    VALUES (gen_random_uuid()::text, r.farmer_id, 'farmer', split_part(notify, '|', 2), split_part(notify, '|', 3), split_part(notify, '|', 1), false);
  END IF;
  INSERT INTO public.audit_logs (id, timestamp, actor_user_id, actor_role, actor_name, action, target_entity, target_id, details, ip_address, correlation_id, district_id)
  VALUES (gen_random_uuid()::text, now(), p_actor_id::text, p_actor_role, p_actor_name, 'REQUEST_' || p_action, 'irrigation_request', p_request_id,
          jsonb_build_object('from_stage', from_stage, 'to_stage', to_stage, 'sector', p_sector), p_ip, p_correlation_id, d);
  RETURN jsonb_build_object('stage', to_stage, 'status', new_status);
END $$;
REVOKE ALL ON FUNCTION public.portal_workflow_step FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_workflow_step TO service_role;

-- Decision function: same behaviour as 0003 plus the workflow rules.
--   * a request must be 'assigned_to_dm' first (NOT_ASSIGNED otherwise);
--   * only the assigned DM (or a Super Admin) may decide it;
--   * APPROVED moves it to 'dm_approved', REJECTED to 'rejected' (terminal); REVIEWED_NO_CHANGE keeps stage and status.
CREATE OR REPLACE FUNCTION public.portal_decide_request(
  p_request_id text, p_decision text, p_authority_id uuid, p_authority_name text, p_role text,
  p_reason text, p_note text, p_allocated_hours numeric, p_allocated_volume numeric, p_ip text, p_correlation_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.irrigation_requests%ROWTYPE; new_status text; ticket boolean; subject text; new_stage text;
BEGIN
  IF p_decision NOT IN ('APPROVED','REJECTED','REVIEWED_NO_CHANGE') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
  IF p_decision = 'REJECTED' AND coalesce(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  SELECT * INTO r FROM public.irrigation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'ALREADY_DECIDED'; END IF;
  IF coalesce(r.workflow_stage, 'new') <> 'assigned_to_dm' THEN RAISE EXCEPTION 'NOT_ASSIGNED'; END IF;
  IF p_role <> 'super_admin' AND r.assigned_dm_id IS DISTINCT FROM p_authority_id THEN RAISE EXCEPTION 'NOT_ASSIGNED_TO_YOU'; END IF;
  ticket := coalesce(r.request_category, 'water') = 'electricity';
  subject := CASE WHEN ticket THEN 'ticket' ELSE 'request' END;
  IF p_decision = 'APPROVED' AND NOT ticket AND NOT (coalesce(p_allocated_hours, 0) > 0 AND coalesce(p_allocated_volume, 0) > 0) THEN
    RAISE EXCEPTION 'INVALID_ALLOCATION';
  END IF;

  IF p_decision = 'APPROVED' THEN
    new_status := 'approved'; new_stage := 'dm_approved';
    UPDATE public.irrigation_requests SET status = new_status, workflow_stage = new_stage, decision_reason = p_reason, officer_name = p_authority_name,
      reviewed_at = now(),
      allocated_hours = CASE WHEN ticket THEN NULL ELSE p_allocated_hours END,
      allocated_volume_litres = CASE WHEN ticket THEN NULL ELSE p_allocated_volume END,
      authority_officer_id = p_authority_id WHERE id = p_request_id;
  ELSIF p_decision = 'REJECTED' THEN
    new_status := 'rejected'; new_stage := 'rejected';
    UPDATE public.irrigation_requests SET status = new_status, workflow_stage = new_stage, decision_reason = p_reason, officer_name = p_authority_name,
      reviewed_at = now(), authority_officer_id = p_authority_id WHERE id = p_request_id;
  ELSE
    new_status := r.status; new_stage := r.workflow_stage;  -- REVIEWED_NO_CHANGE never changes status or stage
    UPDATE public.irrigation_requests SET review_note = p_note, authority_officer_id = p_authority_id WHERE id = p_request_id;
  END IF;

  INSERT INTO public.request_reviews (request_id, decision, reviewer_id, reviewer_role, remarks)
    VALUES (p_request_id, p_decision, p_authority_id, p_role, coalesce(p_reason, p_note));
  INSERT INTO public.request_workflow_events (request_id, action, from_stage, to_stage, actor_id, actor_name, actor_role, note)
    VALUES (p_request_id, 'DECISION_' || p_decision, r.workflow_stage, new_stage, p_authority_id, p_authority_name, p_role, coalesce(p_reason, p_note));

  IF p_decision <> 'REVIEWED_NO_CHANGE' THEN
    INSERT INTO public.notifications (id, recipient_user_id, recipient_role, title, message, type, read)
    VALUES (gen_random_uuid()::text, r.farmer_id, 'farmer',
      CASE WHEN p_decision = 'APPROVED' THEN initcap(subject) || ' approved' ELSE initcap(subject) || ' rejected' END,
      CASE
        WHEN p_decision = 'APPROVED' AND ticket THEN 'Your ticket "' || coalesce(r.crop_name, '') || '" was accepted by ' || p_authority_name || '.' || CASE WHEN coalesce(btrim(p_reason), '') <> '' THEN ' Note: ' || p_reason ELSE '' END
        WHEN p_decision = 'APPROVED' THEN 'Your irrigation request was approved: ' || p_allocated_hours || ' h allocated.'
        WHEN ticket THEN 'Your ticket "' || coalesce(r.crop_name, '') || '" was rejected. Reason: ' || p_reason
        ELSE 'Your irrigation request was rejected. Reason: ' || p_reason
      END,
      CASE WHEN p_decision = 'APPROVED' THEN 'success' ELSE 'warning' END, false);
  END IF;

  INSERT INTO public.audit_logs (id, timestamp, actor_user_id, actor_role, actor_name, action, target_entity, target_id, details, ip_address, correlation_id, district_id)
  VALUES (gen_random_uuid()::text, now(), p_authority_id::text, p_role, p_authority_name, p_decision, 'irrigation_request', p_request_id,
          jsonb_build_object('previous_status', r.status, 'new_status', new_status, 'category', coalesce(r.request_category, 'water'), 'stage', new_stage), p_ip, p_correlation_id,
          (SELECT district_id FROM public.schemes WHERE id = r.scheme_id));

  RETURN jsonb_build_object('status', new_status, 'decision', p_decision, 'stage', new_stage);
END $$;
REVOKE ALL ON FUNCTION public.portal_decide_request FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_decide_request TO service_role;

COMMIT;
-- ROLLBACK: re-run 0003 (restores portal_decide_request), then:
-- DROP FUNCTION public.portal_workflow_step(text,text,uuid,text,text,text,uuid,text,text,text,text); DROP TABLE public.request_workflow_events;
-- ALTER TABLE public.irrigation_requests DROP COLUMN workflow_stage, DROP COLUMN assigned_dm_id, DROP COLUMN assigned_at, DROP COLUMN sector_role,
--   DROP COLUMN sector_assigned_at, DROP COLUMN executed_by, DROP COLUMN executed_at, DROP COLUMN execution_notes, DROP COLUMN verified_by, DROP COLUMN verified_at;
