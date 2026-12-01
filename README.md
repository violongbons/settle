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
| Email sign-in for the household creator, households, invite codes (roommates join with no email) | `/login`, `/`, `/join`, `/join/<code>` | Built |
| Expenses with per-category exemptions (Stories 3, 11) | `/settlement` | Built |
| Settlement summary, settle up, forgive small balances (Story 4) | `/settlement` | Built |
| Responsibilities: rotating and fixed chores, skipping stalled turns (Story 7) | `/responsibilities` | Built; notifications are in-app only, proof is notes only |
| Bills & subscriptions: due dates, paying into expenses, snoozable reminders (Story 6) | `/bills` | Built; reminders are in-app only |
| Calendar: bills, chore turns, expenses and settle-ups by month (Story 9) | `/calendar` | Built, read-only |
| Notes & documents: shared notes and PDF uploads (Story 8) | `/documents` | Built |

v1 is feature-complete. Everything else, including household chat, advanced settings, custom conventions and roles, custom calendar events, push notifications and photo proof for chores, is deferred to later versions (see [PRD section 6.2](docs/02-prd.md)).

## Status

Early development, running on localhost only (no hosting yet). The features marked Built above read and write a Supabase project.

## Tech stack & setup

Next.js (TypeScript, App Router) with Supabase as the backend. See [docs/03-architecture.md](docs/03-architecture.md) for the fuller design, and "Run it" below to get it running locally.

## Run it

**You need:**

