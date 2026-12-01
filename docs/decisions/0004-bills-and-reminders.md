# 0004 · Bills, paying them into the ledger, and in-app reminders

**Date.** 2026-11-29
**Status.** Decided. Update 2026-12-01: email reminders won't happen; there will be no sending domain and most members have no email ([0006](0006-join-with-a-code.md)). Reminders outside the app would be push.

**Context.** Story 6 asks for recurring bills listed by due date with someone responsible and a cost split, reminders (1 week before, 1 day before) that notify that person and highlight the bill, snoozing, one-time bills that don't create future reminders, and overdue bills that stay visible. Bills were the last unbuilt v1 feature. The constraints from 0003 still hold: no verified email domain, no hosting, and nothing that runs on a schedule.

**Decision.**
- **Marking a bill paid logs an expense.** `pay_bill()` (security definer) adds an expense paid by the person who pays the bill, split the way the bill says (same categories, so exemptions apply), records a `bill_payments` row, and moves a recurring bill to its next due date, all in one locked step. The amount is pre-filled from the bill but editable, because utilities vary. Balances update without anyone entering the bill twice.
- **Only the person who pays it marks it paid or snoozes it.** Anyone can add a bill (a day-one action, PRD 7.2); the person who added it, or an Admin, can edit or delete it. Paying early is allowed: each payment covers one due date.
- **Bills repeat monthly, every 3 months, yearly, or not at all.** The day of the month is saved, so a bill due on the 31st comes back to the 31st after a short month.
- **Reminders are worked out when the page loads, not sent.** Each bill stores which reminder points it uses (any of 7, 3, 1 or 0 days before). From the first point until it's paid, the person who pays it sees a "Bills to pay" banner on the home and Bills pages, and the bill is highlighted for everyone. Snoozing hides it until the next reminder point (or tomorrow, if none is left), and paying clears the snooze. Messages that are events, "You're paying X" when a bill lands on someone and "X paid Y" for everyone else, go in the existing notifications table.
- **One-time bills are marked paid and stop.** They stay listed under "Paid" and never remind again.
- **Bills share the chores notifications table**, with a `bill_id` column and two new kinds. Each page loads only its own kinds.

**Why not the alternatives.**
- *Bills track dates only and someone logs the expense separately.* Double entry is exactly the burden the PRD's adoption risk warns about, and the two records would drift.
- *Stored, scheduled reminders.* They need a scheduler (and, to reach anyone outside the app, email or push), none of which exist yet. Working the reminder out on page load gives the same in-app result with nothing to run.
- *Letting anyone mark a bill paid.* The expense records who paid, so the person marking it has to be the payer, or the balances would be wrong.

**Tradeoffs I'm accepting.**
- As with chores, nobody is told anything until they open the app (AC3 asks for a push notification).
- Deleting a bill keeps its payment history and the expenses it added; deleting one of those expenses leaves the bill's payment record pointing at nothing.
- Paying uses today's date for the expense, so a bill paid late shows in the ledger on the day it was marked paid.

**What would change my mind.**
- If bills get missed because people don't open the app, email reminders (with a scheduler) move up, as in 0003.
- If households want someone other than the usual payer to cover a month, add "paid by" to the pay step rather than reassigning the bill.
