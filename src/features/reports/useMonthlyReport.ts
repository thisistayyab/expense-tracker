import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useRef, useState } from "react";

import { listBudgets } from "../../lib/db/repos/budgets";
import { listCategories } from "../../lib/db/repos/categories";
import { monthlyTotals } from "../../lib/db/repos/insights";
import {
  ensureClosedMonthReports,
  getReport,
  listReportStatement,
  markReportSeen,
} from "../../lib/db/repos/reports";
import { getAllSettings, getSetting, SETTING_KEYS } from "../../lib/db/repos/settings";
import {
  countSpentInOtherCurrencies,
  reportEntryStats,
  sumFees,
  sumSpentByCategory,
  sumSpentByDay,
} from "../../lib/db/repos/transactions";
import type { Db } from "../../lib/db/types";
import { buildBudgetPlan } from "../../lib/domain/budget-plan";
import { toIsoDate } from "../../lib/domain/dates";
import { buildBreakdown } from "../../lib/domain/insights";
import {
  buildMonthlyReport,
  isMonthKey,
  reportMonthRange,
  type MonthlyReport,
} from "../../lib/domain/monthly-report";
import { notifyLedgerChanged } from "../../lib/ledgerEvents";

export type MonthlyReportState = {
  data: MonthlyReport | null;
  loading: boolean;
  error: string | null;
  /** True when the month has no report row (or the route month is malformed). */
  missing: boolean;
  refresh: () => void;
};

/**
 * One load for the whole report: every section reads the same query results, so the
 * cover total, the breakdown, the stats and the budget rows cannot drift apart.
 *
 * `markReportSeen` runs only after the composition succeeded. A failed query leaves
 * the report unread so the card and the dot do not disappear on an error.
 */
export function useMonthlyReport(month: string): MonthlyReportState {
  const db: Db = useSQLiteContext();
  const [data, setData] = useState<MonthlyReport | null>(null);
  const [loading, setLoading] = useState(() => isMonthKey(month));
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(() => !isMonthKey(month));
  const requestId = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestId.current += 1;
    };
  }, []);

  /** Query + compose, with no React state of its own — the caller commits it. */
  const loadReport = useCallback(async (): Promise<MonthlyReport | null> => {
    const request = ++requestId.current;
    // `getReport` rejects a malformed month by returning null, which the screen
    // renders as the empty state rather than an error.
    let lifecycle = await getReport(db, month);
    if (request !== requestId.current) return null;

    if (!lifecycle && isMonthKey(month)) {
      // A notification is tapped on a cold start, while the same launch's
      // `ReportsRuntime` is still creating the row for the month that just closed.
      // Creating it here makes the screen self-sufficient instead of showing "no
      // report" for a month that plainly has entries.
      const settings = await getAllSettings(db);
      const activeCurrency = (settings[SETTING_KEYS.currency] ?? "USD").toUpperCase();
      const result = await ensureClosedMonthReports(db, {
        today: toIsoDate(new Date()),
        activeCurrency,
      });
      if (request !== requestId.current) return null;
      if (result.created > 0) notifyLedgerChanged();
      lifecycle = await getReport(db, month);
      if (request !== requestId.current) return null;
    }

    if (!lifecycle) return null;

    const currency = lifecycle.currency.toUpperCase();
    const range = reportMonthRange(month);

    const [
      settings,
      monthly,
      spendByCategory,
      categories,
      days,
      fees,
      stats,
      otherCurrency,
      budgets,
      statement,
    ] = await Promise.all([
      getSetting(db, SETTING_KEYS.currency),
      // Both months in one scan: the comparison window ends where the report
      // month begins, so the two sides can never be measured differently.
      monthlyTotals(db, {
        currency,
        fromDate: range.previous.from,
        toDate: range.to,
      }),
      sumSpentByCategory(db, { currency, fromDate: range.from, toDate: range.to }),
      listCategories(db, { includeArchived: true }),
      sumSpentByDay(db, { currency, fromDate: range.from, toDate: range.to }),
      sumFees(db, { currency, fromDate: range.from, toDate: range.to }),
      reportEntryStats(db, { currency, fromDate: range.from, toDate: range.to }),
      countSpentInOtherCurrencies(db, {
        currency,
        fromDate: range.from,
        toDate: range.to,
      }),
      listBudgets(db, { currency, period: "monthly" }),
      listReportStatement(db, { currency, fromDate: range.from, toDate: range.to }),
    ]);

    if (request !== requestId.current) return null;

    const current = monthly.find((row) => row.month === month);
    const previous = monthly.find((row) => row.month === range.previous.month);
    const spentMinor = current?.expenseMinor ?? 0;
    const incomeMinor = current?.incomeMinor ?? 0;

    const breakdown = buildBreakdown(spendByCategory, categories, spentMinor);
    const activeCurrency = (settings ?? "USD").toUpperCase();

    // Same composition the Budgets screen uses, pinned to a finished month: the
    // month's own limit wins over the standing one, and there is no "per day left"
    // for a month that is already over.
    const budgetPlan = buildBudgetPlan({
      currency,
      period: "monthly",
      month,
      budgets,
      categories,
      spendByCategory,
      totalSpentMinor: spentMinor,
      daysRemaining: 1,
      isCurrentPeriod: false,
    });

    const report = buildMonthlyReport({
      month,
      currency,
      activeCurrency,
      spentMinor,
      incomeMinor,
      previousSpentMinor: previous?.expenseMinor ?? 0,
      previousIncomeMinor: previous?.incomeMinor ?? 0,
      feesMinor: fees.totalMinor,
      breakdown,
      stats,
      days,
      statement,
      budgetPlan,
      otherCurrency,
    });

    if (request !== requestId.current) return null;

    if (!lifecycle.seenAt) {
      await markReportSeen(db, month);
      notifyLedgerChanged();
    }
    return report;
  }, [db, month]);

  useEffect(() => {
    let active = true;
    const commit = (report: MonthlyReport | null) => {
      if (!active || !mounted.current) return;
      setData(report);
      setMissing(report === null);
      if (report) setError(null);
    };

    loadReport()
      .then(commit)
      .catch((cause: unknown) => {
        if (active && mounted.current) {
          setError(`Could not build this report. ${String(cause)}`);
        }
      })
      .finally(() => {
        if (active && mounted.current) setLoading(false);
      });
    return () => {
      // Invalidate an in-flight load so a fast back-tap cannot set state on an
      // unmounted screen or mark the wrong month seen.
      active = false;
      requestId.current += 1;
    };
  }, [loadReport]);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    return loadReport()
      .then((report) => {
        if (!mounted.current) return;
        setData(report);
        setMissing(report === null);
        if (report) setError(null);
      })
      .catch((cause: unknown) => {
        if (mounted.current) setError(`Could not build this report. ${String(cause)}`);
      })
      .finally(() => {
        // Same guard as the effect path: "Try again" then back must not commit.
        if (mounted.current) setLoading(false);
      });
  }, [loadReport]);

  return { data, loading, error, missing, refresh };
}
