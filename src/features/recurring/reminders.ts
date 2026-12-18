import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";

import { listRecurringRules } from "../../lib/db/repos/recurring";
import { getSetting, setSettings, SETTING_KEYS } from "../../lib/db/repos/settings";
import type { Db } from "../../lib/db/types";
import { addDays, toIsoDate } from "../../lib/domain/dates";
import { firstDueOnOrAfter, isRuleFinished } from "../../lib/domain/recurrence";
import { formatMoney } from "../../lib/format/money";
import {
  ensureNotificationChannel,
  mapNotificationPermission,
  type AppNotificationPermission,
} from "../../lib/notificationPermissions";

export const BILLS_CHANNEL_ID = "bills";

export type ReminderPermission = AppNotificationPermission;

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

function ensureChannel(): Promise<boolean> {
  return ensureNotificationChannel(BILLS_CHANNEL_ID, {
    name: "Bill reminders",
    importance: AndroidImportance.HIGH,
  });
}

export async function getReminderPermission(): Promise<ReminderPermission> {
  if (Platform.OS === "web") return "unavailable";
  try {
    return mapNotificationPermission(await Notifications.getPermissionsAsync());
  } catch {
    return "unavailable";
  }
}

/** Call only from a deliberate user action (a switch or a "Turn on" button). */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (Platform.OS === "web") return "unavailable";
  try {
    // Ask first: on Android 13+ the dialog does not need a channel, and channel
    // setup can fail on some builds (expo/expo#53907).
    let permission = mapNotificationPermission(await Notifications.getPermissionsAsync());
    if (permission !== "granted") {
      permission = mapNotificationPermission(await Notifications.requestPermissionsAsync());
    }
    await ensureChannel();
    return permission;
  } catch {
    return "unavailable";
  }
}

export async function cancelReminders(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    // Only this feature's own notifications. `cancelAllScheduledNotificationsAsync()`
    // would also delete the month-end report notification on every foreground.
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((request) => request.identifier.startsWith("bill-"))
        .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
    );
  } catch {
    // A missing permission or a platform without scheduling is not an error the
    // rest of the app should surface; the in-app bills card still exists.
  }
}

/**
 * 1.0.0 scheduled bill reminders without an explicit identifier, so no prefix can
 * reach them: they outlive the rule that created them and can fire for a deleted
 * bill forever. Cancel everything that belongs to neither family, once.
 */
async function cancelLegacyNotificationsOnce(db: Db): Promise<void> {
  try {
    if ((await getSetting(db, SETTING_KEYS.notificationCleanup)) === "1") return;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter(
          (request) =>
            !request.identifier.startsWith("bill-") &&
            !request.identifier.startsWith("report-"),
        )
        .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
    );
    await setSettings(db, { [SETTING_KEYS.notificationCleanup]: "1" });
  } catch {
    // A platform without scheduling has nothing to clean.
  }
}

let reminderQueue: Promise<unknown> = Promise.resolve();

/**
 * Replace the scheduled set with one notification per active rule that has a
 * lead time. Cancelling first keeps edits and backfills from leaving stale dates.
 * The in-app "Bills due" card is the primary reminder (R10); this is the extra.
 */
export function refreshReminders(
  db: Db,
  today: string = toIsoDate(new Date()),
): Promise<number> {
  if (Platform.OS === "web") return Promise.resolve(0);

  const run = reminderQueue.then(async () => {
    const permission = await getReminderPermission();
    await cancelReminders();
    await cancelLegacyNotificationsOnce(db);
    if (permission !== "granted") return 0;

    await ensureChannel();
    const rules = await listRecurringRules(db);
    let scheduled = 0;

    for (const rule of rules) {
      // This channel is for bills. Income rules are still posted when due, but a
      // salary must not appear as a "Bill due soon".
      if (rule.type !== "expense") continue;
      if (rule.remindDays <= 0) continue;

      const floor = rule.nextDueAt > today ? rule.nextDueAt : today;
      const due =
        rule.nextDueAt >= today && !isRuleFinished(rule, rule.nextDueAt)
          ? rule.nextDueAt
          : firstDueOnOrAfter(rule, floor);
      if (!due) continue;

      const reminderDate = addDays(due, -rule.remindDays);
      const at = new Date(`${reminderDate}T09:00:00`);
      if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) continue;

      try {
        await Notifications.scheduleNotificationAsync({
          identifier: `bill-${rule.id}`,
          content: {
            title: "Bill due soon",
            body: `${rule.itemName ?? "A recurring bill"} · ${formatMoney(
              rule.amountMinor + rule.feeMinor,
              rule.currency,
            )}${
              rule.feeMinor > 0 ? ` (incl. ${formatMoney(rule.feeMinor, rule.currency)} fee)` : ""
            } due ${due}`,
            data: { url: "/settings/recurring" },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: at,
            channelId: BILLS_CHANNEL_ID,
          },
        });
        scheduled += 1;
      } catch {
        // One bad rule must not stop the remaining reminders.
      }
    }

    return scheduled;
  });

  reminderQueue = run.catch(() => undefined);
  return run;
}
