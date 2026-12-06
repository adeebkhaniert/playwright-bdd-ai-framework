# @mode:serial: these two scenarios run one after the other, never at the same time,
# because the bug 3 scenario breaks the shared inventory for a moment while it runs.
@store @mode:serial
Feature: Inventory

  Scenario: The inventory is a list of statuses with numbers
    When I read the inventory
    Then the response status is 200
    And the inventory is a list of statuses with numbers

  # Known bug 3 (bugs.md): one order without a status breaks the inventory for everyone
  @fail @bug-3
  Scenario: An order without a status doesn't break the inventory
    When I place an order without a status
    And I read the inventory
    Then the response status is 200
