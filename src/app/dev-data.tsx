import { isRunningInExpoGo } from "expo";
import { Redirect } from "expo-router";
import * as Notifications from "expo-notifications";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { DevSettings, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, Card, ScreenBackground, SectionHeader } from "../components/ui";
import {
  getReportPermissionState,
  refreshReportNotification,
  requestReportPermission,
} from "../features/reports/notifications";
import { clearTransactions, insertFixtureTransactions } from "../lib/db/fixtures";
import { migrate } from "../lib/db/migrate";
import { listAccounts } from "../lib/db/repos/accounts";
import { listCategories } from "../lib/db/repos/categories";
import { getAllSettings, setSettings, SETTING_KEYS } from "../lib/db/repos/settings";
import {
  countTransactions,
  listCurrenciesInUse,
  listTransactions,
} from "../lib/db/repos/transactions";
import type { Db } from "../lib/db/types";
import { formatMoney } from "../lib/format/money";
import { useOnboarding } from "../lib/onboarding";
import { useTheme } from "../lib/theme";

type Snapshot = {
  transactions: number;
  categories: number;
  accounts: number;
  schemaVersion: number;
  currency: string;
  currencies: { currency: string; count: number }[];
  recent: { id: string; title: string; amountMinor: number; currency: string; localDate: string }[];
};

const EMPTY: Snapshot = {
  transactions: 0,
  categories: 0,
  accounts: 0,
  schemaVersion: 0,
  currency: "USD",
  currencies: [],
  recent: [],
};

/**
 * Dev-only data tools: prove that rows persist across a restart, that migrations
 * re-run as a no-op, and that 12 months of fixtures can be generated for perf work.
 */
export default function DevDataScreen() {
  // The route file ships in every bundle, so release builds must refuse it.
  if (!__DEV__) return <Redirect href="/" />;
  return <DevDataScreenContent />;
}

