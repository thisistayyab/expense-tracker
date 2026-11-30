import type { AppIconName } from "../../components/ui";
import type { DebtType } from "../../lib/db/types";
import type { ToneName } from "../../lib/theme";

type DebtMeta = {
  label: string;
  icon: AppIconName;
  tone: ToneName;
};

export const DEBT_TYPE_META: Record<DebtType, DebtMeta> = {
  credit_card: { label: "Credit card", icon: "creditcard", tone: "iris" },
  personal_loan: { label: "Personal loan", icon: "banknote", tone: "sky" },
  auto_loan: { label: "Auto loan", icon: "transfer", tone: "amber" },
  student_loan: { label: "Student loan", icon: "chart", tone: "mint" },
  mortgage: { label: "Mortgage", icon: "building", tone: "slate" },
  other: { label: "Other", icon: "wallet", tone: "slate" },
};

export const DEBT_TYPE_OPTIONS: readonly DebtType[] = [
  "credit_card",
  "personal_loan",
  "auto_loan",
  "student_loan",
  "mortgage",
  "other",
];

export function aprToInput(aprBps: number): string {
  return String(Number((aprBps / 100).toFixed(2)));
}

export function formatApr(aprBps: number): string {
  return `${aprToInput(aprBps)}%`;
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
export function ordinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}
