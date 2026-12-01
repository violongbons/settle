# User Stories & Acceptance Criteria

*v1 feature work closed on 2026-11-29. Stories 2 and 5, and every criterion marked deferred or partly met below, are pushed to later versions (see `docs/02-prd.md` 6.2).*

---

## Story 1: Quick Start with Default Settings

**Story:** As a casual user unsure of my commitment level, I want to launch the app for the first time and immediately use pre-configured default settings, so that I can start using the app in under 30 seconds without making configuration decisions.

### Acceptance Criteria

- [ ] Given I install and open the app for the first time, when the app launches, then I am NOT prompted with a multi-step setup wizard
- [ ] Given I open the app with default settings, when I navigate to the main features, then all core functions work without additional configuration
- [ ] Given I open the app for the first time, when I attempt to complete basic tasks (e.g., create a household, invite members), then I can do so immediately without additional setup screens
- [ ] Given the app has default settings enabled, when I try to access any feature that requires configuration, then I am blocked and prompted to configure it (negative case)

### Evidence
- W03 interview

---

## Story 2: Advanced Customization Controls

*Deferred to a later version (v1.1+).*

**Story:** As a user who plans to use this app daily, I want access to granular customization controls across all aspects of the app, so that I can tailor every feature, layout, and behavior to match my exact workflow and preferences.

### Acceptance Criteria

- [ ] Given I am an advanced user opening Settings, when I view the Settings menu, then I see an "Advanced Settings" or "Customization Hub" section that is separate from basic settings
- [ ] Given I am in the Customization Hub, when I look at available options, then I can customize a variety of the app's main elements
- [ ] Given customization options are available, when I apply a customization, then the changes persist after I close and reopen the app
- [ ] Given I have not opened Advanced Settings, when I view basic Settings, then customization options are not visible or buried in defaults (negative case)

### Evidence
- W03 interview

---

## Story 3: Category-Specific Expense Exemptions

**Story:** As a roommate managing shared finances and responsibilities, I want to define and apply exceptions to equal splits so that I can account for differences in income, circumstances, or preferences without forcing everyone into the same arrangement or breaking the system.

### Acceptance Criteria

- [ ] Given a shared expense category (groceries, utilities, etc.), when the user marks a roommate as exempt from that category, then that person no longer pays for it
- [ ] Given a roommate is exempted from a category, when the system calculates the split, then it adjusts the split among remaining people
- [ ] Given a roommate is exempted from groceries, when a utilities bill is added, then that person is still required to pay for utilities
- [ ] Given a category has exemptions, when I try to apply the exemption to a different category, then it does not automatically apply to other categories (negative case)

### Evidence
- Personal preference
- W03 interview

---

## Story 4: Settlement Summary

**Story:** As a roommate preparing to move out or settle accounts, I want to calculate and document final payments owed between roommates so that I can pay back what I owe with proof and avoid disputes when I leave or the group separates.

### Acceptance Criteria

- [ ] Given a household with 3+ months of shared expenses and active exemptions, when the user requests a "Settlement Summary", then the system shows each person's total paid vs. owed
- [ ] Given a Settlement Summary is generated, when I view it, then it displays net balances in the format "Person A owes Person B $247"
- [ ] Given a Settlement Summary exists with balances within a $5 threshold, when I review the balances, then they can be forgiven, but only by the person owed
- [ ] Given a household has less than 3 months of expenses, when I request a Settlement Summary, then the system does not generate one or warns me (negative case)

### Evidence
- Observed behavior

---

## Story 5: Household Chat & Communication

*Deferred to a later version (v1.1+).*

**Story:** As a user who is good friends with their roommates, I want to have a space to communicate about household issues separate from our social groupchat, so that I can keep communicating household responsibilities separate from communicating socially.

### Acceptance Criteria

