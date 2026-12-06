@user
Feature: Users
  On the shared Petstore, creating users fails for everyone (bug 10), so the scenarios that need a new user
  are kept as known bugs. The users for the data-driven scenario come from test-data/users.xlsx, sheet "create".

  # "user1" is a demo user that the Petstore server comes with.
  @smoke
  Scenario: An existing user can be read
    When I read the user "user1"
    Then the response status is 200
    And the response matches the "User" schema
    And the response field "username" is "user1"

  # Known bug 12 (bugs.md): a user that doesn't exist gives 500, not 404
  @fail @bug-12
  Scenario: A user that doesn't exist gives 404
    When I read the user "{random}"
    Then the response status is 404

  # Known bug 11 (bugs.md): login succeeds for a user that doesn't exist
  @fail @bug-11
  Scenario: Logging in as a user that doesn't exist is refused
    When I log in as "{random}" with password "wrong"
    Then the response status is 400

  # Known bug 10 (bugs.md): creating a user always gives 500
  @fail @bug-10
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
