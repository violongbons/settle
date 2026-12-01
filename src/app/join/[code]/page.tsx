import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatCode, normalizeCode } from "@/lib/settlement/codes";
import { deviceCodePreview, invitePreview } from "@/lib/settlement/remote";
import { getSignedInUser, createClient } from "@/lib/supabase/server";
import styles from "../../login/login.module.css";
import JoinForm from "./JoinForm";
import MoveDeviceForm from "./MoveDeviceForm";

export const metadata = { title: "Join a household · Settle" };

/**
 * Where an invite link or a typed code lands (0012). Reachable signed out: nobody needs an account
 * to see this page, and pressing Join signs them in without an email.
 */
export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Settle</h1>
      <Suspense
        fallback={
          <p className={styles.meta} role="status">
            Checking your code…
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
    label: "That code doesn't work",
    text: "Check it against the message you got. Codes are 8 letters and numbers, like ABCD-1234.",
  },
  expired: {
    label: "This invite code has expired",
    text: "Invite codes last 7 days. Ask an admin of the household for a new one.",
  },
  revoked: {
    label: "This invite code was turned off",
    text: "An admin made a new code or turned this one off. Ask them for the current one.",
  },
  deviceExpired: {
    label: "This new device code has expired",
    text: "New device codes last 24 hours. Make another from Settle on your old device, or ask an admin.",
  },
  used: {
    label: "This new device code was already used",
    text: "Each code works once. Make another from Settle on your old device, or ask an admin.",
  },
};

function Unavailable({ kind }: { kind: keyof typeof UNAVAILABLE }) {
  const { label, text } = UNAVAILABLE[kind];
  return (
    <>
      <div className={`${styles.state} ${styles.warn}`} role="alert" data-state={`code-${kind}`}>
        <span className={styles.stateLabel}>{label}</span>
        {text}
      </div>
      <p className={styles.note}>
        <Link href="/join">Enter a different code</Link>
      </p>
    </>
  );
}

function LoadError({ message }: { message: string }) {
  return (
    <div className={`${styles.state} ${styles.error}`} role="alert" data-state="load-error">
      <span className={styles.stateLabel}>Couldn&apos;t check this code</span>
      {message} Reload to try again.
    </div>
  );
}

async function JoinContent({ params }: { params: PageProps<"/join/[code]">["params"] }) {
  const { code: raw } = await params;
  const code = normalizeCode(decodeURIComponent(raw));
  const user = await getSignedInUser().catch(() => null);

  const invite = await invitePreview(createClient, code);
  if (!invite.ok) return <LoadError message={invite.error} />;

  // Not an invite: it may be a new device code instead.
  if (invite.value.status === "invalid") {
    const device = await deviceCodePreview(createClient, code);
    if (!device.ok) return <LoadError message={device.error} />;
    const d = device.value;
    if (d.status !== "ok") return <Unavailable kind={d.status === "expired" ? "deviceExpired" : d.status} />;
    if (d.callerInHousehold) {
      return (
        <div className={`${styles.state} ${styles.warn}`} role="alert" data-state="device-in-household">
          <span className={styles.stateLabel}>This device is already signed in</span>
          It&apos;s signed in to a household already. To use it as <strong>{d.memberName}</strong>, sign out
          first (top right), then open this code again. <Link href="/">Go to your household</Link>.
        </div>
      );
    }
    return (
      <>
        <p className={styles.sub}>
          Use Settle as <strong>{d.memberName}</strong> in <strong>{d.householdName}</strong> on this
          device.
        </p>
        <MoveDeviceForm code={code} />
      </>
    );
  }

  const preview = invite.value;
  if (preview.status !== "ok") return <Unavailable kind={preview.status} />;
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
      <JoinForm code={code} placeholders={preview.placeholders} email={user?.email ?? null} signedIn={!!user} />
      {!user && (
        <p className={styles.note}>
          No email or password needed. You&apos;ll stay signed in on this device; if you switch phones,
          Settle can give you a code to move over. Already use Settle with an email?{" "}
          <Link href={`/login?next=${encodeURIComponent(`/join/${code}`)}`}>Sign in first</Link>.
        </p>
      )}
      <p className={styles.meta}>Code {formatCode(code)}</p>
    </>
  );
}
