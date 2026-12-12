/** Bank names live in the dictionaries (t.ledger.banks); logos in public/static/banks/<code>.webp. */
export interface Bank {
  code: string;
  /** OKLCH hue for the small bank badge. */
  hue: number;
}

export const BANKS: Bank[] = [
  { code: "kbank", hue: 150 },
  { code: "scb", hue: 300 },
  { code: "bbl", hue: 255 },
  { code: "ktb", hue: 230 },
  { code: "bay", hue: 85 },
  { code: "ttb", hue: 245 },
  { code: "gsb", hue: 340 },
  { code: "baac", hue: 135 },
  { code: "kkp", hue: 270 },
  { code: "cimb", hue: 20 },
  { code: "uob", hue: 260 },
  { code: "lhb", hue: 200 },
  { code: "ghb", hue: 40 },
  { code: "icbc", hue: 25 },
  { code: "tisco", hue: 250 },
  { code: "ibank", hue: 150 },
  { code: "tcrb", hue: 30 },
  { code: "citi", hue: 245 },
  { code: "hsbc", hue: 25 },
];

export const bankByCode = (code: string | null | undefined) => BANKS.find((b) => b.code === code);

/**
 * Which banks members may pick when they link their account, and in what order (the back office's
 * bank list page; stored in settings as "banks"). Members already linked keep their bank either way.
 */
export type BankListSetting = { on: string[]; order: string[] };

/** The banks members could pick before the list could be changed; banks added since start switched off. */
export const DEFAULT_BANK_LIST: BankListSetting = {
  on: ["kbank", "scb", "bbl", "ktb", "bay", "ttb", "gsb", "baac", "kkp", "cimb", "uob", "lhb", "ghb"],
  order: [],
};

/** Every bank in the chosen order (banks the order does not mention follow in list order), each with whether members may pick it. */
export function bankList(setting: BankListSetting): (Bank & { on: boolean })[] {
  const rank = new Map<string, number>();
  for (const code of setting.order) if (!rank.has(code)) rank.set(code, rank.size);
  const on = new Set(setting.on);
  return BANKS.map((b, i) => ({ bank: { ...b, on: on.has(b.code) }, key: rank.get(b.code) ?? BANKS.length + i }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.bank);
}

/** The codes members may pick, in order. */
export const memberBanks = (setting: BankListSetting) => bankList(setting).flatMap((b) => (b.on ? [b.code] : []));

/** The whole order after moving one bank a step up (-1) or down (+1); null for a code that is not a bank. */
export function moveInBankList(setting: BankListSetting, code: string, dir: -1 | 1): string[] | null {
  const codes = bankList(setting).map((b) => b.code);
  const i = codes.indexOf(code);
  if (i < 0) return null;
  const j = i + dir;
  if (j >= 0 && j < codes.length) [codes[i], codes[j]] = [codes[j], codes[i]];
  return codes;
}

/** The codes switched on after turning one bank on or off (list order); null for a code that is not a bank. */
export function setBankOn(setting: BankListSetting, code: string, on: boolean): string[] | null {
  if (!bankByCode(code)) return null;
  const next = new Set(setting.on.filter((c) => bankByCode(c)));
  if (on) next.add(code);
  else next.delete(code);
  return BANKS.flatMap((b) => (next.has(b.code) ? [b.code] : []));
}

/** "xxx-x-x4567-x" style masking: keep the last 4 digits. */
export function maskAccount(account: string | null | undefined): string {
  if (!account) return "-";
  const digits = account.replace(/\D/g, "");
  return digits.length <= 4 ? digits : `${"•".repeat(Math.min(6, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "-";
  return phone.length >= 10 ? `${phone.slice(0, 3)}-xxx-${phone.slice(-4)}` : phone;
}
