import type { Permission } from "./permissions";

/** Report ids in menu order; titles, descriptions, and column names live in the admin dictionary (admin.reports). */
export const REPORTS = ["daily", "players", "transfers", "registrations", "finance", "promotions", "activities", "tournament", "rewards", "weeklycashback", "adjustments", "staff"] as const;

export type ReportId = (typeof REPORTS)[number];
export const isReportId = (v: unknown): v is ReportId => (REPORTS as readonly string[]).includes(v as string);

/** What a report needs besides reports.view: who did what (the staff report) is the audit log's to show. */
export const REPORT_EXTRA: Partial<Record<ReportId, Permission>> = { staff: "audit.view" };
