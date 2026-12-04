-- DRAFT — NOT APPLIED. Run AFTER 0001. Replaces one function; no table, column, policy or grant changes. Safe to re-run.
-- Farmer app now writes two kinds of rows into irrigation_requests: request_category 'water' (default) and 'electricity'
-- (tickets: id tkt_*, requested_hours = 1 placeholder, estimated_volume_litres = 0). Changes vs 0001's portal_decide_request:
--   * electricity tickets: APPROVED needs no allocation (hours/volume are stored as NULL, the placeholder 1 h is never treated as water);
--   * notifications use type 'success' (approved) / 'warning' (rejected) for both categories, with category-specific wording;
--   * request_category NULL is treated as 'water'.
-- portal_escalate_request (0001) already has no category filter, so tickets and water requests escalate identically;
-- nothing to change there.
BEGIN;

CREATE OR REPLACE FUNCTION public.portal_decide_request(
  p_request_id text, p_decision text, p_authority_id uuid, p_authority_name text, p_role text,
  p_reason text, p_note text, p_allocated_hours numeric, p_allocated_volume numeric, p_ip text, p_correlation_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.irrigation_requests%ROWTYPE; new_status text; ticket boolean; subject text;
BEGIN
  IF p_decision NOT IN ('APPROVED','REJECTED','REVIEWED_NO_CHANGE') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
  IF p_decision = 'REJECTED' AND coalesce(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  SELECT * INTO r FROM public.irrigation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'ALREADY_DECIDED'; END IF;
  ticket := coalesce(r.request_category, 'water') = 'electricity';
  subject := CASE WHEN ticket THEN 'ticket' ELSE 'request' END;
  IF p_decision = 'APPROVED' AND NOT ticket AND NOT (coalesce(p_allocated_hours, 0) > 0 AND coalesce(p_allocated_volume, 0) > 0) THEN
    RAISE EXCEPTION 'INVALID_ALLOCATION';
  END IF;

  IF p_decision = 'APPROVED' THEN
    new_status := 'approved';
    UPDATE public.irrigation_requests SET status = new_status, decision_reason = p_reason, officer_name = p_authority_name,
      reviewed_at = now(),
      allocated_hours = CASE WHEN ticket THEN NULL ELSE p_allocated_hours END,
      allocated_volume_litres = CASE WHEN ticket THEN NULL ELSE p_allocated_volume END,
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
          jsonb_build_object('previous_status', r.status, 'new_status', new_status, 'category', coalesce(r.request_category, 'water')), p_ip, p_correlation_id,
          (SELECT district_id FROM public.schemes WHERE id = r.scheme_id));

  RETURN jsonb_build_object('status', new_status, 'decision', p_decision);
END $$;
REVOKE ALL ON FUNCTION public.portal_decide_request FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_decide_request TO service_role;

COMMIT;
-- ROLLBACK: re-run section 7 of 0001_authority_portal.sql (it replaces this function with the previous version).
