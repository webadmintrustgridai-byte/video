# Gatewatch Admin: new design on every page

28 December 2026. The menu, the logins, the database and the way things work were not changed. All numbers and charts come from the records in the app.

## 1. What every page has now

- One title with one short line under it, and the main button beside it
- Cards with an icon for the figures. Red means act now, orange means waiting, green is fine, blue is information. The words say it too
- Charts from the records, each with "Show as a table"
- Tables with headings that stay in view
- The demo data notice is a small label at the top. Loading and removing it is under System & Tools

## 2. Page by page

| Page                                                                                          | Before                                                    | Now                                                                                           |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Command Center                                                                                | Long page, one chart                                      | Vehicle and visitor movements by hour, who is inside by site, how serious the open alerts are |
| All Sites                                                                                     | Plain numbers                                             | Icon cards, people inside against the limit, what needs attention, cameras online             |
| Live Monitoring                                                                               | No totals                                                 | Cameras, online, offline, phones sending                                                      |
| Incidents                                                                                     | Long title, small counters                                | Press a card to filter the list. How serious, open and resolved by day, by kind               |
| Visitor Tracking                                                                              | Card names were cut off, colours not visible in dark mode | Names can be read, colours work in light and dark                                             |
| Pre-registrations                                                                             | List only                                                 | Waiting, approved and not approved, list or calendar, coming in the next 7 days               |
| KYC Verification                                                                              | Plain numbers                                             | Where the checks stand, and what is left by site                                              |
| Safety & Overstay                                                                             | Plain numbers                                             | Icon cards. The alerts to answer come first                                                   |
| Vehicle Registry                                                                              | Five plain cards                                          | Inside now, not registered, usual stay, by category and by type                               |
| Gate Operations                                                                               | Only the gates                                            | Open, closed, held, vehicles waiting, in and out by gate, latest entries and exits            |
| Locations                                                                                     | Plain numbers                                             | Sites, areas, cameras online, vehicles and visitors inside                                    |
| Reports                                                                                       | Long title, no charts                                     | By hour, by day, visitors by site, incidents by kind                                          |
| Timeline, Vehicles, Rules & Policies, Master Data, Blacklist                                  | Long titles, plain cards                                  | Short titles, icon cards, charts for vehicles                                                 |
| Analytics, Cameras, Camera health                                                             | Different colours and cards                               | Same cards and colours as the other pages                                                     |
| Areas, Equipment, Compliance, Ambulances, Canteen, Security Checks, Emergency, Crowd, Sensors | Plain numbers                                             | Icon cards and charts                                                                         |
| Calendar, Yearly Heatmap, Facilities & Map                                                    | No titles, recordings shown one day late                  | Titles, and recordings on the right day                                                       |

Site Rules, Staff, Vehicle Operations, Mobile Capture and the settings screens keep their layout. They already used the same colours and cards.

## 3. Faults found and fixed

| Fault                                                               | Fix                                           |
| ------------------------------------------------------------------- | --------------------------------------------- |
| Calendar and Yearly Heatmap showed recordings one day late in India | The day now follows the clock of the computer |
| Reports opened on yesterday between midnight and 05:30              | Opens on today                                |
| Card names cut off on Visitor Tracking                              | Names go over two lines                       |
| The audit list showed an invented computer address for some entries | Shows "Not recorded"                          |

## 4. Checks

| Check                          | Result                                                                |
| ------------------------------ | --------------------------------------------------------------------- |
| Automatic tests                | All 365 pass, 5 of them new                                           |
| Database rules on a local copy | All 66 pass                                                           |
| 28 menu pages at phone width   | No page is wider than the screen                                      |
| Pages looked at on a computer  | 35 screens in light mode, 3 of them also in dark mode, on sample data |
| Six links                      | All six open and run this version                                     |

**Not checked:** the admin pages online after signing in, because that needs your password. The pages were checked on this computer with sample data.

## 5. Still missing

| Missing                                              | Why                                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| Four sample entries at the start of the audit list   | They were in the app before and look real. They should be removed before real use |
| Arrows for "more" or "less than before" on the cards | Needs some weeks of records                                                       |
| Live sensor values, plate reading, real cameras      | Need the devices or services                                                      |
| Checking an ID with its issuer                       | Needs a KYC service                                                               |
