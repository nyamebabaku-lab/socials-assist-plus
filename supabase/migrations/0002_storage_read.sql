-- Storage deletes need a SELECT policy to find the file first; without it, removing a library file silently did nothing.
create policy "socialsplus read" on storage.objects for select to authenticated
  using (bucket_id = 'socialsplus' and socialsplus.is_member(((storage.foldername(name))[1])::uuid));
