import { router, useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";

import {
  Card,
  Money,
  SectionHeader,
  TactilePressable,
} from "../../components/ui";
import { getDebtSummary, type DebtSummary } from "../../lib/db/repos/debts";
import type { Db } from "../../lib/db/types";
import { formatMoneySpoken } from "../../lib/format/money";
import { subscribeLedgerChanged } from "../../lib/ledgerEvents";
import { useTheme } from "../../lib/theme";

/**
 * Overview's debt entry point. It stays out of the layout until there is an
 * outstanding debt, so the card earns its space instead of advertising an empty
 * feature. Totals are always scoped to the active currency; nothing is converted.
 */
export function DebtSummaryCard({ currency }: { currency: string }) {
  const { theme } = useTheme();
  const db: Db = useSQLiteContext();
  const [summary, setSummary] = useState<DebtSummary | null>(null);

  const load = useCallback(() => {
    getDebtSummary(db, currency)
      .then(setSummary)
      .catch(() => setSummary(null));
  }, [currency, db]);

  useEffect(() => {
    load();
    return subscribeLedgerChanged(load);
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
      return undefined;
    }, [load]),
  );

  if (!summary || summary.count === 0) return null;

  const countLabel = `${summary.count} ${summary.count === 1 ? "debt" : "debts"}`;

  return (
    <>
      <SectionHeader
        title="Debt"
        actionLabel="Manage"
        onAction={() => router.push("/debts")}
      />
      <TactilePressable
        onPress={() => router.push("/debts")}
        haptic="selection"
        scaleTo={0.985}
        radius={theme.radius.card}
        accessibilityRole="button"
        accessibilityLabel={`Total debt ${formatMoneySpoken(
          summary.totalMinor,
          currency,
        )} across ${countLabel}. Opens debts.`}
      >
        <Card variant="glass">
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <Text style={[theme.text.caption, { color: theme.colors.textSecondary }]}>
              Total owed
            </Text>
            <Text style={[theme.text.caption, { color: theme.colors.textTertiary }]}>
              {countLabel}
            </Text>
          </View>
          <View style={{ marginTop: 6 }}>
            <Money minor={summary.totalMinor} currency={currency} size="total" />
          </View>
          {summary.minimumMinor > 0 ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                marginTop: 10,
              }}
            >
              <Text style={[theme.text.caption, { color: theme.colors.textTertiary }]}>
                Minimum payments
              </Text>
              <Money
                minor={summary.minimumMinor}
                currency={currency}
                size="caption"
                tone="muted"
              />
            </View>
          ) : null}
        </Card>
      </TactilePressable>
    </>
  );
}
