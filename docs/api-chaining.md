# API chaining (end-to-end scenarios)

An end-to-end scenario uses values from one response in the next requests: an id in the path, a token in a header,
a whole object sent back with a few fields changed. The steps are in `steps/common/chaining.steps.ts` and work on any API.
The full example is `features/examples/end-to-end-chaining.feature`: create a pet → update it from its own
response → order it → log in → delete it with the session in a header.

## 1. Save a value

| Step | Saves |
|---|---|
| `And I save the response field "id" as "petId"` | one field (paths like `category.name`, `tags[0].name`, `[0].id`) |
| `And I save the response as "pet"` | the whole JSON body |
| `And I save the response header "X-Expires-After" as "expires"` | a response header |
| `And I save the part of the response matching "session: (\d+)" as "session"` | part of a text body (the first `( )` group) |
| `Given I save "{randomInt:11:999}" as "orderId"` | a value made in the scenario |

Domain steps save values too: `Given a new pet named "Rex"` saves `pet` and `petId`. A data row is saved as `row`.

## 2. Use it

Write `{name}` in any later step: the path, a header, a query parameter, a body, a data cell.

```gherkin
When I send a GET request to "/pet/{petId}"
Given the request header "Authorization" is "Bearer {session}"
Given the query parameter "status" is "{pet.status}"
```

Many at once:

```gherkin
Given the request headers are:
  | name          | value            |
  | Authorization | Bearer {session} |
  | X-Request-Id  | {random}         |
And the query parameters are:
  | name     | value |
  | username | user1 |
```

## 3. Change a body at run time

First set a body (a file, a `"""` block, a data row, or a saved response), then change fields:

```gherkin
Given the request body is the saved "pet"
And the request body fields are:
  | field        | value           |
  | status       | sold            |
  | tags[0].name | sold-on-{today} |
And the request body field "category" is removed
When I send a PUT request to "/pet"
```

Also: `the request body field "name" is "{random}"` for one field. A missing object or list on the way is created
(`category.name` on a body with no `category`).

**Types.** Values are JSON when they look like JSON: `5` is a number, `true`/`false`/`null`, `[1,2]` a list, `{"a":1}` an
object. `{petId}` alone keeps its saved type. Anything else is text. To send the text `5`, write `"5"` with quotes.

## Clean up what the journey made

Right after creating something, say how to delete it. It runs after the scenario, even when a step fails, newest first:

```gherkin
And afterwards, clean up with a DELETE request to "/pet/{petId}"
```

## When to write a domain step instead

Chaining with common steps is quick and works on any API. When the same chain appears in many scenarios, move it into
a business step (`Given a sold pet with an order`), so features stay short. See [add-a-module.md](add-a-module.md).
