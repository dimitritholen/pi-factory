# Use one function for the period filter

The filter on `from` and `to` is copied in the invoice list, the commission and the VAT report. Put it in one place and use it there. This is a refactor: results must stay the same, for every input.

## Acceptance criteria
- the date comparison for a period exists once in `src/`
- all commands give the same output as before
