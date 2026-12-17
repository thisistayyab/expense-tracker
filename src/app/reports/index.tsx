import { router, useFocusEffect, type Href } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AppIcon,
  Button,
  Card,
  EmptyState,
  Money,
  ScreenBackground,
  SectionHeader,
  TactilePressable,
} from "../../components/ui";
import { listReportSummaries, type ReportSummary } from "../../lib/db/repos/reports";
import { setSettings, SETTING_KEYS } from "../../lib/db/repos/settings";
import type { Db } from "../../lib/db/types";
import { addMonthsClamped } from "../../lib/domain/dates";
import { monthDelta } from "../../lib/domain/insights";
import { reportMonthLabel } from "../../lib/domain/monthly-report";
import { subscribeLedgerChanged, subscribeLedgerReset } from "../../lib/ledgerEvents";
import { getExactAlarmState, type ExactAlarmState } from "../../lib/notificationPermissions";
import { FONT_FAMILIES, useTheme } from "../../lib/theme";
import { reportReminderRowCopy } from "../../features/reports/copy";
import {
  getReportPermissionState,
  isReportsEnabled,
  refreshReportNotification,
  requestReportPermission,
  setReportsEnabled,
  disableReportNotifications,
  type ReportPermissionState,
} from "../../features/reports/notifications";

/**
 * The index of closed months: proof the app has been keeping the record all along.
 * Totals are recomputed from the ledger, so an edited month never shows a stale
 * number that the report screen would contradict.
 */
