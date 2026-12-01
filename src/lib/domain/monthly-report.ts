import { formatMoney } from "../format/money";
import type { BudgetPlan } from "./budget-plan";
import { addMonthsClamped, daysInMonth, endOfMonth, fromIsoDate } from "./dates";
import {
  monthDelta,
  monthShortLabel,
  type BreakdownRow,
  type MonthDelta,
} from "./insights";

/**
 * Automatic monthly reports — pure composition, no SQL and no React.
 *
 * Two rules shape every function here:
 *   1. A report is derived from the ledger, never snapshotted (ADR-017). Nothing
 *      in this module is stored; it is recomputed from rows the caller queried.
 *   2. A report is written in one currency — the month's own majority currency.
 *      Other currencies are counted in the footnote and never converted.
 */

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

export type CurrencyCount = { currency: string; count: number };

/**
 * Majority currency by reportable row count. Ties prefer the user's active
 * currency, then fall back to alphabetical order so two identical inputs can never
 * produce two different reports.
 */
export function resolveReportCurrency(
  counts: readonly CurrencyCount[],
  activeCurrency: string,
): string {
  const active = activeCurrency.trim().toUpperCase();
  if (!counts.length) return active;

  const best = Math.max(...counts.map((row) => row.count));
  const tied = counts
    .filter((row) => row.count === best)
    .map((row) => row.currency.toUpperCase())
    .sort((left, right) => left.localeCompare(right));

  return tied.includes(active) ? active : tied[0];
}

export function isMonthKey(value: string): boolean {
  return MONTH_KEY.test(value);
}

export type ReportMonthRange = {
  month: string;
  from: string;
  to: string;
  previous: { month: string; from: string; to: string };
};

/** Calendar window of a month and of the month immediately before it. */
export function reportMonthRange(month: string): ReportMonthRange {
  if (!isMonthKey(month)) throw new Error(`Invalid report month: ${month}`);
  const from = `${month}-01`;
  const previousMonth = addMonthsClamped(from, -1, 1).slice(0, 7);
  const previousFrom = `${previousMonth}-01`;
  return {
    month,
    from,
    to: endOfMonth(from),
    previous: { month: previousMonth, from: previousFrom, to: endOfMonth(previousFrom) },
  };
}

