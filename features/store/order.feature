@store
Feature: Orders
  Placing, reading and deleting orders. The order cases come from test-data/orders.csv.

  @smoke
  Scenario: A new order can be placed and read back
    Given a new order
    Then the order read back matches the order placed

  Scenario: A deleted order is gone
    Given a new order
    When I delete the order
    Then the response status is 200
    And the order is gone

  Scenario Outline: Placing an order: <case>
    Given the order "<id>" from "orders.csv"
    When I place the order
    Then the response status is 200
    And the order read back matches the order placed

    Examples:
      | id     | case                     |
      | ORD-01 | one pet, placed          |
      | ORD-02 | three pets, approved     |
      | ORD-03 | delivered, not complete  |

  Scenario: An order ID that doesn't exist gives 404
    When I read an order that doesn't exist
    Then the response status is 404

  Scenario: An order ID that isn't a number gives 400
    When I send a GET request to "/store/order/abc"
    Then the response status is 400

  Scenario: Deleting with an ID that isn't a number gives 400
    When I send a DELETE request to "/store/order/abc"
    Then the response status is 400

  # Known bug 4 (bugs.md): deleting an order that doesn't exist gives 200
  @fail @bug-4
  Scenario: Deleting an order that doesn't exist gives 404
    When I delete an order that doesn't exist
    Then the response status is 404

  # Known bug 5 (bugs.md): the API accepts any order status
  @fail @bug-5
  Scenario: A status outside the allowed list is refused
    When I place an order with status "shipped"
    Then the response status is one of "400, 422"
