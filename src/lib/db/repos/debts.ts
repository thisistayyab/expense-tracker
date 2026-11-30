import { isCurrencyCode } from "../../../constants/currencies";
import { newId } from "../../ids";
import type { Db, Debt, DebtType } from "../types";
import { nullable } from "../types";

type DebtRow = {
  id: string;
  name: string;
  type: DebtType;
  currency: string;
  balance_minor: number;
  original_minor: number | null;
  apr_bps: number | null;
  minimum_payment_minor: number | null;
  due_day: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export const DEBT_TYPES: readonly DebtType[] = [
  "credit_card",
  "personal_loan",
  "auto_loan",
  "student_loan",
  "mortgage",
  "other",
];

const SELECT = `SELECT id, name, type, currency, balance_minor, original_minor, apr_bps,
                       minimum_payment_minor, due_day, note, created_at, updated_at
                FROM debts`;

function mapDebt(row: DebtRow): Debt {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    currency: row.currency,
    balanceMinor: row.balance_minor,
    originalMinor: row.original_minor,
    aprBps: row.apr_bps,
    minimumPaymentMinor: row.minimum_payment_minor,
    dueDay: row.due_day,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validOptionalInteger(value: number | null | undefined, minimum: number): boolean {
  return value === null || value === undefined || (Number.isSafeInteger(value) && value >= minimum);
}

function validate(input: {
  name?: string;
  type?: DebtType;
  currency?: string;
  balanceMinor?: number;
  originalMinor?: number | null;
  aprBps?: number | null;
  minimumPaymentMinor?: number | null;
  dueDay?: number | null;
}): void {
  if (input.name !== undefined && !input.name.trim()) throw new Error("A debt needs a name");
  if (input.type !== undefined && !DEBT_TYPES.includes(input.type)) {
    throw new Error(`Unknown debt type: ${input.type}`);
  }
  if (input.currency !== undefined && !isCurrencyCode(input.currency)) {
    throw new Error(`Unknown currency: ${input.currency}`);
  }
  if (
    input.balanceMinor !== undefined &&
    (!Number.isSafeInteger(input.balanceMinor) || input.balanceMinor < 0)
  ) {
    throw new Error("A debt balance cannot be negative");
  }
  if (
    input.originalMinor !== undefined &&
    input.originalMinor !== null &&
    (!Number.isSafeInteger(input.originalMinor) || input.originalMinor <= 0)
  ) {
    throw new Error("The original amount must be greater than zero");
  }
  if (!validOptionalInteger(input.aprBps, 0)) {
    throw new Error("The interest rate cannot be negative");
  }
  if (!validOptionalInteger(input.minimumPaymentMinor, 0)) {
    throw new Error("The minimum payment cannot be negative");
  }
  if (
    input.dueDay !== undefined &&
    input.dueDay !== null &&
    (!Number.isSafeInteger(input.dueDay) || input.dueDay < 1 || input.dueDay > 31)
  ) {
    throw new Error("The due day must be between 1 and 31");
  }
}

export async function listDebts(
  db: Db,
  options: { currency?: string } = {},
): Promise<Debt[]> {
  const rows = await db.getAllAsync<DebtRow>(
    `${SELECT} ${options.currency ? "WHERE currency = ?" : ""}
      ORDER BY balance_minor DESC, name COLLATE NOCASE`,
    options.currency ? [options.currency] : undefined,
  );
  return rows.map(mapDebt);
}

export async function getDebt(db: Db, id: string): Promise<Debt | null> {
  const row = await db.getFirstAsync<DebtRow>(`${SELECT} WHERE id = ?`, [id]);
  return row ? mapDebt(row) : null;
}

export type NewDebt = {
  name: string;
  type: DebtType;
  currency: string;
  balanceMinor?: number;
  originalMinor?: number | null;
  aprBps?: number | null;
  minimumPaymentMinor?: number | null;
  dueDay?: number | null;
  note?: string | null;
};

export async function createDebt(db: Db, input: NewDebt): Promise<Debt> {
  validate(input);

  const now = new Date().toISOString();
  const id = newId();
  await db.runAsync(
    `INSERT INTO debts (id, name, type, currency, balance_minor, original_minor, apr_bps,
                        minimum_payment_minor, due_day, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name.trim(),
      input.type,
      input.currency.toUpperCase(),
      Math.trunc(input.balanceMinor ?? 0),
      input.originalMinor ?? null,
      input.aprBps ?? null,
      input.minimumPaymentMinor ?? null,
      input.dueDay ?? null,
      nullable(input.note ?? null),
      now,
      now,
    ],
  );
  return (await getDebt(db, id))!;
}

export type DebtPatch = {
  name?: string;
  type?: DebtType;
  currency?: string;
  balanceMinor?: number;
  originalMinor?: number | null;
  aprBps?: number | null;
  minimumPaymentMinor?: number | null;
  dueDay?: number | null;
  note?: string | null;
};

export async function updateDebt(db: Db, id: string, patch: DebtPatch): Promise<Debt> {
  const current = await getDebt(db, id);
  if (!current) throw new Error(`Debt not found: ${id}`);

  validate(patch);
  if (patch.currency !== undefined && patch.currency !== current.currency) {
    throw new Error("A debt's currency cannot change after it is added");
  }

  await db.runAsync(
    `UPDATE debts
        SET name = ?, type = ?, balance_minor = ?, original_minor = ?, apr_bps = ?,
            minimum_payment_minor = ?, due_day = ?, note = ?, updated_at = ?
      WHERE id = ?`,
    [
      patch.name?.trim() ?? current.name,
      patch.type ?? current.type,
      Math.trunc(patch.balanceMinor ?? current.balanceMinor),
      patch.originalMinor === undefined ? current.originalMinor : patch.originalMinor,
      patch.aprBps === undefined ? current.aprBps : patch.aprBps,
      patch.minimumPaymentMinor === undefined
        ? current.minimumPaymentMinor
        : patch.minimumPaymentMinor,
      patch.dueDay === undefined ? current.dueDay : patch.dueDay,
      patch.note === undefined ? current.note : nullable(patch.note),
      new Date().toISOString(),
      id,
    ],
  );
  return (await getDebt(db, id))!;
}

export async function deleteDebt(db: Db, id: string): Promise<void> {
  await db.runAsync("DELETE FROM debts WHERE id = ?", [id]);
}

export type DebtSummary = {
  currency: string;
  /** Outstanding debts only: paid-off rows are excluded. */
  count: number;
  totalMinor: number;
  minimumMinor: number;
};

/**
 * The one number Overview needs. Paid-off debts are excluded so an all-clear
 * currency does not keep a zero card on the home screen.
 */
export async function getDebtSummary(db: Db, currency: string): Promise<DebtSummary> {
  const row = await db.getFirstAsync<{
    count: number;
    total_minor: number;
    minimum_minor: number;
  }>(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(balance_minor), 0) AS total_minor,
            COALESCE(SUM(CASE
              WHEN minimum_payment_minor IS NOT NULL THEN minimum_payment_minor
              ELSE 0 END), 0) AS minimum_minor
       FROM debts
      WHERE currency = ? AND balance_minor > 0`,
    [currency],
  );
  return {
    currency,
    count: row?.count ?? 0,
    totalMinor: row?.total_minor ?? 0,
    minimumMinor: row?.minimum_minor ?? 0,
  };
}
