@examples @chaining
Feature: API chaining: an end-to-end journey with values from run time
  Each request uses values from the responses before it: in the path, the body, the headers and the query.
  Only the common steps are used (steps/common/chaining.steps.ts), so the same works for any API.

  Scenario: Create a pet, update it from its own response, order it, then log in and delete it
    # 1. Create a pet. Keep the whole answer, and its id.
    Given the request body is the file "new-pet.json"
    When I send a POST request to "/pet"
    Then the response status is 200
    And the response matches the schema file "pet.schema.json"
    And I save the response as "pet"
    And I save the response field "id" as "petId"
    And afterwards, clean up with a DELETE request to "/pet/{petId}"

    # 2. Update it: the body is the answer from step 1, with fields changed at run time.
    Given the request body is the saved "pet"
    And the request body fields are:
      | field        | value           |
      | status       | sold            |
      | tags[0].name | sold-on-{today} |
    And the request body field "category" is removed
    When I send a PUT request to "/pet"
    Then the response status is 200
    And the response field "id" is "{petId}"
    And the response field "status" is "sold"
    And the response field "tags[0].name" is "sold-on-{today}"

    # 3. Order it: the pet's id goes into a new body. The server doesn't make order ids, so we make one.
    #    (The Petstore cards say order ids above 10 can be read back; 1 to 3 already exist.)
    Given I save "{randomInt:11:999}" as "orderId"
    And the request body is:
      """
      { "id": {orderId}, "petId": {petId}, "quantity": 1, "status": "placed", "complete": false }
      """
    When I send a POST request to "/store/order"
    Then the response status is 200
    And afterwards, clean up with a DELETE request to "/store/order/{orderId}"
    When I send a GET request to "/store/order/{orderId}"
    Then the response status is 200
    And the response matches the schema file "order.schema.json"
    And the response field "petId" is "{petId}"

    # 4. Log in. The session comes back inside plain text, the expiry time as a header.
    #    user1 is the Petstore's demo user; XXXXXXXXXXX is its password as the server shows it.
    Given the query parameters are:
      | name     | value       |
      | username | user1       |
      | password | XXXXXXXXXXX |
    When I send a GET request to "/user/login"
    Then the response status is 200
    And I save the part of the response matching "session: (\d+)" as "session"
    And I save the response header "X-Expires-After" as "expires"

    # 5. Delete the pet, sending the session in a header. The card says DELETE /pet/{petId} takes an
    #    optional "api_key" header. On your API this is where a login token goes, e.g. "Authorization: Bearer {token}".
    Given the request headers are:
      | name          | value      |
      | api_key       | {session}  |
      | X-Session-End | {expires}  |
    When I send a DELETE request to "/pet/{petId}"
    Then the response status is 200
    When I send a GET request to "/pet/{petId}"
    Then the response status is 404
