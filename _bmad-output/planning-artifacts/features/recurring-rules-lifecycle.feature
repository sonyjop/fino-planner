Feature: Recurring rule lifecycle
  As someone with regular bills and income
  I want to set up a rule once and adjust it as life changes
  So that my future months are planned without re-typing, and my past stays true

  A rule is a group of versions. Its name, sub-category and type are fixed when it is
  created. Changing the amount, schedule, end date, instrument or start date saves a
  version: keeping the current version's start date corrects that version, and a later
  start date starts a new one. Versions never overlap. A change can't start in or before
  a month that is already recorded. Pause, resume and stop change the rule's status and
  never create a version. (architecture.md §2.4)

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
    And "Select sub-category" is selected for "Sub-category"
    And the "Add rule" button is disabled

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

  Scenario: An end date before the start date is refused
    When I tap "+ Add recurring rule"
    And I fill "Rule Name" with "Course"
    And I fill "Amount" with "3000"
    And I choose "Lifestyle › Hobbies" for "Sub-category"
    And I fill "Day of Month" with "10"
    And I pick 1 December 2026 in "Start Date"
    And I choose "Has an end date" for "Duration"
    And I pick 30 November 2026 in "End Date"
    And I tap "Add rule"
    Then I see "The end date can't be before the start date."
    And the sheet stays open
    And no rule is added

  # --- The edit form ---

  Scenario: The edit form says what a save will do
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    Then a sheet titled "Edit recurring rule · v1" opens over the screen
    And the "Start Date" field shows 1 September 2026
    And I do not see an "Effective From" field
    And I see "Keep the start date to correct version 1, or pick a later date to start version 2. Recorded months keep their terms."
    And I see a "Save rule" button

  Scenario: Name, sub-category and type can't be changed
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    Then the "Rule Name" field is disabled
    And the "Sub-category" field is disabled
    And the "Type" field is disabled
    And I see "Name, sub-category and type can't be changed. Add a new rule instead."

  Scenario: Saving without changes creates nothing
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I tap "Save rule"
    Then I see "No changes to save"
    And the sheet stays open
    When I tap "Close"
    Then the "Rent" rule row shows "v1"

  # --- Changing a rule ---

  Scenario: A change from a later date starts the next version
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I fill "Amount" with "25000"
    And I pick 1 December 2026 in "Start Date"
    And I tap "Save rule"
    Then the rules list shows "Rent" once, as "v2"
    And the "Rent" rule row shows "₹25,000"
    When I open the "Cashflow" tab
    Then the "Rent" row shows "− ₹24,000"
    When I tap "Next month"
    Then the "Rent" row shows "− ₹25,000"

  Scenario Outline: Other changes that save a new version
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And these instruments exist:
      | Payment mode | Nickname    | Last 4 |
      | Net Banking  | SBI Savings | 1234   |
    When I tap the "Rent" rule row
    And I change <change>
    And I pick 1 December 2026 in "Start Date"
    And I tap "Save rule"
    Then the rules list shows "Rent" once, as "v2"

    Examples:
      | change                              |
      | "Day of Month" to "7"               |
      | "Repeats" to "Quarterly"            |
      | "Paid with" to "SBI Savings ••1234" |

  Scenario: Adding an end date saves a new version
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I choose "Has an end date" for "Duration"
    And I pick 31 March 2027 in "End Date"
    And I pick 1 December 2026 in "Start Date"
    And I tap "Save rule"
    Then the rules list shows "Rent" once, as "v2"
    When I open the "Cashflow" tab
    And I go to March 2027
    Then "Rent" is listed under Upcoming
    When I go to April 2027
    Then "Rent" is not listed under Upcoming

  Scenario: Keeping the start date corrects the version
    Given these recurring rules exist:
      | Name      | Type    | Amount | Sub-category                    | Repeats | Day | Start date |
      | Broadband | Expense | 3500   | Essentials › Mobile & Internet  | Monthly | 18  | 2026-11-02 |
    When I tap the "Broadband" rule row
    And I fill "Amount" with "3400"
    And I tap "Save rule"
    Then the rules list shows "Broadband" once, as "v2"
    When I tap the "Broadband" rule row
    And I tap "1 previous version"
    Then I see "v1 · ₹3,500"
    And I see "Replaced — never applied"
    When I tap "Close"
    And I open the "Cashflow" tab
    Then the "Broadband" row shows "− ₹3,400"
    And Upcoming lists "Broadband" once

  Scenario: Changing only the start date moves the rule
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I pick 1 October 2026 in "Start Date"
    And I tap "Save rule"
    Then the rules list shows "Rent" once, as "v2"
    When I open the "Cashflow" tab
    And I go to September 2026
    Then "Rent" is not listed under Upcoming
    When I go to October 2026
    Then "Rent" is listed under Upcoming

  Scenario: A change can't start in or before a recorded month
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have completed the November 2026 occurrence of "Rent"
    When I tap the "Rent" rule row
    Then I see "Earliest start date: 01 Dec 2026 — November 2026 is already recorded."
    When I fill "Amount" with "25000"
    And I pick 1 November 2026 in "Start Date"
    And I tap "Save rule"
    Then I see "Choose a start date on or after 01 Dec 2026."
    And the sheet stays open
    When I pick 1 December 2026 in "Start Date"
    And I tap "Save rule"
    Then the rules list shows "Rent" once, as "v2"

  Scenario: A scheduled change that hasn't started is replaced by a new one
    Given these recurring rules exist:
      | Name   | Type   | Amount | Sub-category    | Repeats | Day | Start date |
      | Salary | Income | 100000 | Income › Salary | Monthly | 1   | 2026-11-01 |
    And I have changed the amount of "Salary" to 150000 effective 1 February 2027
    And I have completed the January 2027 occurrence of "Salary"
    When I tap the "Salary" rule row
    And I fill "Amount" with "200000"
    And I tap "Save rule"
    Then the rules list shows "Salary" once, as "v3"
    When I tap the "Salary" rule row
    And I tap "2 previous versions"
    Then I see "v2 · ₹1,50,000"
    And I see "Replaced — never applied"
    And I see "v1 · ₹1,00,000"
    And I see "01 Nov 2026 – 31 Jan 2027"
    When I tap "Close"
    And I open the "Cashflow" tab
    And I go to December 2026
    Then the "Salary" row shows "+ ₹1,00,000"
    When I go to January 2027
    Then "Salary" is listed under Completed
    And the "Salary" row shows "+ ₹1,00,000"
    When I go to February 2027
    Then the "Salary" row shows "+ ₹2,00,000"

  Scenario: A new version keeps the rule's status
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have paused "Rent"
    When I tap the "Rent" rule row
    And I fill "Amount" with "25000"
    And I pick 1 December 2026 in "Start Date"
    And I tap "Save rule"
    Then the "Rent" rule row shows "v2"
    And the "Rent" rule row shows status "Paused"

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

  Scenario: Stopping a rule makes it read-only
    # The rule starts after today, so stopping it records no skipped months and it can
    # still be deleted.
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-11-03 |
    When I tap the "Rent" rule row
    And I tap "Stop rule"
    Then the "Rent" rule row shows status "Stopped"
    When I tap the "Rent" rule row
    Then I see "Rule is stopped"
    And the "Amount" field is disabled
    And I do not see a "Save rule" button, a "Pause" button, a "Resume" button or a "Stop rule" button
    And I see a "Delete rule" button

  Scenario: A rule becomes inactive once its end date has passed
    Given these recurring rules exist:
      | Name   | Type    | Amount | Sub-category        | Repeats | Day | Start date | End date   |
      | Course | Expense | 3000   | Lifestyle › Hobbies | Monthly | 10  | 2026-06-01 | 2026-10-31 |
    Then the "Course" rule row shows status "Inactive"
    When I tap the "Course" rule row
    Then I see "Rule has ended — past its end date"
    And I do not see a "Pause" button
    And I see a "Save rule" button

  Scenario: Extending a rule that has ended makes it active again
    Given these recurring rules exist:
      | Name   | Type    | Amount | Sub-category        | Repeats | Day | Start date | End date   |
      | Course | Expense | 3000   | Lifestyle › Hobbies | Monthly | 10  | 2026-06-01 | 2026-10-31 |
    When I tap the "Course" rule row
    And I pick 31 March 2027 in "End Date"
    And I pick 2 November 2026 in "Start Date"
    And I tap "Save rule"
    Then the "Course" rule row shows status "Active"
    And the "Course" rule row shows "v2"
    When I open the "Cashflow" tab
    Then "Course" is listed under Upcoming
    When I go to March 2027
    Then "Course" is listed under Upcoming
    When I go to April 2027
    Then "Course" is not listed under Upcoming

  Scenario: A never-ending rule never becomes inactive
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2020-01-01 |
    Then the "Rent" rule row shows status "Active"

  # --- Deleting ---

  Scenario: Deleting a rule removes it and all its versions
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have changed the amount of "Rent" to 25000 effective 1 December 2026
    When I tap the "Rent" rule row
    And I tap "Delete rule"
    And I tap "Delete permanently"
    Then the sheet is closed
    And I see "No rules match here yet."
    When I open the "Cashflow" tab
    And I go to December 2026
    Then "Rent" is not listed under Upcoming

  Scenario: Deleting a rule asks before it deletes
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I tap the "Rent" rule row
    And I tap "Delete rule"
    Then I see a "Delete permanently" button
    When I tap "Close"
    Then the "Rent" rule row shows status "Active"

  Scenario: A rule with recorded months can't be deleted
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have completed the October 2026 occurrence of "Rent"
    When I tap the "Rent" rule row
    Then I see "This rule has recorded months, so it can't be deleted. Stop it instead."
    And I do not see a "Delete rule" button
    And I see a "Stop rule" button
