@store
Feature: Order schema
  The scenario below was written by the test agent (npm run agent -- "GET /store/order/{orderId}") and kept as it wrote it.
  Its other three scenarios were left out in review: two repeated order.feature, one read the order back twice.

  @schema
  Scenario: Schema validation for order retrieval
    Given a new order
    When I read the order back
    Then the response matches the schema file "order.schema.json"
