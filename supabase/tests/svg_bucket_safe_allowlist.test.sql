-- Regression (20261021131717): a storage bucket whose only allowed MIME type was
-- image/svg+xml must not keep accepting SVG (20261019120200 skipped it to avoid an
-- empty "any type" list). It gets the safe raster allowlist instead.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select no_plan();

-- ── Allowlist rule used by the migration's UPDATE ───────────────────────────
select is(
  private.svg_free_image_mime_types(array['image/svg+xml']::text[]),
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[],
  'an SVG-only list becomes the safe raster allowlist, never an empty list'
);
select is(
  private.svg_free_image_mime_types(array[' IMAGE/SVG+XML ', 'image/svg+xml']::text[]),
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[],
  'SVG entries are matched case- and whitespace-insensitively'
);
select is(
  private.svg_free_image_mime_types(array['image/png', 'image/svg+xml', 'application/pdf']::text[]),
  array['image/png', 'application/pdf']::text[],
  'a mixed list only loses its SVG entry and keeps its order'
);
select is(
  private.svg_free_image_mime_types(array['image/jpeg', 'application/pdf']::text[]),
  array['image/jpeg', 'application/pdf']::text[],
  'a list without SVG is unchanged'
);
select is(
  private.svg_free_image_mime_types(null::text[]),
  null::text[],
  'an unrestricted (NULL) list is left unchanged'
);
select ok(
  not has_function_privilege('authenticated', 'private.svg_free_image_mime_types(text[])', 'EXECUTE')
    and not has_function_privilege('anon', 'private.svg_free_image_mime_types(text[])', 'EXECUTE'),
  'API roles cannot execute the allowlist helper'
);

-- ── Applied to an SVG-only bucket ───────────────────────────────────────────
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('pgtap-svg-only', 'pgtap-svg-only', true, array['image/svg+xml']::text[]);

update storage.buckets
set allowed_mime_types = private.svg_free_image_mime_types(allowed_mime_types)
where allowed_mime_types is distinct from private.svg_free_image_mime_types(allowed_mime_types);

select is(
  (select allowed_mime_types from storage.buckets where id = 'pgtap-svg-only'),
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[],
  'an SVG-only bucket is restricted to jpeg/png/webp/gif'
);

-- ── Migrated catalog ────────────────────────────────────────────────────────
select is(
  (select count(*)::integer
   from storage.buckets
   where exists (
     select 1 from unnest(allowed_mime_types) as item(mime)
     where lower(btrim(item.mime)) = 'image/svg+xml'
   )),
  0,
  'no storage bucket accepts image/svg+xml uploads'
);
select is(
  (select count(*)::integer
   from storage.buckets
   where allowed_mime_types is not null and cardinality(allowed_mime_types) = 0),
  0,
  'no bucket was left with an empty (any type) allowlist'
);

select * from finish();
rollback;
