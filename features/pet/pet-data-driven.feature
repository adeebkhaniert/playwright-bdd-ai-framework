@pet @data-driven
Feature: Adding pets from Excel
  The pets come from test-data/pets.xlsx, sheet "add": one row per case.
  The feature file says which cases run and what they expect; the Excel file holds the data.
  To add a case: add a row in Excel, then its case ID in the Examples table. No code.

  Scenario Outline: Adding a pet: <case>
    Given the pet "<id>" from "pets.xlsx" sheet "add"
    When I add the pet
    Then the response status is 200
    And the response matches the "Pet" schema
    And reading the pet back gives the same data

    Examples:
      | id     | case                          |
      | PET-01 | a dog with a category and tag |
      | PET-02 | a pending cat                 |
      | PET-03 | no category, no tags          |
      | PET-04 | two photos                    |
