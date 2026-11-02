# 03 — UI, colour, type and consistency (impeccable audit + web-design-guidelines + frontend-ui-engineering)

Date: 2026-11-02 · Audit only.

## How each skill ran
- **impeccable `audit`**: `impeccable context` (frontend; DESIGN.md inherited from the root, **no PRODUCT.md**).
  The detector ran on the source (`detect app modules shared`: 0 findings; regex-only on .tsx/.css, so this
  undercounts) and on the rendered page (`detect http://localhost:5173/login` at 1440×900 and 375×812: 0 findings).
  The repo's own check, `npm run audit:ui`, also ran (it is the project-specific detector for DESIGN.md).
- **web-design-guidelines**: rules fetched fresh from vercel-labs/web-interface-guidelines and applied by grep across
  `frontend/{app,modules,shared}`, plus a manual pass over the login page.
- **agent-skills:frontend-ui-engineering**: its red-flag list (size, inline styles, raw colours, states, focus).

## impeccable — Audit Health Score

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | **2** | Keyboard focus is invisible on Button/Checkbox/Radio/Switch and text fields (verified in the browser) |
| 2 | Performance | 3 | `transition-all` = 0; animations use transform/opacity; one `switch.tsx:78` animates margin |
| 3 | Theming | 3 | Strong token system plus contract tests; 216 arbitrary values; the login placeholder is overridden |
| 4 | Responsive | 3 | No horizontal scroll at 375; touch targets grow on coarse pointers; the inner pages were not tested |
| 5 | Implementation integrity | 3 | A coherent "dispatch board" system; dead CSS from the old design remains |
| **Total** | | **14/20** | **Good**: fix accessibility first |

**Implementation Integrity verdict: Pass.** The implementation expresses a product-specific system: a royal-blue rail, Noto Sans/Kufi Arabic
(confirmed in the browser for both languages), contract tests on contrast and fonts, and a DESIGN.md that wins over the rest.
The remaining drift is legacy CSS (`.glass-card`, `.ambient-glow-orb`, `.card-lift`) that is no longer referenced.

## Findings by severity

### [P1] Keyboard focus is invisible on the shared buttons and controls (WCAG 2.4.7 Focus Visible)
- **Location:** `frontend/shared/components/ui/button.tsx`, `checkbox.tsx`, `radio-group.tsx`, `switch.tsx`:
  the class string `outline-none … focus-visible:outline-2 focus-visible:outline-ring`.
- **Root cause (verified in the compiled CSS):** in Tailwind v4, `.outline-none` = `--tw-outline-style: none; outline-style: none`,
  and `.focus-visible:outline-2` = `outline-style: var(--tw-outline-style)`, which resolves to `none`. The global fallback in
  `app/styles/index.css:336` excludes `[data-rac]`, so nothing picks it up.
- **Evidence:** Chromium headless, Tab across /login: `:focus-visible` is true, yet `outline-style: none` and `box-shadow: none`
  on the dark-mode button, the language button and the show-password button. Screenshot: `screenshots/focus-lang.png`.
- **Impact:** every `Button` in the app (174 uses per graphify) shows no focus ring for keyboard users.
- **Fix:** `outline-hidden` in place of `outline-none` (the v3 semantics), or add `focus-visible:outline-solid`.
  Plus a browser test that Tabs and asserts `outline-style != none`.
- **Command:** `$impeccable harden`.

### [P1] Text fields show no focus ring (WCAG 2.4.7)
- **Location:** `frontend/shared/components/ui/field-chrome.ts:30-32` (NATIVE_FIELD:
  `focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary`).
- **Root cause:** the project's custom variant turns `focus-within:` into `[data-rac][data-focus-within]` for React Aria
  elements. A React Aria `<Input>` sets `data-focused`/`data-focus-visible`, never `data-focus-within`, so neither
  the ring nor the border change ever applies.
- **Evidence:** `input[name=email]` has `data-rac`, `matches(':focus-within') === true`, and a transparent `box-shadow` at 0px.
  Screenshot: `screenshots/focus-email.png` (the border stays grey).
- **Fix:** use `data-[focused]:` / `focus-visible:` on the input, or put the ring on the wrapper.
- **Command:** `$impeccable harden`.

