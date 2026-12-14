import { describe, expect, test } from "vitest";
import { MEMBER_EDIT_ACTIONS, memberEditOf } from "./member-edits";

const row = (action: string, detail: unknown) => ({ action, detail, created_at: 1_765_000_000_000, actor: "admin.a" });

describe("a member's edit history, from the audit log", () => {
  test("an edit lists the fields that changed, before and after, in a fixed order, with the reason", () => {
    const e = memberEditOf(
      row("member.update", { before: { bank_account: "1234567890", name: "A" }, after: { bank_account: "9999999999", name: "B" }, reason: "สมาชิกแจ้งเปลี่ยนบัญชี" }),
    );
    expect(e).toEqual({
      kind: "update",
      at: 1_765_000_000_000,
      by: "admin.a",
      fields: [
        { field: "name", before: "A", after: "B" },
        { field: "bank_account", before: "1234567890", after: "9999999999" },
      ],
      status: null,
      reason: "สมาชิกแจ้งเปลี่ยนบัญชี",
    });
  });

  test("suspending, re-activating, closing and reopening say what the status became", () => {
    expect(memberEditOf(row("member.status", { status: "suspended", game: "changed" }))).toMatchObject({ kind: "status", status: "suspended", fields: [] });
    expect(memberEditOf(row("member.close", { before: { status: "active" }, after: { status: "closed" }, reason: "ขอปิดเอง" }))).toMatchObject({
      kind: "close",
      status: "closed",
      reason: "ขอปิดเอง",
    });
    expect(memberEditOf(row("member.reopen", { before: { status: "closed" }, after: { status: "active" }, reason: "" }))).toMatchObject({
      kind: "reopen",
      status: "active",
      reason: null,
    });
  });

  test("a new password and a note carry no values", () => {
    expect(memberEditOf(row("member.password", null))).toMatchObject({ kind: "password", fields: [], status: null, reason: null });
    expect(memberEditOf(row("member.note", null))).toMatchObject({ kind: "note" });
  });

  test("other actions are not edits of the member's details, and a mangled detail gives an empty edit, not an error", () => {
    expect(memberEditOf(row("member.adjust", { amount: 100 }))).toBeNull();
    expect(memberEditOf(row("member.update", "not json"))).toMatchObject({ kind: "update", fields: [] });
    // A number is shown as its digits; anything else that isn't text, not at all.
    expect(memberEditOf(row("member.update", { before: { phone: 812345678 }, after: { phone: { x: 1 } } }))).toMatchObject({
      fields: [{ field: "phone", before: "812345678", after: null }],
    });
    expect(MEMBER_EDIT_ACTIONS).toContain("member.update");
  });
});
