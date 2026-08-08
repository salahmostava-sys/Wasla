-- Traffic violations are stored as `external_deductions` rows with type = 'fine'.
-- Until now the only violation-specific detail was packed into the free-text `note`
-- (e.g. "مخالفة مرورية - لوحة: 5504 أ د — مكان: جدة - ابريل"), which meant the ticket
-- number, time, official description and vehicle brand had nowhere to live at all, and
-- the plate/city could not be filtered or sorted on without re-parsing prose.
--
-- These columns give the fields printed on an official violations report a real home so
-- the register can be imported from the traffic-authority Excel export and displayed as
-- a proper table. All are nullable: rows created through the manual form (and every row
-- that predates this migration) simply leave them empty, and the UI keeps falling back
-- to parsing `note` for those.
ALTER TABLE public.external_deductions
  ADD COLUMN IF NOT EXISTS violation_number text,
  ADD COLUMN IF NOT EXISTS violation_time text,
  ADD COLUMN IF NOT EXISTS violation_city text,
  ADD COLUMN IF NOT EXISTS violation_description text,
  ADD COLUMN IF NOT EXISTS violation_plate_number text,
  ADD COLUMN IF NOT EXISTS violation_vehicle_brand text;

COMMENT ON COLUMN public.external_deductions.violation_number IS
  'رقم المخالفة الرسمي كما يظهر في تقرير الجهة المرورية — يُستخدم لمنع تكرار الاستيراد';
COMMENT ON COLUMN public.external_deductions.violation_time IS
  'وقت المخالفة كنص كما ورد في التقرير المصدر (قد يكون فارغاً أو "0:00")';
COMMENT ON COLUMN public.external_deductions.violation_plate_number IS
  'رقم اللوحة كما ورد في تقرير المخالفة — يبقى صحيحاً حتى لو أُعيد تعيين المركبة لاحقاً';

-- Re-importing the same report must not duplicate rows. Partial, so the many existing
-- and manually-entered rows with no ticket number are unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS external_deductions_violation_number_key
  ON public.external_deductions (violation_number)
  WHERE violation_number IS NOT NULL;
