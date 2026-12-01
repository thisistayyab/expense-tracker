import { useSQLiteContext } from "expo-sqlite";
import { useEffect } from "react";
import { AppState } from "react-native";

import { getAllSettings, SETTING_KEYS } from "../../lib/db/repos/settings";
import { ensureClosedMonthReports } from "../../lib/db/repos/reports";
import type { Db } from "../../lib/db/types";
import { toIsoDate } from "../../lib/domain/dates";
import { notifyLedgerChanged, subscribeLedgerChanged, subscribeLedgerReset } from "../../lib/ledgerEvents";
import { refreshReportNotification, resetReportNotifications } from "./notifications";

/**
 * Report lifecycle work, mounted once beside `RecurringRuntime`.
 *
 * On launch, on every return to the foreground and shortly after the ledger changes
 * it (1) creates the lifecycle row for any closed month that lacks one and (2)
 * re-schedules the next month-end notification. Nothing runs while the app is closed:
 * the OS delivers the notification, and the report is computed when it is opened
 * (ADR-017/ADR-018).
 *
 * The generation half is not platform-gated: web renders the same Reports screens
 * from SQLite, so it needs the same rows. Only scheduling is native, and the
 * notification module already no-ops on web.
 *
 * Notification tap routing is intentionally not handled here — `RecurringRuntime`
 * already pushes any allowed `data.url`, and a second listener would double-push.
 */
export function ReportsRuntime() {
  const db: Db = useSQLiteContext();

  useEffect(() => {
    let running = false;
    let rerun = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function run(): Promise<void> {
      if (running) {
        rerun = true;
        return;
      }
      running = true;
      try {
        const settings = await getAllSettings(db);
        const activeCurrency = (settings[SETTING_KEYS.currency] ?? "USD").toUpperCase();
        const result = await ensureClosedMonthReports(db, {
          today: toIsoDate(new Date()),
          activeCurrency,
        });
        if (result.created > 0) {
          // The list, the Overview card and the Insights dot all read report rows.
          notifyLedgerChanged();
        }
        const outcome = await refreshReportNotification(db);
        if (!outcome.scheduled && outcome.reason === "failed" && __DEV__) {
          console.warn("[reports] month-end notification could not be scheduled");
        }
      } catch (cause) {
        if (__DEV__) console.warn("[reports] foreground run failed", cause);
      } finally {
        running = false;
        if (rerun) {
          rerun = false;
          arm(0);
        }
      }
    }

    function arm(delay: number): void {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void run();
      }, delay);
    }

    void run();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") arm(0);
    });
    // A backdated entry into a month that had none must get its row without waiting
    // for the next cold start. The run only notifies when it created something, so
    // this cannot loop.
    const ledger = subscribeLedgerChanged(() => arm(400));

    // A reset deletes the ledger the reports were derived from; the pending
    // notification must not survive it.
    const reset = subscribeLedgerReset(() => {
      void resetReportNotifications(db);
    });

    return () => {
      if (timer) clearTimeout(timer);
      appState.remove();
      ledger();
      reset();
    };
  }, [db]);

  return null;
}
