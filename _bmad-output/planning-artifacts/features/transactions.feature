Feature: Transactions
  As someone tracking a month's money
  I want to add an entry as planned or as already done, and change it later
  So that my plan and what really happened stay in one place

  A transaction records a title, a sub-category (its category is derived), an
  optional instrument (its payment mode is derived), a type, a date, a status and
  two amounts: what was planned and what was actually paid. Status is either
  Planned or Completed and can be changed in both directions at any time. All
  editing happens in a bottom sheet. (master-data.feature, architecture.md §2.3)

  Background:
    Given today is 2 November 2026
    And I have unlocked the app

  # --- Adding ---

  Scenario: A new entry starts as a planned expense dated today
    When I tap "Add transaction"
    Then a sheet titled "Add planned transaction" opens over the screen
    And "Planned" is selected for "Status"
    And "Expense" is selected for "Type"
    And the "Due Date" field shows 2 November 2026
    And I see one "Amount" field
    And I see an "Add entry" button

  Scenario: Adding a planned transaction
    When I tap "Add transaction"
    And I fill "Title" with "Broadband"
    And I fill "Amount" with "999"
    And I choose "Essentials › Mobile & Internet" for "Sub-category"
    And I tap "Add entry"
    Then the sheet is closed
    And "Broadband" is listed under Upcoming
    And the "Broadband" row shows "− ₹999"

  Scenario: Adding an income
    When I tap "Add transaction"
    And I fill "Title" with "Salary"
    And I fill "Amount" with "50000"
    And I choose "Income › Salary" for "Sub-category"
    And I choose "Income" for "Type"
    And I tap "Add entry"
    Then the "Salary" row shows "+ ₹50,000"

  Scenario: Adding an entry that is already done records nothing as planned
    When I tap "Add transaction"
    And I fill "Title" with "Pharmacy"
    And I choose "Completed" for "Status"
    And I fill "Amount" with "300"
    And I choose "Essentials › Medical & Pharmacy" for "Sub-category"
    And I tap "Add entry"
    Then "Pharmacy" is listed under Completed
    And the "Expenses" card shows "₹300" with "Planned ₹0"
    # Created directly as completed: planned amount 0, actual amount 300.

  Scenario: A new entry shows one amount field whichever status I pick
    When I tap "Add transaction"
    And I choose "Completed" for "Status"
    Then I see one "Amount" field
    And I do not see a "Planned amount" field

  Scenario: Switching a new entry back to Planned keeps the amount I typed
    When I tap "Add transaction"
    And I choose "Completed" for "Status"
    And I fill "Amount" with "450"
    And I choose "Planned" for "Status"
    Then the "Amount" field shows "450"

  Scenario: Adding an entry on another date files it in that month
    Given I am viewing November 2026
    When I tap "Add transaction"
    And I fill "Title" with "Insurance"
    And I fill "Amount" with "12000"
    And I choose "Protection › Life Insurance" for "Sub-category"
    And I pick 15 January 2027 in "Due Date"
    And I tap "Add entry"
    Then "Insurance" is not listed under Upcoming
    When I go to January 2027
    Then "Insurance" is listed under Upcoming

  Scenario: Notes are optional
    When I tap "Add transaction"
    And I fill "Title" with "Gift"
    And I fill "Amount" with "2000"
    And I choose "Lifestyle › Gifts & Donations" for "Sub-category"
    And I fill "Notes (optional)" with "Birthday"
    And I tap "Add entry"
    And I tap the "Gift" row
    Then the "Notes (optional)" field shows "Birthday"

  Scenario Outline: Title, amount and date are required
    When I tap "Add transaction"
    And I fill in a valid entry but leave "<field>" empty
    And I tap "Add entry"
    Then the sheet stays open
    And nothing is added to Upcoming

    Examples:
      | field    |
      | Title    |
      | Amount   |
      | Due Date |

  # --- Completing and undoing ---

  Scenario: Completing a planned entry asks for both amounts, actual pre-filled
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I tap the "Rent" row
    And I choose "Completed" for "Status"
    Then the "Planned amount" field shows "24000"
    And the "Actual amount" field shows "24000"

  Scenario: Completing with the planned amount
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I tap the "Rent" row
    And I choose "Completed" for "Status"
    And I tap "Save changes"
    Then "Rent" is listed under Completed
    And "Rent" is not listed under Upcoming
    And the "Expenses" card shows "₹24,000" with "Planned ₹24,000"

  Scenario: Completing with a different actual amount keeps the plan
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I tap the "Rent" row
    And I choose "Completed" for "Status"
    And I fill "Actual amount" with "25000"
    And I tap "Save changes"
    Then the "Rent" row shows "− ₹25,000"
    And the "Expenses" card shows "₹25,000" with "Planned ₹24,000"

  Scenario: Undoing a completed entry moves it back to Upcoming
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And I have completed "Rent" for 25000
    When I tap the "Rent" row
    And I choose "Planned" for "Status"
    And I tap "Save changes"
    Then "Rent" is listed under Upcoming
    And the "Rent" row shows "− ₹24,000"
    And the "Expenses" card shows "₹0" with "Planned ₹24,000"
    # Undo clears the actual amount and keeps the planned amount.

  Scenario: Undoing an entry that was created as completed leaves nothing planned
    Given these transactions exist:
      | Title    | Type    | Amount | Sub-category                    | Date       | Status    |
      | Pharmacy | Expense | 300    | Essentials › Medical & Pharmacy | 2026-11-12 | Completed |
    When I tap the "Pharmacy" row
    And I choose "Planned" for "Status"
    And I tap "Save changes"
    Then "Pharmacy" is listed under Upcoming
    And the "Pharmacy" row shows "− ₹0"

  # --- Editing and deleting ---

  Scenario: Editing an entry
    Given these transactions exist:
      | Title     | Type    | Amount | Sub-category                   | Date       | Status  |
      | Broadband | Expense | 999    | Essentials › Mobile & Internet | 2026-11-20 | Planned |
    When I tap the "Broadband" row
    Then a sheet titled "Broadband" opens over the screen
    And I see a "Save changes" button and a "Delete" button
    When I fill "Title" with "Fibre broadband"
    And I fill "Amount" with "1199"
    And I tap "Save changes"
    Then the "Fibre broadband" row shows "− ₹1,199"

  Scenario: Moving an entry to another month
    Given these transactions exist:
      | Title     | Type    | Amount | Sub-category                   | Date       | Status  |
      | Broadband | Expense | 999    | Essentials › Mobile & Internet | 2026-11-20 | Planned |
    When I tap the "Broadband" row
    And I pick 3 December 2026 in "Due Date"
    And I tap "Save changes"
    Then "Broadband" is not listed under Upcoming
    When I tap "Next month"
    Then "Broadband" is listed under Upcoming

  Scenario: Deleting an entry
    Given these transactions exist:
      | Title     | Type    | Amount | Sub-category                   | Date       | Status  |
      | Broadband | Expense | 999    | Essentials › Mobile & Internet | 2026-11-20 | Planned |
    When I tap the "Broadband" row
    And I tap "Delete"
    Then the sheet is closed
    And "Broadband" is not listed under Upcoming

  # --- Link to a recurring rule ---

  Scenario: An entry completed from a rule links back to the rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have completed the November 2026 occurrence of "Rent"
    When I tap the "Rent" row
    Then I see "From recurring rule: Rent · v1"
    When I tap "From recurring rule: Rent · v1"
    Then a sheet titled "Edit recurring rule · v1" opens over the screen

  Scenario: An adhoc entry has no rule link
    Given these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Grocery | Expense | 500    | Essentials › Grocery | 2026-11-10 | Planned |
    When I tap the "Grocery" row
    Then I do not see "From recurring rule"
