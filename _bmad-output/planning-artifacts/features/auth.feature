Feature: Local passphrase lock
  As the only user of finoPlanner on this device
  I want my data locked behind a passphrase
  So that nobody who opens the browser can read my finances

  All data is encrypted at rest. The key lives only in memory for the session, so
  every reload locks the app again. There is no recovery. (architecture.md §8)

  The passphrase fields use the web's standard markings, so whichever password manager
  the browser uses (iCloud Keychain, Google Password Manager, 1Password, …) can save it
  and fill it in, and it can be looked up there if forgotten. The app talks to no
  password manager itself.

  The app locks itself, by reloading, after 5 minutes in the background or 10 minutes
  without a tap, key press or scroll; anything unsaved in an open sheet is lost.

  Background:
    Given today is 2 November 2026

  Scenario: First run asks me to create a passphrase
    Given no passphrase has been set on this device
    When I open the app
    Then I see "finoPlanner"
    And I see "Set a passphrase to secure your data on this device."
    And I see a "Passphrase" field and a "Confirm passphrase" field
    And I see "There is no recovery for this passphrase — losing it means losing locally stored data."

  Scenario: Setting a passphrase tells me to save it in a password manager
    Given no passphrase has been set on this device
    When I open the app
    Then I see "Save this passphrase in your password manager — it's the only way back in if you forget it."

  Scenario: The set-up fields invite a password manager to save a new password
    Given no passphrase has been set on this device
    When I open the app
    Then the "Passphrase" field is marked as a "new-password"
    And the "Confirm passphrase" field is marked as a "new-password"
    And the password manager is offered the account name "finoPlanner"

  Scenario: The unlock field invites a password manager to fill the saved password
    Given a passphrase "correct horse" has been set on this device
    When I open the app
    Then the "Passphrase" field is marked as a "current-password"
    And the password manager is offered the account name "finoPlanner"
    And I do not see "Save this passphrase in your password manager"

  Scenario: The submit button waits for a passphrase
    Given no passphrase has been set on this device
    When I open the app
    Then the "Create passphrase" button is disabled
    When I fill "Passphrase" with "a"
    Then the "Create passphrase" button is enabled

  Scenario: A passphrase must be at least 12 characters
    Given no passphrase has been set on this device
    When I open the app
    And I fill "Passphrase" with "short horse"
    And I fill "Confirm passphrase" with "short horse"
    And I tap "Create passphrase"
    Then I see "Use at least 12 characters."
    And the app is still locked

  Scenario: The hint counts characters up to 12
    Given no passphrase has been set on this device
    When I open the app
    Then there is no passphrase hint
    When I fill "Passphrase" with "short"
    Then the passphrase hint reads "At least 12 characters (5 so far)"

  Scenario Outline: The hint rates a passphrase that is long enough
    Given no passphrase has been set on this device
    When I open the app
    And I fill "Passphrase" with "<passphrase>"
    Then the passphrase hint reads "<hint>"

    Examples:
      | passphrase            | hint                                |
      | aaaaaaaaaaaaab        | Weak — avoid repeated characters.   |
      | correct horse         | Fair — a longer phrase is stronger. |
      | correct horse battery | Strong                              |
      | Correct horse 1       | Strong                              |

  Scenario: The hint is only shown while creating a passphrase
    Given a passphrase "correct horse" has been set on this device
    When I open the app
    And I fill "Passphrase" with "short"
    Then there is no passphrase hint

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

  Scenario: Data from an older version asks me to clear the site's data
    Given this device holds data from an older version of finoPlanner
    When I open the app
    Then I see "This device holds data from an older version of finoPlanner. Clear this site's data to start again."
    And I do not see a "Passphrase" field
    And the app is still locked

  Scenario: Coming back within 5 minutes keeps the app unlocked
    Given I have unlocked the app with "correct horse"
    When the app goes to the background for 4 minutes
    Then I see the "Cashflow" screen

  Scenario: Five minutes in the background locks the app
    Given I have unlocked the app with "correct horse"
    When the app goes to the background for 5 minutes
    Then I see "Enter your passphrase to continue."
    And the app is still locked

  Scenario: Ten minutes without a tap locks the app
    Given I have unlocked the app with "correct horse"
    When 10 minutes pass without a tap
    Then I see "Enter your passphrase to continue."
    And the app is still locked

  Scenario: Using the app keeps it unlocked
    Given I have unlocked the app with "correct horse"
    When 9 minutes pass without a tap
    And I open the "Rules" tab
    And 9 minutes pass without a tap
    Then I see the "Recurring Rules" screen

  Scenario: Unlocking after an auto-lock shows my data
    Given I have unlocked the app with "correct horse"
    And these transactions exist:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Grocery | Expense | 500    | Essentials › Grocery | 2026-11-10 | Planned |
    When 10 minutes pass without a tap
    And I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then "Grocery" is listed under Upcoming

  Scenario: The app runs under a strict content security policy
    Given I have unlocked the app with "correct horse"
    Then the page carries a content security policy that allows only its own files
