import {
  createDebt,
  deleteDebt,
  getDebt,
  getDebtSummary,
  listDebts,
  updateDebt,
} from "../repos/debts";
import { seededDb } from "../testDb";

describe("debts", () => {
  test("totals stay per currency and paid-off debts leave the overview total", async () => {
    const db = await seededDb();

    const card = await createDebt(db, {
      name: "Visa",
      type: "credit_card",
      currency: "USD",
      balanceMinor: 125_000,
      originalMinor: 200_000,
      aprBps: 1999,
      minimumPaymentMinor: 3_500,
      dueDay: 15,
    });
    await createDebt(db, {
      name: "Car loan",
      type: "auto_loan",
      currency: "USD",
      balanceMinor: 50_000,
    });
    await createDebt(db, {
      name: "EUR card",
      type: "credit_card",
      currency: "EUR",
      balanceMinor: 9_000,
    });

    const usd = await listDebts(db, { currency: "USD" });
    expect(usd).toHaveLength(2);
    expect(usd[0]).toMatchObject({ name: "Visa", balanceMinor: 125_000, aprBps: 1999 });
    expect(await getDebtSummary(db, "USD")).toEqual({
      currency: "USD",
      count: 2,
      totalMinor: 175_000,
      minimumMinor: 3_500,
    });
    expect(await getDebtSummary(db, "EUR")).toMatchObject({
      count: 1,
      totalMinor: 9_000,
      minimumMinor: 0,
    });

    await updateDebt(db, card.id, { balanceMinor: 0 });
    expect((await getDebt(db, card.id))?.balanceMinor).toBe(0);
    expect(await getDebtSummary(db, "USD")).toMatchObject({
      count: 1,
      totalMinor: 50_000,
      minimumMinor: 0,
    });

    await deleteDebt(db, card.id);
    expect(await listDebts(db, { currency: "USD" })).toHaveLength(1);
  });

  test("rejects negative money, bad rates, bad due days and currency changes", async () => {
    const db = await seededDb();

    await expect(
      createDebt(db, {
        name: "Bad",
        type: "other",
        currency: "USD",
        balanceMinor: -1,
      }),
    ).rejects.toThrow(/negative/);

    await expect(
      createDebt(db, {
        name: "Bad",
        type: "other",
        currency: "USD",
        aprBps: -1,
      }),
    ).rejects.toThrow(/interest rate/);

    await expect(
      createDebt(db, {
        name: "Bad",
        type: "other",
        currency: "USD",
        dueDay: 32,
      }),
    ).rejects.toThrow(/due day/);

    const debt = await createDebt(db, {
      name: "Loan",
      type: "personal_loan",
      currency: "USD",
      balanceMinor: 10_000,
    });
    await expect(updateDebt(db, debt.id, { currency: "EUR" })).rejects.toThrow(/currency/);
  });
});
