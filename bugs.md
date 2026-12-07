# Bugs found in the Swagger Petstore (petstore3.swagger.io, API version 1.0.27)

The public Petstore is a demo server, so nobody is expected to fix these. In a real project, each one is a bug report.

Every bug here was proven by hand first. Its scenario is tagged `@fail` and `@bug-N`: it stays in the suite, it's expected to fail, and the run turns red if the bug is ever fixed, so somebody removes the tag.

## Bug 1: a pet without a name is accepted

- **Swagger file says:** POST /pet, `name` is **required**. Errors: 400 "Invalid input", 422 "Validation exception".
- **Steps:** POST /pet with `{"id": <new id>, "photoUrls": ["https://example.com/rex.jpg"]}` (no `name`).
- **Expected:** 400 or 422.
- **Actual:** 200, and the pet is saved without a name.
- **Test:** `features/pet/pet.feature` › "A pet without a name is refused" (tagged `@fail @bug-1`).

## Bug 2: a status outside the allowed list is accepted

- **Swagger file says:** POST /pet, `status` must be one of `available`, `pending`, `sold`.
- **Steps:** POST /pet with a valid pet and `"status": "flying"`.
- **Expected:** 400 or 422.
- **Actual:** 200, and the pet is saved with status "flying".
- **Test:** `features/pet/pet.feature` › "A status outside the allowed list is refused" (tagged `@fail @bug-2`).

## Bug 3: one order without a status breaks the inventory for everyone

- **Swagger file says:** POST /store/order, `status` is **optional**. GET /store/inventory answers 200.
- **Steps:** POST /store/order with `{"id": <new id>, "petId": 1, "quantity": 1}` (no `status`). Then GET /store/inventory.
- **Expected:** 200 and the inventory.
- **Actual:** 500 "There was an error processing your request", for every user, until that order is deleted.
- **Test:** `features/store/inventory.feature` › "An order without a status doesn't break the inventory" (tagged `@fail @bug-3`).
- **Note:** while this test runs, the shared inventory is broken for about a second. The cleanup fixture deletes the order right after, and `@mode:serial` keeps the inventory scenarios from running at the same time.

## Bug 4: deleting an order that doesn't exist gives 200

- **Swagger file says:** DELETE /store/order/{orderId}, Response 404 "Order not found".
- **Steps:** DELETE /store/order/<an ID that doesn't exist>, e.g. the same order twice.
- **Expected:** 404.
- **Actual:** 200, with an empty body.
- **Test:** `features/store/order.feature` › "Deleting an order that doesn't exist gives 404" (tagged `@fail @bug-4`).

## Bug 5: an order status outside the allowed list is accepted

- **Swagger file says:** POST /store/order, `status` must be one of `placed`, `approved`, `delivered`.
- **Steps:** POST /store/order with a valid order and `"status": "shipped"`.
- **Expected:** 400 or 422.
- **Actual:** 200, and the order is saved with status "shipped". It even shows up in the inventory as "shipped".
- **Test:** `features/store/order.feature` › "A status outside the allowed list is refused" (tagged `@fail @bug-5`).

## Bug 6: updating status with POST /pet/{petId} fails when name is missing

- **Swagger file says:** POST /pet/{petId}, `name` and `status` are optional parameters.
- **Steps:** POST /pet/{petId}?status=sold.
- **Expected:** 200, only the status should be updated.
- **Actual:** 400 "No Name provided".
- **Test:** `features/pet/pet-form-and-image.feature` › "Changing only the status with the form keeps the name" (tagged `@fail @bug-6`).

## Bug 7: POST /pet/{petId} with name parameter wipes out status

- **Swagger file says:** POST /pet/{petId}, `name` and `status` are optional parameters.
- **Steps:** POST /pet/{petId}?name=NewName.
- **Expected:** 200, only the name should be updated, status should remain unchanged.
- **Actual:** 200, the name is updated, but the status is gone: the pet no longer has a status at all.
- **Test:** `features/pet/pet-form-and-image.feature` › "Renaming a pet with the form keeps its status" (tagged `@fail @bug-7`).

## Bug 8: POST /pet/{petId}/uploadImage returns the pet object, not a status code/type/message

