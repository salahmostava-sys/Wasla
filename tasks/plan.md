# Implementation Plan: Unified table sorting and filtering

## Overview

Make every operational table sort consistently and make each filter apply as an intersection of its search, select, multi-select, checkbox, date, and numeric conditions.

## Architecture Decisions

- Keep sorting and matching pure and shared, then connect each page explicitly so business-specific fields remain correct.
- Sort only data columns; selection and action columns remain non-sortable.
- Treat multiple checkbox values as an OR within the same field and combine different fields with AND.

## Task List

### Phase 1: Shared foundations

- [x] Task 1: Repair the common filtering engine for text, dates, numeric ranges, and checkbox arrays.
- [x] Task 2: Add the stable shared row sorter (header rollout remains part of table slices).

### Phase 2: Operational tables

- [ ] Task 3: Apply sorting and filter consistency to vehicles, assignments, maintenance, and inventory tables.
- [ ] Task 4: Apply sorting and filter consistency to violations, advances, finance, and orders tables.
- [ ] Task 5: Apply sorting and filter consistency to employees, salaries, applications, settings, and dashboards.

### Checkpoint: Core tables

- [ ] Focused tests pass and the frontend typecheck succeeds.

### Phase 3: Audit

- [ ] Task 6: Verify every remaining `data-table` header is deliberately sortable or explicitly structural.

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Sorting wrong derived values | Use page-owned getter functions and focused tests. |
| Checkbox filters ignore search | Use one common AND-based matching pipeline. |
| RTL header controls are unclear | Use native buttons, `aria-sort`, visible indicators, and keyboard support. |
