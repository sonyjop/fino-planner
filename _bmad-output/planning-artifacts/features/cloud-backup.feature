Feature: Backing up to my account
  As someone who signs in to finoPlanner
  I want every change saved to my cloud account as I make it
  So that losing or resetting my phone doesn't lose my records

  Each save is queued in the same step that stores it, and uploaded to the account while the
  app is unlocked, signed in and online. What is uploaded is the whole record encrypted with
  the passphrase's key, so the cloud holds identifiers and times but no titles, amounts,
  categories or dates. Saving never waits for the network. Settings shows how the backup is
  doing and has "Sync now". This is a backup: nothing is downloaded or merged yet.
  The scenarios run against a stand-in for the cloud, which a test can't reach.
  (architecture.md §5, §10)

  Background:
    Given today is 2 November 2026
    And I have unlocked the app
    And everything so far has been backed up

  Scenario: Settings shows the backup state
    When I open the "Settings" tab
    Then I see "Cloud backup"
    And I see "Backed up"
    And I see a "Sync now" button

  Scenario: A saved transaction is uploaded, encrypted
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    Then I see "Backed up"
    And the cloud holds 1 transaction
    And the cloud copies show no title, amount or category

  Scenario: Editing a transaction replaces its cloud copy
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And the cloud holds 1 transaction
    When I tap the "Rent" row
    And I fill "Amount" with "25000"
    And I tap "Save"
    Then the cloud holds 1 transaction
    And the cloud copy has been replaced

  Scenario: Deleting a transaction leaves a deletion marker
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And the cloud holds 1 transaction
    When I tap the "Rent" row
    And I tap "Delete"
    And I tap "Delete permanently"
    Then the cloud holds 1 deleted record
    And the cloud holds 0 transactions

  Scenario: A rule is uploaded as one record with its versions
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category         | Repeats | Day | Start date |
      | Rent | Expense | 24000  | Housing › House Rent | Monthly | 5   | 2026-11-01 |
    Then the cloud holds 1 rule
    And the cloud copies show no title, amount or category

  Scenario: Master Data changes are uploaded too
    Given the cloud holds the starter categories
    And these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
    Then a cloud copy of the Master Data has been replaced

  Scenario: Changes made offline wait and upload when the connection returns
    Given the internet is down
    And these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent    | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
      | Grocery | Expense | 6000   | Essentials › Grocery | 2026-11-03 | Planned |
    When I open the "Settings" tab
    Then I see "Offline"
    And I see "changes waiting"
    And the cloud holds 0 transactions
    When the internet is back
    Then I see "Backed up"
    And the cloud holds 2 transactions

  Scenario: Sync now retries straight away
    Given the internet is down
    And these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    And the internet is back
    And I tap "Sync now"
    Then I see "Backed up"
    And the cloud holds 1 transaction

  # A saved change also stamps its category or instrument as used, so one save can queue two uploads.

  Scenario: A cloud that refuses access is reported and the app keeps working
    Given the account's cloud storage refuses access
    And these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    Then I see "The cloud storage refused access. The rules may not be published yet."
    And I see "changes waiting"
    When I open the "Cashflow" tab
    Then "Rent" is listed under Upcoming

  Scenario: Without a sign-in the changes wait
    Given I am no longer signed in
    And these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    Then I see "Sign in to back up your data"
    And I see "changes waiting"
    When I tap "Sign in again"
    Then I see "Backed up"
    And the cloud holds 1 transaction

  Scenario: Data from before the backup existed is uploaded once
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And the cloud has been emptied and the backup forgotten
    When I reload the page and unlock the app
    And I open the "Settings" tab
    Then I see "Backed up"
    And the cloud holds 1 transaction

  Scenario: Importing a file brings the cloud copy in line
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When I open the "Settings" tab
    And I export my data
    And I add a planned expense "Extra" of 500 in "Essentials › Grocery" on 6 November 2026
    And everything so far has been backed up
    And I open the "Settings" tab
    And I import the exported file
    Then I see "Backed up"
    And the cloud holds 1 transaction
    And the cloud holds 1 deleted record

  Scenario: A change that was waiting when the app locked uploads after unlocking
    Given the internet is down
    And these transactions exist:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When 10 minutes pass without a tap
    Then I see "Enter your passphrase to continue."
    When the internet is back
    And I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then the cloud holds 1 transaction