- **Swagger file says:** POST /pet/{petId}/uploadImage, returns a 200 response with `code`, `type`, and `message`.
- **Steps:** POST /pet/{petId}/uploadImage with a file.
- **Expected:** 200 with JSON body `{"code": 200, "type": "...", "message": "..."}`.
- **Actual:** 200, with the entire Pet object as the response body.
- **Test:** `features/pet/pet-form-and-image.feature` › "Uploading an image gives an upload result" (tagged `@fail @bug-8`).

## Bug 9: two tags separated by a comma find nothing

- **Swagger file says:** GET /pet/findByTags, "Multiple tags can be provided with comma separated strings."
- **Steps:** add a pet with tag `tag1` and a pet with tag `tag2`. GET /pet/findByTags?tags=tag1,tag2.
- **Expected:** 200, and both pets in the list.
- **Actual:** 200 and an empty list `[]`. Repeating the parameter (`tags=tag1&tags=tag2`) does find them.
- **Test:** `features/pet/pet-search.feature` › "Two tags separated by a comma find both pets" (tagged `@fail @bug-9`).

## Bug 10: creating a user gives 500 (intermittent: it comes and goes)

- **Swagger file says:** POST /user, "Create user." Response 200 "successful operation".
- **Steps:** POST /user with `{"id": 10, "username": "<new name>", "firstName": "A"}`. Also tried: only a username, an empty body `{}`, a form body, after logging in, and POST /user/createWithList.
- **Expected:** 200.
- **Actual:** 500 "There was an error processing your request" every time. Reading the demo user `user1` still works.
- **Test:** `features/user/user.feature` › "Creating a user: …" (3 rows from `test-data/users.xlsx`). Was tagged `@fail @bug-10`.
- **Checked by hand:** 2026-12-06 (500 every time).
- **Closed:** 2026-12-07. The run reported "Known bug no longer fails: is it fixed?". Checked by hand at 05:05 UTC: POST /user gives 200 and the user reads back. `@fail` removed.
- **Reopened:** 2026-12-07 16:54 UTC. 500 again, and even reading `user1` gives 500 (checked by hand, `ep07-runs/23`). At the same time GET /store/inventory and GET /pet/findByTags gave 500 too. So the user endpoints switch between working and broken on the shared server; we don't know why. The test stays without `@fail`: the card says 200, and `@fail` would turn red whenever the server works.

## Bug 11: login succeeds for a user that doesn't exist

- **Swagger file says:** GET /user/login, Response 400 "Invalid username/password supplied".
- **Steps:** GET /user/login?username=<a name nobody has>&password=wrong. Also: the demo user `user1` with a wrong password.
- **Expected:** 400.
- **Actual:** 200 "Logged in user session: …" for any user name and password.
- **Test:** `features/user/user.feature` › "Logging in as a user that doesn't exist is refused" (tagged `@fail @bug-11`).

## Bug 12: a user that doesn't exist gives 500, not 404 (intermittent: it comes and goes)

- **Swagger file says:** GET /user/{username}, Response 404 "User not found".
- **Steps:** GET /user/<a name nobody has>.
- **Expected:** 404.
- **Actual:** 500 "There was an error processing your request".
- **Test:** `features/user/user.feature` › "A user that doesn't exist gives 404". Was tagged `@fail @bug-12`.
- **Closed:** 2026-12-07, with bug 10. Checked by hand at 05:05 UTC: GET of a missing user gives 404 "User not found". `@fail` removed.
- **Reopened:** 2026-12-07 16:54 UTC, with bug 10: 500 again (`ep07-runs/23`). Intermittent.

## Also seen while exploring (no tests yet)

- POST /pet without `photoUrls` (also required) → 200.
- POST /pet with an empty body `{}` → 500 "There was an error processing your request".
- POST /pet without `id` (optional in the Swagger file) → 500.
- POST /store/order without `id` → 200, and the order is saved as order 0.
- DELETE /store/order with an ID above 1000 → 200. The Swagger file says IDs above 1000 "will generate API errors".
- POST /pet/{petId}/uploadImage with a file also adds a path on the server (like `/tmp/inflector….tmp`) to the pet's `photoUrls`.
- GET /store/inventory returns the order quantities by order status (placed, approved, delivered). The Swagger file calls it "pet inventories by status".
