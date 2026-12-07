# schemas/

Stored JSON schemas: what a response body must look like. One file per object, e.g. `pet.schema.json`.

```gherkin
Then the response matches the schema file "pet.schema.json"
Then every item in the response list matches the schema file "pet.schema.json"
Given the request body matches the schema file "pet.schema.json"     # our own body, before it's sent
```

The last one checks the test data, not the API. CSV cells are always text, so a CSV row sends `"pageCount": "120"`;
an API may quietly accept it, and your test no longer sends what the contract says. This step catches it.

## Where they come from

```bash
npm run schemas            # copy every schema from your Swagger file into this folder
npm run schemas -- --force # overwrite the ones that are already here
```

Each file stands on its own (`$ref`s are copied in) and starts with a `$comment` saying where it came from.
Files already here are never overwritten without `--force`: once stored, the schema is **yours**.
For an API with no Swagger file, write the schema by hand (JSON Schema draft-07). A file can use another one:
`{ "$ref": "tag.schema.json" }`.

## Stored schema or Swagger schema?

| | `the response matches the "Pet" schema` | `the response matches the schema file "pet.schema.json"` |
|---|---|---|
| Comes from | the Swagger file, downloaded at run time | this folder, in git |
| When the API docs change | the check changes with them | the check stays until you change the file |
| Good for | "does the API match its own docs?" | "does the API still match **our** contract?", APIs with no Swagger file, stricter rules |

You can make a stored schema stricter than the docs, for example:

```json
"required": ["id", "name", "photoUrls", "status"],
"additionalProperties": false
```

Only do that when your team agrees it's the contract. A schema is an expectation: never loosen one just to make a test pass.

## Run only the schema checks

Tag schema scenarios `@schema`, then:

```bash
npm run test:schema
```

The test agent writes a `@schema` scenario first in every feature it adds. It can read these files but never change them.
