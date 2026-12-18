import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";

import { hasReportableMonth } from "../../lib/db/repos/reports";
import { getSetting, setSettings, SETTING_KEYS } from "../../lib/db/repos/settings";
import type { Db } from "../../lib/db/types";
import { toIsoDate } from "../../lib/domain/dates";
import { reportMonthLabel } from "../../lib/domain/monthly-report";
import {
  ensureNotificationChannel,
  mapNotificationPermission,
  type AppNotificationPermission,
} from "../../lib/notificationPermissions";

/**
 * The month-end report notification.
 *
 * Only one boundary is ever scheduled, with a deterministic identifier, so a
 * foreground refresh replaces it instead of stacking duplicates. The copy names the
 * month and never an amount: the report is recomputed from the ledger and a late
 * backdated entry would make a number in the notification a lie (ADR-018).
 */

export const REPORTS_CHANNEL_ID = "reports";
export const REPORT_TIME_HOUR = 8;

export type ReportPermission = AppNotificationPermission;

/**
 * What actually happened, not just "a month or null". A screen that shows
 * "reminder is on" must be able to tell whether anything was scheduled.
 */
export type ReportScheduleOutcome =
  | { scheduled: true; month: string }
  | {
      scheduled: false;
      reason: "web" | "disabled" | "no-permission" | "empty-month" | "past-boundary" | "failed";
    };

function ensureChannel(): Promise<boolean> {
  return ensureNotificationChannel(REPORTS_CHANNEL_ID, {
    name: "Monthly reports",
    description: "One notification when a month's report is ready.",
    importance: AndroidImportance.DEFAULT,
  });
}

/**
 * Channel setup must never block the permission dialog.
 *
 * Expo Go 58.0.x on Android 13 rejects channel reads and writes with a
 * NullPointerException (expo/expo#53907). Asking for permission first still works;
 * a missing channel only makes scheduling fail, which the UI reports honestly.
 */
async function ensureChannelQuietly(): Promise<void> {
  try {
    await ensureChannel();
  } catch (cause) {
    if (__DEV__) console.warn("[reports] notification channel setup failed", cause);
  }
}

/**
 * The mapped status plus whether the OS can still show its dialog.
 *
 * On Android 13+ a never-asked notification permission reads as `denied`: the
 * module maps `areNotificationsEnabled() === false` to denied even though no dialog
 * has appeared. `canAskAgain` is true until the OS has actually been asked (and
 * blocked), so it — not the `undetermined` string — is what gates the first prompt.
 */
export type ReportPermissionState = {
  permission: ReportPermission;
  canAskAgain: boolean;
};

export async function getReportPermissionState(): Promise<ReportPermissionState> {
  if (Platform.OS === "web") return { permission: "unavailable", canAskAgain: false };
  try {
    const status = await Notifications.getPermissionsAsync();
    return { permission: mapNotificationPermission(status), canAskAgain: status.canAskAgain };
  } catch (cause) {
    if (__DEV__) console.warn("[reports] permission read failed", cause);
    return { permission: "unavailable", canAskAgain: false };
  }
}

export async function getReportPermission(): Promise<ReportPermission> {
  return (await getReportPermissionState()).permission;
}

/**
 * The OS dialog itself is the consent step. It is requested once on the first
 * Overview after setup, and again only from the "Turn on" buttons on Reports and
 * the Overview card. A denial is respected; the in-app card remains the reminder.
 */
export async function requestReportPermission(): Promise<ReportPermissionState> {
  if (Platform.OS === "web") return { permission: "unavailable", canAskAgain: false };
  try {
    // Ask first. On Android 13+ the runtime dialog does not need a channel, and in
    // Expo Go 58.0.x creating one can throw before the dialog is ever requested.
    const current = await Notifications.getPermissionsAsync();
    if (mapNotificationPermission(current) === "granted") {
      await ensureChannelQuietly();
      return { permission: "granted", canAskAgain: current.canAskAgain };
    }
    const next = await Notifications.requestPermissionsAsync();
    const permission = mapNotificationPermission(next);
    if (permission === "granted") await ensureChannelQuietly();
    return { permission, canAskAgain: next.canAskAgain };
  } catch (cause) {
    // Never fail silently: a hidden permission row is indistinguishable from a
    // feature that does nothing.
    if (__DEV__) console.warn("[reports] permission request failed", cause);
    return { permission: "unavailable", canAskAgain: false };
  }
}

