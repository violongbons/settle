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

These steps take a brand-new computer to a working copy of Settle on `http://localhost:3000`. The first setup takes about 15 minutes. After that, starting the app is just `npm run dev`.

**You need:**

- **Git**, to download the code. Check with `git --version`. On a Mac, running that command offers to install it if it's missing.
- **Node.js 24** (comes with npm 11). With [nvm](https://github.com/nvm-sh/nvm), run `nvm install` in the repo folder after step 1 and it reads the version from `.nvmrc`. Any other way of installing Node 24 works too. Check with `node -v`.
- **A free [Supabase](https://supabase.com) account.** Settle keeps its data and handles sign-in there. You'll create your own project in step 2, so you don't need access to anyone else's.

> **Just want to look around first?** Do step 1, run `npm run dev`, and open http://localhost:3000/settlement?ledger=full. Sample data works without a Supabase project (see [Sample data](#sample-data-optional)). The home page will say it's missing `NEXT_PUBLIC_SUPABASE_URL` until you finish step 5. That's expected.

### 1. Get the code and install it

```bash
git clone https://github.com/violongbons/settle.git
cd settle
npm install
```

`npm install` takes about a minute. It ends with a few warnings: "vulnerabilities" (in development tools, not in the app) and "install scripts not yet covered by allowScripts". Both are expected and you can ignore them. Only a line starting with `npm error` means something went wrong.

### 2. Create a Supabase project

At [supabase.com/dashboard](https://supabase.com/dashboard), click **New project**. Give it any name, set a database password (Settle doesn't use it, but save it somewhere), pick a region near you, and wait a minute or two for it to finish setting up.

### 3. Set up the database

The files in [`supabase/migrations/`](supabase/migrations/) create Settle's tables and security rules. They have to run **in order**, `0001` through `0012`, because each one builds on the ones before it.

1. In your project, open **SQL Editor** in the left sidebar and start a new query.
2. Copy all the migrations at once. From the `settle` folder:
   - **Mac:** `cat supabase/migrations/*.sql | pbcopy`
   - **Windows (PowerShell):** `Get-Content supabase/migrations/*.sql | Set-Clipboard`
   - **Anything else:** open each file from `0001_init.sql` to `0012_join_with_code.sql` in order and copy it into the query. You can paste them all into one query or run them one at a time.
3. Paste into the query and click **Run**. Supabase may warn that the query has destructive operations. That's expected: the query replaces some of its own earlier security rules. Confirm and run it anyway. It should finish with "Success. No rows returned".

Only run the migrations once per project. Running them a second time fails with "already exists" errors.

### 4. Set up sign-in

The person who creates a household signs in with an emailed link or code. Everyone they invite joins with an invite code and no email (see [decision 0006](docs/decisions/0006-join-with-a-code.md)). In the Supabase dashboard:

1. **Authentication → Sign In / Providers:** make sure **Email** is enabled (it is by default), and turn on **Allow anonymous sign-ins**. That setting lets roommates join without an email. If it's off, joining says it isn't switched on.
2. **Authentication → URL Configuration:** set **Site URL** to `http://localhost:3000`, and add `http://localhost:3000/**` under **Redirect URLs**.
That's all sign-in needs. Supabase's default sign-in email works as is: open its link **in the same browser where you asked for it** and you're signed in. It has no code to type, so ignore the code box on the sign-in page and use the link.

Supabase's built-in email sender only delivers to the email addresses of your Supabase account and its team members, and only a few per hour, so sign in with the address you use for Supabase. Only household creators get emails (roommates join with a code), so that's enough for trying it out.

#### Optional: a better sign-in email

Supabase only lets you edit email templates once you've set up your own email sender, so skip this unless you have one. A custom template makes the link work in any browser and adds a code to type, which helps on phones, where an installed app opens email links in the browser instead of the app.

1. **Authentication → Emails → SMTP Settings:** set up your own sender. Resend's free plan works without a domain: its `onboarding@resend.dev` sender only delivers to the email address of your Resend account, so sign in to Settle with that address. This also lifts the hourly email limit.
2. **Authentication → Emails:** open the **Magic Link** template, replace the message body with this, and save:
   ```html
   <h2>Sign in to Settle</h2>
   <p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Sign in</a></p>
   <p>Or enter this code: <strong>{{ .Token }}</strong></p>
   ```
   Then paste the same body into the **Confirm signup** template, which Supabase uses for someone's first sign-in.

### 5. Add your keys

```bash
cp .env.example .env.local
```

Open **`.env.local`** (not `.env.example`) and replace both placeholders with your project's values:

```
NEXT_PUBLIC_SUPABASE_URL=https://yourproject.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-key
```

Find them in the Supabase dashboard under **Project Settings** (the gear icon at the bottom of the sidebar):

- **URL:** under **Data API**. Copy only the part up to `.supabase.co`, like `https://abcd1234.supabase.co`. If what you copied ends in `/rest/v1/` or anything else, delete that part.
- **Key:** the **publishable** key under **API Keys**. The **anon** key on the *Legacy API keys* tab works too.

Older dashboards show both on one **Settings → API** page. Don't put quotes or spaces around the values.

Never use the **secret** or **service_role** key here. It skips all of Settle's security rules, and anything starting with `NEXT_PUBLIC_` is sent to the browser. Git ignores `.env.local`, so your keys stay on your computer.

### 6. Start it

```bash
npm run dev
```

If the app was already running, stop it (Ctrl+C) and run this again, because Next.js only reads `.env.local` when it starts.

Open http://localhost:3000. You should see a sign-in page, not a "Missing NEXT_PUBLIC_SUPABASE_URL" message. Then:

1. **Sign in** with your email, using the link from the email (or the code, if you set up the custom template).
2. **Create a household.** You're its Admin.
3. **Invite roommates.** On the home page, open **Invite & Manage Roommates** (it starts open while you're the only member). Use **Add a roommate**, then make an invite code and paste the invite message into your group chat. Roommates open the link (or go to `/join` and type the code), pick their name, and press **Join without an email**.

To try it as several people on one computer, open the invite link in a private window or a separate browser profile for each roommate. If a roommate switches to another browser or phone, they use **Use Settle on another device** on the home page to get a code that moves them over.

### If something goes wrong

The messages below are what you see while running `npm run dev`. A production build (`npm run build`) shows people plain wording instead, such as "Settle isn't fully set up yet. Try again later."

- **The page says "Missing NEXT_PUBLIC_SUPABASE_URL…" or "isn't a web address":** `.env.local` is missing, still has the placeholders, or your values went into `.env.example` by mistake. Fix it, then **stop the app (Ctrl+C) and run `npm run dev` again.** Reloading the page isn't enough.
- **"Invalid path specified in request URL" when sending the sign-in email, or the page says the URL "has extra text after the address":** `NEXT_PUBLIC_SUPABASE_URL` has a path on the end, like `/rest/v1/`. Cut it back to just `https://yourproject.supabase.co`, then stop the app and run `npm run dev` again.
- **"relation … does not exist" or other database errors:** step 3 didn't finish. Check that all twelve migrations ran, in order.
- **"already exists" when running migrations:** they've already been run on this project. If an earlier attempt stopped partway, the simplest fix is a fresh Supabase project.
- **Joining says it "isn't switched on":** turn on **Allow anonymous sign-ins** (step 4.1).
- **A roommate cleared their browser or lost their phone:** they joined without an email, so an Admin uses **Help someone move to a new phone** under **Invite & Manage Roommates** on the home page and sends them the code.
- **The sign-in email never arrives:** check spam. If you've asked for several, wait, because the built-in sender's hourly limit may be used up. If the link opens an error page, recheck step 4.2, and open the link in the same browser where you asked for it (unless you set up the custom template).
- **`npm: command not found`, or `npm error` lines during `npm install`:** check that `node -v` says v24.
- **The app opened on port 3001 instead of 3000:** another copy is already running. Stop it, or add `http://localhost:3001/**` to Redirect URLs.

### Tests

`npm test` runs the acceptance-criteria tests in `tests/`, grouped by backlog story (no database or `.env.local` needed). `npm run lint` checks the code. The SQL scripts in `supabase/dev/` (`rls-check.sql`, `chores-check.sql`, `bills-check.sql`, `docs-check.sql` and `join-check.sql`) check the database security rules: sign in and add a second member to your household first, then run each one in the SQL Editor. Every line of their output should say PASS.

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
| CP-M2 | Research interview, PRD, backlog with acceptance criteria, design prototypes | Done |
| CP-M3 | Architecture, stack decision (0001), local Next.js + Supabase setup | Done |
| CP-M4 | v1 build: all MVP stories in PRD 6.1, with tests and decision records 0002–0006 | Done |
| v1.1+ | Deferred features in [PRD 6.2](docs/02-prd.md): push notifications, chat, advanced settings, custom conventions | Planned |

## Author

[violongbons](https://github.com/violongbons)

## License

No license: all rights reserved. This is a class project and isn't open for reuse.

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
