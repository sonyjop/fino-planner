Feature: Rule occurrences in Cashflow
  As someone with regular bills and income
  I want each rule to show up in every month it applies to
  So that I see the whole plan without entering anything twice

  A rule's occurrence in a month is worked out each time the month is shown; it
  isn't saved until I complete it. A month follows the newest version that applies to
  it, and a version applies to the month it starts in. A recorded month keeps the terms
  it was recorded under. Each occurrence counts exactly once, wherever its completed row
  is dated. A month that fell due and was never paid can be kept as skipped, linked to
  the version that applied then. (architecture.md §2.5)

  Background:
    Given today is 2 November 2026
    And I have unlocked the app
    And these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |

  # --- Planned occurrences ---

  Scenario: An active rule shows up in every month it applies to
    When I open the "Cashflow" tab
    Then "Rent" is listed under Upcoming
    And the "Rent" row shows "Housing › House Rent · 05 Nov"
    And the "Rent" row shows "− ₹24,000"
    When I go to September 2026
    Then "Rent" is listed under Upcoming
    When I go to August 2026
    Then "Rent" is not listed under Upcoming

  Scenario: A rule's occurrence carries its instrument
    Given these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
    And these recurring rules exist:
      | Name    | Type    | Amount | Sub-category                            | Repeats | Day | Start date | Paid with           |
      | Netflix | Expense | 649    | Lifestyle › OTT/Streaming Subscriptions | Monthly | 1   | 2026-09-01 | HDFC Regalia ••4321 |
    When I open the "Cashflow" tab
    Then the "Netflix" row shows "Credit Card · HDFC Regalia ••4321"

  Scenario: Coming back to a month never duplicates an occurrence
    When I open the "Cashflow" tab
    And I tap "Next month"
    And I tap "Previous month"
    And I open the "Rules" tab
    And I open the "Cashflow" tab
    Then Upcoming lists "Rent" once

  Scenario: A rule on the 31st falls on the last day of shorter months
    Given these recurring rules exist:
      | Name     | Type    | Amount | Sub-category               | Repeats | Day | Start date |
      | Cleaning | Expense | 1500   | Essentials › Domestic Help | Monthly | 31  | 2026-09-01 |
    When I open the "Cashflow" tab
    Then the "Cleaning" row shows "Essentials › Domestic Help · 30 Nov"
    When I go to February 2027
    Then the "Cleaning" row shows "Essentials › Domestic Help · 28 Feb"

  Scenario: A quarterly rule only shows up in its months
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category           | Repeats   | Day | Month   | Start date |
      | Tax  | Expense | 3000   | Housing › Property Tax | Quarterly | 15  | January | 2026-09-01 |
    When I open the "Cashflow" tab
    Then "Tax" is not listed under Upcoming
    When I go to October 2026
    Then "Tax" is listed under Upcoming
    When I go to January 2027
    Then "Tax" is listed under Upcoming
    When I go to February 2027
    Then "Tax" is not listed under Upcoming

  Scenario: A yearly rule only shows up in its month
    Given these recurring rules exist:
      | Name       | Type    | Amount | Sub-category                | Repeats | Day | Month   | Start date |
      | Life cover | Expense | 12000  | Protection › Life Insurance | Yearly  | 22  | January | 2026-09-01 |
    When I go to January 2027
    Then "Life cover" is listed under Upcoming
    When I go to December 2026
    Then "Life cover" is not listed under Upcoming

  Scenario: A paused rule plans nothing
    Given I have paused "Rent"
    When I open the "Cashflow" tab
    Then "Rent" is not listed under Upcoming
    When I go to September 2026
    Then "Rent" is not listed under Upcoming

  Scenario: A resumed rule shows up again
    Given I have paused "Rent"
    And I have resumed "Rent"
    When I open the "Cashflow" tab
    Then "Rent" is listed under Upcoming

  Scenario: A stopped rule plans nothing, past or future
    Given I have stopped "Rent"
    When I go to September 2026
    Then "Rent" is not listed under Upcoming
    When I go to March 2027
    Then "Rent" is not listed under Upcoming

  Scenario: A rule with an end date stops after it
    Given these recurring rules exist:
      | Name   | Type    | Amount | Sub-category        | Repeats | Day | Start date | End date   |
      | Course | Expense | 3000   | Lifestyle › Hobbies | Monthly | 10  | 2026-06-01 | 2026-10-31 |
    When I go to October 2026
    Then "Course" is listed under Upcoming
    When I tap "Next month"
    Then "Course" is not listed under Upcoming

  Scenario: A rule shows up in the month it starts
    Given these recurring rules exist:
      | Name      | Type    | Amount | Sub-category                   | Repeats | Day | Start date |
      | Broadband | Expense | 3500   | Essentials › Mobile & Internet | Monthly | 18  | 2026-11-07 |
    When I open the "Cashflow" tab
    Then the "Broadband" row shows "Essentials › Mobile & Internet · 18 Nov"

  Scenario: A rule that starts after its due day still shows up in its first month
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category              | Repeats | Day | Start date |
      | Gym  | Expense | 1500   | Lifestyle › Gym & Fitness | Monthly | 1   | 2026-11-07 |
    When I open the "Cashflow" tab
    Then the "Gym" row shows "Lifestyle › Gym & Fitness · 01 Nov"
    When I go to October 2026
    Then "Gym" is not listed under Upcoming

  # --- Revisions ---

  Scenario: A new amount applies from its start date, never before
    Given I have changed the amount of "Rent" to 25000 effective 1 February 2027
    When I go to January 2027
    Then the "Rent" row shows "− ₹24,000"
    When I go to February 2027
    Then the "Rent" row shows "− ₹25,000"
    And Upcoming lists "Rent" once

  Scenario: A change applies to the whole month it starts in
    Given I have changed the amount of "Rent" to 25000 effective 20 November 2026
    When I open the "Cashflow" tab
    Then the "Rent" row shows "− ₹25,000"
    And Upcoming lists "Rent" once
    When I go to October 2026
    Then the "Rent" row shows "− ₹24,000"

  Scenario Outline: Moving the due day never loses or doubles a month
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category              | Repeats | Day       | Start date |
      | Gym  | Expense | 1500   | Lifestyle › Gym & Fitness | Monthly | <old day> | 2026-09-01 |
    When I open the "Rules" tab
    And I tap the "Gym" rule row
    And I fill "Day of Month" with "<new day>"
    And I pick 10 November 2026 in "Start Date"
    And I tap "Save rule"
    And I open the "Cashflow" tab
    Then Upcoming lists "Gym" once
    And the "Gym" row shows "Lifestyle › Gym & Fitness · <shown>"

    Examples:
      | old day | new day | shown  |
      | 5       | 25      | 25 Nov |
      | 25      | 5       | 05 Nov |

  # --- Completing ---

  Scenario: Opening an occurrence offers to complete it
    When I open the "Cashflow" tab
    And I tap the "Rent" row
    Then a sheet titled "Rent" opens over the screen
    And I see "From recurring rule: Rent · v1"
    And I see a "Mark completed" button
    And I do not see a "Delete" button

  Scenario: An occurrence can't be edited without completing it
    When I open the "Cashflow" tab
    And I tap the "Rent" row
    And I fill "Amount" with "20000"
    And I tap "Mark completed"
    Then I see "Editing a planned occurrence isn’t supported yet — mark it Completed to save, or edit the recurring rule instead."
    And the sheet stays open

  Scenario: Completing an occurrence
    When I open the "Cashflow" tab
    And I tap the "Rent" row
    And I choose "Completed" for "Status"
    Then the "Planned amount" field shows "24000"
    And the "Actual amount" field shows "24000"
    When I fill "Actual amount" with "25000"
    And I tap "Mark completed"
    Then "Rent" is listed under Completed
    And "Rent" is not listed under Upcoming
    And the "Expenses" card shows "₹25,000" with "Planned ₹24,000"

  Scenario: A completed occurrence is a normal entry afterwards
    Given I have completed the November 2026 occurrence of "Rent"
    When I tap the "Rent" row
    Then I see a "Save changes" button and a "Delete" button

  Scenario: Completing one month leaves the other months planned
    Given I have completed the November 2026 occurrence of "Rent"
    When I tap "Next month"
    Then "Rent" is listed under Upcoming

  Scenario: Changing the rule never changes what was completed
    Given I have completed the October 2026 occurrence of "Rent"
    And I have changed the amount of "Rent" to 30000 effective 1 November 2026
    When I go to October 2026
    Then the "Rent" row shows "− ₹24,000"
    And "Rent" is listed under Completed
    And "Rent" is not listed under Upcoming
    When I go to November 2026
    Then the "Rent" row shows "− ₹30,000"

  Scenario: Undoing a completed occurrence keeps it in its month
    Given I have completed the November 2026 occurrence of "Rent"
    When I tap the "Rent" row
    And I choose "Planned" for "Status"
    And I tap "Save changes"
    Then Upcoming lists "Rent" once

  Scenario: Deleting a completed occurrence plans it again
    Given I have completed the November 2026 occurrence of "Rent"
    When I tap the "Rent" row
    And I tap "Delete"
    Then "Rent" is listed under Upcoming
    And "Rent" is not listed under Completed

  # --- Completed occurrences dated in another month ---

  Scenario: Completing an occurrence with a date in the next month
    When I open the "Cashflow" tab
    And I tap the "Rent" row
    And I choose "Completed" for "Status"
    And I pick 2 December 2026 in "Due Date"
    And I tap "Mark completed"
    Then "Rent" is not listed under Upcoming
    And "Rent" is not listed under Completed
    When I tap "Next month"
    Then "Rent" is listed under Completed
    And "Rent" is listed under Upcoming
    # December shows November's rent, paid late, and December's own rent, still to pay.

  Scenario: Moving a completed occurrence to another month
    Given I have completed the November 2026 occurrence of "Rent"
    When I tap the "Rent" row
    And I pick 2 December 2026 in "Due Date"
    And I tap "Save changes"
    Then "Rent" is not listed under Upcoming
    And "Rent" is not listed under Completed
    When I tap "Next month"
    Then "Rent" is listed under Completed
    And "Rent" is listed under Upcoming

  Scenario: Deleting a moved occurrence plans it again in its own month
    Given I have completed the November 2026 occurrence of "Rent" dated 2 December 2026
    When I go to December 2026
    And I tap the completed "Rent" row
    And I tap "Delete"
    Then Upcoming lists "Rent" once
    When I tap "Previous month"
    Then "Rent" is listed under Upcoming

  Scenario: An adhoc entry is unaffected by rules
    Given these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Plumber | Expense | 1500   | Housing › House Rent | 2026-11-08 | Planned |
    And I have stopped "Rent"
    When I open the "Cashflow" tab
    Then "Plumber" is listed under Upcoming

  # --- Skipped months (Build B) ---

  @build-b
  Scenario: Completing a month keeps earlier unpaid months as skipped
    When I go to November 2026
    And I tap the "Rent" row
    And I choose "Completed" for "Status"
    And I tap "Mark completed"
    And I go to September 2026
    Then "Rent" is listed under Completed
    And the "Rent" row shows "Skipped"
    And the "Rent" row shows "− ₹0"
    When I go to October 2026
    Then the "Rent" row shows "Skipped"

  @build-b
  Scenario: Paying ahead never skips a month that isn't due yet
    Given I have completed the December 2026 occurrence of "Rent"
    When I go to November 2026
    Then "Rent" is listed under Upcoming
    When I go to October 2026
    Then the "Rent" row shows "Skipped"

  @build-b
  Scenario: Skipping a month by hand
    When I open the "Cashflow" tab
    And I tap the "Rent" row
    And I tap "Skip this month"
    Then "Rent" is listed under Completed
    And "Rent" is not listed under Upcoming
    And the "Rent" row shows "Skipped"

  @build-b
  Scenario: Undoing a skip plans the month again
    Given I have skipped the November 2026 occurrence of "Rent"
    When I tap the completed "Rent" row
    And I tap "Undo skip"
    Then "Rent" is listed under Upcoming
    And "Rent" is not listed under Completed

  @build-b
  Scenario: A skipped month keeps the version that applied then
    Given I have completed the November 2026 occurrence of "Rent"
    And I have changed the amount of "Rent" to 25000 effective 1 December 2026
    When I go to September 2026
    And I tap the completed "Rent" row
    Then I see "From recurring rule: Rent · v1"

  @build-b
  Scenario: Pausing keeps past unpaid months as skipped
    Given I have paused "Rent"
    When I go to October 2026
    Then the "Rent" row shows "Skipped"
    When I go to November 2026
    Then "Rent" is not listed under Upcoming
    And "Rent" is not listed under Completed

  @build-b
  Scenario: Resuming keeps the months missed while paused as skipped
    Given I have paused "Rent"
    And today is 10 December 2026
    And I have resumed "Rent"
    When I go to November 2026
    Then the "Rent" row shows "Skipped"
    When I go to December 2026
    Then the "Rent" row shows "Skipped"
    When I go to January 2027
    Then "Rent" is listed under Upcoming

  @build-b
  Scenario: Stopping keeps past unpaid months as skipped
    Given I have stopped "Rent"
    When I go to October 2026
    Then the "Rent" row shows "Skipped"
    When I go to December 2026
    Then "Rent" is not listed under Upcoming

  @build-b
  Scenario: A month of a rule can be paid with several instruments
    Given these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
      | UPI          | GPay         |        |
    When I open the "Cashflow" tab
    And I tap the "Rent" row
    And I choose "Completed" for "Status"
    And I choose "HDFC Regalia ••4321" for "Paid with"
    And I tap "+ Add another instrument"
    And I fill "Amount 1" with "20000"
    And I choose "GPay" for "Paid with 2"
    And I fill "Amount 2" with "4000"
    And I tap "Mark completed"
    Then the "Rent" row shows "− ₹24,000"
    And the "Rent" row shows "Credit Card · HDFC Regalia ••4321 + 1 more"
