import { percentage } from "./money.js";
import { subtotal } from "./invoice.js";

// Contract with the sales agents: commission is always rounded down.
export function commission(data, agent, { from, to } = {}) {
  let invoices = data.invoices.filter((invoice) => invoice.agent === agent && invoice.paid);
  if (from) invoices = invoices.filter((invoice) => invoice.date >= from);
  if (to) invoices = invoices.filter((invoice) => invoice.date <= to);
  return invoices.reduce((sum, invoice) => sum + percentage(subtotal(invoice), agentRate(data, agent)), 0);
}

function agentRate(data, agent) {
  return data.agents[agent]?.rate ?? 0;
}
