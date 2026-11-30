# CLAUDE.md
### Quick Start:
### Project Overview: Settle is a shared household ledger and chore rotation dashboard to eliminate the “who owes who”, “who’s turn is it”, and the “oops we forgot this bill” conversations into documented, transparent splits. Settle is part expense tracker, part task manager, and part reference guide to all parties within an established group.
### Stack: **Next.js**: single codebase for UI and server-side logic (API routes / server actions), which fits a small app with no separate backend team. **Supabase**: hosted Postgres with built-in auth and row-level security maps well onto Settle's data model (households, members, roles) without hand-rolling an auth system. Chosen by the user; not independently re-evaluated here. Will run as a PWA.
### Conventions: Requirements live in docs/02-prd.md. If a request contradicts it, say so rather than guessing. Every feature needs an empty state and an error state. Don't add dependencies without telling me why.
