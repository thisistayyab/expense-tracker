import { buildMonthlyReport, type MonthlyReportInput } from "../../../lib/domain/monthly-report";
import { formatMoney } from "../../../lib/format/money";
import { buildStatementHtml, statementFileName, statementPeriod } from "../statementHtml";

function input(overrides: Partial<MonthlyReportInput> = {}): MonthlyReportInput {
  return {
    month: "2026-11",
    currency: "USD",
    activeCurrency: "USD",
    spentMinor: 151_380,
    incomeMinor: 240_000,
    previousSpentMinor: 120_000,
    previousIncomeMinor: 200_000,
    feesMinor: 0,
    breakdown: [
      {
        key: "food",
        categoryId: "food",
        name: "Food & Drink",
        color: null,
        icon: null,
        amountMinor: 80_000,
        share: 0.53,
      },
    ],
    stats: {
      entries: 3,
      expenseEntries: 2,
      namedExpenses: 2,
      recurringPosts: 1,
      recurringMinor: 12_000,
      transferCount: 0,
    },
    days: [
      { localDate: "2026-11-02", spentMinor: 60_000 },
      { localDate: "2026-11-09", spentMinor: 91_380 },
    ],
    statement: [
      {
        id: "rent",
        localDate: "2026-11-01",
        type: "expense",
        amountMinor: 120_000,
        feeMinor: 0,
        itemName: "Rent",
        place: null,
        categoryName: "Housing",
        accountName: "Checking",
      },
      {
        id: "salary",
        localDate: "2026-11-01",
        type: "income",
        amountMinor: 240_000,
        feeMinor: 0,
        itemName: "Salary",
        place: null,
        categoryName: "Salary",
        accountName: "Checking",
      },
      {
        id: "lunch",
        localDate: "2026-11-09",
        type: "expense",
        amountMinor: 31_380,
        feeMinor: 0,
        itemName: "<b>Lunch</b>",
        place: null,
        categoryName: "Food & Drink",
        accountName: "Cash",
      },
    ],
    budgetPlan: null,
    otherCurrency: [],
    ...overrides,
  };
}

describe("buildStatementHtml", () => {
  test("is a complete document naming the month, period and currency", () => {
    const html = buildStatementHtml(buildMonthlyReport(input()));

    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("<title>November 2026 statement</title>");
    expect(html).toContain("November 2026");
    expect(html).toContain(statementPeriod("2026-11"));
    expect(html).toContain("USD · 3 entries");
    expect(html.trimEnd().endsWith("</html>")).toBe(true);
  });

  test("escapes an entry name instead of letting it become markup", () => {
    const html = buildStatementHtml(buildMonthlyReport(input()));

    expect(html).toContain("&lt;b&gt;Lunch&lt;/b&gt;");
    expect(html).not.toContain("<b>Lunch</b>");
    expect(html).toContain("Food &amp; Drink");
  });

  test("lists every signed line and totals them to Net change", () => {
    const report = buildMonthlyReport(input());
    const html = buildStatementHtml(report);

    expect(html).toContain("Rent");
    expect(html).toContain("Salary");
    // The ledger's own signed total, not a second calculation.
    expect(report.statement.netMinor).toBe(88_620);
    expect(html).toContain(
      formatMoney(report.statement.netMinor, "USD", { showPlus: true }),
    );
    expect(html).toContain("Net change · 3 entries");
  });

  test("carries the details, categories and the honesty footnote", () => {
    const html = buildStatementHtml(buildMonthlyReport(input()));

    expect(html).toContain("DETAILS");
    expect(html).toContain("SPENDING BY CATEGORY");
    expect(html).toContain("53%");
    expect(html).toContain("BILLS");
    expect(html).toContain("1 bill posted");
    expect(html).toContain("editing an old entry");
  });

  test("omits sections the month does not have", () => {
    const html = buildStatementHtml(
      buildMonthlyReport(
        input({
          breakdown: [],
          stats: {
            entries: 1,
            expenseEntries: 1,
            namedExpenses: 1,
            recurringPosts: 0,
            recurringMinor: 0,
            transferCount: 0,
          },
        }),
      ),
    );

    expect(html).toContain("DETAILS");
    expect(html).not.toContain("SPENDING BY CATEGORY");
    expect(html).not.toContain("<h2>BILLS</h2>");
    expect(html).not.toContain("<h2>BUDGETS</h2>");
  });

  test("says a deleted month is empty without hiding the summary", () => {
    const html = buildStatementHtml(buildMonthlyReport(input({ statement: [] })));

    expect(html).toContain("No entries in USD this month.");
    expect(html).toContain("SUMMARY");
  });

  test("reports a budget result in the month's currency", () => {
    const html = buildStatementHtml(
      buildMonthlyReport(
        input({
          budgetPlan: {
            currency: "USD",
            period: "monthly",
            overallBudget: null,
            overallLimitMinor: 200_000,
            spentMinor: 151_380,
            committedMinor: 0,
            committedCount: 0,
            daysRemaining: 1,
            remainingMinor: 48_620,
            progress: 0.76,
            state: "ok",
            safePerDayMinor: null,
            rows: [
              {
                budgetId: "food-budget",
                categoryId: "food",
                month: null,
                name: "Food",
                icon: null,
                color: null,
                limitMinor: 100_000,
                spentMinor: 80_000,
                remainingMinor: 20_000,
                progress: 0.8,
                state: "warning",
              },
            ],
            totalCategoryLimitsMinor: 100_000,
            categoryLimitsExceedOverall: false,
            previousCurrencyBudgets: [],
          },
        }),
      ),
    );

    expect(html).toContain("Stayed under by");
    expect(html).toContain("Food");
    expect(html).toContain("width:80%");
  });

  test("names the file after the month, with no timestamp", () => {
    expect(statementFileName(buildMonthlyReport(input()))).toBe(
      "suffice-statement-2026-11.pdf",
    );
  });
});
