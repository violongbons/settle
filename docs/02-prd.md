# Product Requirements Document

## 1. Overview

**Settle** is a shared household ledger and chore rotation dashboard for roommates. It replaces the "who owes who," "whose turn is it," and "oops, we forgot this bill" conversations with documented, transparent splits and records everyone in the household can see.

Settle is part expense tracker, part task manager, and part reference guide for everyone in an established household group. It is a system of record and coordination — it does not move money itself; it tracks who owes what and lets people mark debts settled outside the app (cash, Venmo, etc.).

## 2. Problem & Job to Be Done

**Job story:** When I need to divide financial and household responsibilities between multiple housemates, I want a clear line of communication and documentation so my roommates and I can all share equal (or equitable) amounts of time and money.

Today, households handle this with a mix of group chats and shared notes, which loses history, buries decisions, and puts the burden on whoever remembers to keep track. Settle centralizes that record so it's visible, dated, and not dependent on one person's memory.

## 3. Target Users

- **Primary:** Groups of 2–5 roommates splitting rent, utilities, groceries, or household chores who want to avoid miscommunication and awkward "whose turn is it" / "I did it last time" conversations.
- **Secondary:** Individuals tracking their own expenses and chores, groups traveling together, other long-term shared-housing situations, or anyone currently running their household through a group chat plus a shared notes app.

## 4. Research Insights

Source: W03 interview (`docs/research/Interview`).

- **Effort scales with relationship and commitment, not features.** The interviewee (living alone, previously with one roommate) said they'd invest in personalizing a system only if they expected to use it long-term and with people they were close to. With strangers or short-term arrangements, they'd rather just talk it out.
  - **Implication:** Settle needs a low-effort default path for casual/skeptical users *and* a deeper customization path for the "household lead" who's willing to set things up properly. Neither can be the only option.
- **"Equal" and "equitable" are not the same, and the right answer depends on the group.** The interviewee was explicit that splits shouldn't always be forced equal.
  - **Implication:** Equal-split needs to be the default (so the app is usable immediately), but exceptions per person/category must be first-class, not a workaround.

These two takeaways directly motivate the "quick start with defaults" and "category-specific exemptions" requirements in Section 7, and they're also the basis for the concept brief's open question below.

## 5. Goals & Success Criteria

Settle is working if:

