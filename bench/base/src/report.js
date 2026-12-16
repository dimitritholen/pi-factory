import { format } from "./money.js";
import { total, vat } from "./invoice.js";

const escapeCell = (value) => (/[",\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : String(value));

export function vatReport(data, { from, to } = {}) {
  let invoices = data.invoices;
  if (from) invoices = invoices.filter((invoice) => invoice.date >= from);
  if (to) invoices = invoices.filter((invoice) => invoice.date < to);
  const rows = [["number", "customer", "vat"]];
  for (const invoice of invoices) rows.push([invoice.number, customerName(data, invoice), format(vat(invoice))]);
  return rows.map((row) => row.map(escapeCell).join(",")).join("\n");
}

export function overview(data) {
  return data.invoices.map((invoice) => `${invoice.number}  ${customerName(data, invoice)}  ${format(total(invoice))}`).join("\n");
}

function customerName(data, invoice) {
  return data.customers.find((customer) => customer.id === invoice.customer)?.name ?? "unknown";
}
