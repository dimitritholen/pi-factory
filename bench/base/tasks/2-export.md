# Export invoices as CSV

Add a command `export` that prints the invoices as CSV, for the bookkeeper's spreadsheet. Columns: number, date, customer (the name), total (formatted as elsewhere), paid (the payment date, or empty). It takes the same `--from` and `--to` as `list`.

## Acceptance criteria
- `billing export` prints a header line `number,date,customer,total,paid` and one line per invoice
- a customer called `Jansen, "De Bakker"` comes out as one correctly quoted cell
- `--from` and `--to` both include their own day
