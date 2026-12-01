import type { ExactAlarmState } from "../../lib/notificationPermissions";
import type { ReportPermission } from "./notifications";

/**
 * The one place the month-end reminder is described.
 *
 * Android 14+ denies exact alarms by default for new installs, and the user can
 * revoke the permission at any time. Without it the notification is still delivered,
 * just later than requested — so the app says "at 08:00" only when that is true, and
 * "on the 1st" otherwise.
 */

export function reportTimingPhrase(exact: ExactAlarmState): string {
  return exact === "granted" ? "at 08:00 on the 1st" : "on the 1st";
}

function lateDeliveryNote(exact: ExactAlarmState): string {
  return exact === "granted" ? "" : " Android may deliver it a little later.";
}

export type ReminderRowCopy = { title: string; body: string };

export function reportReminderRowCopy(input: {
  permission: ReportPermission;
  enabled: boolean;
  exact: ExactAlarmState;
  /** False once a denial has blocked the OS dialog; the row must send users to Settings. */
  canAskAgain: boolean;
}): ReminderRowCopy {
  const { permission, enabled, exact, canAskAgain } = input;

  if (permission === "unavailable") {
    return {
      title: "Month-end reminders are unavailable",
      body: "This device or build cannot schedule local notifications. Reports still appear here.",
    };
  }

  if (permission === "denied") {
    return {
      title: "Notifications are off",
      body: canAskAgain
        ? "Turn them on to get the month-end reminder. The report still appears in the app either way."
        : "Allow notifications for Suffice in your device settings to get the month-end reminder. The report still appears in the app either way.",
    };
  }

  const timing = reportTimingPhrase(exact);
  const late = lateDeliveryNote(exact);

  if (permission === "granted" && enabled) {
    return {
      title: "Month-end reminder is on",
      body: `One notification ${timing}. No amounts in it.${late}`,
    };
  }

  if (permission === "granted") {
    return {
      title: "Month-end reminder is off",
      body: `Turn it back on to get one notification ${timing}.`,
    };
  }

  return {
    title: "Tell me when a report is ready",
    body: `One notification ${timing}, just the month's name.${late}`,
  };
}