### [P2] The login placeholders look like already-entered values
- **Location:** `frontend/modules/auth/pages/LoginPage.tsx:66` and `:111`: `placeholder:text-foreground`.
- **Impact:** `name@company.com` and `••••••••` render in primary ink (#121a2b), the same colour as typed text, so the fields
  look pre-filled. This contradicts DESIGN.md §2 (`--placeholder-foreground` for hints).
- **Command:** `$impeccable clarify`.

### [P2] `npm run audit:ui` is no longer at zero
`CODE_HEALTH.md` (2026-10-21) said "0 error and 0 warning". Now: **1 error, 22 warnings** across 580 files:
- error `pulse-loader`: `frontend/shared/components/SummaryMetricCard.tsx:44` (`animate-pulse` in place of `<Skeleton>`).
- warn `physical-direction`: `modules/settings/pages/SettingsHubPage.tsx:118,130`, `shared/components/ui/sheet.tsx:48-49`.
- warn `focus-outline-removed` (17): `autocomplete.tsx:66,69,77`, `date-field.tsx:128,144,145`,
  `dropdown-menu.tsx:199,272,276`, `field-chrome.ts:30,54`, `modal-shell.tsx:197`, `popover.tsx:104,112`,
  `select.tsx:205,209,220`. Some are popover/menu containers (acceptable); the menu items depend on `data-focused` bg.
- warn `animate-layout-property`: `shared/components/ui/switch.tsx:78` (`transition-[margin-inline-start]`).

### [P2] Shadow on table surfaces
`frontend/modules/orders/components/OrdersGridTable.tsx:141,203,307`: `shadow-[4px_0_12px_-2px_…]` on the sticky columns.
DESIGN.md §4/§8 allows shadows on floating layers only. Either a written exemption (scroll affordance) or a hairline.

### [P3] Copy and typography (web-design-guidelines)
- 106 strings use `...` in place of `…`, e.g. `frontend/app/i18n/index.ts:14,16,78,82,173,323` ("جاري الحفظ...", "Saving...").
- `frontend/modules/settings/components/ProjectSettings.tsx:398`: `<img>` without `width`/`height` (CLS).
- "Remember me" is checked by default on login: a consideration for shared devices.
- 46 legacy `slate-*` classes (e.g. `modules/settings/components/TelegramRequestsTable.tsx:109-121`) are mapped to tokens through
  `tailwind.config.js:62,80`, so they are not a colour breach, but the explicit `dark:` variants beside them are redundant.

### Patterns and systemic issues
- **The focus system breaks at the meeting point of Tailwind v4 and React Aria.** Both P1s share one root cause: the
  `focus-visible`/`focus-within` utilities assume v3 semantics and native elements. No contract test covers it.
  `typographyContract`/`contrastContract` exist, but there is no `focusContract`.
- 216 one-off arbitrary values (fallow D-7). `border-[var(--ds-field-border)]` ×18 and `bg-[var(--ds-field-bg)]` ×16
  belong in `tailwind.config.js` as named tokens.
- 127 `.tsx` components exceed 200 lines (frontend-ui-engineering red flag). 137 `style={{}}` uses, mostly
  for brand colours from `apps.brand_color` (allowed under DESIGN.md §2) and grid sizes.

### Positive findings
- Noto Sans Arabic for body text and Noto Kufi Arabic for headings, confirmed in the browser in both languages. No retired fonts.
- `dir`/`lang` switch correctly (rtl/ar ↔ ltr/en) with no reload; the login layout mirrors cleanly.
- `transition-all` = 0, `div/span onClick` = 0, `onPaste` = 0, `window.confirm` = 0, `dangerouslySetInnerHTML` = 0.
- A skip link exists (`skipToContent`), the landmarks are correct (banner/main/complementary/contentinfo), and the fields have labels and `autocomplete`.
- No horizontal scroll at 375px in either language or theme.

## Recommended actions (impeccable)
1. **[P1] `$impeccable harden`**: fix the focus system (button/checkbox/radio/switch + field-chrome) plus a browser focus test.
2. **[P2] `$impeccable clarify`**: the login placeholders.
3. **[P2] `$impeccable polish`**: get `audit:ui` back to zero, the OrdersGridTable shadows, the arbitrary-value tokens.
4. **[P3] `$impeccable document`**: create PRODUCT.md (the context loader reported `NO_PRODUCT_MD`).
5. `$impeccable polish` as the last step.

You can ask for these one at a time or all together. Re-run `$impeccable audit` after the fixes.
