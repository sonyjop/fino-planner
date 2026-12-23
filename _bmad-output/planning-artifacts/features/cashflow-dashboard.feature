Feature: Cashflow dashboard
  As someone planning a month's money
  I want one screen that shows what's coming, what's done and where I'll end up
  So that I can see at a glance whether the month works out

  The home screen. It shows one month: income, expense and net-this-month cards side
  by side under the month selector, and the month's transactions split into Upcoming
  (still planned) and Completed. Rule occurrences appear here too, and a rule month
  that was skipped is listed under Completed (recurring-rules-materialization.feature).

  The screen has no title or tagline, so nothing sits above the month selector. The
  month selector and the three cards take about a fifth of the height and Upcoming and
  Completed share the rest equally. Each list has its own search box, which narrows
  that list only; the cards always add up the whole month.

  Background:
    Given today is 2 November 2026
    And I have unlocked the app

  # --- Month selection ---

  Scenario: The screen opens on the current month
    Then the month selector shows "November 2026"

  Scenario: Moving between months with the chevrons
    When I tap "Next month"
    Then the month selector shows "December 2026"
    When I tap "Previous month"
    And I tap "Previous month"
    Then the month selector shows "October 2026"

  Scenario: Moving across a year boundary
    Given I am viewing December 2026
    When I tap "Next month"
    Then the month selector shows "January 2027"

  Scenario: Jumping to any month with the date picker
    When I pick 15 March 2027 in "Jump to month"
    Then the month selector shows "March 2027"

  Scenario: Switching tabs keeps the month I picked
    Given I am viewing January 2027
    When I open the "Rules" tab
    And I open the "Cashflow" tab
    Then the month selector shows "January 2027"

  # --- Summary cards ---

  Scenario: Completed amounts are the big figure, planned is the subtext
    Given these transactions exist:
      | Title     | Type    | Amount | Sub-category                       | Date       | Status    |
      | Salary    | Income  | 50000  | Income › Salary                    | 2026-11-01 | Completed |
      | Freelance | Income  | 10000  | Income › Freelance/Business Income | 2026-11-20 | Planned   |
      | Grocery   | Expense | 6000   | Essentials › Grocery               | 2026-11-03 | Completed |
      | Rent      | Expense | 24000  | Housing › House Rent               | 2026-11-05 | Planned   |
    Then the "Income" card shows "₹50,000" with "Planned ₹10,000"
    And the "Expenses" card shows "₹6,000" with "Planned ₹24,000"
    # Planned adds up each row's planned amount. A row created directly as Completed
    # planned nothing, so it adds 0 to Planned (transactions.feature).

  Scenario: A planned row that was completed counts in both figures
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I complete "Rent" for 25000
    Then the "Expenses" card shows "₹25,000" with "Planned ₹24,000"

  Scenario: Net this month is where the month ends up
    Given these transactions exist:
      | Title     | Type    | Amount | Sub-category                       | Date       | Status    |
      | Salary    | Income  | 50000  | Income › Salary                    | 2026-11-01 | Completed |
      | Freelance | Income  | 10000  | Income › Freelance/Business Income | 2026-11-20 | Planned   |
      | Grocery   | Expense | 6000   | Essentials › Grocery               | 2026-11-03 | Completed |
      | Rent      | Expense | 24000  | Housing › House Rent               | 2026-11-05 | Planned   |
    Then the net this month is "₹30,000"
    # Completed rows count what was actually paid; planned rows count what is planned:
    # (50,000 + 10,000) − (6,000 + 24,000).

  Scenario: A month that spends more than it earns shows a negative balance
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    Then the net this month is "-₹24,000"

  Scenario: An empty month shows zeros and friendly empty sections
    Given I am viewing February 2027
    Then the net this month is "₹0"
    And the "Income" card shows "₹0" with "Planned ₹0"
    And the "Expenses" card shows "₹0" with "Planned ₹0"
    And I see "Nothing planned yet this month."
    And I see "Nothing completed yet this month."

  Scenario: The three cards sit side by side under the month selector
    Then the "Income" card, the "Expenses" card and the net this month are on one row
    And nothing sits above the month selector but the top of the screen

  Scenario: The cards take a fifth of the height and the two lists share the rest
    Given 3 planned transactions exist in November 2026
    Then the month selector and cards take about a fifth of the screen
    And Upcoming and Completed are the same height

  # --- Upcoming and Completed ---

  Scenario: Still-planned transactions are listed under Upcoming, soonest first
    Given these transactions exist:
      | Title     | Type    | Amount | Sub-category                   | Date       | Status  |
      | Broadband | Expense | 999    | Essentials › Mobile & Internet | 2026-11-20 | Planned |
      | Rent      | Expense | 24000  | Housing › House Rent           | 2026-11-05 | Planned |
    Then Upcoming lists "Rent", "Broadband" in that order
    And I see "Nothing completed yet this month."

  Scenario: Completed transactions are listed under Completed, latest first
    Given these transactions exist:
      | Title    | Type    | Amount | Sub-category                    | Date       | Status    |
      | Grocery  | Expense | 6000   | Essentials › Grocery            | 2026-11-03 | Completed |
      | Pharmacy | Expense | 300    | Essentials › Medical & Pharmacy | 2026-11-12 | Completed |
    Then Completed lists "Pharmacy", "Grocery" in that order
    And I see "Nothing planned yet this month."

  Scenario: A short window still leaves room to see the rows
    Given I am using a short, wide window
    And these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status    |
      | Grocery | Expense | 1000   | Essentials › Grocery | 2026-11-03 | Completed |
      | Rent    | Expense | 2000   | Housing › House Rent | 2026-11-05 | Completed |
    Then the Completed list has room for at least 1 row

  Scenario: A transaction row shows what, where, when and how much
    Given these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
    And these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  | Paid with           |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned | HDFC Regalia ••4321 |
    Then the "Rent" row shows "Housing › House Rent · 05 Nov"
    And the "Rent" row shows "− ₹24,000"
    And the "Rent" row shows "Credit Card · HDFC Regalia ••4321"

  Scenario: Income is shown with a plus, expense with a minus
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category         | Date       | Status    |
      | Salary | Income  | 50000  | Income › Salary      | 2026-11-01 | Completed |
      | Rent   | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned   |
    Then the "Salary" row shows "+ ₹50,000"
    And the "Rent" row shows "− ₹24,000"

  Scenario: A completed row shows what was actually paid
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I complete "Rent" for 25000
    Then the "Rent" row shows "− ₹25,000"

  Scenario: A skipped month shows ₹0 and counts in Planned only
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-11-01 |
    And I have skipped the November 2026 occurrence of "Rent"
    Then "Rent" is listed under Completed
    And the "Rent" row shows "Skipped"
    And the "Rent" row shows "− ₹0"
    And the "Expenses" card shows "₹0" with "Planned ₹24,000"
    And the net this month is "₹0"

  Scenario: Tapping a row opens it for editing
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I tap the "Rent" row
    Then a sheet titled "Rent" opens over the screen

  Scenario: Only the selected month's transactions are shown
    Given these transactions exist:
      | Title    | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent     | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
      | Dec rent | Expense | 24000  | Housing › House Rent | 2026-12-05 | Planned |
    Then "Rent" is listed under Upcoming
    And "Dec rent" is not listed under Upcoming
    When I tap "Next month"
    Then "Dec rent" is listed under Upcoming

  Scenario: Upcoming and Completed scroll on their own
    Given 12 planned transactions exist in November 2026
    Then the Upcoming list scrolls on its own
    And scrolling it does not move the month selector or the net this month
    And the Cashflow screen itself does not scroll

  Scenario: Both lists fit the screen, clear of the add button
    Given 8 planned transactions exist in November 2026
    And these transactions exist:
      | Title    | Type    | Amount | Sub-category         | Date       | Status    |
      | Grocery  | Expense | 6000   | Essentials › Grocery | 2026-11-03 | Completed |
      | Pharmacy | Expense | 300    | Essentials › Grocery | 2026-11-04 | Completed |
      | Fuel     | Expense | 2000   | Essentials › Grocery | 2026-11-06 | Completed |
    Then the Cashflow screen itself does not scroll
    And the add button covers neither list

  # --- Search ---

  Scenario: Searching Upcoming narrows only Upcoming
    Given these transactions exist:
      | Title    | Type    | Amount | Sub-category         | Date       | Status    |
      | Rent     | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned   |
      | Broadband | Expense | 800    | Essentials › Grocery | 2026-11-08 | Planned   |
      | Rent top | Expense | 500    | Essentials › Grocery | 2026-11-09 | Completed |
      | Grocery  | Expense | 6000   | Essentials › Grocery | 2026-11-03 | Completed |
    When I search Upcoming for "rent"
    Then Upcoming lists "Rent"
    And Completed lists "Rent top", "Grocery" in that order

  Scenario: Searching Completed narrows only Completed
    Given these transactions exist:
      | Title    | Type    | Amount | Sub-category         | Date       | Status    |
      | Rent     | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned   |
      | Grocery  | Expense | 6000   | Essentials › Grocery | 2026-11-03 | Completed |
      | Pharmacy | Expense | 300    | Essentials › Grocery | 2026-11-04 | Completed |
    When I search Completed for "pharm"
    Then Completed lists "Pharmacy"
    And Upcoming lists "Rent"

  Scenario: A search also matches the category and sub-category
    Given these transactions exist:
      | Title    | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent     | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
      | Cylinder | Expense | 900    | Essentials › Grocery | 2026-11-06 | Planned |
    When I search Upcoming for "housing"
    Then Upcoming lists "Rent"
    When I search Upcoming for "groc"
    Then Upcoming lists "Cylinder"

  Scenario: A search with no match says so, and clearing it brings the rows back
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I search Upcoming for "zzz"
    Then I see "No matches."
    When I clear the Upcoming search
    Then Upcoming lists "Rent"

  Scenario: Searching does not change the cards
    Given these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent    | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
      | Grocery | Expense | 6000   | Essentials › Grocery | 2026-11-03 | Planned |
    When I search Upcoming for "rent"
    Then the "Expenses" card shows "₹0" with "Planned ₹30,000"

  Scenario: Adding a transaction from the plus button
    When I tap "Add transaction"
    Then a sheet titled "Add transaction" opens over the screen
