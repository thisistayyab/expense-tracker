import { router, type Href } from "expo-router";
import * as Notifications from "expo-notifications";
import { useSQLiteContext } from "expo-sqlite";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

import type { Db } from "../../lib/db/types";
import { notifyLedgerChanged } from "../../lib/ledgerEvents";
import { processDueRecurring } from "./processDue";
import { refreshReminders } from "./reminders";

/**
 * Only the routes the app itself puts in a notification. A payload is data, not
 * code: an arbitrary internal path from it would be open navigation.
 */
const NOTIFICATION_ROUTES = [
  /^\/reports\/\d{4}-(0[1-9]|1[0-2])$/,
  /^\/settings\/recurring$/,
];

function allowedNotificationRoute(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return NOTIFICATION_ROUTES.some((pattern) => pattern.test(value)) ? value : null;
}

/**
 * Foreground-only recurring work, mounted once under the signed-in shell.
 *
 * Posting happens on launch and every return to the foreground — never in the
 * background or on a timer (ADR-009). A tapped bill reminder opens the recurring
 * screen; it never opens the add sheet or a keyboard on launch (ADR-010).
 */
export function RecurringRuntime() {
  if (Platform.OS === "web") return null;
  return <NativeRecurringRuntime />;
}

function NativeRecurringRuntime() {
  const db: Db = useSQLiteContext();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!response) return;
    const url = allowedNotificationRoute(response.notification.request.content.data?.url);

    // Cleared either way: an unrecognised payload must not be replayed on mount.
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    if (!url) return;
    router.push(url as Href);
  }, [response]);

  useEffect(() => {
    let running = false;

    const run = async () => {
      if (running) return;
      running = true;
      try {
        const result = await processDueRecurring(db);
        if (result.posted > 0) {
          notifyLedgerChanged();
        }
        await refreshReminders(db);
      } catch (cause) {
        if (__DEV__) console.warn("[recurring] foreground run failed", cause);
      } finally {
        running = false;
      }
    };

    void run();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void run();
    });
    return () => subscription.remove();
  }, [db]);

  return null;
}
