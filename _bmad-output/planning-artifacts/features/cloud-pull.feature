Feature: My data follows me between devices
  As someone who uses finoPlanner on more than one device
  I want a new device to download my data and every device to pick up the others' changes
  So that I see the same records everywhere, and nothing I changed last is lost

  After signing in and entering the passphrase, a device that holds nothing downloads the
  account's data before showing anything, so the starter Master Data isn't created over it.
  A device that already holds data catches up in the background — when it opens, comes back
  online or to the front, on "Sync now", and about once a minute while it is in use. The later
  change to a record wins, on the clock of the device that made it; a deletion counts as a
  change. A device that changed something the other has since changed later loses that change
  to the later one. When changes arrive, the screen updates and says "Updated from another
  device". The scenarios run against a stand-in for the cloud shared by two browser profiles,
  which "exchanges" what each uploaded. (architecture.md §5.3, §10)

  Background:
    Given today is 2 November 2026
    And my account has another device with the passphrase "correct horse"

  Scenario: A new device downloads my data before showing anything
    Given the other device holds these transactions:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When this device receives what the other device has uploaded
    And I open the app
    And I continue with Google
    And I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then I see the "Cashflow" screen
    And "Rent" is listed under Upcoming
    And I do not see "Updated from another device"

  Scenario: A new device does not create a second set of starter categories
    Given the other device holds these transactions:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When this device receives what the other device has uploaded
    And I open the app
    And I continue with Google
    And I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then I see the "Cashflow" screen
    When I open the "Master Data" tab
    Then Master Data lists the same categories as the other device
    And nothing waits to upload from this device

  Scenario: A new device that is offline waits instead of starting empty
    Given the other device holds these transactions:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    When this device receives what the other device has uploaded
    And I open the app
    And I continue with Google
    And the internet is down
    And I fill "Passphrase" with "correct horse"
    And I tap "Unlock"
    Then I see "Couldn’t load your data from your account — you appear to be offline."
    And I do not see the "Cashflow" screen
    When the internet is back
    And I tap "Try again"
    Then I see the "Cashflow" screen
    And "Rent" is listed under Upcoming

  Scenario: A change made on the other device arrives, and the screen says so
    Given the other device holds these transactions:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And this device receives what the other device has uploaded
    And I have unlocked the app with "correct horse"
    And "Rent" is listed under Upcoming
    When the other device's date is 3 November 2026
    And the other device changes the amount of "Rent" to "25000"
    And this device receives what the other device has uploaded
    Then I see "Updated from another device"
    And the "Rent" row shows "25,000"

  Scenario: A transaction added on the other device appears
    Given I have unlocked the app with "correct horse"
    When the other device adds these transactions:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Grocery | Expense | 6000   | Essentials › Grocery | 2026-11-03 | Planned |
    And this device receives what the other device has uploaded
    Then "Grocery" is listed under Upcoming

  Scenario: A deletion on the other device removes it here
    Given the other device holds these transactions:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And this device receives what the other device has uploaded
    And I have unlocked the app with "correct horse"
    And "Rent" is listed under Upcoming
    When the other device's date is 3 November 2026
    And the other device deletes "Rent"
    And this device receives what the other device has uploaded
    Then "Rent" is not listed under Upcoming

  Scenario: The later change wins when the other device made it
    Given the other device holds these transactions:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And this device receives what the other device has uploaded
    And I have unlocked the app with "correct horse"
    When I tap the "Rent" row
    And I fill "Amount" with "26000"
    And I tap "Save"
    And the other device's date is 3 November 2026
    And the other device changes the amount of "Rent" to "25000"
    And this device receives what the other device has uploaded
    Then the "Rent" row shows "25,000"

  Scenario: The later change wins when this device made it
    Given the other device holds these transactions:
      | Title | Type    | Amount | Sub-category         | Date       | Status  |
      | Rent  | Expense | 24000  | Housing › House Rent | 2026-11-05 | Planned |
    And this device receives what the other device has uploaded
    And I have unlocked the app with "correct horse"
    When the other device's date is 1 November 2026
    And the other device changes the amount of "Rent" to "25000"
    And I tap the "Rent" row
    And I fill "Amount" with "26000"
    And I tap "Save"
    And this device receives what the other device has uploaded
    Then the "Rent" row shows "26,000"
    And nothing waits to upload from this device

  Scenario: Master Data changes on the other device arrive too
    Given I have unlocked the app with "correct horse"
    When the other device's date is 3 November 2026
    And the other device adds these instruments:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
    And this device receives what the other device has uploaded
    And I open the "Settings" tab
    And I tap "Sync now"
    Then I see "Backed up"
    When I open the "Master Data" tab
    Then I see "HDFC Regalia"

  Scenario: Sync now looks for changes
    Given I have unlocked the app with "correct horse"
    When the other device adds these transactions:
      | Title   | Type    | Amount | Sub-category         | Date       | Status  |
      | Grocery | Expense | 6000   | Essentials › Grocery | 2026-11-03 | Planned |
    And the cloud copy reaches this device without a notification
    And I open the "Settings" tab
    And I tap "Sync now"
    And I open the "Cashflow" tab
    Then "Grocery" is listed under Upcoming
