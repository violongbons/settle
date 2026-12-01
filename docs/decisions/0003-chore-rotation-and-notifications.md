# 0003 · Chore rotation rules and in-app notifications

**Date.** 2026-11-29
**Status.** Decided. Update 2026-12-01: there will be no sending domain ([0006](0006-join-with-a-code.md)), and members who join with a code have no email, so "email once there's a domain" below won't happen. Push is the remaining way to reach people outside the app.

**Context.** Story 7 asks for rotating chores that show whose turn it is and who did it last, advance automatically when someone marks their turn done, notify the next person, accept notes or photos as proof, and refuse a turn marked done before its due date. Fixed duties stay with one person. 0001 said reminders would go out by email in v1. But the Resend account has no verified sending domain yet (mail only reaches the account owner), the app isn't hosted anywhere, and nothing runs on a schedule. The Calendar (Story 9) is v1.1+ in the PRD.

**Decision.**
- **Notifications are in-app for now.** A `notifications` table is written by the database: "It's your turn" when a chore lands on someone new, and "X finished Y; Z is up next" for everyone else when a turn is completed. They show as a banner on the home and Responsibilities pages until marked read. This changes 0001, which said reminders would go by email; email delivery is added once there's a domain, hosting and a scheduler.
- **The database runs the rotation.** `complete_chore()` checks that the caller is up, that the date is within a day of the server's, and (for rotating chores) that the turn is due. It then records the completion and advances, all in one locked step, so two taps or two devices can't advance twice. The same rules live in `src/lib/chores/rotation.ts` so the app can explain them before anything is sent.
- **The schedule keeps its weekday.** The next due date is the first scheduled date after the completion, so a weekly Friday chore stays on Fridays even when a turn runs late.
- **Only the person who's up marks it done.** The before-due-date block applies to rotating chores; fixed duties can be marked done any time (as in the prototype).
- **Anyone can add a chore; the creator or an Admin can change it.** Logging a chore is a day-one action (PRD 7.2), so it doesn't need Admin.
- **Proof is a text note for now.** Photos need Supabase Storage (a bucket and its own access rules) and are a follow-up.
- **Overdue turns stay put, but can be skipped.** Nothing moves automatically when a turn is overdue; it's marked overdue and still completable. The person who added a rotating chore, or an Admin, can skip the turn (`skip_turn()`, 0009): it passes to the next person, the skipped person is told, and the history records whose turn was skipped and by whom. If the turn wasn't due yet the next person takes the same date; if it was overdue they get the next scheduled day on or after today. History rows also save the turn's due date, so the history shows "N days late".
- **An upcoming-turns list stands in for the calendar.** Each chore shows its next four turns with dates. Story 9's calendar can read the same chores later.

**Why not the alternatives.**
- *Email now.* It would only reach one address until a domain is verified, it needs a server-side secret and a host, and "your turn is due today" needs a scheduler that doesn't exist.
- *Web push.* It needs a service worker, keys and a sender, works on iPhone only for installed PWAs, and goes further from 0001 than in-app does.
- *Advancing in the browser.* Two roommates' tabs could each advance the rotation, and anyone could skip the due-date rule by calling the database directly.
- *Automatically passing an overdue turn on.* It would punish the next person (their turn arrives early, with no notice) and hide who didn't do it. A person deciding to skip keeps it visible.
- *Letting anyone mark a turn done for someone else.* That would cover swaps too, but Story 7 says the roommate who did it marks it done; that's a PRD change to make deliberately, not as a side effect.
- *Next due date = completion date + interval.* A late turn would push every later turn off its day, and the household's schedule would drift.

**Tradeoffs I'm accepting.**
- Nobody is told anything until they open the app. That's the biggest gap against Story 7's "get notified when it's my turn."
- There are no due-day or overdue reminders, only the message when a turn starts (and when one is skipped). Both need a scheduler, which bills (Story 6) will need too.
- Skipping is a judgement call left to the creator or an Admin; a household member can't skip their own turn unless they added the chore.
- Deleting a chore deletes its history.
- The date check trusts the device's clock within one day either side, to allow for time zones.

**What would change my mind.**
- If roommates miss turns because they don't open the app, email (or push) moves ahead of other work.
- If people often want to finish a turn early (for example, before travelling), I'd revisit the "not before the due date" rule with the household.
