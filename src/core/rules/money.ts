const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Format satang as baht: "5,000.00". */
export function formatBaht(
  satang: number,
  { decimals = "always", sign = false }: { decimals?: "always" | "auto" | "never"; sign?: boolean } = {},
): string {
  const abs = Math.abs(Math.trunc(satang));
  const baht = Math.floor(abs / 100);
  const st = abs % 100;
  let out = group(baht);
  if (decimals === "always" || (decimals === "auto" && st !== 0)) out += "." + String(st).padStart(2, "0");
  const prefix = satang < 0 ? "-" : sign && satang > 0 ? "+" : "";
  return prefix + out;
}

/** Drops trailing zeros after the decimal point only: "250" stays "250". */
const trim = (n: number, digits: number) => n.toFixed(digits).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

/** Whole-baht amount for axes and dense figures: "9,999", "12.9K", "1.25M". */
export function formatCompactBaht(satang: number): string {
  const baht = Math.trunc(satang / 100);
  const abs = Math.abs(baht);
  const sign = baht < 0 ? "-" : "";
  if (abs < 10_000) return sign + group(abs);
  const k = abs / 1_000;
  if (Number(k.toFixed(1)) < 1_000) return `${sign}${trim(k, 1)}K`;
  const m = abs / 1_000_000;
  return `${sign}${trim(m, m >= 100 ? 0 : 2)}M`;
}
