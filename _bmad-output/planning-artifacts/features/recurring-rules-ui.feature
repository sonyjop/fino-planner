Feature: Recurring rules screen
  As someone with regular bills and income
  I want to see all my recurring rules, find one quickly and check its history
  So that I trust what the app plans for me

  Lists the latest version of every rule, with search and status filters. Each rule
  opens in a sheet that also shows its earlier versions, read-only, with the dates each
  one applied. A status is Active, Paused, Stopped, or Inactive once the rule's end date
  has passed. (architecture.md §2.4)
  (recurring-rules-lifecycle.feature covers creating and changing rules.)

  Background:
    Given today is 2 November 2026
    And I have unlocked the app

  Scenario: An empty rules screen
    When I open the "Rules" tab
    Then I see the "Recurring Rules" screen
    And I see "No rules match here yet."
    And I see a "Search rules" field
    And I see a "+ Add recurring rule" button

  Scenario: A rule row shows the rule at a glance
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I open the "Rules" tab
    Then the "Rent" rule row shows "v1"
    And the "Rent" rule row shows "₹24,000"
    And the "Rent" rule row shows "Housing › House Rent · Monthly · 5th"
    And the "Rent" rule row shows status "Active"
    And the "Rent" rule row shows "Last: Never · Next: 05 Nov 2026"

  Scenario Outline: Each cadence is described in words
    Given these recurring rules exist:
      | Name   | Type    | Amount | Sub-category   | Repeats   | Day   | Month   | Start date |
      | <name> | Expense | 1000   | <sub-category> | <repeats> | <day> | <month> | 2026-09-01 |
    When I open the "Rules" tab
    Then the "<name>" rule row shows "<schedule>"

    Examples:
      | name      | sub-category                            | repeats   | day | month   | schedule                                                |
      | Netflix   | Lifestyle › OTT/Streaming Subscriptions | Monthly   | 1   |         | Lifestyle › OTT/Streaming Subscriptions · Monthly · 1st |
      | Tax       | Housing › Property Tax                  | Quarterly | 15  | April   | Housing › Property Tax · Quarterly from Apr · 15th      |
      | Insurance | Protection › Life Insurance             | Yearly    | 22  | January | Protection › Life Insurance · Yearly · 22nd Jan         |

  Scenario: The version number is visible at a glance
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have changed the amount of "Rent" to 25000
    When I open the "Rules" tab
    Then the "Rent" rule row shows "v2"
    When I tap the "Rent" rule row
    Then a sheet titled "Edit recurring rule · v2" opens over the screen

  Scenario: Searching rules by name
    Given these recurring rules exist:
      | Name    | Type    | Amount | Sub-category                            | Repeats | Day | Start date |
      | Rent    | Expense | 24000  | Housing › House Rent                    | Monthly | 5   | 2026-09-01 |
      | Netflix | Expense | 649    | Lifestyle › OTT/Streaming Subscriptions | Monthly | 1   | 2026-09-01 |
    When I open the "Rules" tab
    And I fill "Search rules" with "net"
    Then the rules list shows only "Netflix"
    When I fill "Search rules" with "zzz"
    Then I see "No rules match here yet."

  Scenario: Filter chips show how many rules have each status
    Given these recurring rules exist:
      | Name    | Type    | Amount | Sub-category                            | Repeats | Day | Start date |
      | Rent    | Expense | 24000  | Housing › House Rent                    | Monthly | 5   | 2026-09-01 |
      | Netflix | Expense | 649    | Lifestyle › OTT/Streaming Subscriptions | Monthly | 1   | 2026-09-01 |
      | Gym     | Expense | 1500   | Lifestyle › Gym & Fitness               | Monthly | 10  | 2026-09-01 |
    And I have paused "Netflix"
    And I have stopped "Gym"
    When I open the "Rules" tab
    Then the filter chips read "All 3", "Active 1", "Paused 1", "Stopped 1", "Inactive 0"
    And the filter chips all show without scrolling sideways

  Scenario Outline: Filtering by status
    Given these recurring rules exist:
      | Name    | Type    | Amount | Sub-category                            | Repeats | Day | Start date | End date   |
      | Rent    | Expense | 24000  | Housing › House Rent                    | Monthly | 5   | 2026-09-01 |            |
      | Netflix | Expense | 649    | Lifestyle › OTT/Streaming Subscriptions | Monthly | 1   | 2026-09-01 |            |
      | Gym     | Expense | 1500   | Lifestyle › Gym & Fitness               | Monthly | 10  | 2026-09-01 |            |
      | Course  | Expense | 3000   | Lifestyle › Hobbies                     | Monthly | 10  | 2026-06-01 | 2026-10-31 |
    And I have paused "Netflix"
    And I have stopped "Gym"
    When I open the "Rules" tab
    And I tap the "<chip>" filter chip
    Then the rules list shows only "<rule>"

    Examples:
      | chip      | rule    |
      | Active    | Rent    |
      | Paused    | Netflix |
      | Stopped   | Gym     |
      | Inactive  | Course  |

  Scenario: Search and a filter work together
    Given these recurring rules exist:
      | Name     | Type    | Amount | Sub-category                 | Repeats | Day | Start date |
      | Rent     | Expense | 24000  | Housing › House Rent         | Monthly | 5   | 2026-09-01 |
      | Rent car | Expense | 3000   | Transport › Cab/Ride-hailing | Monthly | 8   | 2026-09-01 |
    And I have paused "Rent car"
    When I open the "Rules" tab
    And I tap the "Active" filter chip
    And I fill "Search rules" with "rent"
    Then the rules list shows only "Rent"

  Scenario: Superseded versions never appear in the list
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have changed the amount of "Rent" to 25000
    When I open the "Rules" tab
    Then the rules list shows "Rent" once, as "v2"
    And there is no "Deprecated" filter chip
    # Only a rule's latest version is listed. An older version is visible only in that
    # rule's history.

  Scenario: Seeing when a rule last ran and is next due
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have completed the October 2026 occurrence of "Rent"
    When I open the "Rules" tab
    Then the "Rent" rule row shows "Last: 05 Oct 2026 · Next: 05 Nov 2026"
    When I tap the "Rent" rule row
    Then I see "Last executed: 05 Oct 2026 · Next due: 05 Nov 2026"

  Scenario: The next due date skips a month that's already recorded
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have completed the November 2026 occurrence of "Rent"
    When I open the "Rules" tab
    Then the "Rent" rule row shows "Last: 05 Nov 2026 · Next: 05 Dec 2026"

  Scenario: A rule that isn't active has no next due date
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have paused "Rent"
    When I open the "Rules" tab
    Then the "Rent" rule row shows "Last: Never · Next: —"

  Scenario: Opening a rule shows its status
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    When I open the "Rules" tab
    And I tap the "Rent" rule row
    Then I see "Rule is active"
    And I see a "Pause" button

  Scenario: Browsing earlier versions, read-only
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-09-01 |
    And I have changed the amount of "Rent" to 25000 effective 1 December 2026
    When I open the "Rules" tab
    And I tap the "Rent" rule row
    Then I see "1 previous version"
    When I tap "1 previous version"
    Then I see "v1 · ₹24,000"
    When I tap "v1 · ₹24,000"
    Then a sheet titled "Version 1 — read only" opens over the screen
    And I see "₹24,000"
    And I see "01 Sep 2026 – 30 Nov 2026"
    And there are no fields to edit and no "Save rule" or "Delete rule" button
    When I tap "← Back to current version"
    Then a sheet titled "Edit recurring rule · v2" opens over the screen

  Scenario: Adding a rule from the rules screen
    When I open the "Rules" tab
    And I tap "+ Add recurring rule"
    Then a sheet titled "Add recurring rule" opens over the screen
