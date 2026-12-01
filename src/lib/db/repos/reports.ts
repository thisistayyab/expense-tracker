import { endOfMonth } from "../../domain/dates";
import { resolveReportCurrency } from "../../domain/monthly-report";
import type { Db } from "../types";

/**
 * Report lifecycle storage. Numbers are never stored here — a report is recomputed
 * from `transactions` whenever it is opened (ADR-017), so a backdated entry updates
 * the report instead of contradicting it.
 */
export type MonthlyReportRow = {
  month: string;
  currency: string;
  generatedAt: string;
  seenAt: string | null;
};

type ReportRow = {
  month: string;
  currency: string;
  generated_at: string;
  seen_at: string | null;
};

const SELECT = `SELECT month, currency, generated_at, seen_at FROM monthly_reports`;

function mapReport(row: ReportRow): MonthlyReportRow {
  return {
    month: row.month,
    currency: row.currency,
    generatedAt: row.generated_at,
    seenAt: row.seen_at,
  };
}

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function listReportMonths(db: Db): Promise<MonthlyReportRow[]> {
  const rows = await db.getAllAsync<ReportRow>(`${SELECT} ORDER BY month DESC`);
  return rows.map(mapReport);
}

export async function getReport(db: Db, month: string): Promise<MonthlyReportRow | null> {
  if (!MONTH_KEY.test(month)) return null;
  const row = await db.getFirstAsync<ReportRow>(`${SELECT} WHERE month = ?`, [month]);
  return row ? mapReport(row) : null;
}

/** The newest unread report, for the Overview card. */
export async function getLatestUnreadReport(db: Db): Promise<MonthlyReportRow | null> {
  const row = await db.getFirstAsync<ReportRow>(
    `${SELECT} WHERE seen_at IS NULL ORDER BY month DESC LIMIT 1`,
  );
  return row ? mapReport(row) : null;
}

export async function countReports(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM monthly_reports",
  );
  return row?.count ?? 0;
}

/** Idempotent: opening the same report twice must not move its seen timestamp. */
export async function markReportSeen(
  db: Db,
  month: string,
  now = new Date().toISOString(),
): Promise<void> {
  await db.runAsync(
    "UPDATE monthly_reports SET seen_at = ? WHERE month = ? AND seen_at IS NULL",
    [now, month],
  );
}

export type ReportMonthCurrencyCount = {
  month: string;
  /** Reportable rows per currency, used to resolve the month's own currency. */
  currencies: { currency: string; count: number }[];
};

/**
 * Every closed month that has at least one reportable row, with the currency mix
 * that decides which currency its report is written in.
 *
 * Reportable is the same predicate the aggregates use: an expense, an income, or a
 * transfer that carried a fee. A month of pure transfers is not "a month".
 */
export async function listReportableMonths(
  db: Db,
  options: { beforeMonth: string },
): Promise<ReportMonthCurrencyCount[]> {
  const rows = await db.getAllAsync<{ month: string; currency: string; count: number }>(
    `SELECT substr(local_date, 1, 7) AS month, currency, COUNT(*) AS count
       FROM transactions
      WHERE substr(local_date, 1, 7) < ?
        AND (type IN ('expense', 'income') OR (type = 'transfer' AND fee_minor > 0))
      GROUP BY month, currency
      ORDER BY month ASC, count DESC, currency ASC`,
    [options.beforeMonth],
  );

  const byMonth = new Map<string, { currency: string; count: number }[]>();
  for (const row of rows) {
    const list = byMonth.get(row.month) ?? [];
    list.push({ currency: row.currency.toUpperCase(), count: row.count });
    byMonth.set(row.month, list);
  }

  return [...byMonth.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, currencies]) => ({ month, currencies }));
}

export type EnsureReportsResult = {
  created: number;
  /** How many rows were inserted unread (always 0 or 1). */
  markedUnread: number;
};

/**
 * Create the lifecycle row for every closed, reportable month that lacks one.
 *
 * Called on foreground, never on a timer. Only the newest closed month is unread:
 * a user upgrading with a year of history must not be greeted by twelve alarms.
 * Runs inside one transaction so a failure cannot leave half the history behind.
 */
export async function ensureClosedMonthReports(
  db: Db,
  options: { today: string; activeCurrency: string; now?: string },
): Promise<EnsureReportsResult> {
  const currentMonth = options.today.slice(0, 7);
  const now = options.now ?? new Date().toISOString();
  const months = await listReportableMonths(db, { beforeMonth: currentMonth });
  if (!months.length) return { created: 0, markedUnread: 0 };

  const existing = new Set((await listReportMonths(db)).map((row) => row.month));
  const newestReportable = months[months.length - 1].month;
  let created = 0;
  let markedUnread = 0;

  await db.withTransactionAsync(async () => {
    for (const entry of months) {
      if (existing.has(entry.month)) continue;

      const currency = resolveReportCurrency(entry.currencies, options.activeCurrency);
      const unread = entry.month === newestReportable;
      const result = await db.runAsync(
        `INSERT OR IGNORE INTO monthly_reports (month, currency, generated_at, seen_at)
         VALUES (?, ?, ?, ?)`,
        [entry.month, currency, now, unread ? null : now],
      );
      if (result.changes > 0) {
        created += 1;
        if (unread) markedUnread += 1;
      }
    }
  });

  return { created, markedUnread };
}

