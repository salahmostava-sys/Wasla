# Modules Structure

This folder follows a domain-first structure for easier onboarding and ownership:

- `hr/` → employees, attendance, alerts, apps
- `finance/` → salaries, advances
- `operations/` → orders, vehicles, fuel, platform accounts, violation resolver
- `settings/` → system settings and profile

Implementation note:

- Route entries in `frontend/app/App.tsx` import pages directly from `@modules/<feature>/pages/*Page.tsx`.
- There is **no** `modules/pages/` legacy wrapper layer in the current tree.

Prefer importing concrete feature files from domain folders instead of unused barrel layers.