export async function isReportsEnabled(db: Db): Promise<boolean> {
  return (await getSetting(db, SETTING_KEYS.reportsNotifications)) !== "0";
}

/** One atomic write through the settings repo, like every other preference. */
export async function setReportsEnabled(db: Db, enabled: boolean): Promise<void> {
  await setSettings(db, { [SETTING_KEYS.reportsNotifications]: enabled ? "1" : "0" });
}

async function scheduledReportIdentifiers(): Promise<string[]> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return scheduled
    .map((request) => request.identifier)
    .filter((identifier) => identifier.startsWith("report-"));
}

/** Cancel only report notifications. Bill reminders own the `bill-` prefix. */
export async function cancelScheduledReportNotifications(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const identifiers = await scheduledReportIdentifiers();
    await Promise.all(
      identifiers.map((identifier) =>
        Notifications.cancelScheduledNotificationAsync(identifier),
      ),
    );
  } catch {
    // No scheduling support or a revoked permission is not an error the UI shows;
    // the in-app card remains the reminder.
  }
}

export function reportNotificationIdentifier(month: string): string {
  return `report-${month}`;
}

/** The month that closes next and the 1st of the following month at 08:00 local. */
export function nextReportBoundary(now = new Date()): { month: string; at: Date } {
  const month = toIsoDate(now).slice(0, 7);
  const at = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    1,
    REPORT_TIME_HOUR,
    0,
    0,
    0,
  );
  return { month, at };
}

/**
 * Every cancel/schedule pair runs through one queue.
 *
 * Without it, two callers (foreground refresh, the reset subscriber, a turn-on tap)
 * can interleave as `B.schedule → A.cancel`, leaving nothing scheduled until the
 * next foreground. Bill reminders already serialize this way.
 */
let reportQueue: Promise<unknown> = Promise.resolve();

export function refreshReportNotification(db: Db): Promise<ReportScheduleOutcome> {
  const run = reportQueue.then(() => scheduleNextReport(db));
  reportQueue = run.catch(() => undefined);
  return run;
}

/** Reset/restore: the ledger the notification pointed at is gone. */
export function resetReportNotifications(db: Db): Promise<ReportScheduleOutcome> {
  const run = reportQueue.then(async () => {
    await cancelScheduledReportNotifications();
    return scheduleNextReport(db);
  });
  reportQueue = run.catch(() => undefined);
  return run;
}

async function scheduleNextReport(db: Db): Promise<ReportScheduleOutcome> {
  if (Platform.OS === "web") return { scheduled: false, reason: "web" };

  try {
    if (!(await isReportsEnabled(db))) {
      await cancelScheduledReportNotifications();
      return { scheduled: false, reason: "disabled" };
    }

    const permission = await getReportPermission();
    // Cancelling first means a revoked permission or an empty month cannot leave a
    // stale notification behind.
    await cancelScheduledReportNotifications();
    if (permission !== "granted") return { scheduled: false, reason: "no-permission" };

    const { month, at } = nextReportBoundary();
    if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) {
      return { scheduled: false, reason: "past-boundary" };
    }

    // A month with nothing to report must not be announced: the tap would land on a
    // report that was never created.
    if (!(await hasReportableMonth(db, month))) {
      return { scheduled: false, reason: "empty-month" };
    }

    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      identifier: reportNotificationIdentifier(month),
      content: {
        title: `Your ${reportMonthLabel(month)} report is ready`,
        body: "Spending, budgets and what changed. A two-minute read.",
        data: { url: `/reports/${month}` },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: REPORTS_CHANNEL_ID,
      },
    });

    return { scheduled: true, month };
  } catch (cause) {
    if (__DEV__) console.warn("[reports] scheduling failed", cause);
    return { scheduled: false, reason: "failed" };
  }
}

/** Turning reports off must remove the pending notification immediately. */
export async function disableReportNotifications(db: Db): Promise<void> {
  await setReportsEnabled(db, false);
  await cancelScheduledReportNotifications();
}
