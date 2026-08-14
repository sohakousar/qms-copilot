CREATE POLICY "complaint docs read" ON storage.objects FOR SELECT TO authenticated, anon USING (bucket_id = 'complaint-documents');
CREATE POLICY "complaint docs insert" ON storage.objects FOR INSERT TO authenticated, anon WITH CHECK (bucket_id = 'complaint-documents');
CREATE POLICY "complaint docs update" ON storage.objects FOR UPDATE TO authenticated, anon USING (bucket_id = 'complaint-documents') WITH CHECK (bucket_id = 'complaint-documents');
CREATE POLICY "complaint docs delete" ON storage.objects FOR DELETE TO authenticated, anon USING (bucket_id = 'complaint-documents');