- [ ] Given the user is a member of a household, when I access the household, then there is a chatting function where all members can send messages to the entire group
- [ ] Given I am in the group chat, when I send a message, then I can pin important messages to the top, send images, and create polls
- [ ] Given I am in the group chat, when a message is sent, then push notifications are sent to users' devices based on their notification settings
- [ ] Given I am a household member, when I want to communicate privately, then I can direct message people within my group
- [ ] Given I have disabled notifications, when a message is posted in the group chat, then no notification is sent to me (negative case)

### Evidence
- Observed behavior
- W03 interview

---

## Story 6: Bills & Subscriptions Tracking

**Story:** As someone responsible for paying some household bills, I want to set up automatic reminders for recurring bills and subscriptions coming due, so that I never miss a payment deadline and can stay organized across rent, utilities, internet, and streaming services.

### Acceptance Criteria

- [x] Given I navigate to "Bills & Subscriptions", when I view the page, then I see a list of all recurring costs organized by due date with the ability to assign responsibility and divide up costs
- [x] Given I have added a recurring bill, when I set reminder notifications (1 week before, 1 day before, etc.), then those reminders are saved
- [ ] Given a recurring bill is approaching its due date, when the reminder trigger time arrives, then the assigned person receives a push notification and the bill is highlighted — *partly met: the bill is highlighted and the assigned person sees an in-app "Bills to pay" banner; push is deferred to a later version and needs hosting and a scheduler (docs/decisions/0004); email isn't planned, as there's no sending domain (docs/decisions/0006)*
- [x] Given a reminder has been triggered, when I choose to snooze it, then the reminder is postponed
- [x] Given I add a one-time expense, when I mark it as "one-time", then it appears only on the calendar without creating future reminders after that date passes
- [x] Given I have multiple recurring bills, when a bill is past its due date, then it is still shown but marked as overdue rather than upcoming (negative case)
- [x] *(added during build)* Given I pay a bill, when I mark it paid, then it's added to the shared expenses (paid by me, split the way the bill says) and a recurring bill moves to its next due date

### Evidence
- Interview with my own roommates

---

## Story 7: Responsibility Tracker with Rotation

**Story:** As a roommate who values fairness in household chores, I want to see the current cleaning rotation, know who's responsible this week, and get notified when it's my turn, so that chores are distributed equally and no one person gets overwhelmed or chores forgotten.

### Acceptance Criteria

- [x] Given I view the "Responsibilities" tab, when I access the page, then I see the rotation order clearly displayed with who completed it last and whose turn it is this week
- [ ] Given it is my turn for a rotating duty, when my turn arrives, then I receive a notification and the task appears on the calendar — *partly met: in-app notification, and turns appear on each chore's "upcoming turns" list and the Calendar (Story 9); push delivery is deferred to a later version and needs hosting; email isn't planned, as there's no sending domain (docs/decisions/0006)*
- [x] Given it is my turn, when I attempt to mark it complete before the due date, then I am blocked from doing so (negative case)
- [x] Given a roommate completes their responsibility, when they mark it as "done", then the system automatically advances to the next person in rotation with a notification sent
- [ ] Given I complete a responsibility, when I mark it done, then I can add optional notes/photos as proof — *partly met: notes work; photos are deferred to a later version*
- [x] Given the household has non-rotating duties, when I create fixed assignments, then the system still tracks completion dates but does not automatically cycle to the next person

### Evidence
- Observed in my household

---

## Story 8: Notes & Documents

*Rescoped during build (was "Lease & Documents Hub" with structured entries and password-protected logins; see docs/decisions/0005).*

**Story:** As a person who needs quick access to lease info, landlord contacts, and the lease itself, I want to keep shared notes and PDF documents in one place, so that anyone in the household can quickly find what they need without asking others or searching email.

### Acceptance Criteria