/** "2026-11" → "November 2026". Timezone-free: the month is a calendar string. */
export function reportMonthLabel(month: string): string {
  if (!isMonthKey(month)) return month;
  return fromIsoDate(`${month}-01`).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "2026-11" → "Nov", for the delta pill. */
export function reportMonthShortLabel(month: string): string {
  return isMonthKey(month) ? monthShortLabel(month) : month;
}

export type ReportEntryStats = {
  entries: number;
  expenseEntries: number;
  namedExpenses: number;
  recurringPosts: number;
  recurringMinor: number;
  transferCount: number;
};

export type DailySpend = { localDate: string; spentMinor: number };

/** One reportable ledger row, flattened for the statement. */
export type StatementEntry = {
  id: string;
  localDate: string;
  type: "expense" | "income" | "transfer";
  amountMinor: number;
  feeMinor: number;
  itemName: string | null;
  place: string | null;
  categoryName: string | null;
  accountName: string | null;
};

export type ReportLine = {
  id: string;
  localDate: string;
  /** Item, then place, then category; never blank. */
  title: string;
  /** "Category · Account", with a repeated title dropped. */
  detail: string;
  /** Signed: income adds, an expense or a transfer fee subtracts. */
  amountMinor: number;
};

export type ReportStatement = {
  lines: ReportLine[];
  /** Sum of the signed lines: income − spending. */
  netMinor: number;
};

export type MonthlyReportInput = {
  month: string;
  currency: string;
  activeCurrency: string;
  spentMinor: number;
  incomeMinor: number;
  previousSpentMinor: number;
  previousIncomeMinor: number;
  feesMinor: number;
  breakdown: readonly BreakdownRow[];
  stats: ReportEntryStats;
  days: readonly DailySpend[];
  /** Every reportable row in the month, in the report's currency. */
  statement: readonly StatementEntry[];
  /** Monthly limits resolved for that month; null when none existed. */
  budgetPlan: BudgetPlan | null;
  otherCurrency: readonly CurrencyCount[];
};

export type ReportStat = { key: string; label: string; value: string };

export type ReportBudget = {
  spentMinor: number;
  /** Negated when overspent; never clamped. */
  remainingMinor: number | null;
  over: boolean;
  rows: { categoryId: string; name: string; spentMinor: number; limitMinor: number; progress: number }[];
};

export type MonthlyReport = {
  month: string;
  currency: string;
  activeCurrency: string;
  /** True when the month was lived in another currency than today's. */
  currencyDiffers: boolean;
  label: string;
  shortLabel: string;
  previousShortLabel: string;
  entries: number;
  spentMinor: number;
  incomeMinor: number;
  previousSpentMinor: number;
  previousIncomeMinor: number;
  delta: MonthDelta | null;
  breakdown: BreakdownRow[];
  statement: ReportStatement;
  stats: ReportStat[];
  budget: ReportBudget | null;
  bills: { count: number; amountMinor: number } | null;
  narrative: string[];
  footnote: string[];
};

const MAX_NARRATIVE_SENTENCES = 3;
const CONCENTRATION_THRESHOLD = 0.4;
const SPEND_CHANGE_THRESHOLD = 10;
const NO_SPEND_DAYS_THRESHOLD = 10;
const BILLS_THRESHOLD = 3;
const NAMED_SHARE_THRESHOLD = 0.6;

export function buildMonthlyReport(input: MonthlyReportInput): MonthlyReport {
  const month = input.month;
  const currency = input.currency.toUpperCase();
  const activeCurrency = input.activeCurrency.toUpperCase();
  const range = reportMonthRange(month);
  const calendarDays = daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)));

  const spendDays = input.days.filter((day) => day.spentMinor > 0).length;
  const noSpendDays = Math.max(0, calendarDays - spendDays);
  const busiest = input.days.reduce<DailySpend | null>((best, day) => {
    if (day.spentMinor <= 0) return best;
    if (!best || day.spentMinor > best.spentMinor) return day;
    return best;
  }, null);

  const stats: ReportStat[] = [
    { key: "entries", label: "Entries", value: String(input.stats.entries) },
    { key: "spendDays", label: "Spend days", value: String(spendDays) },
    { key: "noSpendDays", label: "No-spend days", value: String(noSpendDays) },
    {
      key: "busiest",
      label: "Busiest day",
      value: busiest
        ? `${shortDate(busiest.localDate)} · ${formatMoney(busiest.spentMinor, currency)}`
        : "None",
    },
    {
      key: "average",
      label: "Average per spend day",
      value:
        spendDays > 0 ? formatMoney(Math.round(input.spentMinor / spendDays), currency) : "—",
    },
    {
      key: "fees",
      label: "Fees paid",
      value:
        input.feesMinor > 0
          ? formatMoney(input.feesMinor, currency)
          : formatMoney(0, currency),
    },
  ];

  const budget = buildReportBudget(input.budgetPlan);
  const delta = monthDelta(input.spentMinor, input.previousSpentMinor);

  const narrative = buildReportNarrative({
    breakdown: input.breakdown,
    delta,
    previousLabel: reportMonthShortLabel(range.previous.month),
    noSpendDays,
    budget,
    bills: input.stats.recurringPosts,
    namedShare:
      input.stats.expenseEntries > 0
        ? input.stats.namedExpenses / input.stats.expenseEntries
        : 0,
    currency,
  });

  const footnote: string[] = [];
  if (input.stats.transferCount > 0) {
    const count = input.stats.transferCount;
    footnote.push(
      `${count} ${count === 1 ? "transfer" : "transfers"} moved money between your accounts and ${
        count === 1 ? "is" : "are"
      } not counted as spending.`,
    );
  }
  const otherTotal = input.otherCurrency.reduce((sum, row) => sum + row.count, 0);
  if (otherTotal > 0) {
    const names = input.otherCurrency.map((row) => row.currency).join(", ");
    footnote.push(
      `${otherTotal} ${otherTotal === 1 ? "entry" : "entries"} in ${names} ${
        otherTotal === 1 ? "is" : "are"
      } not included — nothing is converted.`,
    );
  }
  footnote.push("Calculated from your entries — editing an old entry updates this report.");

  return {
    month,
    currency,
    activeCurrency,
    currencyDiffers: currency !== activeCurrency,
    label: reportMonthLabel(month),
    shortLabel: reportMonthShortLabel(month),
    previousShortLabel: reportMonthShortLabel(range.previous.month),
    entries: input.stats.entries,
    spentMinor: input.spentMinor,
    incomeMinor: input.incomeMinor,
    previousSpentMinor: input.previousSpentMinor,
    previousIncomeMinor: input.previousIncomeMinor,
    delta,
    breakdown: [...input.breakdown],
    statement: buildReportStatement(input.statement),
    stats,
    budget,
    bills:
      input.stats.recurringPosts > 0
        ? { count: input.stats.recurringPosts, amountMinor: input.stats.recurringMinor }
        : null,
    narrative,
    footnote,
  };
}