function DevDataScreenContent() {
  const { theme } = useTheme();
  const db: Db = useSQLiteContext();
  const { reset } = useOnboarding();
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSnapshot = useCallback(async (): Promise<Snapshot> => {
    const [settings, accounts, categories, currencies, recent, versionRow] = await Promise.all([
      getAllSettings(db),
      listAccounts(db),
      listCategories(db),
      listCurrenciesInUse(db),
      listTransactions(db, { limit: 5 }),
      db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"),
    ]);

    return {
      transactions: await countTransactions(db),
      categories: categories.length,
      accounts: accounts.length,
      schemaVersion: versionRow?.user_version ?? 0,
      currency: settings[SETTING_KEYS.currency] ?? "USD",
      currencies,
      recent: recent.map((row) => ({
        id: row.id,
        title: row.itemName ?? row.place ?? "Untitled",
        amountMinor: row.amountMinor,
        currency: row.currency,
        localDate: row.localDate,
      })),
    };
  }, [db]);

  const refresh = useCallback(async () => {
    setSnapshot(await loadSnapshot());
  }, [loadSnapshot]);

  // Load after mount from a promise callback: setting state synchronously in an
  // effect body would cause a cascading render.
  useEffect(() => {
    let cancelled = false;
    loadSnapshot()
      .then((next) => {
        if (!cancelled) setSnapshot(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) setMessage(String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [loadSnapshot]);

  const run = async (label: string, task: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await task());
      await refresh();
    } catch (error) {
      setMessage(`${label} failed: ${String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const insertFixtures = () =>
    run("Insert fixtures", async () => {
      const [account] = await listAccounts(db);
      if (!account) throw new Error("no account — restart the app to seed one");
      const result = await insertFixtureTransactions(db, {
        accountId: account.id,
        currency: snapshot.currency,
        months: 12,
        count: 5000,
      });
      return `Inserted ${result.inserted} rows across ${result.categoriesUsed} categories in ${snapshot.currency}.`;
    });

  const wipeTransactions = () =>
    run("Clear transactions", async () => {
      const removed = await clearTransactions(db);
      return `Deleted ${removed} rows. Categories, accounts and settings are untouched.`;
    });

  const rerunMigrations = () =>
    run("Re-run migrations", async () => {
      const result = await migrate(db);
      return result.applied.length
        ? `Applied ${result.applied.join(", ")} (now v${result.to}).`
        : `No-op: already at v${result.to}.`;
    });

  /**
   * Clears the persisted flag and updates the provider in the same action. The tabs
   * layout sees `onboarded=false` on the next render and redirects to the welcome
   * screen, so no reload (and no dev-menu dependency) is involved.
   */
  const replayOnboarding = () => {
    setBusy(true);
    setMessage("Clearing the onboarding flag…");
    reset().catch((error: unknown) => {
      setMessage(`Could not reset onboarding: ${String(error)}`);
      setBusy(false);
    });
  };

  /** Let a tester see the first-run OS notification prompt again without a reinstall. */
  const resetReportPrompt = () =>
    run("Reset month-end prompt", async () => {
      await setSettings(db, { [SETTING_KEYS.reportsPrompted]: "0" });
      const state = await getReportPermissionState();
      if (state.permission === "granted") {
        return "Cleared. Notifications are already allowed, so the OS has nothing left to ask.";
      }
      if (!state.canAskAgain) {
        return "Cleared the flag, but notifications are blocked for Suffice in device settings. The OS will not show the dialog until you allow them there.";
      }
      return "Cleared. Reload the app so Overview can ask the OS again.";
    });

  /** Ask directly, without waiting for the Overview timer or the one-time flag. */
  const requestReportPromptNow = () =>
    run("Request permission", async () => {
      const result = await requestReportPermission();
      if (result.permission !== "unavailable") {
        await setSettings(db, { [SETTING_KEYS.reportsPrompted]: "1" });
      }
      if (result.permission !== "granted") {
        return `OS answered ${result.permission} (canAskAgain ${result.canAskAgain}).`;
      }
      const outcome = await refreshReportNotification(db);
      return outcome.scheduled
        ? `Granted. Notification scheduled for ${outcome.month}.`
        : `Granted, but nothing was scheduled: ${outcome.reason}.`;
    });

  /** Surface the native state; Expo Go's channel bugs are otherwise invisible. */
  const checkNotificationSetup = () =>
    run("Check notification setup", async () => {
      const state = await getReportPermissionState();
      let channels = "channels n/a";
      if (Platform.OS === "android") {
        try {
          const rows = await Notifications.getNotificationChannelsAsync();
          channels = rows.some((row) => row.id === "reports")
            ? "reports channel found"
            : `reports channel missing (${rows.length} other channels)`;
        } catch (error) {
          channels = `channel read failed: ${String(error)}`;
        }
      }
      let scheduled = "schedule read failed";
      try {
        const rows = await Notifications.getAllScheduledNotificationsAsync();
        scheduled = `${rows.filter((row) => row.identifier.startsWith("report-")).length} report notification(s) scheduled`;
      } catch (error) {
        scheduled = `schedule read failed: ${String(error)}`;
      }
      return `${isRunningInExpoGo() ? "Expo Go" : "dev build"} · ${Platform.OS} ${Platform.Version} · permission ${state.permission} (canAskAgain ${state.canAskAgain}) · ${channels} · ${scheduled}`;
    });

  return (
    <View style={{ flex: 1 }}>
      <ScreenBackground />
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1 }}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
        >
          <Text style={[theme.text.eyebrow, { color: theme.colors.textTertiary }]}>
            Phase 1 · data layer
          </Text>
          <Text
            style={[theme.text.title2, { color: theme.colors.textPrimary, marginBottom: 4 }]}
          >
            {snapshot.transactions.toLocaleString()} transactions · schema v{snapshot.schemaVersion}
          </Text>
          <Text style={[theme.text.body, { color: theme.colors.textSecondary }]}>
            {snapshot.categories} categories · {snapshot.accounts} accounts · active currency{" "}
            {snapshot.currency}
          </Text>

          {snapshot.currencies.length > 1 ? (
            <Text style={[theme.text.caption, { color: theme.colors.textTertiary, marginTop: 8 }]}>
              Currencies in data:{" "}
              {snapshot.currencies
                .map((row) => `${row.currency} (${row.count})`)
                .join(" · ")}
            </Text>
          ) : null}

          <SectionHeader title="Recent rows" />
          <Card variant="glass">
            {snapshot.recent.length ? (
              snapshot.recent.map((row, index) => (
                <View
                  key={row.id}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    paddingVertical: 8,
                    borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                    borderTopColor: theme.colors.border,
                  }}
                >
                  <View style={{ flexShrink: 1 }}>
                    <Text style={[theme.text.bodyStrong, { color: theme.colors.textPrimary }]}>
                      {row.title}
                    </Text>
                    <Text style={[theme.text.caption, { color: theme.colors.textTertiary }]}>
                      {row.localDate}
                    </Text>
                  </View>
                  <Text style={[theme.text.body, { color: theme.colors.textPrimary }]}>
                    {formatMoney(row.amountMinor, row.currency)}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={[theme.text.body, { color: theme.colors.textTertiary }]}>
                No rows yet. Insert fixtures below, then kill and relaunch the app — the count
                should survive.
              </Text>
            )}
          </Card>

          <SectionHeader title="Actions" />
          <View style={{ gap: 10 }}>
            <Button
              label="Insert 12 months · 5,000 rows"
              onPress={insertFixtures}
              disabled={busy}
            />
            <Button
              label="Re-run migrations (must be a no-op)"
              variant="ghost"
              onPress={rerunMigrations}
              disabled={busy}
            />
            <Button
              label="Delete all transactions"
              variant="ghost"
              onPress={wipeTransactions}
              disabled={busy}
            />
            <Button
              label="Replay onboarding (reloads the app)"
              variant="ghost"
              onPress={replayOnboarding}
              disabled={busy}
            />
          </View>

          {Platform.OS !== "web" ? (
            <>
              <SectionHeader title="Notifications" />
              <View style={{ gap: 10 }}>
                <Button
                  label="Reset month-end prompt"
                  variant="ghost"
                  onPress={resetReportPrompt}
                  disabled={busy}
                />
                <Button
                  label="Request permission now"
                  variant="ghost"
                  onPress={requestReportPromptNow}
                  disabled={busy}
                />
                <Button
                  label="Check notification setup"
                  variant="ghost"
                  onPress={checkNotificationSetup}
                  disabled={busy}
                />
                <Button label="Reload app" variant="ghost" onPress={() => DevSettings.reload()} />
              </View>
            </>
          ) : null}

          {message ? (
            <Text
              style={[
                theme.text.caption,
                { color: theme.colors.textSecondary, marginTop: 16, lineHeight: 18 },
              ]}
            >
              {message}
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
