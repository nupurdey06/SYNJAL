-- DRAFT — NOT APPLIED. Run AFTER 0004. Additive except that it replaces ONE portal-owned function (portal_workflow_step, created in 0004).
-- Adds: assignment to a NAMED official. The DM now picks a specific officer (not just a role); the sector role is taken from that
-- officer's own profile in the database, never from the client. Adds a subject line to the step history.
-- Farmer tables, policies and grants are untouched.
BEGIN;

ALTER TABLE public.irrigation_requests ADD COLUMN IF NOT EXISTS assigned_officer_id uuid REFERENCES public.authority_profiles(id);
ALTER TABLE public.request_workflow_events ADD COLUMN IF NOT EXISTS subject text;

-- Old signature (0004) is portal-owned; replace it rather than leave an ambiguous overload for PostgREST.
DROP FUNCTION IF EXISTS public.portal_workflow_step(text, text, uuid, text, text, text, uuid, text, text, text, text);

-- p_target: the District Magistrate (ASSIGN_DM) or the sector officer (ASSIGN_SECTOR). p_subject: optional subject line.
CREATE OR REPLACE FUNCTION public.portal_workflow_step(
  p_request_id text, p_action text, p_actor_id uuid, p_actor_name text, p_actor_role text, p_actor_district text,
  p_target uuid, p_note text, p_subject text, p_ip text, p_correlation_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.irrigation_requests%ROWTYPE; d text; from_stage text; to_stage text; new_status text; notify text; target_role text;
BEGIN
  SELECT * INTO r FROM public.irrigation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  SELECT district_id INTO d FROM public.schemes WHERE id = r.scheme_id;
  IF p_actor_district IS NOT NULL AND d IS DISTINCT FROM p_actor_district THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  from_stage := coalesce(r.workflow_stage, 'new');

  IF p_action = 'ASSIGN_DM' THEN
    IF p_actor_role <> 'super_admin' THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    IF from_stage NOT IN ('new','assigned_to_dm') OR r.status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'INVALID_STAGE'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.authority_profiles WHERE id = p_target AND role = 'district_magistrate' AND is_active AND district_id = d) THEN
      RAISE EXCEPTION 'INVALID_TARGET';
    END IF;
    to_stage := 'assigned_to_dm'; new_status := 'under_review';
    UPDATE public.irrigation_requests SET workflow_stage = to_stage, status = new_status, assigned_dm_id = p_target, assigned_at = now() WHERE id = p_request_id;
    notify := 'info|Request under review|Your ' || CASE WHEN coalesce(r.request_category,'water') = 'electricity' THEN 'ticket' ELSE 'request' END || ' is now with the District Magistrate for review.';

  ELSIF p_action = 'ASSIGN_SECTOR' THEN
    IF p_actor_role <> 'district_magistrate' OR r.assigned_dm_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    IF from_stage NOT IN ('dm_approved','sector_assigned') THEN RAISE EXCEPTION 'INVALID_STAGE'; END IF;
    -- The officer must be an active sector-role official of this request's district; their role becomes the sector.
    SELECT role INTO target_role FROM public.authority_profiles
      WHERE id = p_target AND is_active AND district_id = d AND role IN ('municipality','contractor','officer','electricity_officer','operator');
    IF target_role IS NULL THEN RAISE EXCEPTION 'INVALID_TARGET'; END IF;
    to_stage := 'sector_assigned'; new_status := r.status;
    UPDATE public.irrigation_requests SET workflow_stage = to_stage, sector_role = target_role, assigned_officer_id = p_target, sector_assigned_at = now(),
      executed_by = NULL, executed_at = NULL WHERE id = p_request_id;

  ELSIF p_action = 'COMPLETE_WORK' THEN
    -- Named officer when one is assigned; otherwise (rows from before 0005) any officer of the sector role.
    IF r.assigned_officer_id IS NOT NULL THEN
      IF r.assigned_officer_id <> p_actor_id THEN RAISE EXCEPTION 'FORBIDDEN_ACTION'; END IF;
    ELSIF r.sector_role IS DISTINCT FROM p_actor_role THEN RAISE EXCEPTION 'FORBIDDEN_ACTION';
    END IF;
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

  INSERT INTO public.request_workflow_events (request_id, action, from_stage, to_stage, actor_id, actor_name, actor_role, note, subject)
    VALUES (p_request_id, p_action, from_stage, to_stage, p_actor_id, p_actor_name, p_actor_role, p_note, nullif(btrim(p_subject), ''));
  IF notify IS NOT NULL THEN
    INSERT INTO public.notifications (id, recipient_user_id, recipient_role, title, message, type, read)
    VALUES (gen_random_uuid()::text, r.farmer_id, 'farmer', split_part(notify, '|', 2), split_part(notify, '|', 3), split_part(notify, '|', 1), false);
  END IF;
  INSERT INTO public.audit_logs (id, timestamp, actor_user_id, actor_role, actor_name, action, target_entity, target_id, details, ip_address, correlation_id, district_id)
  VALUES (gen_random_uuid()::text, now(), p_actor_id::text, p_actor_role, p_actor_name, 'REQUEST_' || p_action, 'irrigation_request', p_request_id,
          jsonb_build_object('from_stage', from_stage, 'to_stage', to_stage, 'target', p_target, 'target_role', target_role), p_ip, p_correlation_id, d);
  RETURN jsonb_build_object('stage', to_stage, 'status', new_status);
END $$;
REVOKE ALL ON FUNCTION public.portal_workflow_step FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_workflow_step TO service_role;

COMMIT;
-- ROLLBACK: DROP FUNCTION public.portal_workflow_step(text,text,uuid,text,text,text,uuid,text,text,text,text); re-run the function in 0004;
-- ALTER TABLE public.irrigation_requests DROP COLUMN assigned_officer_id; ALTER TABLE public.request_workflow_events DROP COLUMN subject.
