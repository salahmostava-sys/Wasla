-- The login screen loads the client company branding before authentication.
-- Keep anonymous access limited to the exact non-sensitive branding columns
-- requested by dashboardService.getSystemSettings instead of exposing the row.
GRANT SELECT (
  project_name_ar,
  project_name_en,
  project_subtitle_ar,
  project_subtitle_en,
  logo_url,
  updated_at
) ON TABLE public.system_settings TO anon;