/**
 * The statement body: one line per reportable row, oldest first. Amounts are signed
 * so the list sums to the month's net change — the same income − spent the summary
 * shows. Within a day the ledger's own order is kept.
 */
export function buildReportStatement(entries: readonly StatementEntry[]): ReportStatement {
  const lines = entries
    .map((entry, index) => ({ index, line: buildStatementLine(entry) }))
    .sort(
      (left, right) =>
        left.line.localDate.localeCompare(right.line.localDate) || left.index - right.index,
    )
    .map((item) => item.line);

  return {
    lines,
    netMinor: lines.reduce((sum, line) => sum + line.amountMinor, 0),
  };
}

function buildStatementLine(entry: StatementEntry): ReportLine {
  const category = entry.categoryName?.trim() ?? "";
  const account = entry.accountName?.trim() ?? "";
  const title =
    entry.itemName?.trim() ||
    entry.place?.trim() ||
    category ||
    statementFallbackTitle(entry.type);

  // A category that is already the title would otherwise read twice.
  const detail = [category, account]
    .filter((part) => part.length > 0 && part !== title)
    .join(" · ");

  const amountMinor =
    entry.type === "income"
      ? entry.amountMinor
      : entry.type === "expense"
        ? -(entry.amountMinor + entry.feeMinor)
        : -entry.feeMinor;

  return { id: entry.id, localDate: entry.localDate, title, detail, amountMinor };
}

function statementFallbackTitle(type: StatementEntry["type"]): string {
  if (type === "income") return "Income";
  if (type === "transfer") return "Transfer fee";
  return "Expense";
}

function buildReportBudget(plan: BudgetPlan | null): ReportBudget | null {
  if (!plan) return null;
  if (plan.overallLimitMinor === null && plan.rows.length === 0) return null;
  return {
    spentMinor: plan.spentMinor,
    remainingMinor: plan.remainingMinor,
    over: plan.remainingMinor !== null && plan.remainingMinor < 0,
    rows: plan.rows.slice(0, 4).map((row) => ({
      categoryId: row.categoryId,
      name: row.name,
      spentMinor: row.spentMinor,
      limitMinor: row.limitMinor,
      progress: row.progress,
    })),
  };
}

export type NarrativeInput = {
  breakdown: readonly BreakdownRow[];
  delta: MonthDelta | null;
  previousLabel: string;
  noSpendDays: number;
  budget: ReportBudget | null;
  bills: number;
  namedShare: number;
  currency: string;
};

/**
 * Deterministic closing note: at most three sentences, in priority order. Every
 * sentence is built from a number already on the screen — no advice, no model, no
 * exclamation marks. A quiet month is allowed to say nothing.
 */
export function buildReportNarrative(input: NarrativeInput): string[] {
  const sentences: string[] = [];

  const top = input.breakdown[0];
  if (top && top.share >= CONCENTRATION_THRESHOLD) {
    sentences.push(
      `${top.name} took ${Math.round(top.share * 100)}% of what you spent.`,
    );
  }

  if (
    input.delta &&
    input.delta.direction !== "flat" &&
    Math.abs(input.delta.pct) >= SPEND_CHANGE_THRESHOLD
  ) {
    sentences.push(
      `Spending was ${Math.abs(input.delta.pct)}% ${
        input.delta.direction === "up" ? "higher" : "lower"
      } than ${input.previousLabel}.`,
    );
  }

  if (input.noSpendDays >= NO_SPEND_DAYS_THRESHOLD) {
    sentences.push(`${input.noSpendDays} days had no spending at all.`);
  }

  if (input.budget && input.budget.over && input.budget.remainingMinor !== null) {
    sentences.push(
      `You went over your monthly limit by ${formatMoney(
        Math.abs(input.budget.remainingMinor),
        input.currency,
      )}.`,
    );
  }

  if (input.bills >= BILLS_THRESHOLD) {
    sentences.push(`${input.bills} bills were posted for you.`);
  }

  if (input.namedShare >= NAMED_SHARE_THRESHOLD) {
    sentences.push(
      `${Math.round(input.namedShare * 100)}% of your expenses had a name — that is what makes this readable.`,
    );
  }

  return sentences.slice(0, MAX_NARRATIVE_SENTENCES);
}

function shortDate(iso: string): string {
  return fromIsoDate(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
