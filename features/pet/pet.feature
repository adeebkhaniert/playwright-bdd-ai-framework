@pet
Feature: Pets
  Adding, reading, changing and deleting pets.
  Every pet is made by the scenario itself, with a random ID, and deleted afterwards.

  @smoke
  Scenario: A new pet can be read back
    Given a new pet named "Rex" with status "available"
    When I read the pet back
    Then the response status is 200
    And the response matches the "Pet" schema
    And the response field "name" is "Rex"
    And the response field "status" is "available"

  Scenario: A pet's status can be changed
    Given a new pet named "Rex" with status "available"
    When I change the pet's status to "sold"
    Then the response status is 200
    And the pet's status is "sold"

  Scenario: A deleted pet is gone
    Given a new pet named "Rex"
    When I delete the pet
    Then the response status is 200
    And the pet is gone

  Scenario: An ID that doesn't exist gives 404
    When I read a pet that doesn't exist
    Then the response status is 404

  Scenario: An ID that isn't a number gives 400
    When I send a GET request to "/pet/abc"
    Then the response status is 400

  # Known bug 1 (bugs.md): the API accepts a pet without a name
  @fail @bug-1
  Scenario: A pet without a name is refused
    When I add a pet without a "name"
    Then the response status is one of "400, 422"

  # Known bug 2 (bugs.md): the API accepts any status
  @fail @bug-2
  Scenario: A status outside the allowed list is refused
    When I add a pet with status "flying"
    Then the response status is one of "400, 422"
