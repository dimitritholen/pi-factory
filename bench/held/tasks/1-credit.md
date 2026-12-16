# A credit invoice is shown with a wrong amount

Credit invoices have a negative price. `-1050` cents is printed correctly, but the VAT report and the totals of credit invoices are one cent off compared with the invoice they credit.

## Acceptance criteria
- the total of an invoice with one line of -1003 is exactly minus the total of an invoice with one line of 1003
- the same holds for the VAT, and for a discount of 15
- results for positive amounts do not change
