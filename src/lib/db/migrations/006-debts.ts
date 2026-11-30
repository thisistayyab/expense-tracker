import type { Db } from "../types";

/**
 * Migration 006 — debts the user owes.
 *
 * A debt is a liability, not an account: paying it down changes what is owed but
 * does not move money between accounts by itself. Keeping it in its own table lets
 * the app show a total without making a card's negative balance and a loan
 * double-count. Amounts stay in integer minor units and in the debt's own currency;
 * nothing is converted.
 *
 * `balance_minor` is the current outstanding amount (0 = paid off). `original_minor`
 * is optional and only powers the payoff progress. `apr_bps` is the annual rate in
 * basis points (19.99% = 1999) so no float ever reaches SQLite.
 */
const DDL = `
CREATE TABLE debts (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  type                  TEXT NOT NULL CHECK (type IN (
                          'credit_card','personal_loan','auto_loan','student_loan','mortgage','other')),
  currency              TEXT NOT NULL,
  balance_minor         INTEGER NOT NULL DEFAULT 0 CHECK (balance_minor >= 0),
  original_minor        INTEGER CHECK (original_minor IS NULL OR original_minor > 0),
  apr_bps               INTEGER CHECK (apr_bps IS NULL OR apr_bps >= 0),
  minimum_payment_minor INTEGER CHECK (minimum_payment_minor IS NULL OR minimum_payment_minor >= 0),
  due_day               INTEGER CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31),
  note                  TEXT,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);
CREATE INDEX idx_debts_currency ON debts(currency, balance_minor DESC);
`;

export const migration006 = {
  version: 6,
  async up(db: Db): Promise<void> {
    await db.execAsync(DDL);
  },
};
