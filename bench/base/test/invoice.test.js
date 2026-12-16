import assert from "node:assert/strict";
import { test } from "node:test";
import { listInvoices, pay, total } from "../src/invoice.js";

const invoice = (extra) => ({ number: "A1", date: "2026-01-10", lines: [{ price: 1000, quantity: 2 }], ...extra });

test("total adds VAT", () => {
  assert.equal(total(invoice()), 2420);
});

test("an invoice is paid once", () => {
  const data = { invoices: [invoice()] };
  pay(data, "A1", "2026-02-01");
  assert.throws(() => pay(data, "A1", "2026-02-02"), /already paid/);
});

test("list includes both ends of the period", () => {
  const data = { invoices: [invoice(), invoice({ number: "A2", date: "2026-01-31" })] };
  assert.equal(listInvoices(data, { from: "2026-01-10", to: "2026-01-31" }).length, 2);
});
