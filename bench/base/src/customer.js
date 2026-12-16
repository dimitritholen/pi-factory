import { UserError } from "./errors.js";

export function addCustomer(data, name) {
  const id = Math.max(0, ...data.customers.map((customer) => customer.id)) + 1;
  data.customers.push({ id, name });
  return id;
}

export function renameCustomer(data, id, name) {
  const customer = data.customers.find((c) => c.id === id);
  if (!customer) throw new UserError(`Customer ${id} does not exist`);
  customer.name = name;
}
