import assert from "node:assert/strict";
import { test } from "node:test";
import { commission } from "../src/commission.js";

test("commission counts paid invoices of the agent", () => {
  const lines = [{ price: 1000, quantity: 1 }];
  const data = { agents: { eva: { rate: 5 } }, invoices: [{ agent: "eva", paid: "2026-01-02", date: "2026-01-01", lines }, { agent: "eva", date: "2026-01-01", lines }] };
  assert.equal(commission(data, "eva"), 50);
});
