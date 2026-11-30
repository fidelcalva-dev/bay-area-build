-- Signed-in-only reads -> active staff
DROP POLICY IF EXISTS "Authenticated users can read material_weight_reference" ON public.material_weight_reference;
CREATE POLICY "Staff can read material_weight_reference" ON public.material_weight_reference FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Authenticated users can read ai entry events" ON public.ai_entry_events;
CREATE POLICY "Staff can read ai entry events" ON public.ai_entry_events FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Authenticated users can view routing rules" ON public.lead_routing_rules;
CREATE POLICY "Staff can view routing rules" ON public.lead_routing_rules FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Authenticated users can manage locations" ON public.seo_locations_registry;
CREATE POLICY "Staff can manage locations" ON public.seo_locations_registry FOR ALL TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Allow authenticated reads on ai_entry_sessions" ON public.ai_entry_sessions;
CREATE POLICY "Staff can read ai_entry_sessions" ON public.ai_entry_sessions FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

-- Public catalog reads: only non-hidden offers publicly
DROP POLICY IF EXISTS "Anyone can read material offers" ON public.customer_material_offers;
CREATE POLICY "Anyone can read visible material offers" ON public.customer_material_offers FOR SELECT USING (is_hidden = false);
CREATE POLICY "Staff can read all material offers" ON public.customer_material_offers FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Anyone can read category visibility" ON public.customer_category_visibility;
CREATE POLICY "Anyone can read category visibility for known customer types" ON public.customer_category_visibility FOR SELECT USING (customer_type IS NOT NULL AND category_code IS NOT NULL);

-- Server-only logs: service role bypasses RLS; remove browser inserts
DROP POLICY IF EXISTS "Service can insert health snapshots" ON public.system_health_snapshot;
DROP POLICY IF EXISTS "Service can insert health events" ON public.system_health_events;
DROP POLICY IF EXISTS "Service insert visitor_profiles" ON public.visitor_profiles;
DROP POLICY IF EXISTS "Service insert visitor_sessions" ON public.visitor_sessions;
DROP POLICY IF EXISTS "Service can insert assessment assets" ON public.media_assessment_assets;
DROP POLICY IF EXISTS "Edge functions can insert errors" ON public.system_errors;
DROP POLICY IF EXISTS "Service can insert logs" ON public.google_events_log;
CREATE POLICY "Users can insert own google logs" ON public.google_events_log FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- Public website submissions: bounded, validated rows
DROP POLICY IF EXISTS "Anon can insert ai_chat_sessions" ON public.ai_chat_sessions;
CREATE POLICY "Visitors can start ai_chat_sessions" ON public.ai_chat_sessions FOR INSERT WITH CHECK (
  lead_id IS NULL AND customer_id IS NULL AND (session_token IS NULL OR length(session_token) <= 200)
  AND coalesce(pg_column_size(context_json), 0) <= 20000);

DROP POLICY IF EXISTS "Anon can insert ai_chat_messages" ON public.ai_chat_messages;
CREATE POLICY "Visitors can add ai_chat_messages" ON public.ai_chat_messages FOR INSERT WITH CHECK (
  role IN ('user','assistant','system') AND length(message_text) BETWEEN 1 AND 20000);

DROP POLICY IF EXISTS "Anyone can insert ai entry events" ON public.ai_entry_events;
CREATE POLICY "Visitors can log ai entry events" ON public.ai_entry_events FOR INSERT WITH CHECK (
  length(action_type) BETWEEN 1 AND 100 AND coalesce(pg_column_size(metadata), 0) <= 10000);

DROP POLICY IF EXISTS "Allow anonymous inserts on ai_entry_sessions" ON public.ai_entry_sessions;
CREATE POLICY "Visitors can log ai_entry_sessions" ON public.ai_entry_sessions FOR INSERT WITH CHECK (
  (session_id IS NULL OR length(session_id) <= 200) AND coalesce(pg_column_size(events), 0) <= 20000);

DROP POLICY IF EXISTS "Anyone can create conversations" ON public.chat_conversations;
CREATE POLICY "Visitors can create conversations" ON public.chat_conversations FOR INSERT WITH CHECK (
  handled_by IS NULL AND handled_at IS NULL AND lead_id IS NULL
  AND coalesce(pg_column_size(context_json), 0) <= 20000);

DROP POLICY IF EXISTS "Anyone can insert messages" ON public.chat_messages;
CREATE POLICY "Visitors can add chat messages" ON public.chat_messages FOR INSERT WITH CHECK (
  role IN ('user','assistant','system') AND length(content) BETWEEN 1 AND 20000);

DROP POLICY IF EXISTS "Anyone can submit contractor application" ON public.contractor_applications;
CREATE POLICY "Visitors can submit contractor application" ON public.contractor_applications FOR INSERT TO anon, authenticated WITH CHECK (
  coalesce(status, 'pending') IN ('pending','new','submitted') AND customer_id IS NULL AND pricing_tier IS NULL
  AND reviewed_by IS NULL AND reviewed_at IS NULL
  AND length(company_name) BETWEEN 1 AND 300 AND length(contact_name) BETWEEN 1 AND 200
  AND length(email) BETWEEN 3 AND 320 AND length(phone) BETWEEN 7 AND 40);

DROP POLICY IF EXISTS "Anyone can create drafts" ON public.quote_drafts;
CREATE POLICY "Visitors can create drafts" ON public.quote_drafts FOR INSERT WITH CHECK (
  (zip IS NULL OR zip ~ '^[0-9]{5}$') AND (email IS NULL OR length(email) <= 320) AND (phone IS NULL OR length(phone) <= 40));

DROP POLICY IF EXISTS "Allow anon insert quote_sessions" ON public.quote_sessions;
CREATE POLICY "Visitors can start quote_sessions" ON public.quote_sessions FOR INSERT TO anon WITH CHECK (
  lead_id IS NULL AND customer_id IS NULL AND quote_id IS NULL AND session_token IS NOT NULL AND length(session_token) <= 200);

DROP POLICY IF EXISTS "Allow anon insert quote_line_items" ON public.quote_line_items;
CREATE POLICY "Visitors can add quote_line_items" ON public.quote_line_items FOR INSERT TO anon WITH CHECK (
  coalesce(quantity, 1) BETWEEN 1 AND 20 AND notes_internal IS NULL);

DROP POLICY IF EXISTS "Anyone can create waste vision analyses" ON public.waste_vision_analyses;
CREATE POLICY "Visitors can create waste vision analyses" ON public.waste_vision_analyses FOR INSERT WITH CHECK (
  hazard_reviewer_id IS NULL AND hazard_review_notes IS NULL AND coalesce(applied_to_quote, false) = false
  AND coalesce(image_count, 0) BETWEEN 0 AND 20);

DROP POLICY IF EXISTS "Anon users can insert crm_errors" ON public.crm_errors;
CREATE POLICY "Visitors can report crm_errors" ON public.crm_errors FOR INSERT TO anon WITH CHECK (
  coalesce(resolved, false) = false AND length(action) <= 200 AND length(error_message) <= 5000);

DROP POLICY IF EXISTS "Allow anon insert lead_source_events" ON public.lead_source_events;
CREATE POLICY "Visitors can log lead_source_events" ON public.lead_source_events FOR INSERT TO anon WITH CHECK (
  lead_id IS NULL AND length(event_name) BETWEEN 1 AND 100 AND coalesce(pg_column_size(event_payload_json), 0) <= 10000);
