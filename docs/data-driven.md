# Data-driven tests (Excel, CSV, JSON)

Keep the **data** in a file and the **cases** in the feature. To add a case: add a row, then add its ID to `Examples:`.

## The file

Put it in `test-data/`. The first row holds the column names. The `case` column is the row's ID: it says which row
to use and is never sent to the API. Every other column is data.

`test-data/pets.xlsx`, sheet `add`:

| case | id | name | status | category.id | category.name | photoUrls[0] | photoUrls[1] | tags[0].name |
|---|---|---|---|---|---|---|---|---|
| PET-01 | {randomId} | Rex | available | 1 | Dogs | https://example.com/rex.jpg | | friendly |
| PET-03 | {randomId} | Goldie | sold | | | https://example.com/goldie.jpg | | |

- **Nested fields:** `category.name` becomes `{ "category": { "name": … } }`, `photoUrls[0]` a list, `tags[0].name` a list of objects.
- **An empty cell leaves the field out.** That's how you test "without a category".
- **Placeholders work in cells:** `{randomId}` gives a new number each run (it stays a number), `{random}` a unique name, `{today}` the date.
- **Excel** keeps numbers and true/false as they are. One sheet per group of cases.
- **CSV** (`test-data/orders.csv`) is all text: `120` is sent as `"120"`. Domain steps can convert (see `steps/store.steps.ts`);
  with the common steps, use Excel or JSON when types matter, and add `the request body matches the schema file "..."` to catch it.
- **JSON** works too: a list of objects, or `{ "sheetName": [ … ] }`.

## Two ways to use a row

### 1. No code: the common steps

```gherkin
Scenario: A pet from an Excel row, sent as the request body
  Given the data row "PET-01" from "pets.xlsx" sheet "add"
  And the request body is the data row
  When I send a POST request to "/pet"
  Then the response status is 200
  And afterwards, clean up with a DELETE request to "/pet/{row.id}"
  And the response field "category.name" is "{row.category.name}"
```

The row is saved as `row`, so `{row.id}` and `{row.category.name}` work in later steps.
For a CSV file, leave out the sheet: `Given the data row "ORD-01" from "orders.csv"`.

### 2. Business steps: a Scenario Outline

```gherkin
Scenario Outline: Adding a pet: <case>
  Given the pet "<id>" from "pets.xlsx" sheet "add"
  When I add the pet
  Then the response status is 200
  And reading the pet back gives the same data

  Examples:
    | id     | case                          |
    | PET-01 | a dog with a category and tag |
    | PET-03 | no category, no tags          |
```

Each `Examples` row becomes its own test, named after `case`, so the report says which case failed.

In code, one call reads any file type:

```ts
import { getRow, getRows } from "../src/data/read-data.ts";

const pet = await getRow("pets.xlsx", "add", "PET-01");   // one row, by its case ID, without the case column
const all = await getRows("orders.csv");                   // every row
```

## Why the IDs are in the feature and not only in Excel

The feature file is the test plan: anyone can read which cases run and what they expect, and review it in a pull
request. Excel is good at holding many fields per case. Each does the job it's good at.
