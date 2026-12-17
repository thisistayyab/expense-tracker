import { fromIsoDate } from "../../lib/domain/dates";
import { monthDelta, type MonthDelta } from "../../lib/domain/insights";
import {
  reportMonthRange,
  type MonthlyReport,
  type ReportBudget,
} from "../../lib/domain/monthly-report";
import { formatMoney } from "../../lib/format/money";

/**
 * The statement as a printable document.
 *
 * Pure on purpose: no React, no `expo-print`, no filesystem. The same report object
 * that fills the screen fills the PDF, so the paper copy and the app cannot quote
 * different totals. Amounts stay `formatMoney` strings; they are never re-derived here.
 *
 * Two rules the markup must keep:
 *   1. Every user string is escaped before it reaches the document. A merchant called
 *      `<b>Lunch</b>` is a name, not markup.
 *   2. Nothing is converted or added. Sections appear only when the report has them,
 *      and the ledger's signed lines still sum to Net change.
 */

const INK = "#0C0F18";
const SECONDARY = "#525B70";
const TERTIARY = "#667085";
const HAIRLINE = "#E4E7EE";
const INCOME = "#169B5C";
const DANGER = "#D92D3F";
const WARNING = "#B45D04";

/** Deterministic file name: one month, one file, no timestamp. */
export function statementFileName(report: MonthlyReport): string {
  return `suffice-statement-${report.month}.pdf`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "1-30 November 2026": a statement period, not a timestamp. */
export function statementPeriod(month: string): string {
  const range = reportMonthRange(month);
  const from = fromIsoDate(range.from);
  const to = fromIsoDate(range.to);
  const monthName = to.toLocaleDateString(undefined, { month: "long", timeZone: "UTC" });
  return `${from.getUTCDate()}-${to.getUTCDate()} ${monthName} ${to.getUTCFullYear()}`;
}

/** "NOV 9": the ledger gutter. */
export function statementDate(iso: string): string {
  return fromIsoDate(iso)
    .toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })
    .toUpperCase();
}

/** Bold only the numbers, never the sentence. Same emphasis rule as Insights. */
function emphasize(sentence: string): string {
  return sentence
    .split(/([−+\d][\d,.]*%?)/g)
    .map((part, index) =>
      index % 2 === 1 ? `<strong>${escapeHtml(part)}</strong>` : escapeHtml(part),
    )
    .join("");
}

function entryWord(count: number): string {
  return `${count} ${count === 1 ? "entry" : "entries"}`;
}

