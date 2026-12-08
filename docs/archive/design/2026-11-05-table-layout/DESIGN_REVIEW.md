# Table layout review — 2026-11-05

Reviewed with Impeccable `layout` and `design-review` against the operational, Arabic-first
RTL direction in `DESIGN.md` and `.design/system-modernization/DESIGN_BRIEF.md`.
`DESIGN.md` takes precedence over the older brief's retired font choices.

## Result

Removed shell rules that overrode table-specific layout, minimum width, and width.
Fixed employee column sizing and matched header/cell alignment in employee inventories,
vehicle inventories, finance amounts, treasury actions, violations, and salary history.
Numeric BaseTable columns no longer inherit a 112px minimum. Numeric values isolate LTR
content inside the cell, while the cell retains the surrounding direction and alignment.
Long communications rider names truncate with their full value in a title; long vehicle
identity values remain within their columns. Leave eligibility badges remain on one line.

| Representative table at 1280px | Before | Final | Evidence |
| --- | ---: | ---: | --- |
| Communications | 1862px, auto layout | 1040px, fixed layout | final-communications-1280.png |
| Employees | 3499px | 2640px | compact-employees-1280.png |
| Vehicles | 1987px, auto layout | 1820px, fixed layout | final-vehicles-1280.png |
| Leave balances | 1740px | 1464px | final-leaves-1280.png |

These are content/table widths inside their scroll containers, not viewport widths.
Payroll and orders retain their existing specialist widths and sticky-column behavior.

Employee follow-up: the first refinement still reserved generous column widths (3146px
total). Reduced short-value columns further: national ID 164→116px, city 112→80px, phone
128→104px, along with related fields. Header labels wrap while preserving font size.
The table now uses the sum of visible column widths rather than filling the container.
Browser verification with only sequence/name/phone selected confirmed a 312px table,
without expanding those three columns. See `compact-employees-three-columns-1280.png`.
The HTML report compares this follow-up against the first refinement for employees.

## Visual checklist

- Hierarchy and grouping: preserved the existing page → toolbar → table structure.
- Density and rhythm: preserved row heights and compact spacing; removed unintended
  horizontal expansion rather than reducing text size.
- Alignment: employee and vehicle headers/values now share a centered axis; Arabic
  employee names remain start aligned. Finance amounts and treasury action headers
  match their cells. Violation labels and filters follow their values' start edge.
- Content extremes: checked long Arabic/English names, identifiers, amounts, badges,
  and empty placeholder values. Corrected vehicle text overlap found during visual QA.
- Responsive behavior: captured 13 surfaces at 1280×800, 768×1024, and 375×812.
  No document-level horizontal overflow or JavaScript page errors in those 39 checks.
- Interaction: opened the identity filter, toggled employee sorting and asserted the
  `aria-sort` change, and focused the named employee scroll region with keyboard support.
- Themes: inspected employee, communications, and finance tables in dark mode.
- Mechanical layout detector: no findings in changed layout/component sources.

## Validation

- Focused baseline suite: 9 files / 74 tests passed.
- Final checks for BaseTable, employee editing, leave balances, and table density:
  4 files / 45 tests passed (overlaps the baseline suite; counts are not additive).
- Final TypeScript project check and targeted ESLint check: passed.
- Production Vite build: passed. Existing dependency annotation warnings from Zod remain.
- 57 viewport measurements: asserted no document overflow; verified employee column
  alignment, its 168px name column, the 1040px communications table, the 1820px vehicle
  table, and centered finance amount headers/cells.
- Whitespace/diff check and final Impeccable layout scan: passed.

## Remaining findings

No must-fix or should-fix table geometry issue remains in the sampled states.
Further visual coverage of production-specific content and secondary dialogs is outside
these local fixture checks. Long tables continue to require intentional horizontal scrolling.

## Scope and limits

The running Vite application used intercepted local synthetic API responses and a local
test session. No production records were read or changed. Measurements cover the listed
surfaces and fixture states; they do not claim exhaustive coverage of every dialog,
permission combination, or production data shape. Salary-history header alignment was
also checked in source as a consumer of the changed numeric alignment rule.

The monthly fuel summary intentionally spans many day/metric columns. Its existing
width and data behavior remain unchanged. Some shared mobile layouts place a table
below the fold; the `focused-…` captures scroll it into view for closer review.

## Screenshots captured

All paths below are relative to `screenshots/`. Each listed surface has final captures
with suffixes `-1280.png`, `-768.png`, and `-375.png`:

| Surface | Filename prefix |
| --- | --- |
| Employees | final-employees |
| Communications | final-communications |
| Vehicles | final-vehicles |
| Vehicle assignments | final-assignments |
| Staged violations | final-violations |
| Finance transactions | final-finance |
| Treasury | final-treasury |
| Leave balances | final-leaves |
| Advances | final-advances |
| Fuel summary | final-fuel |
| Orders | final-orders |
| Wallet | final-wallet |
| Payroll | final-salaries |

Additional captures: `final-employee-filter-1280.png`,
`final-employees-dark-1280.png`, `final-communications-dark-1280.png`, and
`final-finance-dark-1280.png`. Focused table captures use the same viewport suffixes
for employees, communications, vehicles, leaves, orders, and salaries.
Baseline and intermediate iterations are retained as `before-…` and `after-…`.
Raw dimensions and alignment values are in `before-measurements.json`,
`final-measurements.json`, and `focused-measurements.json` beside this report.
The employee follow-up uses `compact-measurements.json` and
`compact-employees-{1280,768,375}.png`; all three viewports had no page overflow or
JavaScript errors. The follow-up's focused suite passed 39 tests; TypeScript, targeted
ESLint, and the layout scan passed.
