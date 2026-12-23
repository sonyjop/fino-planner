Feature: App navigation and bottom sheets
  As a user moving around finoPlanner
  I want one tab bar and one way of editing things
  So that I always know where I am and how to get back

  Background:
    Given today is 2 November 2026
    And I have unlocked the app

  Scenario: The app opens on Cashflow
    Then I see the "Cashflow" screen
    And the tab bar shows "Cashflow", "Rules", "Master Data", "Summary" and "Settings", in that order
    And the "Cashflow" tab is highlighted

  Scenario Outline: Each tab opens its screen
    When I open the "<tab>" tab
    Then I see the "<heading>" screen
    And the "<tab>" tab is highlighted

    Examples:
      | tab         | heading         |
      | Cashflow    | Cashflow        |
      | Rules       | Recurring Rules |
      | Master Data | Master Data     |
      | Summary     | Annual Summary  |
      | Settings    | Settings        |

  Scenario: Each screen but Cashflow explains itself in one line
    When I open the "Rules" tab
    Then I see "Automate your monthly plan"
    When I open the "Master Data" tab
    Then I see "Categories and how you pay"
    When I open the "Summary" tab
    Then I see "Planned vs committed, April to March"
    When I open the "Settings" tab
    Then I see "Save your data, or bring it back"

  Scenario: Every add and edit happens in a bottom sheet
    When I tap "Add transaction"
    Then a sheet titled "Add transaction" opens over the screen

  Scenario: Closing a sheet with the close button
    Given a sheet titled "Add transaction" is open
    When I tap "Close"
    Then the sheet is closed
    And I see the "Cashflow" screen

  Scenario: Closing a sheet by tapping outside it
    Given a sheet titled "Add transaction" is open
    When I tap outside the sheet
    Then the sheet is closed

  Scenario: Closing a sheet discards what I typed
    Given a sheet titled "Add transaction" is open
    And I fill "Title" with "Half-typed entry"
    When I tap "Close"
    And I tap "Add transaction"
    Then the "Title" field is empty
    And "Half-typed entry" is not listed under Upcoming

  Scenario: The app fits a phone screen
    Given I am using a phone-sized screen
    When I open each tab in turn
    Then no screen scrolls sideways
    And the tab bar stays visible

  Scenario: A sheet opens on the visible screen, even from a long screen
    Given I am using a phone-sized screen
    And I open the "Master Data" tab
    When I tap "Add instrument to Credit Card"
    Then the sheet is fully on screen
    When I fill "Nickname" with "Amex"
    Then the "Nickname" field shows "Amex"
