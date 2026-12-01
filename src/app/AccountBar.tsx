import { getSignedInUser } from "@/lib/supabase/server";
import SignOutButton from "./SignOutButton";
import styles from "./account.module.css";

/** Who's signed in, plus sign-out. Renders nothing when signed out or when Supabase isn't configured. */
export default async function AccountBar() {
  let user = null;
  try {
    user = await getSignedInUser();
  } catch {
    // The page itself shows the config error.
  }
  if (!user) return null;
  return (
    <div className={styles.bar}>
      <span className={styles.email}>{user.email ?? (user.anonymous ? "Signed in on this device" : "Signed in")}</span>
      <SignOutButton anonymous={user.anonymous} />
    </div>
  );
}
