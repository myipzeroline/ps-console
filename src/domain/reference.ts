import { uuidForms } from "./uuid";

/** "DP000123" / "WD000123": how the statement names a deposit or a withdrawal. */
export const requestRef = (kind: "DP" | "WD", id: number) => `${kind}${String(id).padStart(6, "0")}`;

/**
 * What a pasted reference can match: `forms`, the values a stored reference may equal (a UUID in both
 * its forms); `refs`, what the statement and pussy888 transfers name it by ("dp123" is DP000123 there);
 * and the deposit or withdrawal a DP/WD number is.
 */
export function readReference(typed: string) {
  const query = typed.trim().slice(0, 80);
  const forms = uuidForms(query);
  const request = /^(DP|WD)0*(\d{1,10})$/i.exec(query);
  const kind = request?.[1].toUpperCase() as "DP" | "WD" | undefined;
  const id = request ? Number(request[2]) : null;
  return {
    query,
    forms,
    refs: kind && id !== null ? [requestRef(kind, id)] : forms,
    deposit: kind === "DP" ? id : null,
    withdrawal: kind === "WD" ? id : null,
  };
}
