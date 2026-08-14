CREATE POLICY "Anon can manage complaints" ON public.complaints FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can manage audit_log" ON public.audit_log FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can manage chat_messages" ON public.chat_messages FOR ALL TO anon USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.complaints TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.audit_log TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_messages TO anon;