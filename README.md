# Settle

Settle is a place for roommates to log shared expenses and rotating duties so nobody's left guessing who paid for what or who's cleaning next.

It's part expense tracker, part chore rotation, and part shared reference guide for everyone in a household. The goal is to replace "who owes who," "whose turn is it," and "oops, we forgot this bill" with splits and records everyone can see.

## Who it's for

- **Primary:** groups of 2–5 roommates splitting rent, utilities, groceries, and household chores.
- **Secondary:** individuals tracking their own expenses and chores, groups traveling together, other long-term shared housing, or anyone tired of running their household through a group chat plus a shared notes app.

## Features

Requirements live in [docs/02-prd.md](docs/02-prd.md), which is the source of truth; acceptance criteria are in [docs/backlog.md](docs/backlog.md).

| Feature | Where | Status |
| --- | --- | --- |
| Email sign-in, households, invite links | `/login`, `/`, `/join/<token>` | Built |
| Expenses with per-category exemptions (Stories 3, 11) | `/settlement` | Built |
| Settlement summary, settle up, forgive small balances (Story 4) | `/settlement` | Built |
| Responsibilities: rotating and fixed chores, skipping stalled turns (Story 7) | `/responsibilities` | Built; notifications are in-app only, proof is notes only (no photos yet) |
| Bills & subscriptions: due dates, paying into expenses, snoozable reminders (Story 6) | `/bills` | Built; reminders are in-app only |
| Calendar: bills, chore turns, expenses and settle-ups by month (Story 9) | `/calendar` | Built, read-only (custom events are v1.1+) |
| Notes & documents: shared notes and PDF uploads (Story 8) | `/documents` | Built |
| Household conventions, advanced settings, chat | — | Not started (several are v1.1+) |

## Status

Early development, running on localhost only (no hosting yet). The features marked Built above read and write a Supabase project.

## Tech stack & setup

Next.js (TypeScript, App Router) with Supabase as the backend. See [docs/03-architecture.md](docs/03-architecture.md) for the fuller design, and "Running this project" below to get it running locally.

## Run it

**You need:** Node.js 24 and npm 11 (set up with [nvm](https://github.com/nvm-sh/nvm), but any install works), plus a Supabase project.

```bash
git clone https://github.com/violongbons/settle.git
cd settle
cp .env.example .env.local         # then fill in the values, see below
npm install
npm run dev
```

Open http://localhost:3000.

**Secrets:** `.env.local` needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (from your Supabase project's Settings → API page). Before the app can read or write anything, run the migrations in `supabase/migrations/` (`0001_init.sql` through `0011_notes_documents.sql`) in order in the Supabase SQL editor, and do the one-time sign-in setup below.

**Tests:** there's no automated test suite yet. `npm run lint` checks the code, and the SQL scripts in `supabase/dev/` (`rls-check.sql`, `chores-check.sql`, `bills-check.sql`, `docs-check.sql`) check the database security rules when run in the Supabase SQL editor. Every line of their output should say PASS.

## Running this project

**What's installed in this repo:**

- A [Next.js](https://nextjs.org) app (TypeScript, App Router, ESLint, no Tailwind) scaffolded at the repo root.
- [`@supabase/supabase-js`](https://supabase.com/docs/reference/javascript), the client library for the Supabase backend. The app reads and writes a Supabase project: copy `.env.example` to `.env.local`, add your project's URL and anon/publishable key, then run `supabase/migrations/0001_init.sql`, `0002_settlements.sql`, `0003_membership.sql`, `0004_invites.sql`, `0005_lock_down_rls.sql`, `0006_invite_name_for_sign_in.sql`, `0007_forgiveness.sql`, `0008_chores.sql`, `0009_chore_skips.sql`, `0010_bills.sql` and `0011_notes_documents.sql` in order in the Supabase SQL editor (0011 also creates the private `documents` storage bucket). Optional sample data: run `supabase/seed.sql`, sign in once, then run `supabase/dev/claim-seed-member.sql` (edit the email in it first) to become a member of the sample household. To confirm the security rules work, run `supabase/dev/rls-check.sql`, and for chores, bills and notes/documents `supabase/dev/chores-check.sql`, `bills-check.sql` and `docs-check.sql` (each needs a second member in your household); each line of their output should say PASS.
- [`@supabase/ssr`](https://supabase.com/docs/guides/auth/server-side/nextjs), which keeps the sign-in session in cookies so server-rendered pages know who's signed in.

**Sign-in setup (once per Supabase project, in the dashboard):**

1. **Authentication → Sign In / Providers → Email:** make sure Email is enabled.
2. **Authentication → URL Configuration:** set Site URL to `http://localhost:3000` and add `http://localhost:3000/**` to Redirect URLs (the wildcard covers `/auth/confirm?next=...`). Add your deployed URL the same way when there is one.
3. **Authentication → Emails → Magic Link** template: replace the body with
   ```html
   <h2>Sign in to Settle</h2>
   <p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Sign in</a></p>
   <p>Or enter this code: <strong>{{ .Token }}</strong></p>
   ```
   `{{ .RedirectTo }}` is the app's `/auth/confirm?next=...` address, so this only works once step 2's redirect URL is added. Do the same for the **Confirm signup** template (first-time sign-ins use it). The default templates still work, but only if the link is opened in the same browser that asked for it, and they don't show the code.

Supabase's built-in email sender only allows a few emails per hour, which is fine for development. Real users need a custom SMTP provider (Authentication → Emails → SMTP Settings).

**What has to exist on your machine:**

- **Node.js and npm.** Nothing else is required system-wide. This project was set up using [nvm](https://github.com/nvm-sh/nvm) to install Node (currently v24, npm v11), but any way of getting Node/npm on your machine works — nvm just makes it easy to match versions across machines.

**To start it:**

```
npm install   # only needed once, or after dependencies change
npm run dev
```

Then open **http://localhost:3000**.

In development, sample data works without signing in: add `?ledger=full|tiny|error|empty` to `/` or `/settlement`, `?chores=full|empty|error` to `/` or `/responsibilities`, `?bills=full|empty|error` to `/` or `/bills`, `?calendar=full|empty|error` to `/calendar`, or `?docs=full|empty|error` to `/documents`, to see each state.

## Contributing

- Check [docs/02-prd.md](docs/02-prd.md) before building a feature. If a change contradicts the PRD, raise it rather than guessing.
- Every feature needs an **empty state** and an **error state**.
- Don't add a new dependency without explaining why it's needed.

## Roadmap

| Milestone | Scope | Status |
| --- | --- | --- |
| CP-M1 | Concept brief and project structure | Done |
| _TBD_ | _TBD_ | _Planned_ |

## Author

[Your name]

## License

TBD.

## Project docs

| Doc | What it covers |
| --- | --- |
| [Concept brief](docs/01-concept-brief.md) | The pitch, audience, and open questions |
| [PRD](docs/02-prd.md) | Product requirements (source of truth for features) |
| [Architecture](docs/03-architecture.md) | Technical design |
| [Backlog](docs/backlog.md) | Planned work |
| [Decisions](docs/decisions/) | Decision records |
| [Design](docs/design/) | Wireframes and design work |
| [Research](docs/research/) | User and market research |
