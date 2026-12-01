import { listAccounts } from "../repos/accounts";
import { listCategories } from "../repos/categories";
import {
  ensureClosedMonthReports,
  getLatestUnreadReport,
  hasReportableMonth,
  listReportStatement,
  listReportSummaries,
  markReportSeen,
} from "../repos/reports";
import { createRecurringRule } from "../repos/recurring";
import { createTransaction, reportEntryStats } from "../repos/transactions";
import { seededDb } from "../testDb";
import type { Db } from "../types";

type Fixture = { db: Db; accountId: string; categoryId: string };

function expense(
  amountMinor: number,
  currency: string,
  accountId: string,
  categoryId: string,
  localDate: string,
) {
  return {
    type: "expense" as const,
    amountMinor,
    currency,
    accountId,
    categoryId,
    itemName: "Lunch",
    occurredAt: `${localDate}T12:00:00.000Z`,
    localDate,
  };
}

async function withFixture(): Promise<Fixture> {
  const db = await seededDb();
  const [account] = await listAccounts(db);
  const [category] = await listCategories(db, { kind: "expense" });
  return { db, accountId: account.id, categoryId: category.id };
}

describe("monthly report lifecycle", () => {
  test("creates one row per closed reportable month, idempotently", async () => {
    const { db, accountId, categoryId } = await withFixture();

    await createTransaction(db, expense(1200, "USD", accountId, categoryId, "2026-09-10"));
    await createTransaction(db, expense(3400, "USD", accountId, categoryId, "2026-10-10"));
    await createTransaction(db, expense(500, "USD", accountId, categoryId, "2026-11-02"));

    const options = { today: "2026-11-15", activeCurrency: "USD" };
    const first = await ensureClosedMonthReports(db, options);
    expect(first).toEqual({ created: 2, markedUnread: 1 });

    const second = await ensureClosedMonthReports(db, options);
    expect(second).toEqual({ created: 0, markedUnread: 0 });

    const summaries = await listReportSummaries(db);
    expect(summaries.map((row) => row.month)).toEqual(["2026-10", "2026-09"]);
    expect(summaries.map((row) => row.spentMinor)).toEqual([3400, 1200]);

    // Only the newest closed month is unread.
    const unread = await getLatestUnreadReport(db);
    expect(unread?.month).toBe("2026-10");
    expect(summaries.find((row) => row.month === "2026-09")?.seenAt).not.toBeNull();
  });

  test("never creates a report for the open month", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await createTransaction(db, expense(500, "USD", accountId, categoryId, "2026-11-02"));

    const result = await ensureClosedMonthReports(db, {
      today: "2026-11-15",
      activeCurrency: "USD",
    });
    expect(result.created).toBe(0);
  });

  test("a month of pure transfers produces no row; a transfer fee does", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await db.runAsync(
      `INSERT INTO accounts (id, name, type, currency, opening_balance_minor, is_archived,
                             sort_order, created_at, updated_at)
       VALUES ('second', 'Bank', 'bank', 'USD', 0, 0, 0, '2026-01-01', '2026-01-01')`,
    );

    await createTransaction(db, {
      type: "transfer",
      amountMinor: 10_000,
      currency: "USD",
      accountId,
      transferAccountId: "second",
      occurredAt: "2026-09-12T12:00:00.000Z",
      localDate: "2026-09-12",
    });
    await createTransaction(db, {
      type: "transfer",
      amountMinor: 10_000,
      feeMinor: 50,
      currency: "USD",
      accountId,
      transferAccountId: "second",
      occurredAt: "2026-10-12T12:00:00.000Z",
      localDate: "2026-10-12",
    });

    const result = await ensureClosedMonthReports(db, {
      today: "2026-11-15",
      activeCurrency: "USD",
    });

    expect(result.created).toBe(1);
    // Only a month with reportable rows may be announced by a notification.
    expect(await hasReportableMonth(db, "2026-09")).toBe(false);
    expect(await hasReportableMonth(db, "2026-10")).toBe(true);
    expect(await hasReportableMonth(db, "2026-11")).toBe(false);

    const summaries = await listReportSummaries(db);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ month: "2026-10", spentMinor: 50, entries: 1 });
    expect(categoryId).toBeTruthy();
  });

  test("keeps a month in the currency most of its rows were lived in", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await createTransaction(db, expense(1000, "EUR", accountId, categoryId, "2026-09-02"));
    await createTransaction(db, expense(1000, "EUR", accountId, categoryId, "2026-09-03"));
    await createTransaction(db, expense(1000, "USD", accountId, categoryId, "2026-09-04"));

    await ensureClosedMonthReports(db, {
      today: "2026-11-15",
      activeCurrency: "USD",
    });

    const [summary] = await listReportSummaries(db);
    expect(summary.currency).toBe("EUR");
    expect(summary.spentMinor).toBe(2000);
  });

  test("a tie resolves to the active currency", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await createTransaction(db, expense(1000, "EUR", accountId, categoryId, "2026-09-02"));
    await createTransaction(db, expense(1000, "USD", accountId, categoryId, "2026-09-03"));

    await ensureClosedMonthReports(db, {
      today: "2026-11-15",
      activeCurrency: "USD",
    });

    const [summary] = await listReportSummaries(db);
    expect(summary.currency).toBe("USD");
  });

  test("marking seen is one-way and idempotent", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await createTransaction(db, expense(1000, "USD", accountId, categoryId, "2026-10-02"));
    await ensureClosedMonthReports(db, { today: "2026-11-15", activeCurrency: "USD" });

    await markReportSeen(db, "2026-10", "2026-11-16T09:00:00.000Z");
    await markReportSeen(db, "2026-10", "2026-11-20T09:00:00.000Z");

    const [summary] = await listReportSummaries(db);
    expect(summary.seenAt).toBe("2026-11-16T09:00:00.000Z");
    expect(await getLatestUnreadReport(db)).toBeNull();
  });

  test("entry stats count named, recurring and fee rows in one pass", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await db.runAsync(
      `INSERT INTO accounts (id, name, type, currency, opening_balance_minor, is_archived,
                             sort_order, created_at, updated_at)
       VALUES ('second', 'Bank', 'bank', 'USD', 0, 0, 0, '2026-01-01', '2026-01-01')`,
    );

    const rule = await createRecurringRule(db, {
      type: "expense",
      amountMinor: 2000,
      currency: "USD",
      accountId,
      categoryId,
      itemName: "Rent",
      frequency: "monthly",
      startDate: "2026-10-03",
      nextDueAt: "2026-11-03",
    });

    await createTransaction(db, expense(1000, "USD", accountId, categoryId, "2026-10-02"));
    await createTransaction(db, {
      ...expense(2000, "USD", accountId, categoryId, "2026-10-03"),
      itemName: null,
      feeMinor: 100,
      recurringId: rule.id,
    });
    await createTransaction(db, {
      type: "income",
      amountMinor: 5000,
      currency: "USD",
      accountId,
      itemName: "Salary",
      occurredAt: "2026-10-04T09:00:00.000Z",
      localDate: "2026-10-04",
    });
    await createTransaction(db, {
      type: "transfer",
      amountMinor: 3000,
      feeMinor: 50,
      currency: "USD",
      accountId,
      transferAccountId: "second",
      occurredAt: "2026-10-05T09:00:00.000Z",
      localDate: "2026-10-05",
    });

    const stats = await reportEntryStats(db, {
      currency: "USD",
      fromDate: "2026-10-01",
      toDate: "2026-10-31",
    });

    expect(stats).toEqual({
      entries: 4,
      expenseEntries: 2,
      namedExpenses: 1,
      recurringPosts: 1,
      recurringMinor: 2100,
      transferCount: 1,
    });
  });

  test("statement lines carry names, fees and date order", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await db.runAsync(
      `INSERT INTO accounts (id, name, type, currency, opening_balance_minor, is_archived,
                             sort_order, created_at, updated_at)
       VALUES ('second', 'Bank', 'bank', 'USD', 0, 0, 0, '2026-01-01', '2026-01-01')`,
    );

    await createTransaction(db, {
      type: "expense",
      amountMinor: 1200,
      feeMinor: 50,
      currency: "USD",
      accountId,
      categoryId,
      itemName: "Lunch",
      occurredAt: "2026-10-03T12:00:00.000Z",
      localDate: "2026-10-03",
    });
    await createTransaction(db, {
      type: "income",
      amountMinor: 5000,
      currency: "USD",
      accountId,
      itemName: "Salary",
      occurredAt: "2026-10-02T09:00:00.000Z",
      localDate: "2026-10-02",
    });
    await createTransaction(db, {
      type: "transfer",
      amountMinor: 3000,
      feeMinor: 50,
      currency: "USD",
      accountId,
      transferAccountId: "second",
      occurredAt: "2026-10-04T09:00:00.000Z",
      localDate: "2026-10-04",
    });
    await createTransaction(db, {
      type: "expense",
      amountMinor: 999,
      currency: "EUR",
      accountId,
      categoryId,
      itemName: "Euro lunch",
      occurredAt: "2026-10-02T10:00:00.000Z",
      localDate: "2026-10-02",
    });

    const lines = await listReportStatement(db, {
      currency: "USD",
      fromDate: "2026-10-01",
      toDate: "2026-10-31",
    });

    expect(
      lines.map((line) => [line.localDate, line.type, line.amountMinor, line.feeMinor]),
    ).toEqual([
      ["2026-10-02", "income", 5000, 0],
      ["2026-10-03", "expense", 1200, 50],
      ["2026-10-04", "transfer", 3000, 50],
    ]);
    expect(lines[0].itemName).toBe("Salary");
    expect(lines[1].categoryName).toBeTruthy();
    expect(lines[1].accountName).toBeTruthy();
  });

  test("a month whose entries were deleted still lists its report", async () => {
    const { db, accountId, categoryId } = await withFixture();
    await createTransaction(db, expense(1000, "USD", accountId, categoryId, "2026-10-02"));
    await ensureClosedMonthReports(db, { today: "2026-11-15", activeCurrency: "USD" });

    await db.runAsync("DELETE FROM transactions");

    const [summary] = await listReportSummaries(db);
    expect(summary).toMatchObject({ month: "2026-10", spentMinor: 0, entries: 0 });
  });
});
