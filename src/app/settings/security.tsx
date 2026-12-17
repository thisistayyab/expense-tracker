import { useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Switch, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon, Card, ScreenBackground, SectionHeader } from "../../components/ui";
import { formatAuthError } from "../../features/security/appLock";
import { useAppLock } from "../../features/security/AppLockProvider";
import { useTheme } from "../../lib/theme";

export default function SecurityScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { enabled, capability, enable, disable } = useAppLock();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const toggle = async (on: boolean) => {
    if (busy || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = on ? await enable() : await disable();
      if (!result.success) {
        setError(
          result.error === "user_cancel"
            ? "Cancelled — nothing changed."
            : formatAuthError(result.error),
        );
      }
    } catch (cause: unknown) {
      setError(`Could not verify: ${String(cause)}`);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const unavailable = capability?.available === false;

  return (
    <View style={{ flex: 1 }}>
      <ScreenBackground />
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1 }}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }}
        >
        <Text style={[theme.text.body, { color: theme.colors.textSecondary }]}>
          App lock asks for your face, fingerprint or device passcode when the app opens or returns
          from the background. The data itself is still stored only on this device.
        </Text>

        <SectionHeader title="Lock" />
        <Card variant="glass">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 }}>
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                borderCurve: "continuous",
                backgroundColor: theme.tones.coral.background,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AppIcon
                name={Platform.OS === "ios" ? "faceid" : "lock"}
                color={theme.tones.coral.foreground}
                size={20}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[theme.text.bodyStrong, { color: theme.colors.textPrimary }]}>
                App lock
              </Text>
              <Text style={[theme.text.caption, { color: theme.colors.textSecondary, marginTop: 2 }]}>
                {unavailable
                  ? (capability?.reason ?? "Not available on this device")
                  : enabled
                    ? `On · ${capability?.label ?? "device verification"}`
                    : "Off"}
              </Text>
            </View>
            {busy || enabled === null ? (
              <ActivityIndicator color={theme.colors.accent} />
            ) : (
              <Switch
                value={Boolean(enabled)}
                onValueChange={(value) => void toggle(value)}
                disabled={unavailable || busy}
                trackColor={{ false: theme.colors.surfaceSunken, true: theme.colors.accent }}
                thumbColor={theme.colors.surface}
                accessibilityLabel="App lock"
              />
            )}
          </View>
        </Card>

        <Text style={[theme.text.caption, { color: theme.colors.textTertiary, marginTop: 12 }]}>
          If a face or fingerprint scan fails, the system offers “Use device passcode”. If this
          device has no screen lock at all, the lock screen offers to turn app lock off rather than
          trapping you.
        </Text>

        {error ? (
          <Text style={[theme.text.caption, { color: theme.colors.danger, marginTop: 14 }]}>
            {error}
          </Text>
        ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