/**
 * Whether a month will produce a report at all, in any currency. Checked before
 * scheduling: announcing a month with no entries opens a report that does not
 * exist.
 */
export async function hasReportableMonth(db: Db, month: string): Promise<boolean> {
  if (!MONTH_KEY.test(month)) return false;
  const from = `${month}-01`;
  const row = await db.getFirstAsync<{ found: number }>(
    `SELECT 1 AS found
       FROM transactions
      WHERE local_date BETWEEN ? AND ?
        AND (type IN ('expense', 'income') OR (type = 'transfer' AND fee_minor > 0))
      LIMIT 1`,
    [from, endOfMonth(from)],
  );
  return row !== null;
}

export type ReportStatementRow = {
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

/**
 * The month's statement lines: every reportable row in the report's currency,
 * oldest first, with the names the row is read by. Same predicate as `sumSpent`,
 * so the ledger sums to the report's money in and money out.
 */
export async function listReportStatement(
  db: Db,
  options: { currency: string; fromDate: string; toDate: string },
): Promise<ReportStatementRow[]> {
  const rows = await db.getAllAsync<{
    id: string;
    local_date: string;
    type: "expense" | "income" | "transfer";
    amount_minor: number;
    fee_minor: number;
    item_name: string | null;
    place: string | null;
    category_name: string | null;
    account_name: string | null;
  }>(
    `SELECT t.id, t.local_date, t.type, t.amount_minor, t.fee_minor,
            t.item_name, t.place,
            c.name AS category_name, a.name AS account_name
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN accounts a ON a.id = t.account_id
      WHERE t.currency = ? AND t.local_date BETWEEN ? AND ?
        AND (t.type IN ('expense', 'income') OR (t.type = 'transfer' AND t.fee_minor > 0))
      ORDER BY t.local_date ASC, t.occurred_at ASC, t.created_at ASC`,
    [options.currency.toUpperCase(), options.fromDate, options.toDate],
  );

  return rows.map((row) => ({
    id: row.id,
    localDate: row.local_date,
    type: row.type,
    amountMinor: row.amount_minor,
    feeMinor: row.fee_minor,
    itemName: row.item_name,
    place: row.place,
    categoryName: row.category_name,
    accountName: row.account_name,
  }));
}

export type ReportSummary = MonthlyReportRow & {
  /** Current total for the month, recomputed so an edited month is never stale. */
  spentMinor: number;
  entries: number;
};

/**
 * The Reports list in one query: lifecycle rows plus each month's *current* spend
 * and entry count. A report generated weeks ago shows today's numbers, because the
 * ledger is the source of truth.
 */
export async function listReportSummaries(db: Db): Promise<ReportSummary[]> {
  const rows = await db.getAllAsync<
    ReportRow & { spent_minor: number; entries: number }
  >(
    // Range predicates, not `substr(local_date, 1, 7)`: a function on the column
    // cannot use `idx_tx_currency(currency, local_date)`, and this runs once per
    // listed month on every focus of the Reports screen.
    `SELECT r.month, r.currency, r.generated_at, r.seen_at,
            COALESCE((
              SELECT SUM(CASE WHEN t.type = 'expense' THEN t.amount_minor + t.fee_minor
                              ELSE t.fee_minor END)
                FROM transactions t
               WHERE t.currency = r.currency
                 AND t.local_date >= r.month || '-01'
                 AND t.local_date < date(r.month || '-01', '+1 month')
                 AND (t.type = 'expense' OR (t.type = 'transfer' AND t.fee_minor > 0))
            ), 0) AS spent_minor,
            COALESCE((
              SELECT COUNT(*)
                FROM transactions t
               WHERE t.currency = r.currency
                 AND t.local_date >= r.month || '-01'
                 AND t.local_date < date(r.month || '-01', '+1 month')
                 AND (t.type IN ('expense', 'income')
                      OR (t.type = 'transfer' AND t.fee_minor > 0))
            ), 0) AS entries
       FROM monthly_reports r
      ORDER BY r.month DESC`,
  );

  return rows.map((row) => ({
    ...mapReport(row),
    spentMinor: row.spent_minor ?? 0,
    entries: row.entries ?? 0,
  }));
}
