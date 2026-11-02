Feature: Recurring rule lifecycle
  As someone with regular bills and income
  I want to set up a rule once and adjust it as life changes
  So that my future months are planned without re-typing, and my past stays true

  A rule's content (name, sub-category, type, amount, schedule, end date, instrument)
  never changes in place. Changing the amount, schedule, end date or instrument
  creates the next version of the same rule, effective from a date I pick. Changing
  the name, sub-category or type starts a brand-new rule and cancels the old one.
  Pause, resume and cancel change the status in place and never create a version.
  (architecture.md §2.4)

  Background:
    Given today is 2 November 2026
    And I have unlocked the app
    And I open the "Rules" tab

  # --- Creating ---

  Scenario: The add-rule form
    When I tap "+ Add recurring rule"
    Then a sheet titled "Add recurring rule" opens over the screen
    And I see the fields "Rule Name", "Amount", "Sub-category", "Paid with (optional)", "Type", "Repeats", "Day of Month", "Start Date" and "Duration"
    And "Monthly" is selected for "Repeats"
    And "Expense" is selected for "Type"
    And "Never ending" is selected for "Duration"
    And the "Start Date" field shows 2 November 2026

  Scenario: Creating a monthly rule
    When I tap "+ Add recurring rule"
    And I fill "Rule Name" with "Rent"
    And I fill "Amount" with "24000"
    And I choose "Housing › House Rent" for "Sub-category"
    And I fill "Day of Month" with "5"
    And I pick 1 September 2026 in "Start Date"
    And I tap "Add rule"
    Then the sheet is closed
    And the "Rent" rule row shows "v1"
    And the "Rent" rule row shows status "Active"
    And the "Rent" rule row shows "Housing › House Rent · Monthly · 5th"

  Scenario: Creating a quarterly rule
    When I tap "+ Add recurring rule"
    And I fill "Rule Name" with "Property tax"
    And I fill "Amount" with "3000"
    And I choose "Housing › Property Tax" for "Sub-category"
    And I choose "Quarterly" for "Repeats"
    Then I see a "Start Month (fires every 3rd month from here)" field
    When I choose "April" for "Start Month (fires every 3rd month from here)"
    And I fill "Day of Month" with "15"
    And I tap "Add rule"
    Then the "Property tax" rule row shows "Housing › Property Tax · Quarterly from Apr · 15th"

  Scenario: Creating a yearly rule
    When I tap "+ Add recurring rule"
    And I fill "Rule Name" with "Life cover"
    And I fill "Amount" with "12000"
    And I choose "Protection › Life Insurance" for "Sub-category"
    And I choose "Yearly" for "Repeats"
    Then I see a "Month" field
    When I choose "January" for "Month"
    And I fill "Day of Month" with "22"
    And I tap "Add rule"
    Then the "Life cover" rule row shows "Protection › Life Insurance · Yearly · 22nd Jan"

  Scenario: Creating an income rule with an instrument
    Given these instruments exist:
      | Payment mode | Nickname    | Last 4 |
      | Net Banking  | SBI Savings | 1234   |
    When I tap "+ Add recurring rule"
    And I fill "Rule Name" with "Salary"
    And I fill "Amount" with "50000"
    And I choose "Income › Salary" for "Sub-category"
    And I choose "SBI Savings ••1234" for "Paid with"
    And I choose "Income" for "Type"
    And I fill "Day of Month" with "1"
    And I tap "Add rule"
    And I open the "Cashflow" tab
    And I go to December 2026
    Then the "Salary" row shows "+ ₹50,000"
    And the "Salary" row shows "Net Banking · SBI Savings ••1234"

  Scenario: A never-ending rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I open the "Cashflow" tab
    And I go to November 2030
    Then "Rent" is listed under Upcoming

  Scenario: A rule with an end date
    When I tap "+ Add recurring rule"
    And I fill "Rule Name" with "Course"
    And I fill "Amount" with "3000"
    And I choose "Lifestyle › Hobbies" for "Sub-category"
    And I fill "Day of Month" with "10"
    And I choose "Has an end date" for "Duration"
    Then I see an "End Date" field
    When I pick 31 January 2027 in "End Date"
    And I tap "Add rule"
    And I open the "Cashflow" tab
    And I go to January 2027
    Then "Course" is listed under Upcoming
    When I tap "Next month"
    Then "Course" is not listed under Upcoming

  Scenario Outline: Name, amount and day of month are required
    When I tap "+ Add recurring rule"
    And I fill in a valid rule but leave "<field>" empty
    And I tap "Add rule"
    Then the sheet stays open
    And no rule is added

    Examples:
      | field        |
      | Rule Name    |
      | Amount       |
      | Day of Month |

  # --- Editing content ---

  Scenario: The edit form says what a save will do
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    Then a sheet titled "Edit recurring rule · v1" opens over the screen
    And I see an "Effective From" field showing 2 November 2026
    And I do not see a "Start Date" field
    And I see "This save creates version 2, effective from the date above. Earlier months already on the books keep their original terms."
    And I see a "Save rule" button

  Scenario: Changing the amount creates the next version of the same rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I fill "Amount" with "25000"
    And I pick 1 December 2026 in "Effective From"
    And I tap "Save rule"
    Then the rules list shows "Rent" once, as "v2"
    And the "Rent" rule row shows "₹25,000"
    When I open the "Cashflow" tab
    Then the "Rent" row shows "− ₹24,000"
    When I tap "Next month"
    Then the "Rent" row shows "− ₹25,000"

  Scenario Outline: Other changes that create a new version of the same rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And these instruments exist:
      | Payment mode | Nickname    | Last 4 |
      | Net Banking  | SBI Savings | 1234   |
    When I tap the "Rent" rule row
    And I change <change>
    And I tap "Save rule"
    Then the rules list shows "Rent" once, as "v2"

    Examples:
      | change                              |
      | "Day of Month" to "7"               |
      | "Repeats" to "Quarterly"            |
      | "Paid with" to "SBI Savings ••1234" |
      | "Duration" to "Has an end date"     |

  Scenario: A new version keeps the rule's status
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have paused "Rent"
    When I tap the "Rent" rule row
    And I fill "Amount" with "25000"
    And I tap "Save rule"
    Then the "Rent" rule row shows "v2"
    And the "Rent" rule row shows status "Paused"

  Scenario Outline: Changing name, sub-category or type starts a new rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I change <change>
    And I tap "Save rule"
    Then the rules list shows <count> rules
    And the old rule row shows status "Cancelled" and "v1"
    And the new rule row shows status "Active" and "v1"

    Examples:
      | change                                            | count |
      | "Rule Name" to "Flat rent"                        | 2     |
      | "Sub-category" to "Housing › Society Maintenance" | 2     |
      | "Type" to "Income"                                | 2     |

  # --- Status ---

  Scenario: Pausing a rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I tap "Pause"
    Then the sheet is closed
    And the "Rent" rule row shows status "Paused"
    And the "Rent" rule row shows "v1"
    When I tap the "Rent" rule row
    Then I see "Rule is paused — nothing will be planned"
    And I see a "Resume" button

  Scenario: Resuming a paused rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have paused "Rent"
    When I tap the "Rent" rule row
    And I tap "Resume"
    Then the "Rent" rule row shows status "Active"
    And the "Rent" rule row shows "v1"

  Scenario: Pausing and resuming leaves no version history
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have paused "Rent"
    And I have resumed "Rent"
    When I tap the "Rent" rule row
    Then I do not see "previous version"

  Scenario: Cancelling a rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I tap "Cancel rule"
    Then the "Rent" rule row shows status "Cancelled"
    When I tap the "Rent" rule row
    Then I see "Rule is cancelled"
    And I do not see a "Pause" button, a "Resume" button or a "Cancel rule" button
    And I see a "Delete rule" button

  Scenario: A rule expires once its end date has passed
    Given these recurring rules exist:
      | Name   | Type    | Amount | Sub-category        | Repeats | Day | Start date | End date   |
      | Course | Expense | 3000   | Lifestyle › Hobbies | Monthly | 10  | 2026-06-01 | 2026-10-31 |
    Then the "Course" rule row shows status "Expired"
    When I tap the "Course" rule row
    Then I see "Rule has expired — past its end date"
    And I do not see a "Pause" button or a "Cancel rule" button

  Scenario: A never-ending rule does not expire
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2020-01-01 |
    Then the "Rent" rule row shows status "Active"

  # --- Deleting ---

  Scenario: Deleting a rule removes it and all its versions
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have changed the amount of "Rent" to 25000
    When I tap the "Rent" rule row
    And I tap "Delete rule"
    Then the sheet is closed
    And I see "No rules match here yet."
    When I open the "Cashflow" tab
    And I go to December 2026
    Then "Rent" is not listed under Upcoming

  Scenario: Deleting a rule keeps what was already completed
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have completed the October 2026 occurrence of "Rent"
    When I tap the "Rent" rule row
    And I tap "Delete rule"
    And I open the "Cashflow" tab
    And I go to October 2026
    Then "Rent" is listed under Completed
