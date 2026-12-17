import { router } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon, Card, ScreenBackground, SectionHeader, TactilePressable } from "../../components/ui";
import { useTheme } from "../../lib/theme";

const SECTIONS: { title: string; body: string }[] = [
  {
    title: "Stays on this device",
    body: "Transactions, accounts, categories, budgets, debts, recurring rules, monthly reports and settings are stored in the app's local SQLite database. There is no account, no server and no analytics or crash-reporting SDK.",
  },
  {
    title: "No network calls",
    body: "The app works fully offline. It does not upload your data, fetch exchange rates or connect to a bank. Currencies are never converted.",
  },
  {
    title: "You control exports",
    body: "CSV exports, JSON backups and statement PDFs are written to the app's cache and handed to the system share sheet only when you ask. Exported files are not encrypted by Suffice, so store them somewhere you trust.",
  },
  {
    title: "Notifications",
    body: "Bill reminders and month-end report notifications are scheduled locally on this device with no server. Report notifications carry no amounts, and denying permission leaves all in-app screens working.",
  },
  {
    title: "App lock and backups",
    body: "App lock uses your device's fingerprint, face or passcode and never stores your credentials, though it does not encrypt the SQLite database. Android cloud backup is disabled for this app.",
  },
  {
    title: "Deleting data",
    body: "Delete all data removes all financial records, clears cached exports and resets your starter library after you type DELETE, while keeping region, currency and theme settings. Uninstalling removes the database. Contact: support@taylancetech.com.",
  },
];

export default function PrivacyScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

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
          A plain-language summary of what the app does with your data.
        </Text>

        {SECTIONS.map((section) => (
          <View key={section.title}>
            <SectionHeader title={section.title} />
            <Card variant="glass">
              <Text style={[theme.text.body, { color: theme.colors.textSecondary }]}>
                {section.body}
              </Text>
            </Card>
          </View>
        ))}

        <TactilePressable
          onPress={() => router.push("/settings/data")}
          haptic="selection"
          scaleTo={0.97}
          radius={999}
          accessibilityRole="link"
          accessibilityLabel="Open data export and deletion"
          style={{
            marginTop: 20,
            alignSelf: "center",
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 18,
            paddingVertical: 11,
            borderRadius: 999,
            backgroundColor: theme.colors.accentSoft,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: `${theme.colors.accent}28`,
          }}
        >
          <Text style={[theme.text.label, { color: theme.colors.accent }]}>
            Export or delete your data
          </Text>
          <AppIcon name="chevronRight" color={theme.colors.accent} size={13} />
        </TactilePressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
