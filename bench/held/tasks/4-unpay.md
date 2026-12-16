# Undo a payment

Add a command `unpay <number>` for when a payment was entered by mistake.

## Acceptance criteria
- it needs the same role as `pay`
- an invoice that is not paid gives a clear error and changes nothing
- after it, the invoice can be paid again
