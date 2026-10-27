## System-Wide Consistency (Single Source of Truth)

This document is the **single source of truth** for architectural decisions in this React/Vite/Supabase project.

### Stack Rules (Strict)

#### Data Fetching & Caching
- **Server state**: `@tanstack/react-query` only.
- **Forbidden**: `useEffect`-driven data fetching patterns (fetch/axios) for server state.

#### UI Components & Styling
- **UI**: Tailwind CSS + React Aria Components, reached through the single adapter layer in `frontend/shared/components/ui` (see docs/UI_STANDARDS.md §3).
- **Icons**: `lucide-react` only.
- **Forbidden**: ad-hoc icon libraries. Inline styles (`style={{...}}`) are strictly forbidden except when dynamically injecting CSS variables (e.g. for dynamic theme values or grid sizes).

#### Forms & Validation
- **Forms**: `react-hook-form` + `zod` (schema-first).
- **Forbidden**: `useState`-controlled data entry forms without a Zod schema.

#### Supabase & backend logic
- **Simple reads/writes**: Supabase JS client directly (PostgREST + RLS).
- **Complex aggregation / reporting**: PostgreSQL SQL functions (RPC).
- **Custom API endpoints** (salary engine, admin user ops, AI chat, Telegram): `fetch('/api/<name>')` via `frontend/services/serverFunction.ts` → Express locally (`server/index.js`) or Vercel Serverless (`api/*.js`), both importing `server/lib/handlers.js`.
- **Not used**: Supabase Edge Functions — `supabase/functions/` does not exist; do not use `supabase.functions.invoke()` for new work.
- **Third-party integrations** (Telegram webhooks, Groq): handled in `server/lib/handlers.js` / `api/*.js`, not Edge Functions.

#### State Management
- **Server state**: React Query.
- **Local component state**: `useState` / `useReducer`.
- **Global UI state** (only if needed): React Context or `zustand` (pick one per concern, avoid mixing managers).

### Code Organization Conventions
- **DB access** lives in `frontend/services/*Service.ts`.
- **Query hooks** live in `frontend/modules/*/hooks/use*.ts` or `frontend/shared/hooks/use*.ts` and call services, then return React Query results.
- **Pages/components** should not contain complex aggregation logic; move it to RPC or the Node API layer (`server/lib/handlers.js`).

