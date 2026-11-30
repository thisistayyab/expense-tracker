import { useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AppIcon,
  Button,
  Card,
  CategoryTile,
  EmptyState,
  Money,
  ProgressBar,
  ScreenBackground,
  SectionHeader,
  TactilePressable,
} from "../components/ui";
import { DebtEditorSheet } from "../features/debts/DebtEditorSheet";
import { DEBT_TYPE_META, formatApr, ordinal } from "../features/debts/debtMeta";
import { listDebts } from "../lib/db/repos/debts";
import { getAllSettings, SETTING_KEYS } from "../lib/db/repos/settings";
import type { Db, Debt } from "../lib/db/types";
import { formatMoney } from "../lib/format/money";
import { subscribeLedgerChanged } from "../lib/ledgerEvents";
import { useTheme } from "../lib/theme";

type CurrencyGroup = {
  currency: string;
  items: Debt[];
  totalMinor: number;
  minimumMinor: number;
};

function groupByCurrency(debts: Debt[], activeCurrency: string): CurrencyGroup[] {
  const groups = new Map<string, Debt[]>();
  for (const debt of debts) {
    const list = groups.get(debt.currency) ?? [];
    list.push(debt);
    groups.set(debt.currency, list);
  }
  return [...groups.entries()]
    .map(([currency, items]) => ({
      currency,
      items,
      totalMinor: items.reduce((sum, debt) => sum + debt.balanceMinor, 0),
      minimumMinor: items.reduce(
        (sum, debt) => sum + (debt.minimumPaymentMinor ?? 0),
        0,
      ),
    }))
    .sort((left, right) => {
      if (left.currency === activeCurrency) return -1;
      if (right.currency === activeCurrency) return 1;
      return left.currency.localeCompare(right.currency);
    });
}

