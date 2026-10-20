-- Regression (20261019120200): no storage bucket accepts SVG uploads, and the avatars
-- bucket (profile avatars and company logos) keeps its raster image types.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select no_plan();

select is(
  (select count(*)::integer
   from storage.buckets
   where allowed_mime_types @> array['image/svg+xml']::text[]),
  0,
  'no storage bucket accepts image/svg+xml uploads'
);

select ok(
  not exists (select 1 from storage.buckets where id = 'avatars')
    or (select allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']::text[]
          and cardinality(allowed_mime_types) > 0
        from storage.buckets where id = 'avatars'),
  'avatars bucket keeps an explicit raster image allowlist'
);

select * from finish();
rollback;
