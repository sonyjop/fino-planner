Feature: Exporting and importing my data
  As someone who keeps their finances in finoPlanner
  I want to save everything to a file and bring it back
  So that I can start over, for example when I can't remember my passphrase, without losing my records

  Settings holds both. Export saves every transaction, rule, category and payment mode into
  one file; import replaces everything on the device with the contents of such a file. The
  file is plain text, not encrypted, so it can be read anywhere: the screen says so. Nothing
  is written until the whole file has been checked, and an import asks twice before it
  replaces anything. What the app holds is encrypted again with the passphrase of the device
  that imports it.

  Because the app can only read its data while it is unlocked, an export has to be made
  beforehand: it can't be made after the passphrase has been forgotten. Settings shows when
  the last one was made.

  Background:
    Given today is 2 November 2026
    And I have unlocked the app

  Scenario: Settings explains export and import
    When I open the "Settings" tab
    Then I see "Export data"
    And I see "Import data"
    And I see "The file is not encrypted: anyone who gets it can read your finances."
    And I see "Never exported"

  Scenario: Exporting saves one file with everything in the clear
    Given these transactions exist:
      | Title  | Type    | Amount  | Sub-category         | Date       | Status  |
      | Rent   | Expense | 24000.5 | Housing › House Rent | 2026-11-05 | Planned |
      | Salary | Income  | 50000   | Income › Salary      | 2026-11-01 | Completed |
    When I open the "Settings" tab
    And I export my data
    Then a file named "finoPlanner-export-2026-11-02.json" is saved
    And the file holds 2 transactions and is not encrypted
    And I see "Last exported 2 Nov 2026"

  Scenario: Importing brings back what was exported and drops what came after
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    And I export my data
    And I add a planned expense "Extra" of 500 in "Essentials › Grocery" on 6 November 2026
    And I open the "Settings" tab
    And I import the exported file
    Then I see "Restored 1 transaction"
    When I open the "Cashflow" tab
    Then "Rent" is listed under Upcoming
    And "Extra" is not listed under Upcoming
    And the "Expenses" card shows "₹0" with "Planned ₹24,000"

  Scenario: Importing asks twice before it replaces anything
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    And I export my data
    And I add a planned expense "Extra" of 500 in "Essentials › Grocery" on 6 November 2026
    And I open the "Settings" tab
    And I choose the exported file
    Then I see "holds 1 transaction, 0 recurring rules"
    And I see "can’t be undone"
    When I tap "Replace everything"
    Then I see a "Replace permanently" button
    When I open the "Cashflow" tab
    Then "Extra" is listed under Upcoming

  Scenario: Rules and categories are restored too
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-11-01 |
    When I open the "Settings" tab
    And I export my data
    And I add a monthly rule "Gym" of 1000
    And I open the "Settings" tab
    And I import the exported file
    And I open the "Rules" tab
    Then the rules list shows only "Rent"

  Scenario: Imported data is protected again by this device's passphrase
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    And I export my data
    And I import the exported file
    And I reload the page and unlock the app
    Then "Rent" is listed under Upcoming

  Scenario: A file that isn't a finoPlanner export is refused
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    And I import a file containing "hello"
    Then I see "This isn’t a finoPlanner export file."
    And I do not see a "Replace everything" button
    When I open the "Cashflow" tab
    Then "Rent" is listed under Upcoming

  Scenario: A file from a newer version is refused
    When I open the "Settings" tab
    And I export my data
    And I import the exported file as if made by a newer version
    Then I see "This file was made by a newer version of finoPlanner. Update the app and try again."

  Scenario: A damaged file is refused and says where
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    And I export my data
    And I import the exported file with a damaged transaction
    Then I see "This file can’t be read: transaction 1 is not valid."
    And I do not see a "Replace everything" button