- **Node.js 24** (comes with npm 11). With [nvm](https://github.com/nvm-sh/nvm), run `nvm install` in the repo folder and it reads the version from `.nvmrc`. Any other way of installing Node 24 works too. Check with `node -v`.
- **A free [Supabase](https://supabase.com) account.** Settle stores its data and handles sign-in there, so you'll create your own project for it below.

The first setup takes about 15 minutes. After that, starting the app is just `npm run dev`.

### 1. Get the code and install it

```bash
git clone https://github.com/violongbons/settle.git
cd settle
npm install
```

### 2. Create a Supabase project

At [supabase.com/dashboard](https://supabase.com/dashboard), click **New project**, give it any name, set a database password (you won't need it for Settle), pick a region near you, and wait a minute or two for it to finish setting up.

### 3. Set up the database

In your project, open **SQL Editor** in the left sidebar. For each file in [`supabase/migrations/`](supabase/migrations/), **in order** from `0001_init.sql` to `0012_join_with_code.sql`: open the file in this repo, copy everything in it, paste it into a new SQL Editor query, and click **Run**. Each one should say "Success. No rows returned". Running them out of order fails, because later files build on earlier ones.

### 4. Set up sign-in

Whoever creates a household signs in with an emailed link or code. Everyone they invite joins with an invite code and no email (see [decision 0006](docs/decisions/0006-join-with-a-code.md)). In the Supabase dashboard:

1. **Authentication → Sign In / Providers:** make sure **Email** is enabled (it is by default), and turn on **Allow anonymous sign-ins**. That second setting is what lets roommates join without an email; without it, joining says it isn't switched on.
2. **Authentication → URL Configuration:** set **Site URL** to `http://localhost:3000`, and add `http://localhost:3000/**` under **Redirect URLs**.
3. **Authentication → Emails → Magic Link:** replace the message body with the following, and save:
   ```html
   <h2>Sign in to Settle</h2>
   <p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Sign in</a></p>
   <p>Or enter this code: <strong>{{ .Token }}</strong></p>
   ```
   Paste the same body into the **Confirm signup** template, which is what first-time sign-ins use.

Skipping step 3 still mostly works, but the emailed link only opens in the same browser that asked for it, and there's no code to type instead. Supabase's built-in email sender allows only a few emails per hour, and only the household creator gets emails, so that's usually enough. For more, set up your own sender under **Authentication → Emails → SMTP Settings**. A sender with no verified domain (like Resend's `onboarding@resend.dev`) only delivers to its own account's address, which is fine as long as that's the creator's.

### 5. Add your keys

```bash
cp .env.example .env.local
```

Open **`.env.local`** in your editor (not `.env.example`, which is the template that gets committed) and replace both placeholders with your project's values:

```
NEXT_PUBLIC_SUPABASE_URL=https://yourproject.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-key
```

Find them in the Supabase dashboard under **Project Settings** (the gear icon at the bottom of the sidebar): the URL is under **Data API**, and the key is the **publishable** key under **API Keys** (the **anon** key on the *Legacy API keys* tab also works). Older dashboards show both on one **Settings → API** page. No quotes or spaces around the values.

Never use the **secret** or **service_role** key here. It skips all of Settle's security rules, and anything starting with `NEXT_PUBLIC_` is sent to the browser. `.env.local` is ignored by git, so your values stay on your computer.

### 6. Start it

```bash
npm run dev
```

Open http://localhost:3000, sign in with your email, and create a household. To add roommates, use **Add a roommate**, then make an invite code on the home page and paste the invite message in your group chat. Roommates open the link (or go to `/join` and type the code), pick their name and press **Join without an email**.

To try it as several people on one computer, open the invite link in a private window or a different browser profile for each one. Each window is a separate roommate. If one moves to another browser or phone, **Use Settle on another device** on the home page makes a code that moves them over.

### If something goes wrong

- **The page says "Missing NEXT_PUBLIC_SUPABASE_URL…" or "isn't a web address":** `.env.local` is missing, still has the placeholders, or the values are in `.env.example` by mistake. Fix it, then **stop the app (Ctrl+C) and run `npm run dev` again.** Next.js only reads `.env.local` when it starts, so reloading the page isn't enough.
- **"relation … does not exist" or other database errors:** a migration from step 3 was skipped or run out of order.
- **Joining says it "isn't switched on":** turn on **Allow anonymous sign-ins** (step 4.1).
- **A roommate cleared their browser or lost their phone:** they joined without an email, so an Admin uses **Help someone move to a new phone** on the home page and sends them the code.
- **The sign-in email never arrives:** check spam, and wait if you've requested several, since the built-in sender's hourly limit may be used up. If the link leads to an error page, recheck step 4.2.
- **`npm: command not found`, or errors during `npm install`:** check that `node -v` says v24.
- **The app opened on port 3001 instead of 3000:** another copy is already running. Stop it, or add `http://localhost:3001/**` to Redirect URLs.

### Tests

`node --import ./tests/setup.mjs --test tests/*.test.ts` runs the acceptance-criteria tests in `tests/` (no database needed). `npm run lint` checks the code. The SQL scripts in `supabase/dev/` (`rls-check.sql`, `chores-check.sql`, `bills-check.sql`, `docs-check.sql` and `join-check.sql`) check the database security rules: sign in and add a second member to your household first, then run each one in the SQL Editor. Every line of their output should say PASS.

### Sample data (optional)

- **Without signing in, in development:** add `?ledger=full|tiny|error|empty` to `/` or `/settlement`, `?chores=full|empty|error` to `/` or `/responsibilities`, `?bills=full|empty|error` to `/` or `/bills`, `?calendar=full|empty|error` to `/calendar`, or `?docs=full|empty|error` to `/documents` to see each state. This works even before step 5.
- **In your database:** run `supabase/seed.sql` in the SQL Editor, sign in once, then edit the email address in `supabase/dev/claim-seed-member.sql` to yours and run it to join the sample household.

### What's in the repo

- A [Next.js](https://nextjs.org) app (TypeScript, App Router, ESLint, no Tailwind) at the repo root.
- [`@supabase/supabase-js`](https://supabase.com/docs/reference/javascript), the client library for Supabase.
- [`@supabase/ssr`](https://supabase.com/docs/guides/auth/server-side/nextjs), which keeps the sign-in session in cookies so server-rendered pages know who's signed in.
- `supabase/migrations/`: the database tables and security rules, one numbered file per change. Migration 0011 also creates the private `documents` storage bucket.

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
