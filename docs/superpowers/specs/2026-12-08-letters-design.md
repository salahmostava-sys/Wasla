# نماذج الخطابات (Letter templates) — design

Date: 2026-12-08 · Branch: `worktree-letters-templates` (off `origin/main` b74ae38a)

## Intent

Wasla's owner saw a competitor (onedashi) offering ready-made official letters "with your company identity" and wants the same in Wasla, in Wasla's identity (blue, Noto fonts, `DESIGN.md`). An HR user picks a template, picks a rider/employee (or types the data), gets an editable Arabic letter on the company letterhead with the stamp and manager signature, and prints it or downloads a PDF. Every letter that leaves the building is numbered and recorded.

onedashi's `/letters` URL turned out to be a marketing page with no template detail, so the feature list in the task brief is the spec; template field lists below marked *(our call)* are ours.

## Goals

- New page **نماذج الخطابات** at `/letters`, sidebar group HR, permission key `letters`.
- Six templates: traffic authorization, dues receipt acknowledgement, leave-start acknowledgement, return-to-work, email approval (to whom it may concern), blank letter.
- Autofill from the `employees` row (name, name_en, national_id = iqama/ID, nationality, phone, email, job_title, join_date) or manual entry.
- Common letter fields: date (Gregorian, Hijri shown beside it), auto number, recipient (الجهة), salutation (التحية), subject (العنوان), body.
- Body generated from the data and freely editable.
- Print, PDF download, save; a **المحفوظة** tab listing past letters with re-print / PDF / open.
- Letterhead: logo, CR number and the rest of the existing bilingual header, plus **new**: manager name, manager title, stamp image, signature image. Missing letterhead data → warning banner linking to Settings › بيانات المنشأة.
- Deep link `/letters?employee=<id>&template=<key>` so the rebuilt employee profile can add a "خطاب" button after both branches merge.

## Non-goals

- User-editable or user-created templates stored in the DB (approach B, rejected — see Approaches). "Save as my template" may come later.
- English letter bodies. Letter text is Arabic; UI chrome is bilingual via `t()`.
- Electronic signature workflows / approvals before printing.
- The "خطاب" button on the employee profile itself (the other session owns `EmployeeProfile.tsx`).
- Touching `frontend/modules/employees/components/EmployeeProfile.tsx` or the soft-surface redesign files.

## Anti-goals

- A stamped letter can leave the system without a number or a record → fails the point of the feature.
- Stamp/signature images reachable by anyone with a URL (public bucket) → enables forgery.
- Any employee/user-entered value reaching the printed HTML unescaped.
- Rebuilding the letterhead; it must extend `documentBranding.ts` / `useCompanyBranding`.

## Constraints (from the codebase)

- Single-tenant database: `employee_in_my_company()` is just `EXISTS employees`, branding = first `trade_registers` row by `created_at`. Numbering is therefore global per year.
- RLS must use `public.has_permission('<page>', 'view'|'write'|'delete')` plus `public.is_active_user(auth.uid())`, not `has_role`-only (security audit run-5 root cause).
- `get_company_branding()` lives as `private.get_company_branding()` (SECURITY DEFINER) behind a `public` SECURITY INVOKER wrapper; changing its return type means dropping and recreating both.
- Existing letterhead: `frontend/shared/lib/documentBranding.ts` (`CompanyBranding`, `buildCompanyHeaderHtml`, `buildCompanyFooterHtml`), `frontend/shared/hooks/useCompanyBranding.ts`. Logo comes from `system_settings.logo_url` (public `avatars` bucket). **There is no stamp, signature or manager field anywhere today** — `buildSalarySlipHTML.ts` only has blank signature lines.
- Organization info editing: `frontend/modules/settings/components/CompanySettingsContent.tsx` via `settingsHubService.getTradeRegisterForSettings / updateTradeRegister / createTradeRegister`.
- PDF pattern to copy: `frontend/modules/salaries/lib/generateSalarySlipBlob.ts` (`loadJsPdf` + `pdf.html(container)`; html2canvas raster, so Arabic shaping is correct). Print pattern: `frontend/shared/lib/printing.ts`.
- UI: shared `Card` (`shared/components/ui/card.tsx`), `SummaryMetricCard`, `ds-section` class, design tokens only — no raw Tailwind palette classes (`DESIGN.md` contract tests).
- i18n: `t()` keys in a new `frontend/app/i18n/letters.ts` (`[key, ar, en]` tuples like `leaves.ts`), registered in `frontend/app/i18n/index.ts`.
- Do not use PowerShell `-replace` on `.tsx`; do not run `npm audit fix --force`.

