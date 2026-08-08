# Wasla system-wide modernization brief

## Objective

Modernize the complete Wasla frontend without changing its framework or business contracts. The interface should remain an Arabic-first, RTL operational dashboard while becoming denser, more consistent, accessible, and easier to maintain.

## Experience direction

- Preserve the existing restrained blue operational identity and light/dark themes.
- Use compact, predictable spacing for high-volume workflows.
- Keep IBM Plex Sans Arabic/Tajawal for UI text and tabular or monospace numerals for operational data.
- Prefer shared page headers, toolbars, filters, tables, loading states, and dialogs over page-local variants.
- Keep mobile touch targets at least 44px while allowing denser desktop tables.

## Architecture direction

- Pages compose views; hooks own query/state orchestration; domain modules own calculations; services own external I/O.
- Split large modules by cohesive responsibility, not arbitrary line count.
- Preserve current query keys, persisted preference keys, permissions, and API contracts during extraction.
- Remove duplicated UI patterns only when they represent the same product rule.
- Every migrated surface must retain loading, empty, error, permission, RTL, responsive, and dark-mode behavior.

## Verification

Each vertical slice requires focused behavior tests, TypeScript, ESLint, and visual verification at desktop and mobile widths when the authenticated route is available.

