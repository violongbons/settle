# Settle

Settle is a place for roommates to log shared expenses and rotating duties so nobody's left guessing who paid for what or who's cleaning next.

It's part expense tracker, part chore rotation, and part shared reference guide for everyone in a household. The goal is to replace "who owes who," "whose turn is it," and "oops, we forgot this bill" with splits and records everyone can see.

## Who it's for

- **Primary:** groups of 2–5 roommates splitting rent, utilities, groceries, and household chores.
- **Secondary:** individuals tracking their own expenses and chores, groups traveling together, other long-term shared housing, or anyone tired of running their household through a group chat plus a shared notes app.

## Planned features

_TBD. Requirements will live in [docs/02-prd.md](docs/02-prd.md), which is the source of truth._

## Status

Early development. A minimal Next.js starter is scaffolded; no real features yet.

## Tech stack & setup

Next.js (TypeScript, App Router) with Supabase as the backend. See [docs/03-architecture.md](docs/03-architecture.md) for the fuller design (TBD), and "Running this project" below to get it running locally.

## Running this project

**What's installed in this repo:**

- A [Next.js](https://nextjs.org) app (TypeScript, App Router, ESLint, no Tailwind) scaffolded at the repo root.
- [`@supabase/supabase-js`](https://supabase.com/docs/reference/javascript), the client library for the Supabase backend. The app reads and writes a Supabase project: copy `.env.local.example` to `.env.local`, add your project's URL and anon/publishable key, then run `supabase/migrations/0001_init.sql` and `0002_settlements.sql` in order (and optionally `supabase/seed.sql`) in the Supabase SQL editor.

**What has to exist on your machine:**

- **Node.js and npm.** Nothing else is required system-wide. This project was set up using [nvm](https://github.com/nvm-sh/nvm) to install Node (currently v24, npm v11), but any way of getting Node/npm on your machine works — nvm just makes it easy to match versions across machines.

**To start it:**

```
npm install   # only needed once, or after dependencies change
npm run dev
```

Then open **http://localhost:3000**.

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