## Approaches

- **A — templates in code (chosen by the user).** Each template is a TS definition: key, `t()` title key, its extra fields, and a pure `buildBody(data)` returning Arabic text. Saved letters store a full snapshot. Smallest, fully unit-testable, titles/labels get `t()` keys. Changing a template's wording for everyone needs a code change; per-letter wording is free to edit and the blank template covers anything else.
- **B — templates in DB with `{{placeholders}}`**, seeded with the six, editable in settings. Flexible per company, but roughly double the work (template editor, placeholder validation, another RLS'd table) and seeded DB text can't use `t()`. Rejected for now.
- **Print/PDF auto-saves (chosen by the user)** vs. separate save button: every printed/downloaded letter gets a DB-allocated number and a row; the cost is that "trial" prints also consume a number.

## Design

### Data model (migration `supabase/migrations/20261208100000_letters.sql`)

> **Implementation note (2026-12-08):** items 1 and 3 were replaced by a single-row `public.company_letterhead` table (`manager_name, manager_title, stamp_path, signature_path`), because `trade_registers` has column-level SELECT grants (B7) and is read through dedicated RPCs. `get_company_branding()` is unchanged.

1. ~~Letterhead columns on `trade_registers`~~ (superseded, see note): `manager_name text`, `manager_title text`, `stamp_path text`, `signature_path text` (storage object paths, not URLs).
2. **Private bucket `company-letterhead`** (public = false, 1 MB, png/jpeg/webp). Storage policies: INSERT/UPDATE/DELETE require `is_active_user` + `has_permission('settings','write')`; SELECT requires `is_active_user` + (`has_permission('letters','view')` OR `has_permission('settings','view')`).
3. **`get_company_branding()`** recreated (private definer + public invoker wrapper, same grants) to also return `manager_name, manager_title, stamp_path, signature_path`.
4. **`public.letter_counters`** `(year int primary key, last_value int not null)`. No client grants; written only by the trigger (SECURITY DEFINER in `private`).
5. **`public.letters`**:
   - `id uuid pk default gen_random_uuid()`
   - `letter_number text not null unique` — set by trigger, format `YYYY/NNNN`
   - `letter_year int not null`, `letter_seq int not null`
   - `template_key text not null check (template_key in ('traffic_authorization','dues_receipt','leave_start','return_to_work','email_approval','blank'))`
   - `employee_id uuid null references employees(id) on delete set null`
   - `letter_date date not null`
   - `recipient text`, `salutation text`, `subject text not null`, `body text not null`
   - `fields jsonb not null default '{}'` — template field values + the employee data snapshot used (so the letter re-prints identically even if the employee row changes)
   - `letterhead jsonb not null` — snapshot taken at first save: manager name, manager title, `stamp_path`, `signature_path` *(our call, from builder check)*. Re-printing an old letter uses this snapshot, never the live letterhead, so a manager change can't put the new manager's signature on an old letter. Company name/CR/logo header stays live (low risk, and the logo is in a public bucket anyway).
   - `status text not null default 'active' check (status in ('active','cancelled'))`
   - `printed_at timestamptz null`, `printed_by uuid null` — set on the first print/PDF. **Once set, the letter is locked (user decision):** a BEFORE UPDATE trigger rejects any change to `template_key, employee_id, letter_date, recipient, salutation, subject, body, fields, letterhead` when `OLD.printed_at IS NOT NULL`; only `status → 'cancelled'` (and `updated_*`) may change. `printed_at` itself can only go from null to a value.
   - `source_letter_id uuid null references letters(id)` — set by "نسخ كخطاب جديد" so a corrected letter points back to the one it replaces.
   - `created_at/created_by/updated_at/updated_by` (same defaults/trigger conventions as other tables)
   - Index on `(created_at desc)` and `employee_id`.
   - **BEFORE INSERT trigger** `private.assign_letter_number()`: `year := extract(year from new.letter_date)`; `INSERT INTO letter_counters(year,last_value) VALUES (year,1) ON CONFLICT (year) DO UPDATE SET last_value = letter_counters.last_value + 1 RETURNING last_value` → sets `letter_year`, `letter_seq`, `letter_number := year || '/' || lpad(seq::text, 4, '0')`. Client-supplied numbers are overwritten. Row-level conflict upsert is atomic, so concurrent saves never collide. A BEFORE UPDATE guard keeps `letter_number/letter_year/letter_seq` immutable.
   - RLS: SELECT `is_active_user` + `has_permission('letters','view')`; INSERT/UPDATE `… 'write'`; no DELETE policy (letters are cancelled, never deleted, so numbers stay accounted for).
6. Regenerate/patch `frontend/services/supabase/types.ts` for the new table/columns/RPC.

### Permissions & navigation

- `PERMISSION_PAGE_ENTRIES` += `{ key: 'letters', labelAr: 'نماذج الخطابات', labelEn: 'Letter templates' }`; HR group in `usersAndPermissions.ts` += `'letters'`; `DEFAULT_PERMISSIONS` in `usePermissions.ts`: each role gets `letters` = its `leaves` flags.
- **Deploy-day access (our call, offered to the user, not objected to):** since `20261104120000` removed the role-template fallback, `has_permission('letters', …)` is false without an explicit `user_permissions` row (Super Admin excepted). The migration therefore inserts, for every user who has a `leaves` row and no `letters` row, a `letters` row copying `can_view/can_edit/can_delete` from `leaves` (match the exact `user_permissions` column names and the insert pattern of `20261104120000`). Anyone who can edit leaves can therefore issue stamped letters; admins can narrow it in the permissions matrix.
- `routesManifest.ts`: `{ id: 'letters', titleAr: 'نماذج الخطابات', titleEn: 'Letter templates', group: 'hr', path: '/letters', permission: routePermission('letters'), sidebar: true }`; `routeChunks.ts` lazy import; sidebar icon (lucide `FileSignature` or the closest one the sidebar already imports from).
- `usePermissions('letters')`: view → page + saved tab; write → create/print/PDF/edit/cancel. Users without write see saved letters and can re-print/PDF existing ones (re-printing doesn't create rows).

### Module layout (`frontend/modules/letters/`)

- `lib/letterTemplates.ts` — the six definitions + `buildLetterBody(templateKey, data)`; pure.
- `lib/letterNumber.ts` — `formatLetterNumber(year, seq)`, `parseLetterNumber`, `PENDING_NUMBER` placeholder shown before first save.
- `lib/letterDates.ts` — Gregorian + Hijri (Umm al-Qura via `Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura')`) formatting.
- `lib/buildLetterHTML.ts` — full standalone A4 HTML: `buildCompanyHeaderHtml(branding)` on top, number/date block, recipient + salutation, subject, body (escaped, newlines → `<br>`), closing, manager name/title with signature image and stamp image overlapping, `buildCompanyFooterHtml`. Every interpolated value through `escapeHtml`; image `src` must be `data:image/(png|jpeg|webp);base64,` or the logo URL already accepted by `documentBranding`.
- `lib/letterPdf.ts` — `generateLetterPdfBlob(html)` modelled on `generateSalarySlipBlob`.
- `lib/letterheadStatus.ts` — returns which letterhead pieces are missing (name, CR, logo, manager name, manager title, stamp, signature).
- `services/letterService.ts` (in `frontend/services/`) — list (paged, search by number/employee/subject, filter template/status/date range), get, create (returns row with number), update, cancel; employee lookup for autofill; signed-URL → data-URL loader for stamp/signature (data URLs avoid html2canvas CORS taint and expiring links in the saved PDF).
- `hooks/useLetterEditor.ts` — form state, autofill, "body edited manually" flag, save-before-print flow.
- `hooks/useLettersList.ts`, `hooks/useLetterhead.ts` (wraps `useCompanyBranding` + images).
- `pages/LettersPage.tsx`, `components/LetterEditor.tsx`, `components/TemplatePicker.tsx`, `components/LetterPreview.tsx`, `components/SavedLettersTable.tsx`, `components/LetterheadWarning.tsx`.

### Templates *(field lists our call)*

Common to all: letter date, recipient (default per template), salutation (default «السلام عليكم ورحمة الله وبركاته»), subject (default per template), employee (picker or manual: name, ID/iqama number, nationality, job title, phone).

| key | title | extra fields | autofill beyond employee row |
|---|---|---|---|
| `traffic_authorization` | تفويض مراجعة المرور | إدارة المرور بمنطقة, الغرض من المراجعة, مدة التفويض (أيام), رقم لوحة المركبة (optional) | plate from the employee's open `vehicle_assignments` row |
| `dues_receipt` | إقرار استلام مستحقات | المبلغ, وصف المستحقات/الفترة, طريقة الاستلام | — |
| `leave_start` | إقرار بدء إجازة | تاريخ بدء الإجازة, تاريخ العودة المتوقع, العهدة المسلّمة, التعهدات | dates from the latest approved `leave_requests` row; custody = assigned vehicle plate |
| `return_to_work` | مباشرة عمل | تاريخ المباشرة, فترة الإجازة, العهدة المستلمة | dates from the latest approved leave; custody = assigned vehicle |
| `email_approval` | اعتماد بريد إلكتروني | البريد الإلكتروني, الغرض | email from `employees.email`; recipient default «لمن يهمه الأمر» |
| `blank` | خطاب فارغ | — (subject + body only) | — |

Body text is generated from the current data until the user types into the body; after that, data changes no longer overwrite it and a "إعادة توليد النص" button restores the generated text (with confirm). Missing values render as a visible `………` placeholder in the preview so gaps are obvious before printing.

### Page UX

Header with title + count tiles (`SummaryMetricCard`: letters this month, total, cancelled). Two tabs: **خطاب جديد** and **المحفوظة**.

```
┌ LetterheadWarning (only if pieces missing) → «أكمل بيانات المنشأة» link ┐
├──────────── form (Card, start side) ─────┬──── live A4 preview ─────────┤
│ Template tiles (6)                       │ iframe srcdoc = same HTML    │
│ Employee: [combobox] | «إدخال يدوي»      │ that prints / becomes PDF    │
│ Template fields                          │ number shows «يُحدَّد عند    │
│ Date · Recipient · Salutation · Subject  │ الحفظ» until saved           │
│ Body (textarea) · «إعادة توليد النص»     │                              │
│ [طباعة] [تنزيل PDF] [حفظ]                 │                              │
└──────────────────────────────────────────┴──────────────────────────────┘
```

- **Print / PDF** on an unsaved letter: insert → get number → mark `printed_at` → render with number → print/PDF. **Save** alone inserts without `printed_at`; a saved-but-never-printed letter stays editable in place (same number). The first print/PDF of a saved letter writes any pending edits, then sets `printed_at`.
- **Printed letters are read-only (user decision).** Opening one shows the editor locked with a «مطبوع — لا يمكن التعديل» notice and two actions: «نسخ كخطاب جديد» (copies everything into a new unsaved draft with `source_letter_id`; gets a new number when saved/printed) and «إلغاء الخطاب». Re-printing / PDF of a printed letter is always allowed and creates no row. "خطاب جديد" resets the editor.
- Requires `write`; buttons disabled with tooltip-free visible reason for view-only users.
- **المحفوظة**: table (number, date, template, employee, subject, created by, status) with search, template/status filters, date range; row actions: open, print, PDF, cancel (confirm). Cancelled letters print with a «ملغى» watermark.
- Narrow screens: preview collapses under the form behind a «معاينة» toggle.

### Settings: بيانات المنشأة

New component `frontend/modules/settings/components/LetterheadSettingsSection.tsx` — "الخطابات الرسمية": manager name, manager title, stamp upload, signature upload (png with transparency recommended; preview + replace). Mounted from `CompanySettingsContent.tsx` with a one-line change *(our call: keeps the diff to that file minimal; the soft-surface branch does not touch settings files, checked 2026-12-08)*. Same validate/upload pattern as the logo but to the private bucket via new `settingsHubService.uploadLetterheadImage / getLetterheadImageUrl`. **Uploads always go to a new versioned path** (`stamp-<timestamp>.png`) and old objects are never overwritten or deleted, so saved letters' snapshot paths keep resolving *(our call)*. "Remove" clears the column only.

### Tests (vitest)

- `letterTemplates.test.ts`: each template fills every field into the body; missing values produce the placeholder; manual-entry data works without an employee.
- `useLetterEditor` / editor tests: printed letter renders locked; «نسخ كخطاب جديد» produces an unsaved draft with `source_letter_id` and no number.
- `letterNumber.test.ts`: `formatLetterNumber(2026, 7) === '2026/0007'`, 5-digit seq not truncated, parse round-trip.
- `buildLetterHTML.test.ts`: `<script>`/`<img onerror>` in name, body, subject, recipient, manager name come out escaped; newlines → `<br>`; non-data/unsafe image src rejected; stamp/signature omitted when absent.
- `letterDates.test.ts`: Hijri + Gregorian formatting for a fixed date.
- `letterheadStatus.test.ts`.
- Light component tests: page renders tabs, permission-denied state, warning banner visible when stamp missing.
- `routesManifest`/`routeChunks`/permission-page tests updated; i18n `referencedKeys` test passes.

## Left to the builder

- Exact Arabic wording of each template body (formal MSA, Saudi HR style) — keep each in one place in `letterTemplates.ts`.
- Sidebar icon choice, table component choice (reuse whatever `LeavesPage` uses).
- Whether `types.ts` is regenerated or hand-patched (match how recent migrations did it).
- Applying the migration to a database is **not** part of this branch; PR only. Production deploy follows `wasla_production_deploy_runbook`.
