Feature: Local passphrase lock
  As the only user of finoPlanner on this device
  I want my data locked behind a passphrase
  So that nobody who opens the browser can read my finances

  All data is encrypted at rest. The key lives only in memory for the session, so
  every reload locks the app again. There is no recovery. (architecture.md §8)

  Background:
    Given today is 2 November 2026

  Scenario: First run asks me to create a passphrase
    Given no passphrase has been set on this device
    When I open the app
    Then I see "finoPlanner"
    And I see "Set a passphrase to secure your data on this device."
    And I see a "Passphrase" field and a "Confirm passphrase" field
    And I see "There is no recovery for this passphrase — losing it means losing locally stored data."

  Scenario: The submit button waits for a passphrase
    Given no passphrase has been set on this device
    When I open the app
    Then the "Create passphrase" button is disabled
    When I fill "Passphrase" with "a"
    Then the "Create passphrase" button is enabled

  Scenario: A passphrase must be at least 8 characters
    Given no passphrase has been set on this device
    When I open the app
    And I fill "Passphrase" with "short"
    And I fill "Confirm passphrase" with "short"
    And I tap "Create passphrase"
    Then I see "Use at least 8 characters."
    And the app is still locked

  Scenario: Both passphrase fields must match
    Given no passphrase has been set on this device
    When I open the app
    And I fill "Passphrase" with "correct horse"
    And I fill "Confirm passphrase" with "correct house"
    And I tap "Create passphrase"
    Then I see "Passphrases do not match."
    And the app is still locked

  Scenario: Creating a passphrase unlocks the app
    Given no passphrase has been set on this device
    When I open the app
    And I fill "Passphrase" with "correct horse"
    And I fill "Confirm passphrase" with "correct horse"
    And I tap "Create passphrase"
    Then I see the "Cashflow" screen

  Scenario: A returning visit asks me to unlock, not to set up
    Given a passphrase "correct horse" has been set on this device
    When I open the app
    Then I see "Enter your passphrase to continue."
    And I see a "Passphrase" field
    And I do not see a "Confirm passphrase" field
    And I see an "Unlock" button

  Scenario: Reloading the page locks the app again
    Given a passphrase "correct horse" has been set on this device
    And I have unlocked the app with "correct horse"
    When I reload the page
    Then I see "Enter your passphrase to continue."

  Scenario: A wrong passphrase is rejected and cleared
    Given a passphrase "correct horse" has been set on this device
    When I open the app
    And I fill "Passphrase" with "wrong horse"
    And I tap "Unlock"
    Then I see "Incorrect passphrase."
    And the "Passphrase" field is empty
    And the app is still locked

  Scenario: The right passphrase works after a wrong one
    Given a passphrase "correct horse" has been set on this device
    When I open the app
    And I fill "Passphrase" with "wrong horse"
    And I tap "Unlock"
    Then I see "Incorrect passphrase."
    When I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then I see the "Cashflow" screen

  Scenario: My data is still there after unlocking again
    Given a passphrase "correct horse" has been set on this device
    And I have unlocked the app with "correct horse"
    And these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Grocery | Expense | 500    | Essentials › Grocery | 2026-11-10 | Planned |
    When I reload the page
    And I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then "Grocery" is listed under Upcoming
