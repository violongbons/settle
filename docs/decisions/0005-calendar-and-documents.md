# 0005 · A read-only calendar, and notes plus PDFs instead of the documents hub

**Date.** 2026-11-29
**Status.** Decided

**Context.** Stories 8 (Lease & documents hub) and 9 (Unified calendar) were v1.1+. The owner asked for simpler versions of both as the last two features: a calendar of the dated things the app already stores, and a page for shared notes and PDFs. Story 8 as written described a structured store for lease dates, contacts and shared logins, with sensitive entries hidden from some roles. Story 9 included custom events with templates and per-event notification settings.

**Decision.**
- **The calendar is read-only.** It shows chore turns (the current one plus future turns projected from each chore's schedule) and finished or skipped turns, bill due dates (projected the same way) and paid one-time bills, expenses, and settle-ups, by month. Each type has a colour and a text label and can be switched off. Hovering an event shows its detail, and picking a day lists everything on it with a link to the page where it can be changed. There are no custom events and no per-event notifications; Story 9's AC3 and AC4 are dropped.
- **It reads the other features' loaders rather than its own query.** If one fails, its part is missing with an error and the rest still shows.
- **Story 8 becomes "Notes & documents".** Notes are free text (title and body); documents are PDFs up to 10 MB in a private Supabase Storage bucket, stored under the household's id and viewed through one-hour signed links in the browser's own PDF viewer. Everyone in the household reads everything, and the author or uploader, or an Admin, can edit or delete. Lease dates and contacts go in notes. There are no restricted entries, so the page asks people not to store passwords.
- **No new dependencies.** Storage comes with `@supabase/supabase-js`; browsers display PDFs themselves.

**Why not the alternatives.**
- *Custom calendar events.* They need their own table, form and permissions, and notification settings need the scheduler that bills and chores are also waiting for. The read-only view covers the "one place to see what's coming" job.
- *A PDF viewer library (pdf.js).* It's large, and the built-in viewer already works on desktop and phones, as long as the PDF opens in its own tab.
- *Keeping the structured hub with password-protected entries.* Storing shared logins safely needs encryption and a clearer threat model than an app with no hosting yet. Free-text notes cover lease dates and contacts without promising security the app can't back up.

**Tradeoffs I'm accepting.**
- Projected chore turns assume each turn is done on its due date; a late turn shifts the real schedule.
- The calendar shows only the chore history the Responsibilities page loads (the most recent 30 turns), so older months may be missing some.
- A View link stops working after an hour if the tab is left open without being refocused (refocusing renews them).
- Only PDFs can be uploaded; photos of receipts or chore proof would need another file type and their own rules.

**What would change my mind.**
- If households start keeping events (dinners, inspections) in the group chat because the calendar can't hold them, add custom events.
- If people store passwords in notes anyway, revisit restricted entries.
