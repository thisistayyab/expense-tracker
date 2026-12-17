import Constants from "expo-constants";
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandMark, Button, Card, ScreenBackground, SectionHeader } from "../../components/ui";
import { useTheme } from "../../lib/theme";

export default function AboutScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? "1.0.1";

  return (
    <View style={{ flex: 1 }}>
      <ScreenBackground />
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1 }}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }}
        >
        <Card variant="ink" style={{ padding: 22 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <BrandMark size={44} framed />
            <View style={{ flex: 1 }}>
              <Text style={[theme.text.eyebrow, { color: theme.colors.onInkMuted }]}>Suffice</Text>
              <Text style={[theme.text.title2, { color: theme.colors.onInk, marginTop: 2 }]}>
                Calm, precise money tracking.
              </Text>
            </View>
          </View>
          <Text style={[theme.text.body, { color: theme.colors.onInkMuted, marginTop: 14 }]}>
            The name comes from the verb to suffice: to be enough.
          </Text>
          <Text style={[theme.text.body, { color: theme.colors.onInkMuted, marginTop: 8 }]}>
            Version {version} · offline-first, no account, no bank connection.
          </Text>
        </Card>

        <SectionHeader title="How it works" />
        <Card variant="glass" style={{ gap: 10 }}>
          <Text style={[theme.text.body, { color: theme.colors.textSecondary }]}>
            Transactions, accounts, categories, budgets, debts, fees, recurring rules and monthly
            report metadata live in a local SQLite database on this device. Amounts are integers in
            each currency’s minor unit, and currencies are never converted or merged.
          </Text>
          <Text style={[theme.text.body, { color: theme.colors.textSecondary }]}>
            The app makes no network calls. CSV exports, JSON backups and statement PDFs are
            written locally and shared only through the system share sheet, when you ask for them.
          </Text>
        </Card>

        <SectionHeader title="Credits" />
        <Card variant="glass" style={{ gap: 6 }}>
          <Text style={[theme.text.bodyStrong, { color: theme.colors.textPrimary }]}>
            Urbanist
          </Text>
          <Text style={[theme.text.caption, { color: theme.colors.textSecondary }]}>
            Typeface by Corey Hu (The Urbanist Project Authors), licensed under the SIL Open Font
            License 1.1.
          </Text>
        </Card>

        <View style={{ marginTop: 20, gap: 10 }}>
          <Button label="Privacy" variant="ghost" onPress={() => router.push("/settings/privacy")} />
          <Button
            label="Export or delete data"
            variant="ghost"
            onPress={() => router.push("/settings/data")}
          />
        </View>

        <Text
          style={[
            theme.text.caption,
            { color: theme.colors.textTertiary, textAlign: "center", marginTop: 20 },
          ]}
        >
          Suffice {version} · Published by Taylance Tech · works offline
        </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
