Feature: Adding finoPlanner to a phone's home screen
  As someone who uses finoPlanner on an iPhone
  I want to add it to my home screen
  So that it opens full-screen with its own icon, like an app

  The page describes itself with the web's standard manifest and the Apple home-screen tags,
  so any browser can install it. It is still a web page: there is no service worker, so it
  needs a connection to load.

  Scenario: The page describes itself for the home screen
    When I open the app
    Then the page has a home-screen name "finoPlanner" and a full-screen display
    And the page has a home-screen icon that loads
