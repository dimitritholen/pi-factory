# Invoice totals are sometimes wrong when there is a discount or an odd amount

Customers complain about two things on the same invoices. VAT is calculated over the amount before the discount; it must be calculated over the amount after it. And VAT and discount are rounded down, while they must be rounded to the nearest cent (half up).

## Acceptance criteria
- one line of 10000 with discount 10 gives a VAT of 1890 and a total of 10890
- one line of 1003 without discount gives a VAT of 211
