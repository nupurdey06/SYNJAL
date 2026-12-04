-- Manual rollback for 0001_authority_portal.sql. Run ONLY if you need to undo it. It removes portal objects only;
-- farmer data and farmer tables are untouched. Review before running: it drops the portal's own tables and the columns it added.
BEGIN;
DROP FUNCTION IF EXISTS public.portal_decide_request(text, text, uuid, text, text, text, text, numeric, numeric, text, text);
DROP FUNCTION IF EXISTS public.portal_escalate_request(text, smallint, text, timestamptz, timestamptz);
DROP TRIGGER IF EXISTS audit_logs_append_only ON public.audit_logs;
DROP TRIGGER IF EXISTS audit_logs_no_truncate ON public.audit_logs;
DROP FUNCTION IF EXISTS public.prevent_audit_log_mutation();
DROP TABLE IF EXISTS public.scheduled_pump_slots, public.request_escalations, public.request_reviews, public.authority_assignments, public.role_permissions;
ALTER TABLE public.irrigation_requests
  DROP COLUMN IF EXISTS request_category, DROP COLUMN IF EXISTS appeal_details, DROP COLUMN IF EXISTS review_note,
  DROP COLUMN IF EXISTS authority_officer_id, DROP COLUMN IF EXISTS escalation_level, DROP COLUMN IF EXISTS escalated_to_role,
  DROP COLUMN IF EXISTS sla_l1_due_at, DROP COLUMN IF EXISTS sla_l2_due_at, DROP COLUMN IF EXISTS escalated_at;
ALTER TABLE public.audit_logs DROP COLUMN IF EXISTS district_id, DROP COLUMN IF EXISTS ip_address, DROP COLUMN IF EXISTS correlation_id;
DROP TABLE IF EXISTS public.authority_profiles;
COMMIT;