export function buildStatementHtml(report: MonthlyReport): string {
  const netDelta = monthDelta(
    report.statement.netMinor,
    report.previousIncomeMinor - report.previousSpentMinor,
  );

  const summary = [
    summaryRow({
      label: "Money in",
      minor: report.incomeMinor,
      previousMinor: report.previousIncomeMinor,
      previousLabel: report.previousShortLabel,
      currency: report.currency,
      delta: null,
    }),
    summaryRow({
      label: "Money out",
      minor: report.spentMinor,
      previousMinor: report.previousSpentMinor,
      previousLabel: report.previousShortLabel,
      currency: report.currency,
      delta: report.delta,
      upIsGood: false,
    }),
    summaryRow({
      label: "Net change",
      minor: report.statement.netMinor,
      previousMinor: report.previousIncomeMinor - report.previousSpentMinor,
      previousLabel: report.previousShortLabel,
      currency: report.currency,
      delta: netDelta,
      showPlus: true,
      strong: true,
    }),
  ].join("");

  const ledger = report.statement.lines
    .map((line) => {
      const income = line.amountMinor > 0;
      return `<tr class="entry">
        <td class="col-date">${escapeHtml(statementDate(line.localDate))}</td>
        <td>
          <span class="entry-title">${escapeHtml(line.title)}</span>
          ${line.detail ? `<span class="entry-detail">${escapeHtml(line.detail)}</span>` : ""}
        </td>
        <td class="col-amount${income ? " income" : ""}">${escapeHtml(
          formatMoney(line.amountMinor, report.currency, { showPlus: income }),
        )}</td>
      </tr>`;
    })
    .join("");

  const activity = report.statement.lines.length
    ? `<table class="ledger">
        <thead>
          <tr>
            <th class="col-date">DATE</th>
            <th>DESCRIPTION</th>
            <th class="col-amount">AMOUNT</th>
          </tr>
        </thead>
        <tbody>${ledger}</tbody>
        <tfoot>
          <tr>
            <td></td>
            <td>Net change · ${escapeHtml(entryWord(report.statement.lines.length))}</td>
            <td class="col-amount">${escapeHtml(
              formatMoney(report.statement.netMinor, report.currency, { showPlus: true }),
            )}</td>
          </tr>
        </tfoot>
      </table>`
    : `<p class="quiet">No entries in ${escapeHtml(report.currency)} this month.</p>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.label)} statement</title>
<style>
  @page { size: 595px 842px; margin: 42px 46px 46px; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    color: ${INK};
    background: #FFFFFF;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 11px;
    line-height: 1.45;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  h1 { font-size: 25px; line-height: 1.15; letter-spacing: -0.5px; margin: 6px 0 4px; font-weight: 700; }
  h2 {
    font-size: 9.5px;
    letter-spacing: 1.1px;
    font-weight: 700;
    color: ${TERTIARY};
    margin: 0 0 2px;
    break-after: avoid;
    page-break-after: avoid;
  }
  p { margin: 0; }
  strong { font-weight: 700; }

  .masthead { padding-bottom: 14px; border-bottom: 1px solid ${INK}; }
  .brand-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .brand { font-size: 11px; font-weight: 700; letter-spacing: 3.2px; }
  .doc-kind { font-size: 9.5px; font-weight: 600; letter-spacing: 1.4px; color: ${TERTIARY}; }
  .meta { font-size: 10.5px; color: ${SECONDARY}; }
  .currency-note { margin-top: 6px; font-size: 9.5px; color: ${TERTIARY}; }

  .block { padding: 14px 0 4px; border-top: 1px solid ${HAIRLINE}; break-inside: auto; }
  .block:first-of-type { border-top: 0; }
  .section-meta { font-size: 9.5px; color: ${TERTIARY}; }

  .summary-row {
    display: grid;
    grid-template-columns: 1fr auto 44px;
    align-items: baseline;
    gap: 10px;
    padding: 7px 0;
    border-top: 1px solid ${HAIRLINE};
    break-inside: avoid;
  }
  .summary-row.first { border-top: 0; }
  .summary-label { font-size: 11px; }
  .summary-row.strong .summary-label { font-weight: 600; }
  .summary-figures { text-align: right; }
  .summary-value { display: block; font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .summary-row.strong .summary-value { font-size: 15px; font-weight: 700; }
  .summary-prev { display: block; font-size: 9px; color: ${TERTIARY}; font-variant-numeric: tabular-nums; }
  .summary-delta { text-align: right; font-size: 9px; font-weight: 700; font-variant-numeric: tabular-nums; }

  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th {
    text-align: left;
    font-size: 8.5px;
    font-weight: 700;
    letter-spacing: 0.9px;
    color: ${TERTIARY};
    padding: 6px 0;
    border-bottom: 1px solid ${HAIRLINE};
  }
  th.col-amount { text-align: right; }
  td { vertical-align: top; padding: 6px 0; border-bottom: 1px solid ${HAIRLINE}; }
  tr { break-inside: avoid; }
  .col-date { width: 52px; font-size: 8.5px; font-weight: 700; letter-spacing: 0.6px; color: ${TERTIARY}; padding-top: 8px; }
  .col-amount { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; font-weight: 600; }
  .entry-title { display: block; font-size: 11px; font-weight: 600; }
  .entry-detail { display: block; font-size: 9px; color: ${SECONDARY}; }
  .income { color: ${INCOME}; }
  tfoot td { border-bottom: 0; border-top: 1px solid ${INK}; font-size: 10.5px; font-weight: 600; padding-top: 8px; }
  tfoot .col-amount { font-size: 12px; font-weight: 700; }

  .rows td { border-bottom: 1px solid ${HAIRLINE}; }
  .rows tr { break-inside: avoid; }
  .rows tr:last-child td { border-bottom: 0; }
  .rows .value { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .rows .label { color: ${SECONDARY}; }
  .rows .share { width: 40px; text-align: right; font-size: 9px; color: ${TERTIARY}; font-variant-numeric: tabular-nums; }

  .budget-result { font-size: 11px; font-weight: 600; margin-bottom: 8px; }
  .budget-row { padding: 6px 0; border-top: 1px solid ${HAIRLINE}; break-inside: avoid; }
  .budget-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .budget-name { font-size: 10.5px; font-weight: 600; }
  .budget-figures { font-size: 9.5px; color: ${SECONDARY}; font-variant-numeric: tabular-nums; }
  .bar { height: 4px; margin-top: 5px; border-radius: 2px; background: #EDEFF5; overflow: hidden; }
  .bar-fill { height: 4px; border-radius: 2px; }

  .notes p { font-size: 11px; line-height: 1.55; margin-bottom: 5px; }
  .quiet { font-size: 10.5px; color: ${SECONDARY}; padding: 10px 0 4px; }
  .fine-print { margin-top: 16px; padding-top: 12px; border-top: 1px solid ${INK}; }
  .fine-print p { font-size: 9px; color: ${TERTIARY}; line-height: 1.5; margin-bottom: 3px; }
  .colophon { margin-top: 12px; font-size: 8.5px; letter-spacing: 1.6px; color: ${TERTIARY}; }
</style>
</head>
<body>
  <header class="masthead">
    <div class="brand-row">
      <span class="brand">SUFFICE</span>
      <span class="doc-kind">MONTHLY STATEMENT</span>
    </div>
    <h1>${escapeHtml(report.label)}</h1>
    <p class="meta">${escapeHtml(
      `${statementPeriod(report.month)} · ${report.currency} · ${entryWord(report.entries)}`,
    )}</p>
    ${
      report.currencyDiffers
        ? `<p class="currency-note">${escapeHtml(
            `${report.shortLabel} was saved in ${report.currency}. Your active currency is ${report.activeCurrency}. Nothing is converted.`,
          )}</p>`
        : ""
    }
  </header>

  <section class="block">
    <h2>SUMMARY</h2>
    ${summary}
  </section>

  <section class="block">
    <div class="brand-row">
      <h2>ACTIVITY</h2>
      <span class="section-meta">${escapeHtml(entryWord(report.entries))}</span>
    </div>
    ${activity}
  </section>

  <section class="block">
    <h2>DETAILS</h2>
    <table class="rows">
      ${report.stats
        .map(
          (stat) => `<tr>
            <td class="label">${escapeHtml(stat.label)}</td>
            <td class="value">${escapeHtml(stat.value)}</td>
          </tr>`,
        )
        .join("")}
    </table>
  </section>

  ${
    report.breakdown.length
      ? `<section class="block">
    <h2>SPENDING BY CATEGORY</h2>
    <table class="rows">
      ${report.breakdown
        .map(
          (row) => `<tr>
            <td>${escapeHtml(row.name)}</td>
            <td class="share">${Math.round(row.share * 100)}%</td>
            <td class="value">${escapeHtml(formatMoney(row.amountMinor, report.currency))}</td>
          </tr>`,
        )
        .join("")}
    </table>
  </section>`
      : ""
  }

  ${
    report.bills
      ? `<section class="block">
    <h2>BILLS</h2>
    <table class="rows">
      <tr>
        <td class="label">${escapeHtml(
          `${report.bills.count} ${report.bills.count === 1 ? "bill" : "bills"} posted`,
        )}</td>
        <td class="value">${escapeHtml(formatMoney(report.bills.amountMinor, report.currency))}</td>
      </tr>
    </table>
  </section>`
      : ""
  }

  ${
    report.budget
      ? `<section class="block">
    <h2>BUDGETS</h2>
    ${budgetBlock(report.budget, report.currency)}
  </section>`
      : ""
  }

  ${
    report.narrative.length
      ? `<section class="block notes">
    <h2>NOTES</h2>
    ${report.narrative.map((sentence) => `<p>${emphasize(sentence)}</p>`).join("")}
  </section>`
      : ""
  }

  <div class="fine-print">
    ${report.footnote.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}
    <p class="colophon">SUFFICE · PRIVATE, OFFLINE, NO ACCOUNT</p>
  </div>
</body>
</html>`;
}