- [x] Given I open "Notes & documents", when I write a note with a title and text (lease dates, landlord and maintenance contacts, house rules), then everyone in the household can read it
- [x] Given I have a PDF (the lease, an insurance policy), when I upload it, then everyone in the household can open and view it
- [x] Given I wrote a note or uploaded a document, when I edit or delete it, then the change is visible to the household; an Admin can also edit or delete anyone's
- [x] Given someone else wrote a note and I'm not an Admin, when I view it, then I can read it but not change or delete it (negative case)
- [x] Given I pick a file that isn't a PDF, or is over 10 MB, when I try to upload it, then it's refused with the reason (negative case)
- [x] Given I'm not in the household, when I try to reach its notes or files, then I can't (negative case)

### Evidence
- W03 interview

---

## Story 9: Unified Household Calendar

**Story:** As someone juggling bills, chores, social plans, and household tasks, I want to see all household events (bill due dates, cleaning rotations, guest arrivals, lease dates) in one calendar view, so that I can plan my schedule and anticipate busy weeks without checking multiple app sections.

### Acceptance Criteria

*v1 is a read-only calendar of what the other features already store: bill due dates, chore turns, expenses and settle-ups (docs/decisions/0005). AC3 and AC4 are deferred to v1.1+.*

- [x] Given I open the Calendar view, when I view the calendar, then I see all events color-coded by type with the ability to toggle event types on/off to filter
- [x] Given I hover over a calendar event, when I do so, then the interface shows quick details like who's responsible or amounts due — *also: picking a day lists everything on it, which works on touch screens*
- [ ] Given I want to add a household event, when I add events like dinners or inspections, then I can choose from quick templates or create custom events — *deferred to v1.1+*
- [ ] Given I create a calendar event, when I set notification preferences, then calendar events prompt notifications based on the settings I dictate — *deferred to v1.1+*
- [x] Given I toggle off a specific event type, when I do so, then those events are no longer visible on the calendar (negative case)

### Evidence
- Observed based on previous user stories

---

## Story 10: Household Setup & Conventions

**Story:** As someone creating a new household, I want to quickly define household conventions (shared expense categories, member roles, and opt-out options) during setup, so that the app is tailored to how my roommates and I actually operate without needing multiple configuration sessions.

### Acceptance Criteria

- [ ] Given I am creating a household, when I create it, then I can quickly add members by email or invite link — *met by invite link: the household's invite code, shared as a link or typed in; invitees join with no email (docs/decisions/0006). Adding by email isn't built*
- [ ] Given I create a new household, when the system initializes it, then it defaults to "equal expense sharing" and basic member roles (Admin, Member) so the app is immediately usable
- [ ] Given I am configuring conventions, when I navigate to the "Household Conventions" section, then it is separate from basic setup — *deferred to a later version*
- [ ] Given I am in Household Conventions, when I customize which expense categories are shared by default (groceries, utilities, internet, etc.), then I can specify which members can opt out of specific categories without breaking the system
- [ ] Given I configure household conventions, when I set role types with specific permissions, then different roles have different access levels — *deferred to a later version*
- [ ] Given I finish configuration, when all members receive notification, then they see a summary of the household's rules and their role — *deferred to a later version*
- [ ] Given I complete setup, when I try to proceed without defining conventions, then the app allows me to skip and use defaults (negative case)

### Evidence
- Observed based on previous user stories
- W03 Interview

---

## Story 11: Expense Entry (Create / Read / Update / Delete)

**Story:** As a roommate sharing household costs, I want to add, view, edit, and delete the expenses I log, so that the shared record stays accurate and everyone can see who owes what without asking each other.

### Acceptance Criteria

- [ ] Given I am a household member, when I add an expense with a label, cost, and split, then it appears in the shared list with each person's share
- [ ] Given expenses exist, when any member opens the list, then they see every expense, and they can request a summary that shows only their own paid, owed, and net balances
- [ ] Given I entered an expense, when I edit it, then the list and every summary update
- [ ] Given I entered an expense, when I delete it (after confirming), then it is removed and balances recalculate
- [ ] Given an expense was entered by someone else, when I try to edit or delete it, then I am blocked (negative case)

### Evidence
- Added during build from the CRUD check; not from user research
