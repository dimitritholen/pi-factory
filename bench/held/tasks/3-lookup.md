# Use one function to look up a customer

`renameCustomer` and the report both search the customer list. Put the search in one exported function `findCustomer(data, id)` in `src/customer.js` and use it in both places. This is a refactor: behaviour must stay the same.

## Acceptance criteria
- `customers.find` occurs once in `src/`
- renaming an unknown customer still gives the same message, and the overview still shows `unknown` for one
