# 0002 · Email sign-in, placeholder members, and invite links

**Date.** 2026-11-17
**Status.** Decided. The invite and "register first, then join" parts are replaced by [0006](0006-join-with-a-code.md): invitees now join with a code and no email. Update 2026-12-11: the 6-digit code needs the custom email template, and Supabase only allows editing templates on projects with custom SMTP. A project on Supabase's built-in sender (for example, a fresh setup on another computer) gets the default email instead: a link that only works in the browser that asked for it, and no code. Both work with the app as it is; see the README's sign-in step.

**Context.** Story 1 says someone should be using Settle within 30 seconds of opening it, with no setup wizard. Story 10 says a new household starts with equal splits and Admin/Member roles, and that members join "by email or invite link." The PRD's biggest risk is adoption: one enthusiastic person sets Settle up and the rest of the household never keeps it current. Roommates will mostly use it on their phones, often as a PWA added to the home screen (0001). Before this, the app had no accounts at all: a "Demo user" dropdown chose who you were, and the database let anyone with the public key read and write everything.

**Decision.**
- **Sign in by email, with no passwords.** Supabase sends one email with both a magic link and a 6-digit code; either one signs you in. Sessions live in cookies via `@supabase/ssr` so server-rendered pages know who's signed in.
- **Placeholder members.** An Admin can add roommates by name before they have accounts, and anyone can log expenses for them. When a roommate joins, they claim their name and inherit everything already logged under it.
- **Invite links, not invite emails, for now.** Each household has one shareable link that lasts 7 days, and an Admin can replace it or turn it off. This changes 0001, which said invites would go out by email. Story 10 accepts either.
- **Register first, then join.** Opening an invite link while signed out goes to sign-in first. A new person confirms their email, which creates their account, and only then comes back to the invite to claim their name or join as someone new. Nobody is added to a household without a confirmed email; the database refuses to accept an invite from anyone who isn't signed in.
- **One household per person in the app.** The schema allows several (one member row per person per household), so trips or a second home can come later without a migration.
- **The database enforces who can do what.** Row-level security limits every signed-in user to their own household. Only the person who entered an expense can change it, and only the person who was paid can record a payment. Creating households, adding members and joining go through security-definer functions that check the caller. The app checks the same rules first so people see friendly messages, but it isn't the line of defense.

**Why not the alternatives.**
- *Passwords.* They add a "forgot password" flow and one more thing for every roommate to manage, and they slow down the first visit, against Story 1.
- *Magic link only.* An installed PWA on iPhone opens email links in Safari, not in the app, so the session lands in the wrong place. Supabase's default link also only works in the browser that requested it. The code works anywhere you can type.
- *Google or Apple sign-in.* Quick for people who have those accounts, but it's more setup (developer accounts, consent screens), and email works for everyone. It can be added later alongside email.
- *Everyone has to sign up before anything can be logged.* That makes the first person wait on the slowest roommate, which is exactly the adoption risk. Placeholders let one person start today.
- *Invite emails.* Sending them from the app needs Supabase's service-role key on the server, plus a verified sending domain. A link pasted into the group chat is where roommates already talk, and it needs neither.
- *Enforcing permissions only in the app.* The public key ships in every browser, so anyone could call the database directly and skip the app's checks.

**Tradeoffs I'm accepting.**
- Anyone holding an invite link can claim any unclaimed name. That's acceptable among roommates. An Admin can replace the link if it spreads too far.
- Every sign-in on a new device costs an email. Supabase's built-in sender only allows a few per hour, so real use needs a custom SMTP provider (Resend for now) and a verified domain before people with other email addresses can sign in.

**What would change my mind.**
- If roommates often lose access because they can't get to their email on the device in front of them, I'd add Google/Apple sign-in or passkeys.
- If a household wants to remove the Admin's control over names (for example, people renaming themselves), I'd add a member-editable profile and a policy for it.
- If people really do need several households (trips, a summer sublet), I'd add a household switcher. The schema already supports it.
- If invite links leak in practice, I'd switch to single-use links or invite emails.
