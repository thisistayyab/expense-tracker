import * as Notifications from "expo-notifications";
import { IosAuthorizationStatus } from "expo-notifications";
import { Platform } from "react-native";

/**
 * Shared notification plumbing for every feature that schedules local notifications
 * (bill reminders, month-end reports).
 *
 * Copy, identifiers and channels stay with each feature; only the platform mapping
 * lives here. Two byte-identical copies of the permission mapping is how a fix lands
 * in one feature and not the other.
 */

export type AppNotificationPermission = "granted" | "denied" | "undetermined" | "unavailable";

/**
 * Whether this device can deliver a `DATE` trigger to the minute.
 *
 * `not-applicable` means the platform has no such restriction (iOS, web).
 */
export type ExactAlarmState = "granted" | "denied" | "not-applicable";

export function mapNotificationPermission(
  status: Notifications.NotificationPermissionsStatus,
): AppNotificationPermission {
  const ios = status.ios?.status;
  if (ios) {
    if (
      ios === IosAuthorizationStatus.AUTHORIZED ||
      ios === IosAuthorizationStatus.PROVISIONAL ||
      ios === IosAuthorizationStatus.EPHEMERAL
    ) {
      return "granted";
    }
    if (ios === IosAuthorizationStatus.DENIED) return "denied";
    return "undetermined";
  }
  if (status.status === "granted") return "granted";
  if (status.status === "denied") return "denied";
  return "undetermined";
}

/** Android 13 will not show the permission prompt until a channel exists. */
export async function ensureNotificationChannel(
  channelId: string,
  channel: Notifications.NotificationChannelInput,
): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(channelId, channel);
}

/**
 * Read-only: never opens system settings on its own.
 *
 * Android 12+ needs `SCHEDULE_EXACT_ALARM` for minute-accurate delivery, and Android
 * 14+ denies it by default for new installs. Without it the notification is still
 * delivered, just later than requested — so callers must never promise a time they
 * cannot keep.
 */
export async function getExactAlarmState(): Promise<ExactAlarmState> {
  if (Platform.OS !== "android") return "not-applicable";
  try {
    const status = await Notifications.getExactAlarmPermissionsAsync();
    return status.granted ? "granted" : "denied";
  } catch {
    // No exact-alarm API (older Android, or a build without the permission): the
    // trigger is best-effort.
    return "denied";
  }
}
