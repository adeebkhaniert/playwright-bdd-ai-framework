@user
Feature: Users
  Reading, creating and logging in users. The users for the data-driven scenario come from test-data/users.xlsx, sheet "create".

  # "user1" is a demo user that the Petstore server comes with.
  @smoke
  Scenario: An existing user can be read
    When I read the user "user1"
    Then the response status is 200
    And the response matches the "User" schema
    And the response field "username" is "user1"

  # Bug 12 (bugs.md) was here until the server was fixed on 2026-12-07
  Scenario: A user that doesn't exist gives 404
    When I read the user "{random}"
    Then the response status is 404

  # Known bug 11 (bugs.md): login succeeds for a user that doesn't exist
  @fail @bug-11
  Scenario: Logging in as a user that doesn't exist is refused
    When I log in as "{random}" with password "wrong"
    Then the response status is 400

  # Bug 10 (bugs.md) was here until the server was fixed on 2026-12-07
  @data-driven
  Scenario Outline: Creating a user: <case>
    Given the user "<id>" from "users.xlsx" sheet "create"
    When I create the user
    Then the response status is 200
    And reading the user back gives the same data

    Examples:
      | id     | case               |
      | USR-01 | all fields filled  |
      | USR-02 | no email           |
      | USR-03 | only a user name   |