export default function ReportsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const db: Db = useSQLiteContext();
  const [summaries, setSummaries] = useState<ReportSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<ReportPermissionState>({
    permission: "undetermined",
    canAskAgain: true,
  });
  const [enabled, setEnabled] = useState(true);
  const [exactAlarm, setExactAlarm] = useState<ExactAlarmState>("not-applicable");
  const [notice, setNotice] = useState<"empty" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [rows, currentAccess, currentEnabled, exact] = await Promise.all([
        listReportSummaries(db),
        getReportPermissionState(),
        isReportsEnabled(db),
        getExactAlarmState(),
      ]);
      setSummaries(rows);
      setAccess(currentAccess);
      setEnabled(currentEnabled);
      setExactAlarm(exact);
      setError(null);
    } catch (cause) {
      setError(`Could not load reports. ${String(cause)}`);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return undefined;
    }, [load]),
  );

  useEffect(() => {
    const unsubLedger = subscribeLedgerChanged(() => void load());
    const unsubReset = subscribeLedgerReset(() => void load());
    const subApp = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    return () => {
      unsubLedger();
      unsubReset();
      subApp.remove();
    };
  }, [load]);

  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await requestReportPermission();
      setAccess(result);
      // A manual ask is still the one OS ask: record it so a denial is not
      // re-prompted automatically on the next launch.
      if (result.permission !== "unavailable") {
        await setSettings(db, { [SETTING_KEYS.reportsPrompted]: "1" });
      }
      if (result.permission !== "granted") return;
      await setReportsEnabled(db, true);
      setEnabled(true);
      const outcome = await refreshReportNotification(db);
      if (!outcome.scheduled) {
        // Never claim "the reminder is on" when nothing was scheduled.
        setNotice(outcome.reason === "empty-month" ? "empty" : "failed");
      }
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await disableReportNotifications(db);
      setEnabled(false);
    } finally {
      setBusy(false);
    }
  };

  const unread = summaries?.find((row) => row.seenAt === null) ?? null;
  const byMonth = new Map((summaries ?? []).map((row) => [row.month, row]));
  const groups = groupByYear(summaries ?? [], unread?.month ?? null);
  const permission = access.permission;
  const reminderCopy = reportReminderRowCopy({
    permission,
    enabled,
    exact: exactAlarm,
    canAskAgain: access.canAskAgain,
  });

  return (
    <View style={{ flex: 1 }}>
      <ScreenBackground />
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1 }}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        >
          {Platform.OS !== "web" ? (
            <View style={{ marginBottom: 8 }}>
              <SectionHeader title="Reminders" />
              <Card variant="glass" padded={false}>
                <View style={styles.permissionRow}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={[theme.text.bodyStrong, { color: theme.colors.textPrimary }]}>
                      {reminderCopy.title}
                    </Text>
                    <Text style={[theme.text.caption, { color: theme.colors.textSecondary }]}>
                      {reminderCopy.body}
                    </Text>
                    {notice ? (
                      <Text
                        style={[
                          theme.text.caption,
                          {
                            color:
                              notice === "failed"
                                ? theme.colors.danger
                                : theme.colors.textTertiary,
                          },
                        ]}
                      >
                        {notice === "failed"
                          ? "The reminder could not be scheduled on this device. The report still appears here."
                          : "Nothing logged this month yet — the reminder starts with your first entry."}
                      </Text>
                    ) : null}
                  </View>

                  {permission === "unavailable" ? (
                    <AppIcon name="exclamation" size={18} color={theme.colors.textTertiary} />
                  ) : permission === "denied" && !access.canAskAgain ? (
                    <Button
                      label="Open settings"
                      variant="ghost"
                      size="sm"
                      fullWidth={false}
                      onPress={() => void Linking.openSettings()}
                    />
                  ) : permission === "granted" && enabled ? (
                    <TactilePressable
                      onPress={() => void turnOff()}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel="Turn off month-end report reminders"
                      hitSlop={8}
                      scaleTo={0.94}
                      radius={999}
                    >
                      <Text
                        style={[
                          theme.text.caption,
                          { color: theme.colors.textSecondary, fontFamily: FONT_FAMILIES.semibold },
                        ]}
                      >
                        Turn off
                      </Text>
                    </TactilePressable>
                  ) : (
                    <Button
                      label={busy ? "Asking…" : "Turn on"}
                      variant="primary"
                      size="sm"
                      fullWidth={false}
                      onPress={() => void turnOn()}
                      disabled={busy}
                    />
                  )}
                </View>
              </Card>
            </View>
          ) : null}

          {error ? (
            <View style={{ gap: 10, marginTop: 12 }}>
              <Text style={[theme.text.caption, { color: theme.colors.danger }]}>{error}</Text>
              <Button label="Try again" variant="ghost" size="sm" onPress={() => void load()} />
            </View>
          ) : null}

          {!summaries && !error ? (
            <View style={{ paddingTop: 80, alignItems: "center" }}>
              <ActivityIndicator color={theme.colors.accent} />
            </View>
          ) : null}

          {summaries && summaries.length === 0 ? (
            <Card variant="glass" style={{ marginTop: 12 }}>
              <EmptyState
                icon="chart"
                title="Your first report arrives after your first full month"
                body="When a month closes, it turns into a report you can read here. A month with no entries does not get one."
                actionLabel="Log an expense"
                onAction={() => router.push("/add")}
              />
            </Card>
          ) : null}

          {unread ? (
            <View style={{ marginTop: 16 }}>
              <SectionHeader title="New" />
              <Card variant="glass" padded={false}>
                <ReportRow summary={unread} highlight />
              </Card>
            </View>
          ) : null}

          {groups.map((group) => (
            <View key={group.year}>
              <SectionHeader title={group.year} />
              <Card variant="glass" padded={false}>
                {group.rows.map((row, index) => {
                  const previousMonth = addMonthsClamped(`${row.month}-01`, -1, 1).slice(0, 7);
                  const previous = byMonth.get(previousMonth);
                  return (
                    <View key={row.month}>
                      {index > 0 ? (
                        <View
                          style={[
                            styles.divider,
                            { backgroundColor: theme.colors.border },
                          ]}
                        />
                      ) : null}
                      <ReportRow summary={row} previousSpentMinor={previous?.spentMinor} />
                    </View>
                  );
                })}
              </Card>
            </View>
          ))}

          {summaries && summaries.length > 0 ? (
            <Text
              style={[
                theme.text.caption,
                {
                  color: theme.colors.textTertiary,
                  marginTop: 18,
                  paddingHorizontal: 4,
                },
              ]}
            >
              Months without entries don’t get a report.
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function groupByYear(
  rows: readonly ReportSummary[],
  pinnedMonth: string | null,
): { year: string; rows: ReportSummary[] }[] {
  const groups = new Map<string, ReportSummary[]>();
  for (const row of rows) {
    if (row.month === pinnedMonth) continue;
    const year = row.month.slice(0, 4);
    const list = groups.get(year) ?? [];
    list.push(row);
    groups.set(year, list);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([year, groupRows]) => ({ year, rows: groupRows }));
}

function ReportRow({
  summary,
  previousSpentMinor,
  highlight = false,
}: {
  summary: ReportSummary;
  previousSpentMinor?: number;
  highlight?: boolean;
}) {
  const { theme } = useTheme();
  const unseen = summary.seenAt === null;
  const delta =
    previousSpentMinor !== undefined
      ? monthDelta(summary.spentMinor, previousSpentMinor)
      : null;

  return (
    <TactilePressable
      // Typed routes do not pick up this new directory until the next dev-server
      // typegen pass; the runtime path is the real `/reports/YYYY-MM`.
      onPress={() => router.push(`/reports/${summary.month}` as Href)}
      accessibilityRole="button"
      accessibilityLabel={`${reportMonthLabel(summary.month)} report, ${
        summary.entries
      } entries${unseen ? ", unread" : ""}`}
      haptic="selection"
      scaleTo={0.99}
      style={styles.row}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text
            style={[theme.text.bodyStrong, { color: theme.colors.textPrimary, fontSize: 15.5 }]}
            numberOfLines={1}
          >
            {reportMonthLabel(summary.month)}
          </Text>
          {unseen ? (
            <View
              style={[
                styles.newPill,
                {
                  backgroundColor: highlight
                    ? theme.colors.accent
                    : theme.colors.accentSoft,
                },
              ]}
            >
              <Text
                style={[
                  theme.text.eyebrow,
                  {
                    fontSize: 10,
                    color: highlight ? theme.colors.accentFg : theme.colors.accent,
                  },
                ]}
              >
                NEW
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[theme.text.caption, { color: theme.colors.textSecondary }]}>
          {`${summary.entries} ${summary.entries === 1 ? "entry" : "entries"} · ${summary.currency}`}
        </Text>
      </View>

      <View style={{ alignItems: "flex-end", gap: 3 }}>
        <Money
          minor={summary.spentMinor}
          currency={summary.currency}
          size="bodyStrong"
          style={{ color: theme.colors.textPrimary }}
        />
        {delta && delta.direction !== "flat" ? (
          <Text
            style={[
              theme.text.eyebrow,
              {
                fontSize: 10.5,
                fontVariant: ["tabular-nums"],
                color:
                  delta.direction === "up" ? theme.colors.expense : theme.colors.income,
              },
            ]}
          >
            {`${delta.direction === "up" ? "+" : "−"}${Math.abs(delta.pct)}%`}
          </Text>
        ) : null}
      </View>

      <AppIcon name="chevronRight" size={13} color={theme.colors.textTertiary} weight="bold" />
    </TactilePressable>
  );
}

const styles = StyleSheet.create({
  permissionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  newPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
});
