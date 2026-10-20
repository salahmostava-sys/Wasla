-- Reject SVG uploads in storage buckets (avatars, which also stores company logos).
--
-- 20260327120001_avatars_allow_svg_mime.sql and 20260504000002_fix_logo_upload.sql
-- added image/svg+xml to the public avatars bucket. A public SVG can carry script and
-- is served from the project storage origin, so new SVG uploads are no longer
-- accepted. This only edits bucket configuration (storage.buckets.allowed_mime_types):
-- every other MIME type, the size limit, and all stored objects are left untouched.
-- A bucket whose list would become empty is skipped: Storage treats an empty list as
-- "any type", which would widen it instead.
BEGIN;

UPDATE storage.buckets
SET allowed_mime_types = array_remove(allowed_mime_types, 'image/svg+xml')
WHERE allowed_mime_types @> ARRAY['image/svg+xml']::text[]
  AND cardinality(array_remove(allowed_mime_types, 'image/svg+xml')) > 0;

COMMIT;
