@examples
Feature: Plug and play: common steps only
  These scenarios use only the steps in steps/common/, which work on any REST API.
  No code was written for them: copy one, change the paths and fields, and it tests your API.

  @smoke
  Scenario: A pet made from a JSON file can be read back
    Given the request body is the file "new-pet.json"
    When I send a POST request to "/pet"
    Then the response status is 200
    And I save the response field "id" as "petId"
    And afterwards, clean up with a DELETE request to "/pet/{petId}"
    When I send a GET request to "/pet/{petId}"
    Then the response status is 200
    And the response matches the "Pet" schema
    And the response field "name" is "Rex"
    And the response field "photoUrls[0]" contains "example.com"

  Scenario: A pet from an Excel row, sent as the request body
    Given the data row "PET-01" from "pets.xlsx" sheet "add"
    And the request body is the data row
    When I send a POST request to "/pet"
    Then the response status is 200
    And afterwards, clean up with a DELETE request to "/pet/{row.id}"
    When I send a GET request to "/pet/{row.id}"
    Then the response status is 200
    And the response field "category.name" is "{row.category.name}"
    And the response field "tags[0].name" is "friendly"

  Scenario: Query parameters, a list, and the response time
    Given the query parameter "status" is "available"
    When I send a GET request to "/pet/findByStatus"
    Then the response status is 200
    And the response is a list with at least 1 item
    And the response time is under 5000 ms
