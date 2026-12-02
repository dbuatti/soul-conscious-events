-- Restrict public reads of events to approved, non-deleted rows.
--
-- Previously `events_select_policy` was `USING (true)`, so anon/authenticated
-- could read pending, rejected and soft-deleted events directly via the REST
-- API (bypassing the app's filters). The app only ever displays approved
-- events, but the policy leaked them to anyone with the anon key.
--
-- New shape:
--   * public (anon + authenticated): only approved, non-deleted events.
--   * owners: their own rows (so a submitter can still open their pending
--     submission / edit it).
--   * admins: everything (via events_admin_all, FOR ALL).
--
-- Safe to re-run.

DROP POLICY IF EXISTS "events_select_policy" ON public.events;
CREATE POLICY "events_select_policy" ON public.events
  FOR SELECT
  USING (approval_status = 'approved' AND is_deleted = false);

DROP POLICY IF EXISTS "events_owner_select" ON public.events;
CREATE POLICY "events_owner_select" ON public.events
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- events_admin_all (FOR ALL, admins) and the insert/update/delete policies
-- remain unchanged.
