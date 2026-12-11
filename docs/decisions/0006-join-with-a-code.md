# 0006 · Roommates join with a code, no email

**Date.** 2026-12-01
**Status.** Decided. Replaces the "register first, then join" part of 0002. Update 2026-12-11: Resend isn't required. On Supabase's built-in sender, the creator signs in with their Supabase account's address instead (the built-in sender only delivers to the project's team), with the link-only default email described in 0002.

**Context.** Under 0002, everyone signs in with an emailed link or code, including people opening an invite. Sending those emails to anyone but the project owner needs a verified sending domain in Resend, and Settle won't have one: there's no plan to connect it to a domain. So the person who sets up a household could sign in, but nobody they invited could, which meant the invite flow, and every feature that needs a second real person (rotations, settling up, bill owners), couldn't actually be used.

**Decision.**
- **The household's creator still signs in by email.** That one address is the Resend account's own, which works without a domain. Only email accounts can create a household; the database refuses anyone else (`create_household`, hint `needs_email`).
- **Everyone else joins with the invite code.** Each household has one code, 8 characters like `7K3Q-M9XA`, lasting 7 days, that an Admin can replace or turn off (same rules as the 0002 link). The Admin shares it as a link (`/join/<code>`) or as the code itself, typed at `/join`. Typing it is what works inside the installed app on iPhone, which can't open links from the group chat (the same reason 0002 added the 6-digit email code).
- **Joining signs you in without an email.** `/join` is reachable signed out. Pressing Join makes a Supabase anonymous account (signed in, with no email or password) and then claims a placeholder name or adds a new member, through the same `accept_invite` as before. The account is only made on that button press, so link previews in a group chat don't create accounts.
- **New device codes.** An anonymous account lives in one browser. To move to a new phone, the member makes a code on their old device, or an Admin makes one for them if the old device is gone. It works once, for 24 hours, and moves their member (and everything logged under it) onto the new device's account. The old device stays signed in, but to an account with no household. Email accounts can't get one; they just sign in again.
- **Codes are typed by hand, so they forgive mistakes.** Crockford base32 (no I, L, O or U); dashes, spaces and lower case are ignored, and O/I/L are read as 0/1/1. 40 random bits each.
- **Old invite links stop working.** The uuid token is replaced by the code; an Admin sees a new code on the home page.

**Why not the alternatives.**
- *Passwords for invitees.* Turning off email confirmation would let people sign up with a password and no email sent, and work on any device. But it brings back the passwords 0002 rejected, there'd be no "forgot password" (that needs email), and Supabase's confirmation setting is project-wide, so it would also apply to the creator.
- *Keep email and add a sending domain.* Not happening for this project.
- *Google or Apple sign-in.* Works on every device, but needs developer accounts and consent screens, and not every roommate wants to use one. Still possible later alongside codes.
- *A separate secret code alongside the link.* If both go in the same group chat message, the second secret adds nothing. One code, shareable either way, is simpler.
- *Generating sign-in links with the service-role key from a script.* Fine for one developer testing, useless for real roommates, and it puts the key that skips all security on a laptop.

**Tradeoffs I'm accepting.**
- **Clearing the browser, or losing the phone, loses the account.** Recovery depends on an Admin making a new device code. If the only Admin loses access too, they sign in by email again, since their account isn't anonymous.
- **Anyone can create an anonymous account,** without even having a code. Such an account can't create a household, can't see any household's data, and can only call the preview and join functions. Supabase limits anonymous sign-ins to 30 per hour per IP address by default. No CAPTCHA for now.
- **A leaked invite code lets someone join** and claim any unclaimed name, as with 0002's link. An Admin can make a new code. Guessing a code is impractical (about a trillion possibilities, only a handful live at once).
- **Abandoned anonymous accounts pile up** in Supabase's user list (from moves, and from people who press Join and then fail). They hold no data. They can be deleted from the dashboard; there's no automatic cleanup.
- **Sign-out is effectively permanent for anonymous members,** so the app asks before doing it.

**What would change my mind.**
- If roommates lose access often, add a way to attach a password or a passkey to an anonymous account (Supabase supports converting an anonymous user in place, keeping its id and data), or Google/Apple sign-in.
- If anonymous sign-ups get abused, add Supabase's CAPTCHA support to the join button.
- If a domain ever does get connected, "add your email" becomes the easy fix for the first tradeoff, using the same in-place conversion.

**Setup.** Run `supabase/migrations/0012_join_with_code.sql`, and turn on **Authentication → Sign In / Providers → Allow anonymous sign-ins** in the Supabase dashboard. `supabase/dev/join-check.sql` checks the rules.
