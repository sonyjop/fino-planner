Feature: Signing in and the local passphrase lock
  As the only user of finoPlanner on this device
  I want to sign in once and keep my data locked behind a passphrase
  So that nobody who opens the browser can read my finances, and a second device can open them

  All data is encrypted at rest. The key lives only in memory for the session, so
  every reload locks the app again. There is no recovery. (architecture.md §8)

  Signing in comes first and is required: a device with nothing set up offers only "Continue
  with Google" (the sign-in buttons are a list, so other providers can join it). A new account
  then creates a passphrase, and only its key settings (algorithm, iterations, salt and the
  hash that checks a passphrase) are saved to the account; the passphrase and the key never
  leave the device. An account that already has those settings asks for the same passphrase on
  a second device. Once a device is linked, opening the app asks for the passphrase alone and
  needs no internet. The scenarios run against a stand-in for Google, which can't be reached
  from a test. (architecture.md §8.5, §10)

  The passphrase fields use the web's standard markings, so whichever password manager
  the browser uses (iCloud Keychain, Google Password Manager, 1Password, …) can save it
  and fill it in, and it can be looked up there if forgotten. The app talks to no
  password manager itself.

  The app locks itself, by reloading, after 5 minutes in the background or 10 minutes
  without a tap, key press or scroll; anything unsaved in an open sheet is lost.

  Background:
    Given today is 2 November 2026

  Scenario: First run asks me to sign in
    Given no passphrase has been set on this device
    When I open the app
    Then I see "finoPlanner"
    And I see "Sign in to set up finoPlanner on this device."
    And I see a "Continue with Google" button
    And I do not see a "Passphrase" field
    And the app is still locked

  Scenario: A new account creates a passphrase
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
    Then I see "finoPlanner"
    And I see "Signed in as e2e-user@example.test"
    And I see "Set a passphrase to secure your data on this device."
    And I see a "Passphrase" field and a "Confirm passphrase" field
    And I see "There is no recovery for this passphrase — losing it means losing locally stored data."

  Scenario: Setting a passphrase tells me to save it in a password manager
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
    Then I see "Save this passphrase in your password manager — it's the only way back in if you forget it."

  Scenario: The set-up fields invite a password manager to save a new password
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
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
    And I continue with Google
    Then the "Create passphrase" button is disabled
    When I fill "Passphrase" with "a"
    Then the "Create passphrase" button is enabled

  Scenario: A passphrase must be at least 12 characters
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
    And I fill "Passphrase" with "short horse"
    And I fill "Confirm passphrase" with "short horse"
    And I tap "Create passphrase"
    Then I see "Use at least 12 characters."
    And the app is still locked

  Scenario: The hint counts characters up to 12
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
    Then there is no passphrase hint
    When I fill "Passphrase" with "short"
    Then the passphrase hint reads "At least 12 characters (5 so far)"

  Scenario Outline: The hint rates a passphrase that is long enough
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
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
    And I continue with Google
    And I fill "Passphrase" with "correct horse"
    And I fill "Confirm passphrase" with "correct house"
    And I tap "Create passphrase"
    Then I see "Passphrases do not match."
    And the app is still locked

  Scenario: Creating a passphrase unlocks the app
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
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

  # --- Accounts ---

  Scenario: Using a different account goes back to sign-in
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
    And I tap "Use a different account"
    Then I see a "Continue with Google" button
    And I do not see a "Passphrase" field

  Scenario: Closing the sign-in window changes nothing
    Given no passphrase has been set on this device
    When I open the app
    And I cancel the Google sign-in
    Then I see a "Continue with Google" button
    And I do not see "Couldn’t sign in"

  Scenario: Signing in needs the internet
    Given no passphrase has been set on this device
    When I open the app
    And the internet is down
    And I continue with Google
    Then I see "Sign-in needs an internet connection."
    And I see a "Continue with Google" button

  Scenario: Signing in says so when the account's storage refuses access
    Given no passphrase has been set on this device
    When I open the app
    And the account's cloud storage refuses access
    And I continue with Google
    Then I see "Signed in, but the cloud storage refused access. The rules may not be published yet."
    And I see a "Continue with Google" button
    And I do not see a "Passphrase" field

  Scenario: Only the key settings are saved to the account
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
    And I fill "Passphrase" with "correct horse"
    And I fill "Confirm passphrase" with "correct horse"
    And I tap "Create passphrase"
    Then I see the "Cashflow" screen
    And my account holds only the key settings

  Scenario: A passphrase that could not be saved to the account is not kept
    Given no passphrase has been set on this device
    When I open the app
    And I continue with Google
    And the internet is down
    And I fill "Passphrase" with "correct horse"
    And I fill "Confirm passphrase" with "correct horse"
    And I tap "Create passphrase"
    Then I see "Couldn’t save — try again."
    And the app is still locked
    When the internet is back
    And I reload the page
    Then I see "Set a passphrase to secure your data on this device."

  Scenario: A second device opens with the same passphrase
    Given my account was set up on another device with the passphrase "correct horse"
    When I open the app
    And I continue with Google
    Then I see "Enter the passphrase you set on your other device."
    And I see "Signed in as e2e-user@example.test"
    And I do not see a "Confirm passphrase" field
    When I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then I see the "Cashflow" screen
    When I reload the page
    Then I see "Enter your passphrase to continue."

  Scenario: A second device rejects a wrong passphrase
    Given my account was set up on another device with the passphrase "correct horse"
    When I open the app
    And I continue with Google
    And I fill "Passphrase" with "wrong horse"
    And I tap "Unlock"
    Then I see "Incorrect passphrase."
    And the "Passphrase" field is empty
    And the app is still locked

  Scenario: A linked device unlocks without the internet
    Given a passphrase "correct horse" has been set on this device
    And the internet is down
    When I reload the page and unlock the app
    Then I see the "Cashflow" screen

  Scenario: A passphrase from before accounts were linked asks to clear the site's data
    Given this device holds a passphrase from before accounts were linked
    When I open the app
    Then I see "This device holds data from an older version of finoPlanner. Clear this site's data to start again."
    And I do not see a "Continue with Google" button
    And the app is still locked

  @unit
  Scenario: Two devices setting up the same account at once keep the first passphrase
    # The account refuses to replace its key settings. The device that lost the race keeps nothing
    # and is taken to the second-device step. Covered by AuthService.test.ts.
    Given two devices sign in to a new account at the same moment
    When both create a passphrase
    Then the first one's key settings are kept
    And the other device is asked for that passphrase

  Scenario: The app runs under a strict content security policy
    Given I have unlocked the app with "correct horse"
    Then the page carries a content security policy that allows only its own files and Google sign-in
