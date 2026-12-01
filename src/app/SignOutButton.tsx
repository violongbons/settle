"use client";

import styles from "./account.module.css";

/**
 * Sign-out is a plain POST form. Without an email (0012) there's no way to sign back in, only a new
 * code, so ask first.
 */
export default function SignOutButton({ anonymous }: { anonymous: boolean }) {
  return (
    <form
      action="/auth/signout"
      method="post"
      onSubmit={(e) => {
        if (
          anonymous &&
          !confirm(
            "You joined without an email, so you can't sign back in on your own. To get back in you'll need a new code from your household. Sign out anyway?",
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <button type="submit" className={styles.signOut}>
        Sign out
      </button>
    </form>
  );
}
