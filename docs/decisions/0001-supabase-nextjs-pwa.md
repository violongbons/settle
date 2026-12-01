# 0001 · Supabase and Next.js as a PWA

**Date.** 2026-10-20
**Status.** Decided. Invites changed from email to links in [0002](0002-auth-and-membership.md); chore notifications are in-app for now, not email, per [0003](0003-chore-rotation-and-notifications.md). Email to members is off the table entirely since [0006](0006-join-with-a-code.md): there will be no sending domain, and only household creators have an email on file.

**Context.** Settle is a shared household ledger and chore rotation dashboard for groups of 2–5 roommates. Every member of a household has to see the same expenses, exemptions, chores, and bills, including entries they didn't create, and nobody outside the household can see any of it. The app needs accounts and invites, Admin and Member roles, relational data (splits, per-category exemptions, rotations), balances that stay accurate, and email reminders for bills. It doesn't need camera or location access in v1. Roommates may use it on their phones, so it has to work well on mobile.

**Decision.** Use Supabase for the database, auth, and household access rules, and Next.js for the front end, delivered as a mobile-first PWA. Invites and reminders go out by email in v1.

**Why not the alternatives.**
- *A custom back end (Django, FastAPI).* I would have to build auth, invites, roles, scheduled jobs, and storage myself. Auth is the easiest part to get subtly wrong, and none of it is what makes Settle different.
- *Firebase.* It has strong push notifications, but its document model fits splits, exemptions, and balances poorly, and it's harder to leave later.
- *Streamlit.* It has no real multi-user auth or roles, and its mobile experience is weak.
- *Native (Flutter or React Native).* The main reasons to go native are camera access and reliable push on iPhone. I dropped the camera from v1, and email is enough for bill reminders. Native would add an install step for every roommate, which works against the PRD's adoption risk, and it adds app store accounts and review. A PWA lets someone join from an invite link and then add the app to their home screen.

**What would change my mind.**
- If row-level security can't express "a member sees only their own household's data" and the Admin/Member permissions, I'd reconsider Supabase.
- If real users ignore email reminders, or instant push on iPhone turns out to be the main value, I'd add a native client on the same Supabase back end.
- If SMS invites or reminders become a requirement, I'd add a provider such as Twilio, which costs per message.