export default function DebtsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const db: Db = useSQLiteContext();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [activeCurrency, setActiveCurrency] = useState("USD");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheetTarget, setSheetTarget] = useState<{ debt: Debt | null } | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);

  const load = useCallback(async () => {
    const [nextDebts, settings] = await Promise.all([
      listDebts(db),
      getAllSettings(db),
    ]);
    setDebts(nextDebts);
    setActiveCurrency(settings[SETTING_KEYS.currency] ?? "USD");
    setError(null);
  }, [db]);

  useEffect(() => {
    return subscribeLedgerChanged(() => {
      load().catch(() => {});
    });
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setLoading(true);
      load()
        .catch((cause: unknown) => {
          if (!cancelled) setError(`Could not load debts: ${String(cause)}`);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [load]),
  );

  const openNew = () => {
    setSheetTarget({ debt: null });
    setSheetVisible(true);
  };

  const openEdit = (debt: Debt) => {
    setSheetTarget({ debt });
    setSheetVisible(true);
  };

  const groups = groupByCurrency(debts, activeCurrency);
  const activeGroup = groups.find((group) => group.currency === activeCurrency);
  const otherCurrencies = groups.filter((group) => group.currency !== activeCurrency);
  const activeCount = activeGroup?.items.length ?? 0;

  return (
    <View style={{ flex: 1 }}>
      <ScreenBackground />
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1 }}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }}
        >
          <Text style={[theme.text.body, { color: theme.colors.textSecondary }]}>
            Every loan, card and mortgage in one place. Totals stay in each debt&apos;s own
            currency — nothing is converted.
          </Text>

          <View style={{ marginTop: 16 }}>
            <Button
              label="Add debt"
              variant="accent"
              size="sm"
              leftIcon="plus"
              onPress={openNew}
            />
          </View>

          {loading && !debts.length ? (
            <ActivityIndicator color={theme.colors.accent} style={{ marginTop: 32 }} />
          ) : null}

          {!loading && !debts.length ? (
            <View style={{ marginTop: 24 }}>
              <EmptyState
                icon="creditcard"
                title="Add your first debt"
                body="A card balance, a loan, a mortgage — add what you owe and Suffice will keep the running total."
                actionLabel="Add debt"
                onAction={openNew}
              />
            </View>
          ) : null}

          {activeGroup && activeCount > 0 ? (
            <Card variant="ink" style={{ marginTop: 18, padding: 22 }}>
              <Text style={[theme.text.eyebrow, { color: theme.colors.onInkMuted }]}>
                {`Total debt · ${activeCurrency}`}
              </Text>
              <View style={{ marginTop: 8 }}>
                <Money
                  minor={activeGroup.totalMinor}
                  currency={activeCurrency}
                  size="hero"
                  tone="onInk"
                />
              </View>
              <Text
                style={[
                  theme.text.caption,
                  { color: theme.colors.onInkMuted, marginTop: 4 },
                ]}
              >
                {`${activeCount} ${activeCount === 1 ? "debt" : "debts"} · `}
                {activeGroup.minimumMinor > 0
                  ? `${formatMoney(activeGroup.minimumMinor, activeCurrency)} minimums`
                  : "no minimums set"}
              </Text>
              {otherCurrencies.length ? (
                <Text
                  style={[
                    theme.text.caption,
                    { color: theme.colors.onInkMuted, marginTop: 10 },
                  ]}
                >
                  {`Plus ${otherCurrencies.reduce(
                    (sum, group) => sum + group.items.length,
                    0,
                  )} in ${otherCurrencies.length === 1 ? "another currency" : "other currencies"} below.`}
                </Text>
              ) : null}
            </Card>
          ) : null}

          {groups.map((group) => (
            <View key={group.currency}>
              <SectionHeader title={`${group.currency} debts`} />
              <Card variant="glass" padded={false}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.border,
                  }}
                >
                  <Text style={[theme.text.caption, { color: theme.colors.textSecondary }]}>
                    {`${group.items.length} ${group.items.length === 1 ? "debt" : "debts"}`}
                  </Text>
                  <Money
                    minor={group.totalMinor}
                    currency={group.currency}
                    size="caption"
                    tone="muted"
                  />
                </View>

                {group.items.map((debt, index) => {
                  const meta = DEBT_TYPE_META[debt.type];
                  const progress =
                    debt.originalMinor && debt.originalMinor > 0
                      ? Math.min(
                          1,
                          Math.max(
                            0,
                            (debt.originalMinor - debt.balanceMinor) / debt.originalMinor,
                          ),
                        )
                      : null;
                  const details = [meta.label];
                  if (debt.minimumPaymentMinor !== null) {
                    details.push(
                      `${formatMoney(debt.minimumPaymentMinor, debt.currency)} min`,
                    );
                  }
                  if (debt.aprBps !== null) details.push(`${formatApr(debt.aprBps)} APR`);
                  if (debt.dueDay !== null) details.push(`due ${ordinal(debt.dueDay)}`);
                  const paidOff = debt.balanceMinor === 0;

                  return (
                    <TactilePressable
                      key={debt.id}
                      onPress={() => openEdit(debt)}
                      haptic="selection"
                      scaleTo={0.985}
                      radius={14}
                      accessibilityRole="button"
                      accessibilityLabel={`${debt.name}, ${meta.label}, ${formatMoney(
                        debt.balanceMinor,
                        debt.currency,
                      )} owed${paidOff ? ", paid off" : ""}`}
                      style={{
                        paddingHorizontal: 16,
                        paddingVertical: 14,
                        borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                        borderTopColor: theme.colors.border,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                        <CategoryTile
                          appIcon={meta.icon}
                          color={theme.tones[meta.tone].foreground}
                          size={40}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={[theme.text.bodyStrong, { color: theme.colors.textPrimary }]}
                            numberOfLines={1}
                          >
                            {debt.name}
                          </Text>
                          <Text
                            style={[
                              theme.text.caption,
                              { color: theme.colors.textSecondary, marginTop: 2 },
                            ]}
                            numberOfLines={1}
                          >
                            {details.join(" · ")}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Money
                            minor={debt.balanceMinor}
                            currency={debt.currency}
                            tone={paidOff ? "income" : "default"}
                          />
                          {paidOff ? (
                            <Text
                              style={[
                                theme.text.caption,
                                { color: theme.colors.income, marginTop: 2 },
                              ]}
                            >
                              Paid off
                            </Text>
                          ) : null}
                        </View>
                        <AppIcon
                          name="chevronRight"
                          color={theme.colors.textTertiary}
                          size={15}
                        />
                      </View>

                      {progress !== null ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 10,
                            marginTop: 10,
                            marginLeft: 52,
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <ProgressBar
                              value={progress}
                              height={4}
                              color={
                                paidOff ? theme.colors.income : theme.colors.accent
                              }
                            />
                          </View>
                          <Text
                            style={[
                              theme.text.caption,
                              {
                                color: theme.colors.textTertiary,
                                fontVariant: ["tabular-nums"],
                              },
                            ]}
                          >
                            {`${Math.round(progress * 100)}% paid`}
                          </Text>
                        </View>
                      ) : null}
                    </TactilePressable>
                  );
                })}
              </Card>
            </View>
          ))}

          {error ? (
            <Text style={[theme.text.caption, { color: theme.colors.danger, marginTop: 14 }]}>
              {error}
            </Text>
          ) : null}

          {debts.length ? (
            <Text
              style={[
                theme.text.caption,
                { color: theme.colors.textTertiary, textAlign: "center", marginTop: 18 },
              ]}
            >
              Debt balances are separate from accounts. Update a balance when you make a payment;
              payments logged in Activity remain spending.
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>

      {sheetTarget ? (
        <DebtEditorSheet
          key={sheetTarget.debt?.id ?? "new"}
          visible={sheetVisible}
          debt={sheetTarget.debt}
          activeCurrency={activeCurrency}
          onClose={() => setSheetVisible(false)}
          onClosed={() => {
            if (!sheetVisible) setSheetTarget(null);
          }}
          onSaved={() => {
            setSheetVisible(false);
            load().catch(() => {});
          }}
        />
      ) : null}
    </View>
  );
}
