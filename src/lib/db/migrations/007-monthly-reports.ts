import type { Db } from "../types";

/**
 * Migration 007 — lifecycle rows for automatic monthly reports.
 *
 * A report is *derived* from the ledger the moment it is opened (ADR-017), so this
 * table records only that a month closed, in which currency, and whether the user
 * has seen it. Storing the numbers here would create a second source of truth that
 * a backdated entry could silently disagree with.
 *
 * `month` is the primary key (`YYYY-MM`), which makes generation idempotent: a
 * second launch after a boundary can only ever hit the same row. `seen_at` NULL
 * means unread; it is set once, on the first successful open.
 *
 * Deliberately absent from the JSON backup: restoring a backup rebuilds reports on
 * the next foreground, so the backup format and `schemaVersion` do not change.
 */
const DDL = `
CREATE TABLE monthly_reports (
  month        TEXT PRIMARY KEY
               CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'
                      AND substr(month, 6, 2) BETWEEN '01' AND '12'),
  currency     TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  seen_at      TEXT
);
CREATE INDEX idx_reports_month_desc ON monthly_reports(month DESC);
`;

export const migration007 = {
  version: 7,
  async up(db: Db): Promise<void> {
    await db.execAsync(DDL);
  },
};
