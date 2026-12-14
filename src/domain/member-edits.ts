/**
 * A member's edit history as staff read it on the member page: what the audit log recorded when staff changed
 * the member's details (name, phone, bank account), status or password, or wrote a note, and who did it.
 * Money moves are not edits: they have their own histories.
 */

export const MEMBER_EDIT_ACTIONS = ["member.update", "member.status", "member.password", "member.note", "member.close", "member.reopen"] as const;
type EditAction = (typeof MEMBER_EDIT_ACTIONS)[number];

export type MemberEditKind = "update" | "status" | "password" | "note" | "close" | "reopen";
export const EDIT_FIELDS = ["name", "phone", "bank_code", "bank_account", "bank_name"] as const;
export type EditField = (typeof EDIT_FIELDS)[number];

export interface MemberEdit {
  kind: MemberEditKind;
  at: number;
  /** the staff member's name as the log has it */
  by: string | null;
  fields: { field: EditField; before: string | null; after: string | null }[];
  /** what the status became (status, close, reopen) */
  status: "active" | "suspended" | "closed" | null;
  reason: string | null;
}

const KIND: Record<EditAction, MemberEditKind> = {
  "member.update": "update",
  "member.status": "status",
  "member.password": "password",
  "member.note": "note",
  "member.close": "close",
  "member.reopen": "reopen",
};

const record = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown): string | null => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);

/** One audit row about a member, as an entry of their edit history; null for actions that are not edits. */
export function memberEditOf(row: { action: string; detail: unknown; created_at: number; actor: string | null }): MemberEdit | null {
  if (!(MEMBER_EDIT_ACTIONS as readonly string[]).includes(row.action)) return null;
  const kind = KIND[row.action as EditAction];
  const d = record(row.detail);
  const before = record(d.before);
  const after = record(d.after);
  const fields =
    kind === "update"
      ? EDIT_FIELDS.filter((f) => f in before || f in after).map((field) => ({
          field,
          before: typeof before[field] === "object" ? null : text(before[field]),
          after: typeof after[field] === "object" ? null : text(after[field]),
        }))
      : [];
  const became = kind === "status" ? d.status : kind === "close" ? "closed" : kind === "reopen" ? "active" : null;
  const status = became === "active" || became === "suspended" || became === "closed" ? became : null;
  const reason = typeof d.reason === "string" && d.reason.trim() ? d.reason.trim() : null;
  return { kind, at: Number(row.created_at), by: row.actor, fields, status, reason };
}
