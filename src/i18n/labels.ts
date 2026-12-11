import type { Dict } from "./dictionaries";

export const bankName = (code: string | null | undefined, t: Pick<Dict, "ledger">) => (code ? (t.ledger.banks[code]?.name ?? code) : "-");
export const bankShort = (code: string | null | undefined, t: Pick<Dict, "ledger">) => (code ? (t.ledger.banks[code]?.short ?? code) : "-");
