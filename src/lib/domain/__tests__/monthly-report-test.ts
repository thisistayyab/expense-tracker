import {
  buildMonthlyReport,
  buildReportNarrative,
  reportMonthRange,
  resolveReportCurrency,
  type MonthlyReportInput,
  type ReportEntryStats,
} from "../monthly-report";

const EMPTY_STATS: ReportEntryStats = {
  entries: 0,
  expenseEntries: 0,
  namedExpenses: 0,
  recurringPosts: 0,
  recurringMinor: 0,
  transferCount: 0,
};

function input(overrides: Partial<MonthlyReportInput> = {}): MonthlyReportInput {
  return {
    month: "2026-11",
    currency: "USD",
    activeCurrency: "USD",
    spentMinor: 50_000,
    incomeMinor: 0,
    previousSpentMinor: 0,
    previousIncomeMinor: 0,
    feesMinor: 0,
    breakdown: [],
    stats: { ...EMPTY_STATS, entries: 12 },
    days: [],
    statement: [],
    budgetPlan: null,
    otherCurrency: [],
    ...overrides,
  };
}

describe("resolveReportCurrency", () => {
  test("picks the currency with the most reportable rows", () => {
    expect(
      resolveReportCurrency(
        [
          { currency: "USD", count: 3 },
          { currency: "EUR", count: 8 },
        ],
        "USD",
      ),
    ).toBe("EUR");
  });

  test("a tie prefers the active currency", () => {
    expect(
      resolveReportCurrency(
        [
          { currency: "EUR", count: 5 },
          { currency: "USD", count: 5 },
        ],
        "USD",
      ),
    ).toBe("USD");
  });

  test("a tie without the active currency resolves alphabetically", () => {
    expect(
      resolveReportCurrency(
        [
          { currency: "USD", count: 5 },
          { currency: "EUR", count: 5 },
        ],
        "JPY",
      ),
    ).toBe("EUR");
  });

  test("no rows falls back to the active currency", () => {
    expect(resolveReportCurrency([], "kwd")).toBe("KWD");
  });
});

