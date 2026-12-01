import { router, type Href } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AppIcon, Card, TactilePressable } from "../../components/ui";
import {
  countReports,
  getLatestUnreadReport,
  type MonthlyReportRow,
} from "../../lib/db/repos/reports";
import type { Db } from "../../lib/db/types";
import { reportMonthLabel } from "../../lib/domain/monthly-report";
import { subscribeLedgerChanged } from "../../lib/ledgerEvents";
import { FONT_FAMILIES, useTheme } from "../../lib/theme";

/**
 * The Insights entry: month-scoped, so it sits above the period control rather
 * than inside it. Unread reads as "November report is ready"; seen reads as
 * "Monthly reports" with the count.
 */
export function ReportsEntryCard() {
  const db: Db = useSQLiteContext();
  const { theme } = useTheme();
  const [count, setCount] = useState(0);
  const [unread, setUnread] = useState<MonthlyReportRow | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [total, unreadRow] = await Promise.all([
          countReports(db),
          getLatestUnreadReport(db),
        ]);
        if (!cancelled) {
          setCount(total);
          setUnread(unreadRow);
        }
      } catch {
        if (!cancelled) setCount(0);
      }
    };

    void load();
    const unsubscribe = subscribeLedgerChanged(() => void load());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [db]);

  if (count === 0) return null;

  return (
    <Card variant="glass" padded={false} style={{ marginTop: 14 }}>
      <TactilePressable
        onPress={() =>
          router.push((unread ? `/reports/${unread.month}` : "/reports") as Href)
        }
        accessibilityRole="button"
        accessibilityLabel={
          unread ? `${reportMonthLabel(unread.month)} report is ready` : "Monthly reports"
        }
        haptic="selection"
        scaleTo={0.99}
        style={styles.row}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[theme.text.bodyStrong, { color: theme.colors.textPrimary }]}>
            {unread ? `${reportMonthLabel(unread.month)} report is ready` : "Monthly reports"}
          </Text>
          <Text style={[theme.text.caption, { color: theme.colors.textSecondary }]}>
            {unread ? "Tap to read the month." : `${count} ${count === 1 ? "month" : "months"} kept`}
          </Text>
        </View>
        {unread ? (
          <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
        ) : null}
        <Text
          style={[
            theme.text.bodyStrong,
            {
              color: theme.colors.textSecondary,
              fontFamily: FONT_FAMILIES.semibold,
              fontVariant: ["tabular-nums"],
            },
          ]}
        >
          {count}
        </Text>
        <AppIcon
          name="chevronRight"
          size={13}
          color={theme.colors.textTertiary}
          weight="bold"
        />
      </TactilePressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 60,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
