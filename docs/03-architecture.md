# Architecture

## Status

This reflects what's actually in the repo today: a Next.js app whose `/settlement` page (expenses and settlement summary) reads and writes a Supabase project. Sign-in works: the household creator uses an email magic link or code, and everyone they invite joins with an invite code and no email (an anonymous account; decision 0006). Each account is linked to a member of one household. Row-level security limits every signed-in user to their own household (see Data layer). Decisions are recorded in `docs/decisions/` (0003 covers chores and notifications, 0004 bills, 0005 the calendar and notes & documents). The home page is a dashboard: expenses, settlement, responsibilities and bills tiles use real data, and calendar and notes & documents link to their pages. v1 feature work is closed; features that didn't make v1 (chat, advanced settings and the rest of PRD 6.2) are deferred to later versions and have no placeholders in the app. `/responsibilities` (Story 7) tracks rotating and fixed chores, `/bills` (Story 6) recurring and one-time bills, `/calendar` (Story 9) shows everything dated by month, and `/documents` (Story 8) holds shared notes and PDFs. Anything marked TBD isn't decided.

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Frontend framework | [Next.js 16](https://nextjs.org) (App Router, TypeScript) | Chosen stack; scaffolded via `create-next-app`. |
| UI library | React 19 | Comes with Next.js. |
| Styling | Plain CSS Modules | `create-next-app` default; no Tailwind or component library added. |
| Auth | Supabase Auth via [`@supabase/ssr`](https://supabase.com/docs/guides/auth/server-side/nextjs): email magic link + 6-digit code for household creators, anonymous sign-in for people joining with a code | Session in cookies so server components know who's signed in. |
| Backend / database | [Supabase](https://supabase.com) | Project connected; schema in `supabase/migrations/`. Supabase provides Postgres, auth, and row-level security, which covers this app's needs (household data, auth, realtime-ish updates) without a separate backend service. |
| Hosting | Not chosen | **TBD** |

## Why this stack

- **Next.js**: single codebase for UI and server-side logic (API routes / server actions), which fits a small app with no separate backend team.
- **Supabase**: hosted Postgres with built-in auth and row-level security maps well onto Settle's data model (households, members, roles) without hand-rolling an auth system. Chosen by the user; not independently re-evaluated here.

## Repo layout

```
settle/
├── src/                   # All application code
│   ├── proxy.ts           # Runs before every request: refreshes the session, sends signed-out visitors to /login
│   ├── app/               # Next.js App Router: pages, layouts, routes (join: type a code; join/[code]: invite and new device codes)
│   │   ├── layout.tsx     # Root layout (fonts, <html>/<body> shell, AccountBar)
│   │   ├── AccountBar.tsx # Signed-in email + sign out (SignOutButton.tsx asks first when there's no email)
│   │   ├── login/         # /login: email, then link-or-code step
│   │   ├── auth/          # Route handlers: confirm (magic link lands here), signout (POST)
│   │   ├── page.tsx       # Home page ("/"): household dashboard, a tile per backlog feature
│   │   ├── DashboardTile.tsx, dashboard.module.css
│   │   ├── globals.css
│   │   ├── settlement/    # /settlement page (Stories 4 and 11): server shell, client app, expense list/form, summaries
│   │   ├── responsibilities/ # /responsibilities page (Story 7): rotation cards, fixed duties, history, notifications
│   │   ├── bills/         # /bills page (Story 6): bill list, pay and snooze, reminders, payment history
│   │   ├── calendar/      # /calendar page (Story 9): read-only month view of every dated thing
│   │   └── documents/     # /documents page (Story 8): shared notes and PDF uploads
│   └── lib/
│       ├── supabase/      # client.ts (browser), server.ts (per-request, reads cookies), proxy.ts, env.ts
│       ├── supabase/writes.ts # WriteResult + the shared "couldn't save" error mapping
│       ├── chores/        # Pure rotation rules (rotation.ts), fixtures, data.ts seam, remote.ts (the only chores DB file)
│       ├── bills/         # Same shape: schedule.ts (pure rules), fixtures, data.ts, remote.ts
│       ├── calendar/      # events.ts: builds the month's events from the other features' data (no DB file)
│       ├── docs/          # rules.ts (limits), fixtures, data.ts, remote.ts (the only notes/documents/Storage file)
│       ├── useHydrated.ts # Device-dependent values (time zone) that still hydrate cleanly
│       └── settlement/    # Pure settlement calc, expense CRUD rules, formatting, fixture ledgers,
│                          # and useLocalLedger (localStorage stand-in for the database)
│                          # (data.ts is the seam; remote.ts holds the Supabase queries;
│                          #  ?ledger=full|tiny|error|empty works in dev only)
├── supabase/              # SQL migration + seed, run by hand in the Supabase SQL editor
├── public/                # Static assets served as-is
├── docs/                  # Product docs — see README's "Project docs" table
│   ├── 02-prd.md          # Source of truth for features/requirements
│   ├── 03-architecture.md # This file
│   └── design/            # Wireframes and HTML prototypes (not app code)
├── next.config.ts
├── tsconfig.json
├── eslint.config.mjs
├── package.json
└── AGENTS.md              # Auto-generated by `next dev`; not hand-maintained
```

There is no `components/` directory yet. `supabase/` holds the SQL migration and seed (no CLI config). Config files (`next.config.ts`, `tsconfig.json`, etc.) and `public/` stay at the repo root because the tooling expects them there.

## Data layer

- **Config:** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local` (gitignored; template in `.env.example`). `src/lib/supabase/env.ts` throws a readable error if they're missing, which pages show as an error state. Dashboard settings for sign-in (redirect URLs, email template) are in the README.
- **Clients:** `lib/supabase/server.ts` makes a new client per request from the request's cookies (with Cache Components on, call it inside `<Suspense>`); `lib/supabase/client.ts` is the browser client. `loadLedger` takes whichever one the caller has; browser writes use the browser client.
- **Sign-in:** two kinds of account (decision 0006). Household creators sign in by email; everyone they invite joins with a code and gets a Supabase anonymous account (no email; `getSignedInUser()` reports `anonymous`). For email sign-in, `/login` sends one email containing both a link and a 6-digit code. The link lands on `/auth/confirm`, which accepts `token_hash` (works across browsers) or `code` (Supabase's default template, same browser only). The code exists because an installed PWA on iOS opens email links in Safari, outside the app. `proxy.ts` refreshes the session and redirects signed-out visitors (an optimistic check); `getLedger` also verifies the user before loading data. Sign-out is a POST that ends only this device's session.
- **Schema:** `supabase/migrations/0001_init.sql` (households, members, expenses, exemptions; money in integer cents) then `0002_settlements.sql` (settled payments), then `0003_membership.sql` (accounts linked to members, `create_household` / `add_member` / `my_member_id` functions), then `0004_invites.sql` (invite links), then `0005_lock_down_rls.sql` (household-scoped row-level security), `0006_invite_name_for_sign_in.sql`, then `0007_forgiveness.sql` (saved forgiven balances), then `0008_chores.sql` (chores, completion history, notifications), then `0009_chore_skips.sql` (skipping turns; history records due date and who recorded it), then `0010_bills.sql` (bills, payment history, `pay_bill` / `snooze_bill`), then `0011_notes_documents.sql` (notes, documents, and the private `documents` storage bucket), then `0012_join_with_code.sql` (invite codes, new device codes, joining without an email), applied by hand in the Supabase SQL editor, in order. Without 0002 the page shows a load error saying so. `supabase/seed.sql` adds optional sample data.
- **Access:** `src/lib/settlement/remote.ts` is the only code that queries the database. `loadLedger` finds the signed-in user's member row (their oldest, since the app shows one household per person; the schema allows more) and loads that household. No membership means the home page shows the create-household form; the browser writes expense changes directly with the anon key and the user's session, after the pure rules in `expenses.ts` (validation, only-the-enterer-can-edit) pass; RLS enforces the same rules in the database.
- **Seeing other members' changes:** the page loads the ledger on open, then `RemoteApp` re-fetches it (`loadLedger`) whenever the tab regains focus or becomes visible. A failed refresh keeps the data on screen and shows a "Couldn't refresh" banner; a refresh that began before a local write is discarded so it can't overwrite it. No realtime subscription yet. Edits and deletes also match `entered_by`, so a stale tab gets a clear "no longer exists" message instead of a silent no-op.
- **Settling up:** when one member pays another outside Settle, only the person who was paid can mark it settled (`recordSettlement` in `payments.ts`, from either summary). That saves a row in `settlements` (the table also enforces `recorded_by = to_id`), and balances count it (`computeTotals`: it raises the payer's net and lowers the payee's, and leaves "paid" and "share" alone). Others see it on their next refresh. Forgiving a balance of $5 or less is saved the same way, as a `settlements` row with `kind = 'forgiven'` (`recordForgiveness`, same file; added in `0007_forgiveness.sql`, which also caps forgiven rows at 500 cents): it clears the balance like a payment but isn't counted as money sent or received (`forgivenCents` in the totals). There is no reset step; a household with no open balances shows "All squared up."
- **Households and members:** `create_household` (security definer) creates the household and makes the caller its Admin in one step; `add_member` (Admins only) adds a placeholder, a member with no `user_id`, so expenses can be logged for roommates before they sign up. Both raise errors with a `hint` code that `remote.ts` maps to friendly messages. Members' `user_id`s are reduced to a `joined` flag before reaching the page. `/settlement` acts as the signed-in member; the demo-user picker remains only for fixtures.
- **Invites (0004, reworked in 0012):** one invite code per household (8 characters of Crockford base32, shown as `ABCD-EFGH`; `src/lib/settlement/codes.ts` and `normalize_code()` in SQL apply the same forgiving rules), shared as a link (`/join/<code>`) or typed at `/join`. Valid 7 days or until an Admin makes a new one or turns it off. `/join` is public in `proxy.ts`: `invite_preview` may be called signed out, and pressing Join calls `signInAnonymously()` first if there's no session (never on page load), then `accept_invite`. Anonymous accounts can't create households (`create_household` checks `is_anonymous()`, from the JWT). **New device codes** (`device_codes` table, same no-policies pattern): `create_device_code` (the member themselves, or an Admin; refused for email accounts by checking `auth.users.is_anonymous`), `device_code_preview`, and `redeem_device_code`, which moves the member's `user_id` to the caller's account. Single use, 24 hours, one live code per member. `/join/<code>` tries the code as an invite first, then as a new device code. The `invites` and `device_codes` tables have RLS on and no policies, so they're reachable only through security-definer functions (`active_invite`, `create_invite`, `revoke_invites` for Admins). Joining claims a placeholder member (the update matches `user_id is null`, so two people can't claim the same name) or adds a new member. Anyone holding a code can claim any unclaimed name; acceptable among roommates, and an Admin can make a new code to cut off one that spread too far. Someone with an email account can still choose "Sign in first" on the join page, which goes through `/login` and back. `invite_household_name` (0006) was dropped in 0012. No email invites. `supabase/dev/join-check.sql` checks these rules.
- **Personal summary:** each member's headline ("You are owed $X" / "You owe $X" / all square), per-person payment lines, and paid/share come from `computeTotals` and show at any history length. Only the household summary keeps Story 4's 3-month gate.
- **Dev fixtures:** `?ledger=full|tiny|error|empty` (and `?chores=`, `?bills=`, `?docs=` with `full|empty|error`, and `?calendar=`) still swaps in local fixtures in dev so every UI state stays testable, and works without signing in.
- **Row-level security (`0005_lock_down_rls.sql`):** signed-out (anon) requests have no grants on any table. Signed-in users read only their own household's rows. Expenses: anyone in the household can add, but only with themselves as `entered_by` and with a payer and split from the same household; only the enterer can update or delete. Settlements: only the payee can insert, and nobody can edit. Exemptions: Admins add and remove. Households and members change only through the security-definer functions, plus Admins renaming the household. Helpers `is_member`, `is_admin`, `my_member_id` and `all_members_of` are security definer so policies on `members` don't recurse. A refused write (code 42501) shows as "you don't have permission… Reload to see the latest." `supabase/dev/rls-check.sql` exercises these rules as a real account and as anon, then rolls back.
- **Chores (`0008_chores.sql`, `src/lib/chores/`):** a chore is `rotating` (2+ members in `member_order`, takes turns) or `fixed` (one member, never rotates). `current_index` points at whoever is up and `due_date` is when that turn is due. The rules live in `rotation.ts` and are repeated in the database: `complete_chore()` (security definer) locks the row, checks the caller is up, checks the date is within a day of the server's (the app sends the device's local date), refuses rotating turns before their due date, writes a `chore_completions` row with the optional note, and advances to the next person. The next due date is the first scheduled date after the completion, so a weekly Friday chore stays on Fridays. Any member can add a chore; the creator or an Admin can edit or delete it (which deletes its history). Overdue turns stay with their person; the creator or an Admin can skip one with `skip_turn()` (0009, rotating chores only), which records a `kind = 'skipped'` history row and passes the turn on (same date if it wasn't due yet, else the next scheduled day on or after today). History rows from 0009 on save `due_on` and `recorded_by`, so the page shows how late each turn was; the chores page loads history with `select *` so it still works before 0009 is run. History and notifications can't be written directly.
- **Notifications (in-app only):** a trigger on `chores` writes "It's your turn" whenever a chore lands on someone new (added, edited, or advanced), except when you assigned it to yourself; `complete_chore` also tells the rest of the household "X finished Y; Z is up next," and `skip_turn` tells the skipped person who skipped them. Members read only their own and can change only `read_at`. They show as a banner on the home page and the Responsibilities page, refreshed on tab focus like the ledger. No email, and none planned: there's no sending domain and members who joined with a code have no address (decision 0006). Notifying people outside the app would mean push, which needs hosting and, for due-day reminders, a scheduler. `supabase/dev/chores-check.sql` checks these rules the same way `rls-check.sql` does. Dev fixtures: `?chores=full|empty|error`.
- **Bills (`0010_bills.sql`, `src/lib/bills/`):** a bill has a category, a usual amount, who pays it (`owner_id`), a split (like an expense's), a due date, how often it repeats (1, 3 or 12 months, or null for one-time) and the day of the month it's due (`due_day`, so the 31st survives short months). `pay_bill()` (security definer) checks the caller pays the bill and the date is within a day of the server's, then in one locked step adds an expense (payer and enterer = caller, split as the bill), writes a `bill_payments` row, and moves a recurring bill to `bill_next_due()` (a one-time bill gets `paid_on`). `snooze_bill()` lets the owner set `snoozed_until`. Those two columns can't be written directly (column-level grants); anyone can add a bill and its creator or an Admin edits or deletes it. Reminders aren't stored: `reminderActive()` in `schedule.ts` works them out on page load from `remind_days`. Bill messages ("You're paying X", "X paid Y") go in `notifications` (new `bill_id` column and kinds); the chores and bills loaders each read only their own kinds. `supabase/dev/bills-check.sql` checks the rules. Dev fixtures: `?bills=full|empty|error`. See decision 0004.
- **Calendar (`src/lib/calendar/events.ts`):** no tables of its own. `/calendar` calls `getLedger`, `getChoreBoard` and `getBillBoard`, and `buildEvents` turns their data into one month's events: chore turns (projected forward with `advance`, the current one marked overdue if late) and history, bill due dates (projected with `nextDue`) and paid one-time bills, expenses, and settle-ups (from `settlements.created_at`, shown on the device's date after hydration via `useDateOf`). A source that fails to load shows an error and the rest still renders; it refreshes on tab focus with `router.refresh()`. Dev fixtures: `?calendar=full|empty|error` (or the other features' params individually).
- **Notes & documents (`0011_notes_documents.sql`, `src/lib/docs/`):** `notes` (title, plain-text body up to 5,000 characters) and `documents` (title, `file_path`, size) are readable by the household; the author/uploader or an Admin can edit or delete. Files go in the private `documents` bucket at `<household id>/<random id>.pdf` (PDF only, 10 MB, both enforced by the bucket). Storage policies use `in_document_folder()` (caller is a member of the folder's household) and `can_delete_document_file()` (uploader or Admin, or anyone in the household once the row is gone, so a failed upload can be cleaned up). Uploading puts the file first, then the row, and removes the file if the row fails; deleting removes the row first. The loader makes one-hour signed links for every file in one call and renews them on tab focus; if that fails the list still shows without View links. `supabase/dev/docs-check.sql` checks the rules. Dev fixtures: `?docs=full|empty|error`. See decision 0005.
- **Not yet decided:** server actions vs. direct client calls long-term (direct calls for now).

## Running it locally

See the README's ["Run it"](../README.md#run-it) section — that's the canonical install/run instructions, not duplicated here to avoid drift.

## Open questions

- Hosting/deployment target not chosen (Vercel is the obvious default for Next.js, not yet decided).
- No decision yet on server actions vs. API routes vs. direct Supabase client calls from the browser for data access.
- No testing setup (unit/e2e) exists yet.
