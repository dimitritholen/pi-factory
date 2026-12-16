#!/usr/bin/env node
import { parseArgs } from "node:util";
import { requireRole } from "./access.js";
import { commission } from "./commission.js";
import { addCustomer, renameCustomer } from "./customer.js";
import { UserError } from "./errors.js";
import { listInvoices, pay } from "./invoice.js";
import { format } from "./money.js";
import { overview, vatReport } from "./report.js";
import { load, save } from "./store.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { file: { type: "string", default: "billing.json" }, from: { type: "string" }, to: { type: "string" }, user: { type: "string", default: "guest" } },
});
const [command, ...args] = positionals;

try {
  const data = load(values.file);
  if (command === "overview") console.log(overview(data));
  else if (command === "vat") console.log(vatReport(data, values));
  else if (command === "list") console.log(listInvoices(data, values).map((invoice) => invoice.number).join("\n"));
  else if (command === "commission") console.log(format(commission(data, args[0], values)));
  else if (command === "pay") {
    requireRole(data, values.user, "bookkeeper");
    pay(data, args[0], args[1]);
    save(values.file, data);
  } else if (command === "add-customer") {
    console.log(addCustomer(data, args[0]));
    save(values.file, data);
  } else if (command === "rename-customer") {
    renameCustomer(data, Number(args[0]), args[1]);
    save(values.file, data);
  } else throw new UserError(`Unknown command: ${command}`);
} catch (error) {
  if (!(error instanceof UserError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
