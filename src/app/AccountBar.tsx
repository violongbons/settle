import { getSignedInUser } from "@/lib/supabase/server";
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
      <span className={styles.email}>{user.email ?? "Signed in"}</span>
      <form action="/auth/signout" method="post">
        <button type="submit" className={styles.signOut}>
          Sign out
        </button>
      </form>
    </div>
  );
}
