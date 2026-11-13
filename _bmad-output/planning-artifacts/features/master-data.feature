Feature: Master Data
  As someone organising my money my own way
  I want to manage my categories and the cards and accounts I pay with
  So that every entry is filed the way I think about it, and history never breaks

  The third tab. It holds two two-level lists that work the same way:
  - Categories → sub-categories (e.g. Housing › House Rent). Fully mine to manage.
  - Payment modes → instruments (e.g. Credit Card › HDFC Regalia ••4321). The seven
    modes are fixed; the instruments under them are mine.

  Rules that apply throughout:
  - An entry records only the sub-category and, optionally, the instrument. Its
    category and payment mode are always shown from those, so they can't disagree.
  - Income or expense is chosen on the entry, not by the category.
  - Anything ever used is archived instead of deleted: it leaves the pickers, but
    history keeps showing its name. Only something never used can be deleted.
  - Status is not Master Data: it is always Planned or Completed.
  - Master Data is not encrypted (architecture.md §8.1), so it never holds a full
    card or account number.

  Background:
    Given today is 2 November 2026
    And I have unlocked the app

  # --- Screen and starter data ---

  Scenario: The Master Data screen
    When I open the "Master Data" tab
    Then I see the "Master Data" screen
    And I see a "Total categories" card showing 6
    And I see a "Categories" section with an "Add category" button
    And I see a "Payment" section
    And I see a "Show archived" switch
    And I do not see a "Status" section

  @dev-server
  Scenario: Starter categories and payment modes on first run
    When I open the "Master Data" tab
    Then the Categories section shows, in order:
      | Category   | Sub-categories   |
      | Housing    | 4 sub-categories |
      | Income     | 3 sub-categories |
      | Essentials | 6 sub-categories |
      | Transport  | 5 sub-categories |
      | Protection | 3 sub-categories |
      | Lifestyle  | 8 sub-categories |
    And the Payment section shows, in order, "Credit Card", "Debit Card", "UPI", "Net Banking", "Cash", "Wallet" and "Meal Card"
    And "Cash" has one instrument, "Cash"
    # Each appears exactly once, even if the app starts twice at the same moment
    # (two tabs, or the dev server's double start).

  Scenario: My changes survive a reload, and starter data isn't loaded again
    Given I have added a category "Education" with sub-category "School Fees"
    And I have archived the category "Transport"
    When I reload the page and unlock the app
    And I open the "Master Data" tab
    Then I see a "Total categories" card showing 6
    And the Categories section includes "Education"
    And the Categories section does not include "Transport"

  Scenario: The total counts active categories only
    Given I have archived the category "Transport"
    When I open the "Master Data" tab
    Then I see a "Total categories" card showing 5

  # --- Categories and sub-categories ---

  Scenario: Adding a category
    When I open the "Master Data" tab
    And I tap "Add category"
    Then a sheet titled "Add category" opens over the screen
    When I fill "Name" with "Education"
    And I choose the "car" icon
    And I choose the "#7048e8" colour
    And I tap "Create category"
    Then a sheet titled "Education" opens over the screen
    And I see "Add a sub-category — until then this category can’t be picked."
    When I tap "Close"
    Then the Categories section includes "Education" with "0 sub-categories"

  Scenario: A category with no sub-categories can't be picked yet
    Given I have added a category "Education" with no sub-categories
    When I open the "Cashflow" tab
    And I tap "Add transaction"
    Then the "Sub-category" picker has no "Education" group

  Scenario: Adding a sub-category makes it pickable straight away
    When I open the "Master Data" tab
    And I tap the "Housing" category
    And I fill "New sub-category" with "Water Purifier Service"
    And I tap "Add"
    Then "Water Purifier Service" is listed under "Sub-categories"
    When I tap "Close"
    And I open the "Cashflow" tab
    And I tap "Add transaction"
    Then the "Sub-category" picker offers "Water Purifier Service" under "Housing"

  Scenario: Sub-category names must be unique within a category
    When I open the "Master Data" tab
    And I tap the "Essentials" category
    And I fill "New sub-category" with "grocery"
    And I tap "Add"
    Then I see "A sub-category with this name already exists in Essentials"
    And "Essentials" still has 6 sub-categories

  Scenario: Category names must be unique
    When I open the "Master Data" tab
    And I tap "Add category"
    And I fill "Name" with "housing"
    And I tap "Create category"
    Then I see "A category with this name already exists"
    And the sheet stays open

  Scenario: The same sub-category name can live under two categories
    When I open the "Master Data" tab
    And I tap the "Protection" category
    And I fill "New sub-category" with "Grocery"
    And I tap "Add"
    Then "Grocery" is listed under "Sub-categories"
    When I tap "Close"
    And I open the "Cashflow" tab
    And I tap "Add transaction"
    Then the "Sub-category" picker offers "Grocery" under "Essentials" and under "Protection"

  Scenario: Renaming a sub-category shows everywhere, including history
    Given these transactions exist:
      | Title   | Type    | Amount | Sub-category                            | Date       | Status    |
      | Netflix | Expense | 649    | Lifestyle › OTT/Streaming Subscriptions | 2026-11-01 | Completed |
    When I open the "Master Data" tab
    And I tap the "Lifestyle" category
    And I rename the sub-category "OTT/Streaming Subscriptions" to "Streaming"
    And I tap "Close"
    And I open the "Cashflow" tab
    Then the "Netflix" row shows "Lifestyle › Streaming · 01 Nov"

  Scenario: Renaming and recolouring a category shows everywhere
    Given these transactions exist:
      | Title   | Type    | Amount | Sub-category                            | Date       | Status    |
      | Netflix | Expense | 649    | Lifestyle › OTT/Streaming Subscriptions | 2026-11-01 | Completed |
    When I open the "Master Data" tab
    And I tap the "Lifestyle" category
    And I fill "Name" with "Leisure"
    And I choose the "#0c8599" colour
    And I tap "Save changes"
    And I open the "Cashflow" tab
    Then the "Netflix" row shows "Leisure › OTT/Streaming Subscriptions · 01 Nov"
    When I open the "Summary" tab
    Then the Expense category table shows "Leisure"

  Scenario: A sub-category can't be moved to another category
    When I open the "Master Data" tab
    And I tap the "Housing" category
    Then each sub-category offers only "Rename" and "Remove"
    # Moving would quietly re-file its history. To re-file, archive it and add a new
    # sub-category under the right category.

  # --- Picking a sub-category ---

  Scenario: The picker groups sub-categories by category
    When I tap "Add transaction"
    Then the "Sub-category" picker shows the groups "Housing", "Income", "Essentials", "Transport", "Protection" and "Lifestyle", in that order
    And the "Housing" group offers "House Rent", "Society Maintenance", "Property Tax" and "Home Loan EMI"

  Scenario: The category of an entry comes from its sub-category
    When I tap "Add transaction"
    And I fill "Title" with "Rent"
    And I fill "Amount" with "24000"
    And I choose "Housing › House Rent" for "Sub-category"
    And I tap "Save"
    Then the "Rent" row shows "Housing › House Rent"

  Scenario: Income or expense doesn't depend on the category
    Given these transactions exist:
      | Title       | Type    | Amount | Sub-category                     | Date       | Status    |
      | Electricity | Expense | 2000   | Essentials › Electricity & Water | 2026-11-04 | Completed |
      | Refund      | Income  | 300    | Essentials › Electricity & Water | 2026-11-09 | Completed |
    When I open the "Summary" tab
    Then the Income category table shows "Essentials"
    And the Expense category table shows "Essentials"

  # --- Archiving, restoring and deleting ---

  Scenario: Removing a used sub-category archives it
    Given these transactions exist:
      | Title | Type    | Amount | Sub-category               | Date       | Status    |
      | Maid  | Expense | 4000   | Essentials › Domestic Help | 2026-11-01 | Completed |
    When I open the "Master Data" tab
    And I tap the "Essentials" category
    And I tap "Remove" for the sub-category "Domestic Help"
    Then I see "“Domestic Help” is in use — archived, not deleted"
    And "Domestic Help" is listed under "Archived" with a "Restore" button
    When I tap "Close"
    And I open the "Cashflow" tab
    Then the "Maid" row shows "Essentials › Domestic Help"
    When I tap "Add transaction"
    Then the "Sub-category" picker does not offer "Domestic Help"

  Scenario: A rule keeps working after its sub-category is archived
    Given these recurring rules exist:
      | Name | Type    | Amount | Sub-category               | Repeats | Day | Start date |
      | Maid | Expense | 4000   | Essentials › Domestic Help | Monthly | 1   | 2026-09-01 |
    And I have removed the sub-category "Domestic Help" from "Essentials"
    When I go to December 2026
    Then the "Maid" row shows "Essentials › Domestic Help"
    When I open the "Rules" tab
    And I tap the "Maid" rule row
    Then the "Sub-category" picker shows "Domestic Help (archived)" as selected

  Scenario: Removing a used category archives it with its sub-categories
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category     | Date       | Status    |
      | Petrol | Expense | 3000   | Transport › Fuel | 2026-11-01 | Completed |
    When I open the "Master Data" tab
    And I tap the "Transport" category
    And I tap "Remove category"
    Then I see "“Transport” is in use — archived with its sub-categories, not deleted"
    When I tap "Close"
    Then the Categories section does not include "Transport"
    When I open the "Cashflow" tab
    Then the "Petrol" row shows "Transport › Fuel"
    When I tap "Add transaction"
    Then the "Sub-category" picker has no "Transport" group

  Scenario: Showing and restoring an archived category
    Given I have archived the category "Transport"
    When I open the "Master Data" tab
    And I turn on "Show archived"
    Then the Categories section includes "Transport" marked "Archived"
    When I tap the "Transport" category
    And I tap "Restore category"
    And I tap "Close"
    And I turn off "Show archived"
    Then the Categories section includes "Transport"

  Scenario: Restoring an archived sub-category
    Given I have removed the sub-category "Domestic Help" from "Essentials" after using it
    When I open the "Master Data" tab
    And I tap the "Essentials" category
    And I tap "Restore" for the sub-category "Domestic Help"
    Then "Domestic Help" is listed under "Sub-categories"
    When I tap "Close"
    And I open the "Cashflow" tab
    And I tap "Add transaction"
    Then the "Sub-category" picker offers "Domestic Help" under "Essentials"

  Scenario: Re-adding the name of an archived sub-category points me to Restore
    Given I have removed the sub-category "Domestic Help" from "Essentials" after using it
    When I open the "Master Data" tab
    And I tap the "Essentials" category
    And I fill "New sub-category" with "Domestic Help"
    And I tap "Add"
    Then I see "An archived entry named “Domestic Help” exists — restore it instead"

  Scenario: Something never used can be deleted, after confirming
    When I open the "Master Data" tab
    And I tap the "Lifestyle" category
    And I tap "Remove" for the sub-category "Hobbies"
    Then the sub-category "Hobbies" offers "Delete permanently"
    When I tap "Delete permanently" for the sub-category "Hobbies"
    Then "Hobbies" is not listed under "Sub-categories"
    And "Hobbies" is not listed under "Archived"

  Scenario: Deleting a never-used category
    Given I have added a category "Education" with no sub-categories
    When I open the "Master Data" tab
    And I tap the "Education" category
    And I tap "Remove category"
    And I tap "Delete permanently"
    Then the sheet is closed
    And the Categories section does not include "Education"

  Scenario: Something once used can never be deleted
    Given these transactions exist:
      | Title  | Type    | Amount | Sub-category        | Date       | Status  |
      | Guitar | Expense | 5000   | Lifestyle › Hobbies | 2026-11-15 | Planned |
    And I have deleted the transaction "Guitar"
    When I open the "Master Data" tab
    And I tap the "Lifestyle" category
    And I tap "Remove" for the sub-category "Hobbies"
    Then I see "“Hobbies” is in use — archived, not deleted"

  @unit
  Scenario: An entry that points at a missing sub-category shows as Uncategorised
    Given a transaction refers to a sub-category that doesn't exist
    Then its row shows "Uncategorised"
    And it still counts in every total
    # Only possible with corrupt or imported data; archive-never-delete prevents it in the UI.

  # --- Payment modes and instruments ---

  Scenario: The payment modes are fixed
    When I open the "Master Data" tab
    Then the Payment section shows exactly "Credit Card", "Debit Card", "UPI", "Net Banking", "Cash", "Wallet" and "Meal Card"
    And each payment mode offers only an "Add instrument to <mode>" button
    And no payment mode can be renamed, archived or deleted

  Scenario: Adding an instrument
    When I open the "Master Data" tab
    And I tap "Add instrument to Credit Card"
    Then a sheet titled "Add to Credit Card" opens over the screen
    And I see "Never enter a full card or account number — a nickname and the last 4 digits are enough."
    When I fill "Nickname" with "HDFC Regalia"
    And I fill "Last 4 digits (optional)" with "4321"
    And I tap "Add instrument"
    Then "Credit Card" lists the instrument "HDFC Regalia ••4321"

  Scenario: Last 4 digits are optional
    When I open the "Master Data" tab
    And I tap "Add instrument to UPI"
    And I fill "Nickname" with "GPay (SBI Savings)"
    And I tap "Add instrument"
    Then "UPI" lists the instrument "GPay (SBI Savings)"

  Scenario: Paying with a meal card
    # Meal Card is for employer meal-benefit cards such as Pluxee, whose balance can only be
    # spent on food, so it is kept apart from Wallet.
    When I open the "Master Data" tab
    And I tap "Add instrument to Meal Card"
    And I fill "Nickname" with "Pluxee"
    And I tap "Add instrument"
    Then "Meal Card" lists the instrument "Pluxee"
    When I open the "Cashflow" tab
    And I tap "Add transaction"
    And I fill "Title" with "Lunch"
    And I fill "Amount" with "450"
    And I choose "Lifestyle › Dining Out" for "Sub-category"
    And I choose "Pluxee" for "Paid with"
    And I tap "Save"
    Then the "Lunch" row shows "Meal Card · Pluxee"

  Scenario Outline: Last 4 digits must be exactly 4 digits
    When I open the "Master Data" tab
    And I tap "Add instrument to Credit Card"
    And I fill "Nickname" with "HDFC Regalia"
    And I fill "Last 4 digits (optional)" with "<digits>"
    And I tap "Add instrument"
    Then I see "Enter exactly the last 4 digits"
    And the sheet stays open

    Examples:
      | digits |
      | 43210  |
      | 43a1   |
      | 432    |

  Scenario: A full card or account number can never be saved
    When I open the "Master Data" tab
    And I tap "Add instrument to Credit Card"
    And I fill "Nickname" with "Regalia 4532015112830366"
    And I tap "Add instrument"
    Then I see "Don't store full card or account numbers — use a nickname and the last 4 digits"
    And "Credit Card" lists no instruments

  Scenario: Instrument nicknames must be unique within a payment mode
    Given these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
    When I open the "Master Data" tab
    And I tap "Add instrument to Credit Card"
    And I fill "Nickname" with "hdfc regalia"
    And I tap "Add instrument"
    Then I see "An instrument with this name already exists in Credit Card"
    And the sheet stays open

  Scenario: One bank account used three ways is three instruments
    Given these instruments exist:
      | Payment mode | Nickname    | Last 4 |
      | UPI          | SBI Savings |        |
      | Net Banking  | SBI Savings |        |
      | Debit Card   | SBI Savings | 7788   |
    When I tap "Add transaction"
    Then the "Paid with" picker offers "SBI Savings" under "UPI" and under "Net Banking"
    And the "Paid with" picker offers "SBI Savings ••7788" under "Debit Card"

  Scenario: The built-in Cash instrument can't be changed
    When I open the "Master Data" tab
    And I tap the instrument "Cash" under "Cash"
    Then I see "“Cash” is built in and can’t be changed."
    And the "Nickname" field is disabled
    And I do not see a "Save changes" button or a "Remove" button

  Scenario: More instruments can be added under Cash
    When I open the "Master Data" tab
    And I tap "Add instrument to Cash"
    And I fill "Nickname" with "Petty cash box"
    And I tap "Add instrument"
    Then "Cash" lists the instruments "Cash" and "Petty cash box"

  Scenario: Removing a used instrument archives it
    Given these instruments exist:
      | Payment mode | Nickname | Last 4 |
      | Credit Card  | Amex     | 1005   |
    And these transactions exist:
      | Title  | Type    | Amount | Sub-category           | Date       | Status    | Paid with   |
      | Dinner | Expense | 3000   | Lifestyle › Dining Out | 2026-11-01 | Completed | Amex ••1005 |
    When I open the "Master Data" tab
    And I tap the instrument "Amex ••1005" under "Credit Card"
    And I tap "Remove"
    Then I see "“Amex” is in use — archived, not deleted"
    When I tap "Close"
    Then "Credit Card" lists no instruments
    When I turn on "Show archived"
    Then "Credit Card" lists the instrument "Amex ••1005" marked "Archived"
    When I open the "Cashflow" tab
    Then the "Dinner" row shows "Credit Card · Amex ••1005"
    When I tap "Add transaction"
    Then the "Paid with" picker does not offer "Amex ••1005"

  Scenario: Restoring an archived instrument
    Given an instrument "Amex ••1005" under "Credit Card" has been used and then removed
    When I open the "Master Data" tab
    And I turn on "Show archived"
    And I tap the instrument "Amex ••1005" under "Credit Card"
    And I tap "Restore"
    And I tap "Close"
    And I turn off "Show archived"
    Then "Credit Card" lists the instrument "Amex ••1005"

  Scenario: Deleting a never-used instrument
    Given these instruments exist:
      | Payment mode | Nickname | Last 4 |
      | Wallet       | Paytm    |        |
    When I open the "Master Data" tab
    And I tap the instrument "Paytm" under "Wallet"
    And I tap "Remove"
    And I tap "Delete permanently"
    Then the sheet is closed
    And "Wallet" lists no instruments

  # --- Picking an instrument ---

  Scenario: Picking an instrument shows its payment mode
    Given these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
    When I tap "Add transaction"
    And I fill "Title" with "Dinner"
    And I fill "Amount" with "3000"
    And I choose "Lifestyle › Dining Out" for "Sub-category"
    And I choose "HDFC Regalia ••4321" for "Paid with"
    And I tap "Save"
    Then the "Dinner" row shows "Credit Card · HDFC Regalia ••4321"

  Scenario: An instrument is optional
    When I tap "Add transaction"
    Then "None" is selected for "Paid with"
    When I fill "Title" with "Dinner"
    And I fill "Amount" with "3000"
    And I choose "Lifestyle › Dining Out" for "Sub-category"
    And I tap "Save"
    Then "Dinner" is listed under Completed
    And the "Dinner" row shows no payment information

  Scenario: A rule's instrument is pre-filled when completing, and can be changed for that one
    Given these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
      | Credit Card  | Amex         | 1005   |
    And these recurring rules exist:
      | Name    | Type    | Amount | Sub-category                            | Repeats | Day | Start date | Paid with           |
      | Netflix | Expense | 649    | Lifestyle › OTT/Streaming Subscriptions | Monthly | 1   | 2026-09-01 | HDFC Regalia ••4321 |
    When I go to December 2026
    And I tap the "Netflix" row
    Then "HDFC Regalia ••4321" is selected for "Paid with"
    When I choose "Completed" for "Status"
    And I choose "Amex ••1005" for "Paid with"
    And I tap "Save"
    Then the "Netflix" row shows "Credit Card · Amex ••1005"
    When I open the "Rules" tab
    And I tap the "Netflix" rule row
    Then "HDFC Regalia ••4321" is selected for "Paid with"

  Scenario: Every instrument in a split payment counts as used
    Given these instruments exist:
      | Payment mode | Nickname     | Last 4 |
      | Credit Card  | HDFC Regalia | 4321   |
      | UPI          | GPay         |        |
    And "Dinner", planned at 3000, was paid 2000 with "HDFC Regalia ••4321" and 1200 with "GPay"
    When I open the "Master Data" tab
    And I tap the instrument "GPay" under "UPI"
    And I tap "Remove"
    Then I see "“GPay” is in use — archived, not deleted"

  # --- Status is not Master Data ---

  Scenario: Status is always Planned or Completed
    When I tap "Add transaction"
    Then the "Status" choices are exactly "Planned" and "Completed"
    When I tap "Close"
    And I open the "Master Data" tab
    Then there is no way to add a status