function summaryRow(input: {
  label: string;
  minor: number;
  previousMinor: number;
  previousLabel: string;
  currency: string;
  delta: MonthDelta | null;
  upIsGood?: boolean;
  showPlus?: boolean;
  strong?: boolean;
  first?: boolean;
}): string {
  const {
    label,
    minor,
    previousMinor,
    previousLabel,
    currency,
    delta,
    upIsGood = true,
    showPlus = false,
    strong = false,
    first = false,
  } = input;

  const changed = delta && delta.direction !== "flat";
  const deltaColor = changed
    ? (delta.direction === "up") === upIsGood
      ? INCOME
      : DANGER
    : TERTIARY;
  const deltaText = changed
    ? `${delta.direction === "up" ? "+" : "−"}${Math.abs(delta.pct)}%`
    : "";

  return `<div class="summary-row${strong ? " strong" : ""}${first ? " first" : ""}">
    <span class="summary-label">${escapeHtml(label)}</span>
    <span class="summary-figures">
      <span class="summary-value">${escapeHtml(
        formatMoney(minor, currency, { showPlus }),
      )}</span>
      <span class="summary-prev">${escapeHtml(
        `${previousLabel} ${formatMoney(previousMinor, currency)}`,
      )}</span>
    </span>
    <span class="summary-delta" style="color:${deltaColor}">${escapeHtml(deltaText)}</span>
  </div>`;
}

function budgetBlock(budget: ReportBudget, currency: string): string {
  const result =
    budget.remainingMinor === null
      ? ""
      : `<p class="budget-result" style="color:${budget.over ? DANGER : INCOME}">${
          budget.over
            ? escapeHtml(`Over by ${formatMoney(Math.abs(budget.remainingMinor), currency)}`)
            : escapeHtml(`Stayed under by ${formatMoney(budget.remainingMinor, currency)}`)
        }</p>`;

  const rows = budget.rows
    .map((row) => {
      const color = row.progress >= 1 ? DANGER : row.progress >= 0.8 ? WARNING : INCOME;
      const width = Math.min(100, Math.max(0, Math.round(row.progress * 100)));
      return `<div class="budget-row">
        <div class="budget-head">
          <span class="budget-name">${escapeHtml(row.name)}</span>
          <span class="budget-figures">${escapeHtml(
            `${formatMoney(row.spentMinor, currency)} of ${formatMoney(row.limitMinor, currency)}`,
          )}</span>
        </div>
        <div class="bar"><div class="bar-fill" style="width:${width}%;background:${color}"></div></div>
      </div>`;
    })
    .join("");

  return result + rows;
}
