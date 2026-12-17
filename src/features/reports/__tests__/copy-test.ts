import { reportReminderRowCopy, reportTimingPhrase } from "../copy";

describe("report reminder copy", () => {
  test("reportTimingPhrase promises 08:00 unless Android exact alarms are denied", () => {
    expect(reportTimingPhrase("granted")).toBe("at 08:00 on the 1st");
    expect(reportTimingPhrase("not-applicable")).toBe("at 08:00 on the 1st");
    expect(reportTimingPhrase("denied")).toBe("on the 1st");
  });

  test("reportReminderRowCopy never appends Android note on non-Android platforms", () => {
    const iosGranted = reportReminderRowCopy({
      permission: "granted",
      enabled: true,
      exact: "not-applicable",
      canAskAgain: true,
    });
    expect(iosGranted.title).toBe("Month-end reminder is on");
    expect(iosGranted.body).toBe("One notification at 08:00 on the 1st. No amounts in it.");
    expect(iosGranted.body).not.toContain("Android");

    const androidDeniedExact = reportReminderRowCopy({
      permission: "granted",
      enabled: true,
      exact: "denied",
      canAskAgain: true,
    });
    expect(androidDeniedExact.body).toContain("on the 1st");
    expect(androidDeniedExact.body).toContain("Android may deliver it a little later.");

    const androidDeniedPerm = reportReminderRowCopy({
      permission: "denied",
      enabled: true,
      exact: "denied",
      canAskAgain: false,
    });
    expect(androidDeniedPerm.title).toBe("Notifications are off");
    expect(androidDeniedPerm.body).toContain("device settings");
  });
});
