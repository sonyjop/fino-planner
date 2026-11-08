Feature: Annual summary
  As someone planning a whole financial year
  I want to see how much is planned for the year and how much I've committed so far
  So that I can judge the year as a whole, month by month and category by category

  The fourth tab, "Summary". It covers one financial year, April to March.
  - Planned   = the planned amount of every rule occurrence and every saved entry,
                whether still planned or completed. An entry created directly as
                completed planned nothing, so it adds 0.
  - Committed = the actual amount of completed entries only.
  - Net       = income minus expense, for planned and for committed separately.
  Each occurrence counts once, in the month its completed row is dated (or the month
  the rule scheduled it, while still planned). Figures update after every change,
  without reloading. (architecture.md §2.5, §7)

  Background:
    Given today is 2 November 2026
    And I have unlocked the app

  # --- Financial year selection ---

  Scenario: The screen opens on the current financial year
    When I open the "Summary" tab
    Then I see the "Annual Summary" screen
    And the year selector shows "FY 2026–27"
    And the monthwise table runs from "Apr 2026" to "Mar 2027"

  Scenario: January to March belong to the year that started the April before
    Given today is 15 February 2027
    When I open the "Summary" tab
    Then the year selector shows "FY 2026–27"

  Scenario: April starts a new financial year
    Given today is 1 April 2027
    When I open the "Summary" tab
    Then the year selector shows "FY 2027–28"

  Scenario: Moving between financial years with the chevrons
    When I open the "Summary" tab
    And I tap "Next year"
    Then the year selector shows "FY 2027–28"
    And the monthwise table runs from "Apr 2027" to "Mar 2028"
    When I tap "Previous year"
    And I tap "Previous year"
    Then the year selector shows "FY 2025–26"

  Scenario: Switching tabs keeps the year I picked
    When I open the "Summary" tab
    And I tap "Next year"
    And I open the "Cashflow" tab
    And I open the "Summary" tab
    Then the year selector shows "FY 2027–28"

  # --- What counts as planned and committed ---

  Scenario: A rule's occurrences count as planned in every month they fall in
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    When I open the "Summary" tab
    Then the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹12,000 | ₹0        |
    And every month row shows expense planned 1,000 and done 0

  Scenario: A saved planned entry counts as planned only
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category         | Date       | Status  |
      | Repair | Expense | 5000   | Housing › House Rent | 2026-06-10 | Planned |
    When I open the "Summary" tab
    Then the "Jun 2026" row shows expense planned 5,000 and done 0
    And the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹5,000  | ₹0        |

  Scenario Outline: A completed rule occurrence counts once: the plan as planned, the payment as committed
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    And I have completed the July 2026 occurrence of "Rent" for <actual>
    When I open the "Summary" tab
    Then the "Jul 2026" row shows expense planned 1,000 and done <actual>
    And the yearly totals show:
      |         | Planned | Committed   |
      | Expense | ₹12,000 | <committed> |

    Examples:
      | actual | committed |
      | 800    | ₹800      |
      | 1,200  | ₹1,200    |

  Scenario: An entry created directly as completed counts as committed only
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category         | Date       | Status    |
      | Repair | Expense | 3000   | Housing › House Rent | 2026-10-10 | Completed |
    When I open the "Summary" tab
    Then the "Oct 2026" row shows expense planned 0 and done 3,000

  Scenario: Moving an entry back to planned removes it from committed only
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category         | Date       | Status  |
      | Repair | Expense | 2000   | Housing › House Rent | 2026-11-10 | Planned |
    And I have completed "Repair" for 2000
    And I have moved "Repair" back to planned
    When I open the "Summary" tab
    Then the "Nov 2026" row shows expense planned 2,000 and done 0

  Scenario: A past occurrence that was never completed still counts as planned
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    When I open the "Summary" tab
    Then the "May 2026" row shows expense planned 1,000 and done 0

  Scenario: Paused and stopped rules plan nothing
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category              | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent      | Monthly | 5   | 2026-11-03 |
      | Gym  | Expense | 1500   | Lifestyle › Gym & Fitness | Monthly | 10  | 2026-11-03 |
    And I have paused "Rent"
    And I have stopped "Gym"
    When I open the "Summary" tab
    Then the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹0      | ₹0        |

  Scenario: A rule that starts and ends mid-year counts only its own months
    Given these recurring rules exist:
      | Name   | Type    | Amount | Sub-category        | Repeats | Day | Start date | End date   |
      | Course | Expense | 1000   | Lifestyle › Hobbies | Monthly | 10  | 2026-09-01 | 2026-12-31 |
    When I open the "Summary" tab
    Then the "Aug 2026" row shows expense planned 0 and done 0
    And the "Sep 2026" row shows expense planned 1,000 and done 0
    And the "Dec 2026" row shows expense planned 1,000 and done 0
    And the "Jan 2027" row shows expense planned 0 and done 0
    And the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹4,000  | ₹0        |

  Scenario: A changed amount counts from its effective month, never twice
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    And I have changed the amount of "Rent" to 1100 effective 1 October 2026
    When I open the "Summary" tab
    Then the "Sep 2026" row shows expense planned 1,000 and done 0
    And the "Oct 2026" row shows expense planned 1,100 and done 0
    And the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹12,600 | ₹0        |

  Scenario: Quarterly and yearly rules count only in the months they fall in
    Given these recurring rules exist:
      | Name       | Type    | Amount | Sub-category                | Repeats   | Day | Month   | Start date |
      | Tax        | Expense | 3000   | Housing › Property Tax      | Quarterly | 15  | April   | 2026-01-01 |
      | Life cover | Expense | 12000  | Protection › Life Insurance | Yearly    | 22  | January | 2026-01-01 |
    When I open the "Summary" tab
    Then the months with planned expense are exactly:
      | Month    | Planned |
      | Apr 2026 | 3,000   |
      | Jul 2026 | 3,000   |
      | Oct 2026 | 3,000   |
      | Jan 2027 | 15,000  |

  Scenario: Entries count in the month and year of their date
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Last  | Expense | 400    | Housing › House Rent | 2027-03-31 | Planned |
      | First | Expense | 600    | Housing › House Rent | 2027-04-01 | Planned |
    When I open the "Summary" tab
    Then the "Mar 2027" row shows expense planned 400 and done 0
    When I tap "Next year"
    Then the "Apr 2027" row shows expense planned 600 and done 0

  Scenario: An occurrence completed with a date in the next month counts there
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    And I have completed the November 2026 occurrence of "Rent" dated 2 December 2026
    When I open the "Summary" tab
    Then the "Nov 2026" row shows expense planned 0 and done 0
    And the "Dec 2026" row shows expense planned 2,000 and done 1,000
    And the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹12,000 | ₹1,000    |

  Scenario: An occurrence completed into the next financial year counts there
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    And I have completed the March 2027 occurrence of "Rent" dated 2 April 2027
    When I open the "Summary" tab
    Then the "Mar 2027" row shows expense planned 0 and done 0
    And the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹11,000 | ₹0        |
    When I tap "Next year"
    Then the "Apr 2027" row shows expense planned 2,000 and done 1,000

  @build-b
  Scenario: A skipped month counts as planned, never as committed
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    And I have skipped the November 2026 occurrence of "Rent"
    When I open the "Summary" tab
    Then the "Nov 2026" row shows expense planned 1,000 and done 0

  @build-b
  Scenario: Pausing a rule keeps its past months as skipped, still counted as planned
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    And I have paused "Rent"
    When I open the "Summary" tab
    Then the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹7,000  | ₹0        |
    # April to October fell due before today and were never paid: they are kept as
    # skipped. November onward is paused, so nothing is planned.

  # --- Yearly figure ---

  Scenario: The yearly totals card
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category         | Date       | Status    |
      | Salary | Income  | 50000  | Income › Salary      | 2026-11-01 | Completed |
      | Bonus  | Income  | 20000  | Income › Salary      | 2027-03-01 | Planned   |
      | Rent   | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned   |
    And I have completed "Rent" for 24000
    When I open the "Summary" tab
    Then the yearly totals show:
      |         | Planned | Committed |
      | Income  | ₹20,000 | ₹50,000   |
      | Expense | ₹24,000 | ₹24,000   |
      | Net     | -₹4,000 | ₹26,000   |

  Scenario: The yearly totals equal the sum of the months
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 1000   | Housing › House Rent | Monthly | 5   | 2026-01-01 |
    And these transactions exist:
      | Title  | Type   | Amount | Sub-category    | Date       | Status    |
      | Salary | Income | 50000  | Income › Salary | 2026-11-01 | Completed |
    When I open the "Summary" tab
    Then the "FY total" row matches the yearly totals card
    And the "FY total" row equals the sum of the twelve month rows

  Scenario: A negative net stands out
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Summary" tab
    Then the yearly totals show:
      |     | Planned  | Committed |
      | Net | -₹24,000 | ₹0        |
    And the planned net is shown in the expense colour

  # --- Monthwise split ---

  Scenario: The monthwise table lists the twelve months in financial-year order
    When I open the "Summary" tab
    Then I see "Month by month"
    And the monthwise table rows are "Apr 2026", "May 2026", "Jun 2026", "Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026", "Jan 2027", "Feb 2027", "Mar 2027" and "FY total"
    And the monthwise table has columns "Income", "Expense" and "Net", each split into "Plan" and "Done"

  Scenario: Months with nothing in them still appear, with zeros
    When I open the "Summary" tab
    Then the "Feb 2027" row shows expense planned 0 and done 0
    And the "Feb 2027" row shows income planned 0 and done 0

  Scenario: The current month is highlighted
    When I open the "Summary" tab
    Then the "Nov 2026" row is highlighted as the current month
    And no other month row is highlighted

  Scenario: No month is highlighted in another financial year
    When I open the "Summary" tab
    And I tap "Next year"
    Then no month row is highlighted

  Scenario: Tapping a month opens it in Cashflow
    When I open the "Summary" tab
    And I tap the "Aug 2026" row
    Then I see the "Cashflow" screen
    And the month selector shows "August 2026"

  Scenario: Table amounts are short and tidy
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | A     | Expense | 800    | Housing › House Rent | 2026-04-10 | Planned |
      | B     | Expense | 1000   | Housing › House Rent | 2026-05-10 | Planned |
      | C     | Expense | 1200   | Housing › House Rent | 2026-06-10 | Planned |
      | D     | Expense | 120000 | Housing › House Rent | 2026-07-10 | Planned |
    When I open the "Summary" tab
    Then the "Apr 2026" row shows "₹800" for expense planned
    And the "May 2026" row shows "₹1K" for expense planned
    And the "Jun 2026" row shows "₹1.2K" for expense planned
    And the "Jul 2026" row shows "₹1.2L" for expense planned
    And the "Aug 2026" row shows "₹0" for expense planned
    # Compact amounts never show a pointless ".0".

  Scenario: The monthwise table fits a phone screen
    Given I am using a phone-sized screen
    When I open the "Summary" tab
    Then the page does not scroll sideways
    And the monthwise table scrolls sideways on its own
    And the month column stays visible while it does

  # --- Category split ---

  Scenario: The category tables
    Given these transactions exist:
      | Title   | Type    | Amount | Sub-category                  | Date       | Status    |
      | Salary  | Income  | 50000  | Income › Salary               | 2026-11-01 | Completed |
      | Rent    | Expense | 24000  | Housing › House Rent          | 2026-11-05 | Planned   |
      | Upkeep  | Expense | 6000   | Housing › Society Maintenance | 2026-11-06 | Planned   |
      | Grocery | Expense | 10000  | Essentials › Grocery          | 2026-11-03 | Planned   |
    When I open the "Summary" tab
    Then I see "By category"
    And the Income category table shows:
      | Category | Planned | Committed | Share |
      | Income   | 0       | 50,000    | 0%    |
      | Total    | 0       | 50,000    |       |
    And the Expense category table shows:
      | Category   | Planned | Committed | Share |
      | Housing    | 30,000  | 0         | 75%   |
      | Essentials | 10,000  | 0         | 25%   |
      | Total      | 40,000  | 0         |       |
    # A category adds up all its sub-categories; rows run from the largest planned amount.

  Scenario: Section totals match the yearly totals
    Given these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status    |
      | Salary  | Income  | 50000  | Income › Salary      | 2026-11-01 | Completed |
      | Rent    | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned   |
      | Grocery | Expense | 10000  | Essentials › Grocery | 2026-11-03 | Completed |
    When I open the "Summary" tab
    Then the Income category total matches the yearly income totals
    And the Expense category total matches the yearly expense totals

  Scenario: Categories with nothing in the year are left out
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Summary" tab
    Then the Expense category table lists only "Housing"
    And I do not see an Income category table

  Scenario: An archived category still shows for the years it was used
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category     | Date       | Status    |
      | Petrol | Expense | 3000   | Transport › Fuel | 2026-11-01 | Completed |
    And I have archived the category "Transport"
    When I open the "Summary" tab
    Then the Expense category table shows "Transport" with its icon and colour

  Scenario: A category uses its current Master Data name and colour
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category     | Date       | Status    |
      | Petrol | Expense | 3000   | Transport › Fuel | 2026-11-01 | Completed |
    And I have renamed the category "Transport" to "Travel"
    When I open the "Summary" tab
    Then the Expense category table shows "Travel"
    And the Expense category table does not show "Transport"

  @unit
  Scenario: An amount whose sub-category is missing is still counted
    Given a transaction refers to a sub-category that doesn't exist
    Then its amount appears in an "Uncategorised" row
    And the section totals still match the yearly totals

  # --- Empty and loading states ---

  Scenario: A financial year with nothing in it
    When I open the "Summary" tab
    Then the yearly totals show:
      |         | Planned | Committed |
      | Income  | ₹0      | ₹0        |
      | Expense | ₹0      | ₹0        |
      | Net     | ₹0      | ₹0        |
    And every month row shows expense planned 0 and done 0
    And I see "Nothing planned for this year yet"

  Scenario: Figures follow changes made elsewhere, without reloading
    When I open the "Summary" tab
    Then the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹0      | ₹0        |
    When I open the "Cashflow" tab
    And I add a planned expense "Rent" of 24000 in "Housing › House Rent" on 5 November 2026
    And I open the "Summary" tab
    Then the yearly totals show:
      |         | Planned | Committed |
      | Expense | ₹24,000 | ₹0        |
