# CLAUDE.md

## Quick Start

- `npm run dev`: app at http://localhost:3000 (needs `.env.local`; see README "Run it").
- `npm test`: acceptance-criteria tests in `tests/`, no database needed. Run before every commit.
- `npm run lint` and `npx tsc --noEmit`: both must be clean.
- Database rules are checked by the scripts in `supabase/dev/*-check.sql` (run in the Supabase SQL Editor; every line must say PASS).
- Next.js here is v16 and differs from older versions. Read `AGENTS.md` before writing Next.js code.

## Project Overview

Settle is a shared household ledger and chore rotation dashboard that turns the "who owes who", "whose turn is it" and "oops we forgot this bill" conversations into documented, transparent splits. It's part expense tracker, part task manager, and part reference guide for everyone in an established group.

## Stack

**Next.js** (App Router, TypeScript): one codebase for UI and server logic, which fits a small app with no separate backend team. **Supabase**: hosted Postgres with built-in auth and row-level security, which maps onto Settle's households, members and roles without hand-rolling auth. Chosen by the user; not independently re-evaluated. Runs as a PWA, on localhost only for now.

## Conventions

### Requirements
- Requirements live in `docs/02-prd.md`; acceptance criteria in `docs/backlog.md`. If a request contradicts them, say so rather than guessing.
- When scope changes during build, update the PRD and backlog in the same commit and say why (the PRD marks these "added/rescoped during build").
- v1 scope is closed (PRD 6.1). New features go to 6.2 unless I say otherwise.
- No feature that emails roommates: Settle has no sending domain and never will. Roommates join with codes and anonymous accounts (decision 0006). Only the household creator gets email.

### Architecture
- Any change to the stack, auth, data model or a rule in an existing decision gets a record in `docs/decisions/` (numbered, with "Why not the alternatives"), and `docs/03-architecture.md` is updated to match.
- Each feature has its own folder in `src/lib/<feature>/`: pure rules (`calculate`, `rotation`, `schedule`, `rules`) with no Supabase calls, `remote.ts` for database access, `data.ts` to load a page's data, `fixtures.ts` for sample data. Keep logic in the pure files so it can be tested.
- Money is integer cents everywhere (`cents: number`). Never floats or dollar strings; format only for display.

### Database
- Schema changes are a new numbered file in `supabase/migrations/`. Never edit a migration that's already been applied; write a new one.
- Row-level security on every table. Changes to households, members and invites go through `security definer` functions that check the caller, not open policies.
- Each security rule change extends the matching `supabase/dev/*-check.sql`.

### States and errors
- Every feature needs an empty state and an error state, plus `?<feature>=full|empty|error` fixtures so each state can be seen in dev without a database. Fixtures are ignored in production.
- People never see developer text (`.env.local`, migrations, raw database errors). Use `forUsers`, `errorText` and `configHint` in `src/lib/supabase/env.ts`, which keep the full detail in dev only.
- UI headings use Title Case; error messages use plain wording that says what to do next.

### Tests
- Tests are grouped by backlog story with acceptance criterion names (`describe("Story 7: …")`, `test("AC2: …")`), call the real functions in `src/lib`, and include negative cases. No test that couldn't fail.
- Tests never open a real Supabase connection; pass a fake client instead.

### Dependencies
- Don't add dependencies without telling me why. Tests run on Node's built-in runner with no test libraries.
