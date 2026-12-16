import { percentage } from "./money.js";
import { UserError } from "./errors.js";

export const VAT = 21;

export function subtotal(invoice) {
  return invoice.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
}

export function discount(invoice) {
  return percentage(subtotal(invoice), invoice.discount ?? 0);
}

export function vat(invoice) {
  return percentage(subtotal(invoice), VAT);
}

export function total(invoice) {
  return subtotal(invoice) - discount(invoice) + vat(invoice);
}

// TODO: this is slow for a lot of invoices, maybe use a map
export function find(data, number) {
  var result = null;
  for (var i = 0; i < data.invoices.length; i++) {
    if (data.invoices[i].number == number) {
      result = data.invoices[i];
    }
  }
  if (!result) throw new UserError(`Invoice ${number} does not exist`);
  return result;
}

export function pay(data, number, date) {
  const invoice = find(data, number);
  if (invoice.paid) throw new UserError(`Invoice ${number} is already paid`);
  invoice.paid = date;
  return invoice;
}

export function listInvoices(data, { from, to } = {}) {
  let invoices = data.invoices;
  if (from) invoices = invoices.filter((invoice) => invoice.date >= from);
  if (to) invoices = invoices.filter((invoice) => invoice.date <= to);
  return invoices;
}
