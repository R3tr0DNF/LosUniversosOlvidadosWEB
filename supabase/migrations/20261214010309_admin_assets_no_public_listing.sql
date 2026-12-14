-- Public buckets serve files by URL without an objects SELECT policy.
-- Remove anonymous listing of draft and unpublished admin uploads.
drop policy if exists "public can read published admin assets" on storage.objects;
