import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { invitePreview } from "@/lib/settlement/remote";
import { getSignedInUser, createClient } from "@/lib/supabase/server";
import styles from "../../login/login.module.css";
import JoinForm from "./JoinForm";

export const metadata = { title: "Join a household · Settle" };

/** Where an invite link lands. proxy.ts has already sent signed-out visitors to /login and back. */
export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Settle</h1>
      <Suspense
        fallback={
          <p className={styles.meta} role="status">
            Checking your invite…
          </p>
        }
      >
        <JoinContent params={params} />
      </Suspense>
    </main>
  );
}

const UNAVAILABLE = {
  invalid: {
    label: "This invite link doesn't work",
    text: "It may have been copied only partly. Ask whoever sent it to send it again.",
  },
  expired: {
    label: "This invite link has expired",
    text: "Invite links last 7 days. Ask an admin of the household for a new one.",
  },
  revoked: {
    label: "This invite link was turned off",
    text: "An admin made a new link or turned this one off. Ask them for the current one.",
  },
};

async function JoinContent({ params }: { params: PageProps<"/join/[token]">["params"] }) {
  const { token } = await params;
  const user = await getSignedInUser().catch(() => null);
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${token}`)}`);

  const r = await invitePreview(createClient, token);
  if (!r.ok) {
    return (
      <div className={`${styles.state} ${styles.error}`} role="alert" data-state="load-error">
        <span className={styles.stateLabel}>Couldn&apos;t check this invite</span>
        {r.error} Reload to try again.
      </div>
    );
  }

  const preview = r.value;
  if (preview.status !== "ok") {
    const { label, text } = UNAVAILABLE[preview.status];
    return (
      <div className={`${styles.state} ${styles.warn}`} role="alert" data-state={`invite-${preview.status}`}>
        <span className={styles.stateLabel}>{label}</span>
        {text}
      </div>
    );
  }
  if (preview.alreadyMember) redirect("/");
  if (preview.inOtherHousehold) {
    return (
      <div className={`${styles.state} ${styles.warn}`} role="alert" data-state="in-other-household">
        <span className={styles.stateLabel}>You&apos;re already in a household</span>
        Settle supports one household per person for now, so you can&apos;t also join{" "}
        <strong>{preview.householdName}</strong>. <Link href="/">Go to your household</Link>.
      </div>
    );
  }

  return (
    <>
      <p className={styles.sub}>
        You&apos;ve been invited to join <strong>{preview.householdName}</strong>.
      </p>
      <JoinForm token={token} placeholders={preview.placeholders} email={user.email} />
    </>
  );
}
