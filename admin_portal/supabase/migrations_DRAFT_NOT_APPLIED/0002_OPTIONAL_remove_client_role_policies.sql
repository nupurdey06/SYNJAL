-- DRAFT — NOT APPLIED. OPTIONAL, needs explicit approval: it changes EXISTING policies.
-- Finding (live policy export): two policies grant access based on user_profiles.role, which the shipped farmer app
-- (and anyone holding the anon key, via mobile_user_profiles_all USING true / WITH CHECK true) can set freely:
--   audit_logs.admin_audit_logs            SELECT  if user_profiles.role = 'admin'
--   farmer_profiles.officer_scheme_access  ALL     if role in ('officer','admin')
--   irrigation_requests.officer_request_review ALL if role in ('officer','admin')
-- So any signed-in user can make themselves 'admin' and read the audit log. The portal does not use these policies
-- (it reads through the service role). The mobile app is unaffected by dropping them: its access comes from the mobile_*_all policies.
-- The two officer_* policies add nothing beyond mobile_*_all (already true for anon + authenticated), so only audit_logs matters today.
--
-- BEFORE APPLYING: confirm no existing admin tooling relies on admin_audit_logs (audit_logs has 0 rows).
BEGIN;
DROP POLICY IF EXISTS admin_audit_logs ON public.audit_logs;
COMMIT;
-- ROLLBACK:
-- CREATE POLICY admin_audit_logs ON public.audit_logs FOR SELECT TO public USING (EXISTS (SELECT 1 FROM user_profiles up WHERE up.auth_user_id = auth.uid() AND up.role = 'admin'));
-- Deliberately NOT dropping officer_scheme_access / officer_request_review: they are redundant with the mobile policies, and the
-- real fix is removing the mobile policies' anon write access, which waits for mobile v1.1.0.
