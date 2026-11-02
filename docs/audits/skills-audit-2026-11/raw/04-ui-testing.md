# 04 — Browser testing (webapp-testing + playwright-cli)

Date: 2026-11-02 · Server: `preview_start wasla-frontend` (Vite on 5173) from this worktree.

## Environment and limits (read these first)
- **No real sign-in.** Protected pages need `E2E_DASHBOARD_EMAIL/PASSWORD` against the real Supabase project.
  The audit runs no sign-in with real credentials and does not touch production. Supabase was pointed at a placeholder
  (`frontend/.env.local`, untracked and git-ignored, same as the fallback in `playwright.config.ts`).
- So **the inner pages (dashboard, employees, orders, payroll, ...) were not tested in the browser.**
  Every protected route redirects to `/login`, which is the expected behaviour.
- The server API (`npm run dev:server`) was not running, so the login page's `/api/data?path=/rest/v1/system_settings…`
  returned 500. That is environmental: the page fell back to its default name and logged the error.
  Note that it requests that endpoint **twice** (dev StrictMode).
- To cover the inner pages: run `npm run test:ui-review` locally with a test account (on a non-production
  Supabase project), or add a mocked mode to `e2e/ui-review.spec.ts`.

## webapp-testing — the matrix
Python Playwright script (`ui-matrix.json` sits beside this file): 3 routes (`/login`, `/employees` → login, a missing route → login)
× AR/EN × light/dark × 1440×900 / 375×812 = **24 cases**.

| Check | Result |
|---|---|
| `dir`/`lang` | rtl/ar and ltr/en in every case ✔ |
| Dark mode | `html.dark` applied from `localStorage.theme` ✔ |
| Horizontal scroll | 0px in all 24 cases ✔ |
| Fonts | `Noto Sans Arabic` + `Noto Kufi Arabic` only ✔ |
| Text under 12px | 0 ✔ |
| Buttons with no name | 0 ✔ |
| Targets under 44px | desktop: the dark-mode and language buttons (36×36), allowed on a fine pointer; the 13×13 "Remember me" checkbox lives inside a clickable label. On mobile, only the checkbox ✔ |
| Console errors | 3 per page, all from the /api 500 above (environmental) |

Screenshots: `screenshots/login-desktop-ar-light.png`, `login-desktop-en-dark.png`,
`login-mobile-ar-dark.png`, `login-mobile-en-light.png`.

## playwright-cli — the accessibility tree and keyboard
`npx playwright cli` (1.61.1): `open /login` → `snapshot` → `press Tab` ×8 → clicked `Switch to English`.
- Landmarks: `banner`, `main "تسجيل الدخول"`, `complementary "عن مساحة العمل"`, `contentinfo`; one `h1`, then `h2` in the side panel ✔
- Tab order: dark mode → language → email → password → show password → remember me → sign in.
  It reads in RTL order ✔ (the side panel has no interactive elements).
- The language button switches dir/lang/h1 in place ("Sign In") ✔
- **Focus:** `:focus-visible` = true but `outline-style: none` and no ring on every button and field.
  See the P1 items in `03-ui-design.md` and `screenshots/focus-lang.png`, `focus-email.png`.

## impeccable detect (rendered)
`detect http://localhost:5173/login` at 1440×900 and 375×812 → `[]` (no findings).

## test-guard
**Not run:** this audit wrote no test files. The temporary Playwright scripts live in the session's scratchpad,
outside the repo, and are not tests.
