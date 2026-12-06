@pet
Feature: Updating a pet with the form, and uploading an image

  # Known bug 7 (bugs.md): changing only the name wipes out the status
  @fail @bug-7
  Scenario: Renaming a pet with the form keeps its status
    Given a new pet named "Rex" with status "available"
    When I rename the pet to "Bobby" with the form
    Then the response status is 200
    And the pet's name is "Bobby"
    And the pet's status is "available"

  # Known bug 6 (bugs.md): changing only the status fails when no name is sent
  @fail @bug-6
  Scenario: Changing only the status with the form keeps the name
    Given a new pet named "Rex" with status "available"
    When I change the pet's status to "sold" with the form
    Then the response status is 200
    And the pet's status is "sold"
    And the pet's name is "Rex"

  # Known bug 8 (bugs.md): uploadImage returns the pet, not { code, type, message }
  @fail @bug-8
  Scenario: Uploading an image gives an upload result
    Given a new pet named "Rex"
    When I upload an image for the pet
    Then the response status is 200
    And the response is an upload result with code, type and message

  Scenario: Uploading with no file gives 400
    Given a new pet named "Rex"
    When I upload no file for the pet
    Then the response status is 400

  Scenario: Uploading for a pet that doesn't exist gives 404
    When I upload an image for a pet that doesn't exist
    Then the response status is 404
