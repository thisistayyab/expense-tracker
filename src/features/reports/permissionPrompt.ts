import { Platform } from "react-native";

import { getAllSettings, setSettings, SETTING_KEYS } from "../../lib/db/repos/settings";
import type { Db } from "../../lib/db/types";
import {
  getReportPermissionState,
  refreshReportNotification,
  requestReportPermission,
  setReportsEnabled,
} from "./notifications";

/**
 * Ask the OS once, on the first Overview visit after setup.
 *
 * The system dialog is the consent step: there is no in-app pre-prompt to read and
 * dismiss first. `canAskAgain` — not the mapped status — is the gate: Android 13
 * reads a never-asked permission as `denied` until the dialog has been shown.
 * `reports_prompted` records that the OS has been asked, so a prompt that is
 * dismissed without an answer does not return on every launch. After a denial the
 * Reports row and the Overview card are the manual retry paths.
 */
let requesting = false;
let askedThisSession = false;

export async function requestReportPermissionOnce(db: Db): Promise<void> {
  if (Platform.OS === "web" || requesting || askedThisSession) return;
  requesting = true;
  try {
    const settings = await getAllSettings(db);
    if (settings[SETTING_KEYS.onboarded] !== "1") return;
    if (settings[SETTING_KEYS.reportsPrompted] === "1") return;

    const state = await getReportPermissionState();
    if (state.permission === "granted" || !state.canAskAgain) return;

    askedThisSession = true;
    const result = await requestReportPermission();
    // "unavailable" means the request threw before the OS saw it. Do not burn the
    // one-time flag on that: the next launch should try again.
    if (result.permission === "unavailable") return;
    await setSettings(db, { [SETTING_KEYS.reportsPrompted]: "1" });
    if (result.permission !== "granted") return;

    await setReportsEnabled(db, true);
    await refreshReportNotification(db);
  } finally {
    requesting = false;
  }
}
