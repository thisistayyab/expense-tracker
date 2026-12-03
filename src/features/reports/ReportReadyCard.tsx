import { router, type Href } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AppIcon, Button, Card, TactilePressable } from "../../components/ui";
import {
  getLatestUnreadReport,
  markReportSeen,
  type MonthlyReportRow,
} from "../../lib/db/repos/reports";
import { setSettings, SETTING_KEYS } from "../../lib/db/repos/settings";
import type { Db } from "../../lib/db/types";
import { reportMonthLabel } from "../../lib/domain/monthly-report";
import { notifyLedgerChanged, subscribeLedgerChanged } from "../../lib/ledgerEvents";
import { useTheme } from "../../lib/theme";
import {
  getReportPermissionState,
  refreshReportNotification,
  requestReportPermission,
  setReportsEnabled,
  type ReportPermissionState,
} from "./notifications";

/**
 * The one place the app leads with the month: a single line above Recent activity,
 * only while a report is unread. The `×` marks it seen without opening it, so
 * dismissing is not a trap.
 */
export function ReportReadyCard() {
  const db: Db = useSQLiteContext();
  const { theme } = useTheme();
  const [report, setReport] = useState<MonthlyReportRow | null>(null);
  const [access, setAccess] = useState<ReportPermissionState>({
    permission: "undetermined",
    canAskAgain: true,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [unread, currentAccess] = await Promise.all([
          getLatestUnreadReport(db),
          getReportPermissionState(),
        ]);
        if (!cancelled) {
          // Visibility follows `seen_at` only. Turning reminders off must not hide
          // the month's report — and this card is the only in-app opt-in surface.
          setReport(unread);
          setAccess(currentAccess);
        }
      } catch {
        if (!cancelled) setReport(null);
      }
    };

    void load();
    const unsubscribe = subscribeLedgerChanged(() => void load());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [db]);

  if (!report) return null;

  const dismiss = async () => {
    setReport(null);
    await markReportSeen(db, report.month);
    notifyLedgerChanged();
  };

  // The report is the one moment a reminder is obviously useful, so the opt-in
  // lives here as a deliberate action — never a prompt on launch (ADR-010).
  const offerReminder = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await requestReportPermission();
      setAccess(result);
      if (result.permission !== "unavailable") {
        await setSettings(db, { [SETTING_KEYS.reportsPrompted]: "1" });
      }
      if (result.permission === "granted") {
        await setReportsEnabled(db, true);
        await refreshReportNotification(db);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ marginTop: 16 }}>
      <Card variant="glass" padded={false}>
        <TactilePressable
          onPress={() => router.push(`/reports/${report.month}` as Href)}
          accessibilityRole="button"
          accessibilityLabel={`${reportMonthLabel(report.month)} report is ready`}
          haptic="selection"
          scaleTo={0.99}
          style={styles.row}
        >
          <View
            style={[
              styles.badge,
              { backgroundColor: theme.colors.accentSoft, borderRadius: 12 },
            ]}
          >
            <AppIcon name="chart" size={16} color={theme.colors.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={[theme.text.bodyStrong, { color: theme.colors.textPrimary }]}
              numberOfLines={2}
            >
              {`${reportMonthLabel(report.month)} report is ready`}
            </Text>
            <Text style={[theme.text.caption, { color: theme.colors.textSecondary }]}>
              Spending, budgets and what changed.
            </Text>
          </View>
          <View
            style={[styles.newPill, { backgroundColor: theme.colors.accent }]}
          >
            <Text
              style={[
                theme.text.eyebrow,
                { fontSize: 10, color: theme.colors.accentFg },
              ]}
            >
              NEW
            </Text>
          </View>
          <TactilePressable
            onPress={() => void dismiss()}
            accessibilityRole="button"
            accessibilityLabel="Mark report as read"
            hitSlop={10}
            scaleTo={0.9}
            radius={999}
          >
            <AppIcon name="close" size={14} color={theme.colors.textTertiary} />
          </TactilePressable>
        </TactilePressable>

        {access.permission !== "granted" && access.canAskAgain ? (
          <View
            style={[
              styles.offer,
              { borderTopColor: theme.colors.border },
            ]}
          >
            <Text
              style={[
                theme.text.caption,
                { flex: 1, minWidth: 0, color: theme.colors.textSecondary },
              ]}
            >
              Want a nudge at the start of next month?
            </Text>
            <Button
              label={busy ? "Asking…" : "Turn on"}
              variant="ghost"
              size="sm"
              // A full-width button in a flex row would squeeze the question to
              // zero width and stretch the card down the whole screen.
              fullWidth={false}
              onPress={() => void offerReminder()}
              disabled={busy}
            />
          </View>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  badge: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  newPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  offer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
