import { formatAuthError } from "../appLock";

describe("formatAuthError", () => {
  test("maps known OS authentication error codes to plain-English copy", () => {
    expect(formatAuthError("user_cancel")).toBe("Cancelled. Unlock when you are ready.");
    expect(formatAuthError("lockout")).toContain("Too many failed attempts");
    expect(formatAuthError("timeout")).toBe("Verification timed out. Try again.");
    expect(formatAuthError("not_enrolled")).toBe("No face or fingerprint is set up on this device.");
    expect(formatAuthError("passcode_not_set")).toBe("No device screen lock is set up on this device.");
    expect(formatAuthError("authentication_failed")).toBe("Could not verify you. Try again.");
  });

  test("handles missing or unrecognized error codes without raw snake_case", () => {
    expect(formatAuthError(undefined)).toBe("Could not verify. Try again.");
    expect(formatAuthError("hardware_unavailable")).toBe("Could not verify: hardware unavailable");
  });
});