- A household can go from "nothing set up" to "logging real expenses and chores" in one sitting, using defaults, without a setup wizard blocking them.
- A household that wants exceptions (someone's exempt from groceries, a non-equal split, a fixed chore assignment) can express that without breaking the shared record for everyone else.
- At any point, any member can answer "who owes who, how much, and why" and "whose turn is it and did they do it" without asking another roommate.
- A household still has accurate, trusted balances and chore history after 3+ months of real use — i.e., people keep the data current instead of it drifting stale and being abandoned (this is the concept brief's stated biggest risk; see Section 8).
- When someone moves out or the household settles up, there's a documented final balance that both sides trust as accurate, instead of a disputed guess.

These are qualitative success signals, not measured KPIs — there's no usage data yet to set numeric targets against. Once the app has real users, these should be replaced with measurable adoption/retention numbers.

## 6. Scope

### 6.1 In scope for v1 (MVP)

Prioritized around the core loop: set up a household → log/split expenses with exceptions → track chores on a rotation → get reminded about bills → settle up. **This is the final v1 scope: v1 feature work closed on 2026-11-29.** Anything listed here that wasn't fully built (noted in section 7 and in `docs/backlog.md`) moves to a later version along with everything in 6.2.

| # | Feature | Backlog story |
| --- | --- | --- |
| 1 | Household setup & conventions (members, default equal split, roles) | Story 10 |
| 2 | Quick start with defaults (no setup wizard blocking core use) | Story 1 |
| 3 | Category-specific expense exemptions | Story 3 |
| 4 | Settlement summary (move-out / settle-up balances) | Story 4 |
| 5 | Responsibility tracker with rotation | Story 7 |
| 6 | Bills & subscriptions tracking with reminders | Story 6 |
| 7 | Household calendar, read-only (moved up from v1.1+ during build) | Story 9 |
| 8 | Notes & documents (moved up from v1.1+ and rescoped during build) | Story 8 |

### 6.2 Deferred to later versions (v1.1+)

v1 is feature-complete. Everything below, and any other feature not built in v1, is pushed to a later version. Some of these extend Settle beyond the core expense/chore loop into general household coordination; they're valuable but not required to prove the core job-to-be-done, and some (chat) directly touch the concept brief's open question about whether they're additive or just a worse group chat. Others are the unbuilt parts of v1 stories.

| # | Feature | Backlog story |
| --- | --- | --- |
| 9 | Advanced customization controls | Story 2 |
| 10 | Household chat & communication | Story 5 |
| 11 | Custom calendar events and per-event notifications (the parts of Story 9 not in v1) | Story 9 |
| 12 | Push notifications for chore turns and bill reminders (v1 is in-app only; email isn't planned, since Settle won't have a sending domain, see `docs/decisions/0006`) | Stories 6, 7 |
| 13 | Photo proof when marking a chore done (v1 takes notes only) | Story 7 |
| 14 | Custom household conventions: a separate Conventions section, custom roles and permissions, and a rules summary sent to members (v1 has equal splits, Admin/Member roles and per-category exemptions) | Story 10 |

### 6.3 Non-goals

- **Settle does not process payments.** It tracks and documents who owes what; settling up happens outside the app (cash, Venmo, Zelle, etc.), and users mark it as settled in Settle.
- Settle is not a replacement for a lease or legal document itself — Notes & documents (Story 8) stores copies and info, not a legal source of truth.
- Settle is not a password manager. Notes are readable by everyone in the household, so shared logins don't belong there.

## 7. Feature Requirements

Full acceptance criteria for each story live in `docs/backlog.md`; this section summarizes intent and calls out anything the PRD adds or clarifies. If a future request contradicts what's below, that's a signal to revisit this doc, not to guess.

### 7.1 Household Setup & Conventions (Story 10)
Creating a household defaults to equal expense sharing and two roles (Admin, Member) so it's usable immediately. Deeper convention setup (per-category defaults, opt-outs, custom roles) is optional and separate from basic setup — a household can skip it entirely and rely on defaults. In v1, per-person category opt-outs exist as exemptions (7.3); the separate Conventions section and custom roles are deferred to a later version (6.2).

**Joining (changed during build, `docs/decisions/0006`).** Only the person who creates a household signs in with an email. Everyone else joins with the household's invite code, shared as a link or typed in, with no email or password. Their account lives on the device where they joined; a single-use "new device" code moves them to another phone or browser. An Admin adds roommates by name first if they want expenses logged for them before they join. Story 10's "add members by email or invite link" is met by the invite code.

### 7.2 Quick Start with Default Settings (Story 1)
First launch must not gate core actions (create household, invite members, log an expense, log a chore) behind a multi-step wizard. Configuration is available, never required, on day one.

**Expense entry (Story 11).** Any member can add an expense (label, cost, date, category, payer, split) and sees every household expense. Only the member who entered an expense can edit or delete it. Each member can view a summary of just their own balances.

### 7.3 Category-Specific Expense Exemptions (Story 3)
Any shared expense category (groceries, utilities, etc.) can have per-person exemptions. Exempting someone from one category (e.g., groceries) has no effect on their obligation in other categories (e.g., utilities), and the split among remaining members recalculates automatically.

### 7.4 Settlement Summary (Story 4)
On request, Settle produces a net-balance summary per person ("Person A owes Person B $247") from the household's expense and exemption history. Balances within a small threshold (e.g., $5) can be flagged as forgivable rather than requiring exact settlement; only the person owed the balance can forgive it. A household with too little history (< 3 months) should be warned rather than shown a misleadingly precise number. Balances above the threshold are paid outside Settle and marked settled, and only by the person who was paid (added during build). Settled and forgiven balances are saved for the whole household and drop off the summary; when none are left it reads "All squared up." (An earlier "Reset balances" step was removed during build: once forgiving was saved, every resolved balance already leaves the list, so there was nothing left to reset.)

### 7.5 Responsibility Tracker with Rotation (Story 7)
Shows the current rotation order, who completed the last cycle, and whose turn it is now. Marking a task complete advances rotation automatically and notifies the next person; optional notes can be attached as proof (photo proof is deferred to a later version, 6.2). Non-rotating (fixed) duties are supported as a distinct assignment type that still tracks completion but doesn't auto-advance. A task can't be marked complete ahead of its due date. Only the person whose turn it is can mark it done; the date check applies to rotating duties, while fixed duties can be marked done any time (added during build). For now notifications are in-app only (a banner on the home and Responsibilities pages). Email isn't planned: Settle won't have a verified sending domain, so most members have no email on file (0006). Reaching people outside the app would mean push notifications, which need hosting. Proof is a text note; photos are a follow-up. Each chore also lists its upcoming turns, and they appear on the Calendar (7.10). Overdue turns (added during build): an overdue chore stays with its person and is marked overdue; the history shows how many days late each turn was done; and the person who added a rotating chore, or an Admin, can skip a stalled turn so it passes to the next person (the skipped person is told, and the skip is recorded in the history). There are no overdue reminders yet; they need a scheduler, like bill reminders (7.6).

### 7.6 Bills & Subscriptions Tracking (Story 6)
Recurring bills/subscriptions are listed by due date with an assigned owner and a cost split. Reminders (e.g., 1 week / 1 day before) trigger notifications and can be snoozed. One-time expenses are distinguished from recurring ones and don't generate future reminders. Overdue bills stay visible, marked overdue rather than disappearing. Added during build: marking a bill paid adds it to the expenses (paid by the bill's owner, split the way the bill says, amount editable because utilities vary), so balances include it without a second entry (the expense is labelled "Bill" in the expense list, and the settlement summary says how many paid bills it includes; unpaid bills aren't counted, since no money has moved); only the owner can mark it paid or snooze it, and anyone can add a bill while its creator or an Admin edits it. Bills repeat monthly, every 3 months or yearly. Reminders are in-app only for now, like chore notifications: a "Bills to pay" banner for the owner on the home and Bills pages from the first reminder point until it's paid or snoozed, with the bill highlighted on the list. Push reminders need hosting and a scheduler; email isn't planned (see 7.5). See `docs/decisions/0004`.

### 7.7 Advanced Customization Controls (v1.1+, Story 2)
A separate "Advanced Settings" area for households/users who want to tailor behavior beyond the defaults. Kept out of basic Settings so casual users aren't confronted with it (directly reflects the interview takeaway that effort should be optional, not assumed).

### 7.8 Household Chat & Communication (v1.1+, Story 5)
A household-scoped message space (group messages, pinned messages, images, polls, DMs) separate from members' personal group chat, with per-user notification controls. Given the concept brief's open question about whether this out-competes an existing group chat, this should be validated with users before/while building it rather than assumed to be wanted.

### 7.9 Notes & Documents (Story 8, rescoped during build)
A shared page of free-text notes (lease dates, landlord and maintenance contacts, house rules) and uploaded PDFs (the lease, insurance policies). Everyone in the household can read everything; the person who added a note or file, or an Admin, can edit or delete it. PDFs are up to 10 MB, kept private to the household, and open in the browser's own viewer. This replaces the original hub of structured entries with password-protected logins: sensitive entries are dropped, and the page asks people not to store passwords. See `docs/decisions/0005`.

### 7.10 Household Calendar (Story 9, simple version in v1)
A month view of everything dated that the other features already store: bill due dates, chore turns (including future turns projected from each schedule, and finished or skipped ones), expenses, and settle-ups. Events are color-coded and labelled by type, each type can be switched off, hovering shows the detail (who's responsible, amounts), and picking a day lists everything on it. It's read-only; changes happen on each feature's own page. Custom household events (dinners, inspections) and per-event notification preferences are deferred to v1.1+ (6.2). See `docs/decisions/0005`.

## 8. Open Questions & Risks

Carried over from the concept brief, unresolved:

- **Adoption risk:** one person may set Settle up out of enthusiasm, while the rest of the household doesn't keep it current — at which point it's worse than the text-thread-plus-notes-app status quo it's meant to replace. Nothing in the current scope directly solves this; it should stay a lens for reviewing every feature ("does this reduce the burden of staying current, or add to it?").
- **Equal vs. equitable:** the app defaults to equal splits, but the interview and the concept brief both flag that equal isn't always the right model for people who are close with their roommates. Exemptions (Story 3) are the current answer; whether that's sufficient (vs., say, weighted splits) is untested.
- **Losing access (added with 0006):** roommates who joined with a code have no email, so clearing their browser or losing their phone locks them out until someone makes them a new device code. If this happens often, Settle should let them add a password or passkey, or Google/Apple sign-in.
- **Chat redundancy:** does in-app chat (Story 5) meaningfully beat the group chat households already have, or does it just fragment the conversation? Flagged in scope (7.8) as needing validation, not assumed.

## 9. Cross-Cutting Requirements

Per project conventions (`CLAUDE.md`):

- **Every feature needs an explicit empty state** (e.g., no expenses logged yet, no chores set up yet, no bills added) **and an explicit error state** (e.g., failed calculation, sync failure, invalid exemption). These aren't optional polish — a feature isn't done without both.
- No new dependency should be added without a stated reason.

## Appendix: Evidence Index

| Story | Evidence |
| --- | --- |
| 1. Quick Start with Defaults | W03 interview |
| 2. Advanced Customization | W03 interview |
| 3. Category-Specific Exemptions | Personal preference, W03 interview |
| 4. Settlement Summary | Observed behavior |
| 5. Household Chat | Observed behavior, W03 interview |
| 6. Bills & Subscriptions | Interview with own roommates |
| 7. Responsibility Tracker | Observed in own household |
| 8. Lease & Documents Hub | W03 interview |
| 9. Unified Calendar | Derived from other stories |
| 10. Household Setup & Conventions | Derived from other stories, W03 interview |
