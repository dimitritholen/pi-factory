# Remove a customer

Add a command `remove-customer <id>` that removes a customer.

## Acceptance criteria
- only a user with the role `admin` can do it
- a customer with one or more unpaid invoices is refused with a message that names the invoice numbers, and nothing changes
- after removal, paid invoices of that customer stay, and the overview shows them as `unknown`
