/**
 * One activity's settings as the back office page sends them. Each activity is saved on its own, so
 * the input is read and checked one at a time. Nothing here is trusted: only known fields are kept,
 * as numbers and booleans.
 */
import {
  LEVEL_MAX_TIERS,
  MISSION_MAX,
  TOURNAMENT_MAX_PRIZES,
  checkinProblem,
  levelsProblem,
  missionsProblem,
  shopProblem,
  tournamentProblem,
  wheelProblem,
  type ActivitySettings,
  type CheckinSettings,
  type LevelSettings,
  type MissionKind,
  type MissionSettings,
  type ShopSettings,
  type TournamentSettings,
  type WheelSettings,
} from "./activities";

export type ActivityKind = keyof ActivitySettings;
export type ActivityInput = { [K in ActivityKind]: { kind: K; value: ActivitySettings[K] } }[ActivityKind];

type Raw = Record<string, unknown>;
const object = (v: unknown): Raw => (typeof v === "object" && v !== null ? (v as Raw) : {});
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

const readers: { [K in ActivityKind]: (v: Raw) => ActivitySettings[K] } = {
  wheel: (w): WheelSettings => ({
    enabled: !!w.enabled,
    cost: Number(w.cost),
    dailyLimit: Number(w.dailyLimit),
    turnoverX: Number(w.turnoverX),
    dailyBudget: Number(w.dailyBudget),
    prizes: list(w.prizes, 13).map((p) => ({ amount: Number(object(p).amount), chance: Number(object(p).chance) })),
  }),
  checkin: (c): CheckinSettings => ({
    enabled: !!c.enabled,
    rewards: list(c.rewards, 8).map(Number),
    // Anything but an explicit "off" keeps the condition.
    requireDeposit: c.requireDeposit !== false,
    withinDays: Number(c.withinDays),
    minDeposit: Number(c.minDeposit),
  }),
  shop: (s): ShopSettings => ({
    enabled: !!s.enabled,
    // One more than allowed is kept, so too many is reported rather than silently cut.
    items: list(s.items, 13).map((i) => {
      const item = object(i);
      return { id: String(item.id ?? ""), points: Number(item.points), credit: Number(item.credit), perDay: Number(item.perDay), active: !!item.active };
    }),
    turnoverX: Number(s.turnoverX),
    dailyBudget: Number(s.dailyBudget),
    perMemberDaily: Number(s.perMemberDaily),
    requireDeposit: s.requireDeposit !== false,
    withinDays: Number(s.withinDays),
    minDeposit: Number(s.minDeposit),
  }),
  levels: (l): LevelSettings => ({
    enabled: !!l.enabled,
    turnoverX: Number(l.turnoverX),
    // One more tier (and character) than allowed is kept, so too many is reported rather than silently cut.
    tiers: list(l.tiers, LEVEL_MAX_TIERS + 1).map((x) => {
      const t = object(x);
      return {
        name: String(t.name ?? "").trim().slice(0, 21),
        minBets: Number(t.minBets),
        cashbackBp: Number(t.cashbackBp),
        withdrawDaily: Number(t.withdrawDaily),
        bonus: Number(t.bonus),
      };
    }),
  }),
  missions: (m): MissionSettings => ({
    enabled: !!m.enabled,
    // One more mission than allowed is kept, so too many is reported rather than silently cut.
    missions: list(m.missions, MISSION_MAX + 1).map((x) => {
      const o = object(x);
      return { id: String(o.id ?? ""), kind: String(o.kind ?? "") as MissionKind, target: Number(o.target), points: Number(o.points), active: !!o.active };
    }),
  }),
  tournament: (t): TournamentSettings => ({
    enabled: !!t.enabled,
    // One more prize than allowed is kept, so too many is reported rather than silently cut.
    prizes: list(t.prizes, TOURNAMENT_MAX_PRIZES + 1).map(Number),
    minBets: Number(t.minBets),
    turnoverX: Number(t.turnoverX),
  }),
};

export function readActivity(kind: unknown, input: unknown): ActivityInput | null {
  if (typeof kind !== "string" || !Object.hasOwn(readers, kind) || typeof input !== "object" || input === null) return null;
  const k = kind as ActivityKind;
  return { kind: k, value: readers[k](input as Raw) } as ActivityInput;
}

export function activityProblem(a: ActivityInput): string | null {
  switch (a.kind) {
    case "wheel":
      return wheelProblem(a.value);
    case "checkin":
      return checkinProblem(a.value);
    case "shop":
      return shopProblem(a.value);
    case "levels":
      return levelsProblem(a.value);
    case "missions":
      return missionsProblem(a.value);
    case "tournament":
      return tournamentProblem(a.value);
  }
}
