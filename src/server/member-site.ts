import "server-only";

/** Public address of the member site (MEMBER_SITE_URL), with a trailing slash. Only http(s) values are used; unset gives null. */
export function memberSiteUrl(): string | null {
  const raw = process.env.MEMBER_SITE_URL?.trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
