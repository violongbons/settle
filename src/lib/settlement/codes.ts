// Invite and new-device codes (0012_join_with_code.sql): 8 characters of Crockford base32,
// shown as ABCD-EFGH. Pure functions, shared by the join page, the invite panel and remote.ts.

const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/** What someone typed, as stored: no dashes or spaces, upper case, O read as 0 and I/L as 1. Same as normalize_code() in SQL. */
export function normalizeCode(input: string): string {
  return input
    .replace(/[^0-9A-Za-z]/g, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

/** True when `input` could be a code (after normalizing). Says nothing about whether it works. */
export function isCode(input: string): boolean {
  return CODE_RE.test(normalizeCode(input));
}

/** ABCDEFGH -> ABCD-EFGH, for showing and sharing. */
export function formatCode(code: string): string {
  const c = normalizeCode(code);
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}
