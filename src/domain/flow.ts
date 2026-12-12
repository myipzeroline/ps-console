/*
 * The arithmetic behind the money-flow charts: smooth lines that stay true to the data, shares that
 * add up to 100%, and "what usually happens" averages over the days before. Pure.
 */

type Point = { x: number; y: number };

/** One point of a money-flow chart: satang in and out, and what usually happens then (null: no history). */
export type FlowPoint = { label: string; startMs: number; deposits: number; withdrawals: number; depositsAvg: number | null; withdrawalsAvg: number | null };

const fmt = (v: number) => String(Math.round(v * 100) / 100);
const at = (p: Point) => `${fmt(p.x)},${fmt(p.y)}`;

/**
 * An SVG path through the points (x increasing), curved but monotone between them (Fritsch–Carlson):
 * a curve never swings above or below its neighbouring values, so it never shows money that was not there.
 */
export function monotonePath(points: Point[]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M${at(points[0])}`;
  if (n === 2) return `M${at(points[0])}L${at(points[1])}`;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x || 1));
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      tangent[i] = k * a * slope[i];
      tangent[i + 1] = k * b * slope[i];
    }
  }
  let d = `M${at(points[0])}`;
  for (let i = 0; i < n - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    const h = (q.x - p.x) / 3;
    d += `C${fmt(p.x + h)},${fmt(p.y + tangent[i] * h)} ${fmt(q.x - h)},${fmt(q.y - tangent[i + 1] * h)} ${at(q)}`;
  }
  return d;
}

/**
 * Whole percentages of the total that add up to exactly 100 (largest remainders get the leftover
 * points). A part above zero shows at least 1%, taken from the largest part.
 */
export function sharePercents(values: number[]): number[] {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((v) => (Math.max(0, v) / total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((s, v) => s + v, 0);
  const order = exact.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  for (let i = 0; i < out.length; i++) {
    if (values[i] > 0 && out[i] === 0) {
      const largest = out.indexOf(Math.max(...out));
      if (out[largest] > 1) {
        out[largest]--;
        out[i] = 1;
      }
    }
  }
  return out;
}

/**
 * One part's share of `total` as a card prints it: a whole percent, "<1%" for a sliver above zero
 * (never a misleading 0%), ">99%" for all but a sliver (never a misleading 100%).
 */
export function shareLabel(part: number, total: number): string {
  if (part <= 0 || total <= 0) return "0%";
  const exact = (part / total) * 100;
  if (exact >= 100) return "100%";
  if (exact < 0.5) return "<1%";
  if (exact >= 99.5) return ">99%";
  return `${Math.round(exact)}%`;
}

const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;

/** Each value's baseline: the mean of the `window` values before it (from `history`, then the values); null without enough history. */
export function baselineAverages(values: number[], history: number[], window = 7): (number | null)[] {
  const all = [...history, ...values];
  return values.map((_, i) => {
    const at = history.length + i;
    return at < window ? null : mean(all.slice(at - window, at));
  });
}

/**
 * The 24 hours up to and including `currentHour` of the last day, crossing midnight into the day before,
 * each with the mean of the same hour over the `window` days before its own day (null without them).
 * `days` are 24-hour arrays, oldest first; the last one is today.
 */
export function rollingHours(days: number[][], currentHour: number, window = 7): { day: number; hour: number; value: number; average: number | null }[] {
  const end = (days.length - 1) * 24 + currentHour;
  const out: { day: number; hour: number; value: number; average: number | null }[] = [];
  for (let k = 23; k >= 0; k--) {
    const idx = end - k;
    if (idx < 0) continue;
    const day = Math.floor(idx / 24);
    const hour = idx % 24;
    const before = day >= window ? days.slice(day - window, day).map((d) => d[hour] ?? 0) : null;
    out.push({ day, hour, value: days[day]?.[hour] ?? 0, average: before ? mean(before) : null });
  }
  return out;
}
