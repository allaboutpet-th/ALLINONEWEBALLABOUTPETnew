# Project memory

## Product intent & audience

- App is a Vite + React project backed by Supabase; user is a developer running their own SQL migrations and wants control over the database setup.
- Audience includes the project owner who works directly in the Supabase Query editor.

## Brand personality & voice

- No explicit brand direction established yet; per global instructions, designs should be distinctive and production-ready (see `.bolt/prompt`).

## Visual design & UX direction

- Stack per `.bolt/prompt`: Tailwind CSS, React hooks, lucide-react icons, `@/` path alias; no additional UI/icon packages unless requested.
- No project-specific visual identity inferred yet.

## Decisions, constraints & rationale

- Supabase is the backend; `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` live in the project's `.env` (keep references only; never store values).
- User constraint: do not modify source code; do not run or edit files in `supabase/migrations` — user runs their own SQL.
- Created a single empty table `setup_check` with an auto-incrementing `id`, RLS enabled, and read grants for app roles, purely so the Query editor is usable.
- Avoided touching migrations or env vars since they were already configured.
- When database queries time out via tooling, verify whether the change applied before retrying; database connectivity may be fine while the query tool times out.

## Open questions & assumptions

- Assumption: the app requires the two Supabase env vars at load time (missing-variable browser errors clear on reload once `.env` is populated).
- Unknown: actual app features, schema design, and migration contents — awaiting user's own SQL.