describe("reportMonthRange", () => {
  test("covers the calendar month and the one before it", () => {
    expect(reportMonthRange("2026-11")).toEqual({
      month: "2026-11",
      from: "2026-11-01",
      to: "2026-11-30",
      previous: { month: "2026-10", from: "2026-10-01", to: "2026-10-31" },
    });
  });

  test("handles February, leap February and a January start", () => {
    expect(reportMonthRange("2026-02").to).toBe("2026-02-28");
    expect(reportMonthRange("2028-02").to).toBe("2028-02-29");
    expect(reportMonthRange("2026-01").previous).toEqual({
      month: "2025-12",
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });

  test("rejects anything that is not a month key", () => {
    expect(() => reportMonthRange("2026-13")).toThrow(/Invalid report month/);
    expect(() => reportMonthRange("2026-1")).toThrow(/Invalid report month/);
  });
});

describe("buildMonthlyReport", () => {
  test("net change is negative when a month has spending but no income", () => {
    const report = buildMonthlyReport(
      input({
        spentMinor: 12_500,
        statement: [
          {
            id: "expense",
            localDate: "2026-11-02",
            type: "expense",
            amountMinor: 12_000,
            feeMinor: 500,
            itemName: "Lunch",
            place: null,
            categoryName: "Eating out",
            accountName: "Checking",
          },
        ],
      }),
    );

    expect(report.statement.netMinor).toBe(-12_500);
  });

  test("spend days, no-spend days, average and busiest day come from the daily list", () => {
    const report = buildMonthlyReport(
      input({
        days: [
          { localDate: "2026-11-02", spentMinor: 10_000 },
          { localDate: "2026-11-03", spentMinor: 0 },
          { localDate: "2026-11-04", spentMinor: 30_000 },
        ],
        spentMinor: 40_000,
      }),
    );

    const value = (key: string) => report.stats.find((stat) => stat.key === key)?.value;
    expect(value("spendDays")).toBe("2");
    expect(value("noSpendDays")).toBe("28");
    expect(value("average")).toMatch(/200[.,]00/);
    expect(value("busiest")).toContain("Nov 4");
  });

  test("a zero-exponent currency never renders decimals", () => {
    const report = buildMonthlyReport(
      input({
        currency: "JPY",
        activeCurrency: "JPY",
        spentMinor: 40_000,
        days: [
          { localDate: "2026-11-02", spentMinor: 10_000 },
          { localDate: "2026-11-04", spentMinor: 30_000 },
        ],
      }),
    );
    const average = report.stats.find((stat) => stat.key === "average")?.value ?? "";
    expect(average).not.toContain(".");
    expect(average).toMatch(/20[.,]000/);
  });

  test("bills are omitted when no recurring rule posted", () => {
    expect(buildMonthlyReport(input()).bills).toBeNull();
    expect(
      buildMonthlyReport(
        input({
          stats: { ...EMPTY_STATS, entries: 4, recurringPosts: 4, recurringMinor: 9_900 },
        }),
      ).bills,
    ).toEqual({ count: 4, amountMinor: 9_900 });
  });

  test("the footnote names transfers, other currencies and the derived nature", () => {
    const report = buildMonthlyReport(
      input({
        stats: { ...EMPTY_STATS, entries: 5, transferCount: 2 },
        otherCurrency: [{ currency: "EUR", count: 3 }],
      }),
    );

    expect(report.footnote[0]).toMatch(/2 transfers/);
    expect(report.footnote[1]).toMatch(/3 entries in EUR/);
    expect(report.footnote[2]).toMatch(/editing an old entry/);
  });

  test("statement lines are signed, dated and named", () => {
    const report = buildMonthlyReport(
      input({
        spentMinor: 12_500,
        incomeMinor: 240_000,
        statement: [
          {
            id: "expense",
            localDate: "2026-11-02",
            type: "expense",
            amountMinor: 12_000,
            feeMinor: 500,
            itemName: "Lunch",
            place: "Blue Bottle",
            categoryName: "Eating out",
            accountName: "Checking",
          },
          {
            id: "income",
            localDate: "2026-11-01",
            type: "income",
            amountMinor: 240_000,
            feeMinor: 0,
            itemName: "Salary",
            place: null,
            categoryName: "Salary",
            accountName: "Checking",
          },
        ],
      }),
    );

    expect(report.statement.lines.map((line) => line.id)).toEqual(["income", "expense"]);
    expect(report.statement.lines[1]).toMatchObject({
      title: "Lunch",
      detail: "Eating out · Checking",
      amountMinor: -12_500,
    });
    expect(report.statement.netMinor).toBe(227_500);
  });

  test("a line without a name falls back to place, category, then type", () => {
    const report = buildMonthlyReport(
      input({
        statement: [
          {
            id: "place",
            localDate: "2026-11-02",
            type: "expense",
            amountMinor: 1_000,
            feeMinor: 0,
            itemName: null,
            place: "Corner shop",
            categoryName: "Groceries",
            accountName: "Cash",
          },
          {
            id: "category",
            localDate: "2026-11-03",
            type: "expense",
            amountMinor: 500,
            feeMinor: 0,
            itemName: null,
            place: null,
            categoryName: "Groceries",
            accountName: "Cash",
          },
          {
            id: "type",
            localDate: "2026-11-04",
            type: "transfer",
            amountMinor: 20_000,
            feeMinor: 75,
            itemName: null,
            place: null,
            categoryName: null,
            accountName: "Checking",
          },
        ],
      }),
    );

    expect(report.statement.lines[0]).toMatchObject({
      title: "Corner shop",
      detail: "Groceries · Cash",
    });
    // The category is already the title, so it does not appear twice.
    expect(report.statement.lines[1]).toMatchObject({ title: "Groceries", detail: "Cash" });
    expect(report.statement.lines[2]).toMatchObject({
      title: "Transfer fee",
      detail: "Checking",
      amountMinor: -75,
    });
  });

  test("a currency switch keeps the month in its own currency", () => {
    const report = buildMonthlyReport(
      input({ currency: "USD", activeCurrency: "EUR" }),
    );
    expect(report.currencyDiffers).toBe(true);
    expect(report.currency).toBe("USD");
  });

  test("the budget block is null without limits and reports an overspend", () => {
    expect(buildMonthlyReport(input()).budget).toBeNull();

    const report = buildMonthlyReport(
      input({
        budgetPlan: {
          currency: "USD",
          period: "monthly",
          overallBudget: null,
          overallLimitMinor: 40_000,
          spentMinor: 50_000,
          committedMinor: 0,
          committedCount: 0,
          daysRemaining: 1,
          remainingMinor: -10_000,
          progress: 1.25,
          state: "over",
          safePerDayMinor: null,
          rows: [],
          totalCategoryLimitsMinor: 0,
          categoryLimitsExceedOverall: false,
          previousCurrencyBudgets: [],
        },
      }),
    );

    expect(report.budget?.over).toBe(true);
    expect(report.budget?.remainingMinor).toBe(-10_000);
  });
});

describe("buildReportNarrative", () => {
  const base = {
    breakdown: [],
    delta: null,
    previousLabel: "Oct",
    noSpendDays: 0,
    budget: null,
    bills: 0,
    namedShare: 0,
    currency: "USD",
  };

  test("says nothing when nothing qualifies", () => {
    expect(buildReportNarrative(base)).toEqual([]);
  });

  test("caps at three sentences in priority order", () => {
    const sentences = buildReportNarrative({
      ...base,
      breakdown: [
        {
          key: "food",
          categoryId: "food",
          name: "Food",
          color: null,
          icon: null,
          amountMinor: 500,
          share: 0.5,
        },
      ],
      delta: { pct: 25, direction: "up" },
      noSpendDays: 12,
      bills: 4,
      namedShare: 0.9,
    });

    expect(sentences).toHaveLength(3);
    expect(sentences[0]).toMatch(/Food took 50%/);
    expect(sentences[1]).toMatch(/25% higher than Oct/);
    expect(sentences[2]).toMatch(/12 days/);
  });

  test("ignores a spend change under ten percent", () => {
    expect(
      buildReportNarrative({ ...base, delta: { pct: 7, direction: "up" } }),
    ).toEqual([]);
  });

  test("reports an overspend with the absolute amount", () => {
    const sentences = buildReportNarrative({
      ...base,
      budget: {
        spentMinor: 45_000,
        remainingMinor: -5_000,
        over: true,
        rows: [],
      },
    });
    expect(sentences[0]).toMatch(/over your monthly limit by .*50/);
  });
});
