@pet
Feature: Finding pets
  Searching pets by status and by tags.

  @smoke
  Scenario: Find by status includes our pet
    Given a new pet named "Rex" with status "pending"
    When I search pets by status "pending"
    Then the response status is 200
    And the search results include the pet

  Scenario: An unknown status in the search gives 400
    When I search pets by status "flying"
    Then the response status is 400

  Scenario: Find by one tag includes our pet
    Given a new pet named "Rex" with tag "tag1"
    When I search pets by tags "tag1"
    Then the response status is 200
    And the search results include the pet

  # Known bug 9 (bugs.md): the card says "Multiple tags can be provided with comma separated strings",
  # but tags=tag1,tag2 finds nothing.
  @fail @bug-9
  Scenario: Two tags separated by a comma find both pets
    Given a new pet named "first" with tag "tag1"
    And a new pet named "second" with tag "tag2"
    When I search pets by tags "tag1,tag2"
    Then the response status is 200
    And the search results include the pet named "first"
    And the search results include the pet named "second"

  Scenario: Two tags as separate parameters find both pets
    Given a new pet named "first" with tag "tag1"
    And a new pet named "second" with tag "tag2"
    When I search pets by tags "tag1" and "tag2" as separate parameters
    Then the response status is 200
    And the search results include the pet named "first"
    And the search results include the pet named "second"

  Scenario: Find by tags without a tag gives 400
    When I search pets by tags without a tag
    Then the response status is 400
