import { useSQLiteContext } from "expo-sqlite";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import {
  appAlert,
  AppIcon,
  Button,
  ChoiceChip,
  FieldRow,
  PickerSheet,
  Sheet,
  TextField,
} from "../../components/ui";
import { currencyLabel, currencyOptions, getCurrency } from "../../constants/currencies";
import {
  createDebt,
  deleteDebt,
  updateDebt,
  type DebtPatch,
} from "../../lib/db/repos/debts";
import type { Db, Debt, DebtType } from "../../lib/db/types";
import {
  formatMoney,
  minorToDecimalString,
  parseMoneyInput,
  sanitizeMoneyInput,
} from "../../lib/format/money";
import { useAfterKeyboardDismiss } from "../../lib/keyboard";
import { notifyLedgerChanged } from "../../lib/ledgerEvents";
import { useTheme } from "../../lib/theme";
import { aprToInput, DEBT_TYPE_META, DEBT_TYPE_OPTIONS } from "./debtMeta";

export type DebtEditorSheetProps = {
  visible?: boolean;
  debt?: Debt | null;
  activeCurrency: string;
  onClose: () => void;
  onClosed?: () => void;
  onSaved: () => void;
};

function sanitizeAprInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const dot = cleaned.indexOf(".");
  if (dot === -1) return cleaned.slice(0, 5);
  const whole = cleaned.slice(0, dot).slice(0, 3);
  const fraction = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${whole}.${fraction}`;
}

export function DebtEditorSheet({
  visible = true,
  debt = null,
  activeCurrency,
  onClose,
  onClosed,
  onSaved,
}: DebtEditorSheetProps) {
  const { theme } = useTheme();
  const db: Db = useSQLiteContext();
  const [name, setName] = useState(debt?.name ?? "");
  const [type, setType] = useState<DebtType>(debt?.type ?? "credit_card");
  const [currency, setCurrency] = useState(debt?.currency ?? activeCurrency);
  const [balanceText, setBalanceText] = useState(
    debt ? minorToDecimalString(debt.balanceMinor, debt.currency) : "",
  );
  const [originalText, setOriginalText] = useState(
    debt && debt.originalMinor !== null
      ? minorToDecimalString(debt.originalMinor, debt.currency)
      : "",
  );
  const [minimumText, setMinimumText] = useState(
    debt && debt.minimumPaymentMinor !== null
      ? minorToDecimalString(debt.minimumPaymentMinor, debt.currency)
      : "",
  );
  const [aprText, setAprText] = useState(
    debt && debt.aprBps !== null ? aprToInput(debt.aprBps) : "",
  );
  const [dueText, setDueText] = useState(
    debt && debt.dueDay !== null ? String(debt.dueDay) : "",
  );
  const [note, setNote] = useState(debt?.note ?? "");
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const runAfterKeyboard = useAfterKeyboardDismiss();

  const currencyMeta = getCurrency(currency);
  const canSave = Boolean(name.trim()) && !busy;

  const changeCurrency = (next: string) => {
    if (next === currency) return;
    // Reinterpreting "12.50" as JPY would silently turn 12.50 into 1,250.
    setCurrency(next);
    setBalanceText("");
    setOriginalText("");
    setMinimumText("");
    setError(null);
  };

  const save = () => {
    if (!canSave || busyRef.current) return;

    const balanceMinor = balanceText.trim() ? parseMoneyInput(balanceText, currency) : 0;
    if (balanceMinor === null) {
      setError("Current balance needs a valid number.");
      return;
    }

    const originalMinor = originalText.trim()
      ? parseMoneyInput(originalText, currency)
      : null;
    if (originalMinor === null && originalText.trim()) {
      setError("Original amount needs a valid number, or leave it empty.");
      return;
    }
    if (originalMinor !== null && originalMinor <= 0) {
      setError("Original amount must be greater than zero.");
      return;
    }

    const minimumPaymentMinor = minimumText.trim()
      ? parseMoneyInput(minimumText, currency)
      : null;
    if (minimumPaymentMinor === null && minimumText.trim()) {
      setError("Minimum payment needs a valid number, or leave it empty.");
      return;
    }

    let aprBps: number | null = null;
    if (aprText.trim()) {
      const rate = Number(aprText);
      if (!Number.isFinite(rate) || rate < 0) {
        setError("APR needs a number such as 19.99, or leave it empty.");
        return;
      }
      aprBps = Math.round(rate * 100);
    }

    let dueDay: number | null = null;
    if (dueText.trim()) {
      const day = Number(dueText);
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        setError("Due day must be between 1 and 31, or leave it empty.");
        return;
      }
      dueDay = day;
    }

    const patch: DebtPatch = {
      name,
      type,
      balanceMinor,
      originalMinor,
      minimumPaymentMinor,
      aprBps,
      dueDay,
      note: note.trim() || null,
    };

    busyRef.current = true;
    setBusy(true);
    setError(null);

    const task = debt
      ? updateDebt(db, debt.id, patch)
      : createDebt(db, { ...patch, name, type, currency });

    task
      .then(() => {
        busyRef.current = false;
        notifyLedgerChanged();
        onSaved();
      })
      .catch((cause: unknown) => {
        busyRef.current = false;
        setError(`Not saved: ${String(cause)}`);
        setBusy(false);
      });
  };

  const remove = () => {
    if (!debt || busyRef.current || busy) return;
    appAlert(
      `Delete ${debt.name}?`,
      `This removes the debt and its ${formatMoney(
        debt.balanceMinor,
        debt.currency,
      )} balance from Suffice. Transactions are not affected.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            if (busyRef.current) return;
            busyRef.current = true;
            setBusy(true);
            deleteDebt(db, debt.id)
              .then(() => {
                busyRef.current = false;
                notifyLedgerChanged();
                onSaved();
              })
              .catch((cause: unknown) => {
                busyRef.current = false;
                setError(`Could not delete: ${String(cause)}`);
                setBusy(false);
              });
          },
        },
      ],
    );
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      dismissible={!busy}
      title={debt ? "Edit debt" : "New debt"}
      subtitle="What you owe right now. Nothing is converted between currencies."
      footer={
        <View style={{ gap: 8 }}>
          <Button
            label={debt ? "Save debt" : "Add debt"}
            variant="accent"
            onPress={save}
            loading={busy}
            disabled={!canSave}
          />
          {debt ? (
            <Button
              label="Delete debt"
              variant="danger"
              size="sm"
              onPress={remove}
              disabled={busy}
            />
          ) : null}
        </View>
      }
      overlayChildren={
        <PickerSheet
          embedded
          visible={currencyOpen}
          title="Currency"
          options={currencyOptions().map((entry) => ({
            value: entry.code,
            label: currencyLabel(entry),
            secondary: entry.name,
          }))}
          selected={currency}
          searchable
          searchPlaceholder="Search currencies"
          onSelect={changeCurrency}
          onClose={() => setCurrencyOpen(false)}
        />
      }
    >
      <ScrollView
        style={{ flexGrow: 0, flexShrink: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <TextField
          label="Debt name"
          value={name}
          onChangeText={setName}
          placeholder="Visa card"
          accessibilityLabel="Debt name"
          maxLength={60}
          editable={!busy}
        />

        <Text
          style={[
            theme.text.label,
            { color: theme.colors.textSecondary, marginTop: 16, marginBottom: 8 },
          ]}
        >
          Type
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {DEBT_TYPE_OPTIONS.map((entry) => {
            const meta = DEBT_TYPE_META[entry];
            const selected = type === entry;
            return (
              <ChoiceChip
                key={entry}
                label={meta.label}
                selected={selected}
                leading={
                  <AppIcon
                    name={meta.icon}
                    size={14}
                    color={selected ? theme.colors.solidFg : theme.colors.textSecondary}
                  />
                }
                onPress={() => setType(entry)}
                disabled={busy}
              />
            );
          })}
        </View>

        <View
          style={{
            marginTop: 16,
            borderRadius: theme.radius.card,
            borderCurve: "continuous",
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.cardBorder,
            overflow: "hidden",
            backgroundColor: theme.colors.surfaceMuted,
          }}
        >
          <FieldRow
            label="Currency"
            value={currencyLabel(currencyMeta)}
            onPress={
              Boolean(debt) || busy
                ? undefined
                : () => runAfterKeyboard(() => setCurrencyOpen(true))
            }
            muted={Boolean(debt)}
          />
          <View
            style={{
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
              paddingHorizontal: 16,
              paddingVertical: 14,
              gap: 8,
            }}
          >
            <Text style={[theme.text.label, { color: theme.colors.textSecondary }]}>
              Current balance
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text
                style={[
                  theme.text.title3,
                  { color: theme.colors.textTertiary, fontVariant: ["tabular-nums"] },
                ]}
              >
                {currencyMeta.code}
              </Text>
              <TextInput
                value={balanceText}
                onChangeText={(value) => setBalanceText(sanitizeMoneyInput(value, currency))}
                placeholder="0"
                placeholderTextColor={theme.colors.textTertiary}
                accessibilityLabel={`Current balance in ${currency}`}
                keyboardType={currencyMeta.exponent === 0 ? "number-pad" : "decimal-pad"}
                editable={!busy}
                style={[
                  theme.text.title2,
                  {
                    flex: 1,
                    color: theme.colors.textPrimary,
                    paddingVertical: 4,
                    fontVariant: ["tabular-nums"],
                  },
                ]}
              />
            </View>
            <Text style={[theme.text.caption, { color: theme.colors.textTertiary }]}>
              What you owe right now. Set 0 when it is paid off.
            </Text>
          </View>
        </View>

        {debt ? (
          <Text style={[theme.text.caption, { color: theme.colors.textTertiary, marginTop: 8 }]}>
            Currency is fixed after a debt is added. Update the balance yourself when you make a
            payment — logging it in Activity does not change this number automatically.
          </Text>
        ) : null}

        <View style={{ gap: 14, marginTop: 18 }}>
          <TextField
            label="Original amount (optional)"
            value={originalText}
            onChangeText={(value) => setOriginalText(sanitizeMoneyInput(value, currency))}
            placeholder="0"
            accessibilityLabel={`Original amount in ${currency}`}
            keyboardType={currencyMeta.exponent === 0 ? "number-pad" : "decimal-pad"}
            helper="Used only to show payoff progress."
            editable={!busy}
          />
          <TextField
            label="Minimum payment (optional)"
            value={minimumText}
            onChangeText={(value) => setMinimumText(sanitizeMoneyInput(value, currency))}
            placeholder="0"
            accessibilityLabel={`Minimum payment in ${currency}`}
            keyboardType={currencyMeta.exponent === 0 ? "number-pad" : "decimal-pad"}
            helper="Shown as a monthly commitment. It is not deducted from safe to spend."
            editable={!busy}
          />
          <TextField
            label="APR % (optional)"
            value={aprText}
            onChangeText={(value) => setAprText(sanitizeAprInput(value))}
            placeholder="19.99"
            accessibilityLabel="Annual percentage rate"
            keyboardType="decimal-pad"
            helper="For example 19.99. Leave empty if the rate is unknown."
            editable={!busy}
          />
          <TextField
            label="Due day (optional)"
            value={dueText}
            onChangeText={(value) => setDueText(value.replace(/[^0-9]/g, "").slice(0, 2))}
            placeholder="15"
            accessibilityLabel="Payment due day of the month"
            keyboardType="number-pad"
            helper="A day from 1 to 31."
            editable={!busy}
          />
          <TextField
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="Lender, account ending, payoff plan…"
            accessibilityLabel="Debt note"
            multiline
            maxLength={280}
            editable={!busy}
          />
        </View>

        {error ? (
          <Text style={[theme.text.caption, { color: theme.colors.danger, marginTop: 10 }]}>
            {error}
          </Text>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}
