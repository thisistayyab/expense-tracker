import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Card, EmptyState, ScreenBackground } from "../../components/ui";
import { canExportReportPdf, saveReportPdf } from "../../features/reports/exportReport";
import { statementPeriod } from "../../features/reports/statementHtml";
import { useMonthlyReport } from "../../features/reports/useMonthlyReport";
import { useAppLock } from "../../features/security/AppLockProvider";
import { monthDelta, type MonthDelta } from "../../lib/domain/insights";
import {
  isMonthKey,
  reportMonthLabel,
  type MonthlyReport,
} from "../../lib/domain/monthly-report";
import { formatMoney, formatMoneySpoken } from "../../lib/format/money";
import { useTheme } from "../../lib/theme";

/**
 * The month as a statement — but a short one. The screen keeps the masthead, the
 * three summary rows and the fine print; the dated ledger, categories, budgets and
 * notes are rendered into a PDF (see `statementHtml.ts`), which is the document the
 * user actually reads, prints or sends.
 *
 * Read-only and derived from the ledger on open (ADR-017), so editing an old entry
 * updates both this summary and the next PDF.
 */
export default function MonthlyReportScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ month?: string }>();
  const month = typeof params.month === "string" ? params.month : "";
  const { data, loading, error, missing, refresh } = useMonthlyReport(month);
  const { runWithLockSuspended } = useAppLock();
  const [preparing, setPreparing] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfNote, setPdfNote] = useState<string | null>(null);

  const sharePdf = async () => {
    if (!data || preparing) return;
    setPreparing(true);
    setPdfError(null);
    setPdfNote(null);
    try {
      const result = await runWithLockSuspended(() => saveReportPdf(data));
      if (!result.shared) setPdfNote(`${result.fileName} is saved on this device.`);
    } catch (cause) {
      setPdfError(
        `Could not make the PDF. ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setPreparing(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScreenBackground />
      <Stack.Screen options={{ title: data?.label ?? reportMonthLabel(month) }} />
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1 }}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            padding: 20,
            paddingBottom: insets.bottom + 40,
            gap: 16,
          }}
        >
          {loading ? (
            <View style={{ paddingTop: 80, alignItems: "center" }}>
              <ActivityIndicator color={theme.colors.accent} />
            </View>
          ) : null}

          {error ? (
            <View style={{ gap: 12, marginTop: 20 }}>
              <Text style={[theme.text.body, { color: theme.colors.danger }]}>{error}</Text>
              <Button label="Try again" variant="ghost" size="sm" onPress={refresh} />
            </View>
          ) : null}

          {!loading && missing ? (
            <Card variant="glass" style={{ marginTop: 20 }}>
              <EmptyState
                icon="chart"
                title={
                  isMonthKey(month)
                    ? `No report for ${reportMonthLabel(month)}`
                    : "That report link is not valid"
                }
                body={
                  isMonthKey(month)
                    ? "A report exists only for a closed month with at least one entry. This month has none, so there is nothing to show."
                    : "Reports are opened from the Reports list, or from the month-end notification."
                }
              />
            </Card>
          ) : null}

          {data ? (
            <>
              <Card variant="glass" padded={false}>
                <View style={styles.masthead}>
                  <Text style={[theme.text.eyebrow, { color: theme.colors.textTertiary }]}>
                    MONTHLY STATEMENT
                  </Text>
                  <Text
                    style={[
                      theme.text.title2,
                      { color: theme.colors.textPrimary, marginTop: 6 },
                    ]}
                  >
                    {data.label}
                  </Text>
                  <Text
                    style={[
                      theme.text.caption,
                      { color: theme.colors.textSecondary, marginTop: 4 },
                    ]}
                  >
                    {`${statementPeriod(month)} · ${data.currency} · ${data.entries} ${
                      data.entries === 1 ? "entry" : "entries"
                    }`}
                  </Text>
                  {data.currencyDiffers ? (
                    <Text
                      style={[
                        theme.text.caption,
                        { color: theme.colors.textTertiary, marginTop: 6 },
                      ]}
                    >
                      {`${data.shortLabel} was saved in ${data.currency}. Your active currency is ${data.activeCurrency} — nothing is converted.`}
                    </Text>
                  ) : null}
                </View>

                <View style={[styles.summary, { borderTopColor: theme.colors.border }]}>
                  <Text
                    style={[
                      theme.text.eyebrow,
                      {
                        color: theme.colors.textTertiary,
                        paddingTop: 14,
                        paddingBottom: 2,
                      },
                    ]}
                  >
                    SUMMARY
                  </Text>
                  <SummaryRow
                    label="Money in"
                    minor={data.incomeMinor}
                    previousMinor={data.previousIncomeMinor}
                    previousLabel={data.previousShortLabel}
                    currency={data.currency}
                    first
                  />
                  <SummaryRow
                    label="Money out"
                    minor={data.spentMinor}
                    previousMinor={data.previousSpentMinor}
                    previousLabel={data.previousShortLabel}
                    currency={data.currency}
                    delta={data.delta}
                    upIsGood={false}
                  />
                  <SummaryRow
                    label="Net change"
                    minor={data.statement.netMinor}
                    previousMinor={data.previousIncomeMinor - data.previousSpentMinor}
                    previousLabel={data.previousShortLabel}
                    currency={data.currency}
                    delta={netDelta(data)}
                    upIsGood
                    showPlus
                    strong
                  />
                </View>

                <View style={[styles.finePrint, { borderTopColor: theme.colors.border }]}>
                  {data.footnote.map((line) => (
                    <Text
                      key={line}
                      style={[theme.text.caption, { color: theme.colors.textTertiary }]}
                    >
                      {line}
                    </Text>
                  ))}
                </View>
              </Card>

              <Card variant="glass">
                <Text style={[theme.text.eyebrow, { color: theme.colors.textTertiary }]}>
                  PDF STATEMENT
                </Text>
                <Text
                  style={[
                    theme.text.title3,
                    { color: theme.colors.textPrimary, marginTop: 6 },
                  ]}
                >
                  The full statement as a PDF
                </Text>
                <Text
                  style={[
                    theme.text.body,
                    { color: theme.colors.textSecondary, marginTop: 6 },
                  ]}
                >
                  Every entry, its date and its amount, followed by details, categories, bills,
                  budgets and notes. Save it, print it or share it. The totals match the summary
                  above.
                </Text>

                {!canExportReportPdf() ? (
                  <Text
                    style={[
                      theme.text.caption,
                      { color: theme.colors.textTertiary, marginTop: 12 },
                    ]}
                  >
                    PDF statements are made in the mobile app.
                  </Text>
                ) : (
                  <Button
                    label={preparing ? "Preparing PDF…" : "Save or share PDF"}
                    leftIcon="share"
                    loading={preparing}
                    onPress={() => void sharePdf()}
                    style={{ marginTop: 14 }}
                  />
                )}

                {pdfError ? (
                  <Text
                    style={[
                      theme.text.caption,
                      { color: theme.colors.danger, marginTop: 10 },
                    ]}
                  >
                    {pdfError}
                  </Text>
                ) : null}
                {pdfNote ? (
                  <Text
                    style={[
                      theme.text.caption,
                      { color: theme.colors.textTertiary, marginTop: 10 },
                    ]}
                  >
                    {pdfNote}
                  </Text>
                ) : null}

                <Text
                  style={[
                    theme.text.caption,
                    { color: theme.colors.textTertiary, marginTop: 10 },
                  ]}
                >
                  Made on this device. Nothing is uploaded.
                </Text>
              </Card>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function netDelta(report: MonthlyReport): MonthDelta | null {
  return monthDelta(
    report.statement.netMinor,
    report.previousIncomeMinor - report.previousSpentMinor,
  );
}

function SummaryRow({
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
}: {
  label: string;
  minor: number;
  previousMinor: number;
  previousLabel: string;
  currency: string;
  delta?: MonthDelta | null;
  upIsGood?: boolean;
  showPlus?: boolean;
  strong?: boolean;
  first?: boolean;
}) {
  const { theme } = useTheme();
  const changed = delta && delta.direction !== "flat";
  const deltaColor = changed
    ? (delta.direction === "up") === upIsGood
      ? theme.colors.income
      : theme.colors.expense
    : theme.colors.textTertiary;

  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${formatMoneySpoken(minor, currency, {
        showPlus,
      })}, ${previousLabel} ${formatMoneySpoken(previousMinor, currency)}`}
      style={[
        styles.summaryRow,
        {
          borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.border,
          paddingVertical: strong ? 14 : 11,
        },
      ]}
    >
      <Text
        style={[
          strong ? theme.text.bodyStrong : theme.text.body,
          { flex: 1, color: theme.colors.textPrimary },
        ]}
      >
        {label}
      </Text>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <Text
          style={[
            strong ? theme.text.title3 : theme.text.bodyStrong,
            { color: theme.colors.textPrimary, fontVariant: ["tabular-nums"] },
          ]}
        >
          {formatMoney(minor, currency, { showPlus })}
        </Text>
        <Text style={[theme.text.caption, { color: theme.colors.textTertiary }]}>
          {`${previousLabel} ${formatMoney(previousMinor, currency)}`}
        </Text>
      </View>
      <Text style={[theme.text.eyebrow, styles.summaryDelta, { color: deltaColor }]}>
        {changed ? `${delta.direction === "up" ? "+" : "−"}${Math.abs(delta.pct)}%` : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  masthead: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 16,
  },
  summary: {
    paddingHorizontal: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  summaryDelta: {
    width: 44,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  finePrint: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
