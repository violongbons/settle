import Link from "next/link";
import styles from "../login/login.module.css";
import CodeForm from "./CodeForm";

export const metadata = { title: "Enter a Code · Settle" };

/**
 * Where someone types an invite code or a new device code, e.g. inside the installed app, which
 * can't open links from the group chat. Reachable signed out (proxy.ts).
 */
export default function EnterCodePage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Settle</h1>
      <p className={styles.sub}>
        Got a code from your household? Enter it to join, or to use Settle on a new device. No email
        needed.
      </p>
      <CodeForm />
      <p className={styles.note}>
        Setting up a new household? <Link href="/login">Sign in with your email</Link> instead.
      </p>
    </main>
  );
}
