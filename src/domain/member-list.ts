/** The member list's address: search, status tab, order (always highest or newest first), and page. */

export const MEMBER_STATUSES = ["all", "active", "suspended", "closed"] as const;
export const MEMBER_SORTS = ["joined", "balance", "bets", "login", "updated"] as const;
/** Rows per page staff can choose; the first is the default. */
export const MEMBER_PAGE_SIZES = [50, 20, 100, 200] as const;

export type MemberStatusFilter = (typeof MEMBER_STATUSES)[number];
export type MemberSort = (typeof MEMBER_SORTS)[number];

export interface MemberListView {
  q: string;
  status: MemberStatusFilter;
  sort: MemberSort;
  limit: number;
  page: number;
}

const oneOf = <T extends string>(list: readonly T[], value: unknown): T => list.find((x) => x === value) ?? list[0];

export function parseMemberList(params: Record<string, string | string[] | undefined>): MemberListView {
  const page = Number(params.page);
  return {
    q: typeof params.q === "string" ? params.q.trim().slice(0, 40) : "",
    status: oneOf(MEMBER_STATUSES, params.status),
    sort: oneOf(MEMBER_SORTS, params.sort),
    limit: MEMBER_PAGE_SIZES.find((n) => String(n) === params.limit) ?? MEMBER_PAGE_SIZES[0],
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** The address for this view with `change` applied; anything but a page change goes back to page 1. */
export function memberListHref(view: MemberListView, change: Partial<MemberListView> = {}): string {
  const next = { ...view, ...(Object.keys(change).length > 0 ? { page: 1 } : {}), ...change };
  const query = new URLSearchParams();
  if (next.q) query.set("q", next.q);
  if (next.status !== "all") query.set("status", next.status);
  if (next.sort !== "joined") query.set("sort", next.sort);
  if (next.limit !== MEMBER_PAGE_SIZES[0]) query.set("limit", String(next.limit));
  if (next.page > 1) query.set("page", String(next.page));
  const s = query.toString();
  return s ? `/members?${s}` : "/members";
}

/** LIKE's own wildcards typed in the box, taken literally. */
const literal = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * The search box as a condition on users u: the phone, the name or the invite code; and when it is a number of
 * 4 digits or more (dashes and spaces allowed), the phone and the bank account by their digits, so
 * 123-4-56789-0 finds an account saved as 1234567890 and the other way round. Null when nothing is typed.
 */
export function memberSearchWhere(q: string): { sql: string; params: string[] } | null {
  if (!q) return null;
  const like = `%${literal(q)}%`;
  const parts = ["u.phone LIKE ?", "u.name LIKE ?", "u.ref_code = ?"];
  const params = [like, like, q.toUpperCase()];
  const digits = q.replace(/[\s-]/g, "");
  if (/^\d{4,}$/.test(digits)) {
    parts.push("u.phone LIKE ?", "REPLACE(REPLACE(u.bank_account, '-', ''), ' ', '') LIKE ?");
    params.push(`%${digits}%`, `%${digits}%`);
  }
  return { sql: `(${parts.join(" OR ")})`, params };
}
