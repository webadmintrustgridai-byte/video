# Verification Report

Date: 23 December 2026. Tested on a development computer with the app's built-in demo data and
Google Sheets sync switched off. **No real camera, phone, gateway or sensor was available.**

Result meanings: **Pass** = works as tested. **Partial** = the software side passed, hardware is
untested. **Not tested** = needs something that was not available.

| Requirement                     | Implementation status             | Test scenario                                                     | Expected                                          | Actual                                                                        | Evidence                                                                           | Result     | Pending dependencies                                                      |
| ------------------------------- | --------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------- |
| Multiple locations and selector | Done, saved per browser           | Add two sites, assign 3 of 4 cameras, switch the selector         | Figures change per site and add up                | Movements: 5 + 2 + 1 (unassigned camera) = 8 overall                          | [locations.jpg](./screenshots/locations.jpg), automated test                       | Pass       | Supabase, to share sites between computers                                |
| Location dashboards             | Done                              | Open every screen with one site selected                          | No errors, only that site's data on dashboards    | All 13 screens opened without page errors                                     | [sensor-alert-filtered.jpg](./screenshots/sensor-alert-filtered.jpg)               | Pass       | None. Admin tools (camera list, registry, watchlist) still show all sites |
| Check-in and check-out counts   | Corrected                         | Entries, exits, a vehicle from yesterday, an entry at 01:00       | Exits count today; earlier arrivals stay "inside" | 2 in, 2 out, 2 inside, as expected                                            | Automated tests                                                                    | Pass       | Check against a manual gate count on site                                 |
| Blocked attempts                | Corrected                         | Blacklisted plate at a gate, read repeatedly                      | Gate held, no entry, one attempt                  | No visit opened; repeats within 45 seconds count once                         | Automated tests                                                                    | Pass       | None                                                                      |
| Activity-based alerts           | Done, from recorded events        | Open alerts of different severity                                 | Most severe feed first                            | Correct order; quiet feeds left out                                           | [command-center.jpg](./screenshots/command-center.jpg), automated test             | Pass       | Detection from video itself needs a vision model                          |
| Duplicate alerts                | Corrected                         | Camera fails to reconnect several times                           | One open alert                                    | Repeats suppressed until acknowledged                                         | Automated test of the rule                                                         | Pass       | None                                                                      |
| Phone live streaming: sending   | Done                              | Publish to a second WebRTC connection standing in for the gateway | Video arrives; status is truthful                 | 90 frames decoded at 640x360; stop and refusal handled                        | Browser test                                                                       | Partial    | Real phone, running gateway, HTTPS                                        |
| Phone live streaming: viewing   | Done                              | Simulated gateway list with one phone                             | Phone offered, then added to the wall at its site | Added to the right site; it then failed to connect, as no gateway was running | [phone-stream-on-wall.jpg](./screenshots/phone-stream-on-wall.jpg), automated test | Partial    | Real phone, running gateway                                               |
| CCTV / IP camera connection     | Existing gateway route, unchanged | Connect a real RTSP camera                                        | Live video on the wall                            | Not run                                                                       | None                                                                               | Not tested | Gateway, camera address and login                                         |
| IoT foundation                  | Done for test readings            | Register a sensor, send rising values up to 95 °C                 | One alert per rise, linked to the camera          | Critical alert labelled [TEST]; sensor still shows "No device data yet"       | [sensors.jpg](./screenshots/sensors.jpg), automated tests                          | Partial    | Devices, MQTT bridge, database tables                                     |
| Phone layout                    | Done                              | Dashboard and capture page at 375 px wide                         | No sideways scrolling                             | None                                                                          | [phone-dashboard.jpg](./screenshots/phone-dashboard.jpg)                           | Pass       | Check on real iOS and Android phones                                      |
| India map                       | Done                              | Known cities, map clicks, sites without coordinates               | Pin in the right state; click filters the app     | As expected; unknown cities are listed, not guessed                           | [india-map.jpg](./screenshots/india-map.jpg), automated tests                      | Pass       | Real site list                                                            |
| Crowd Analytics                 | Done for typed-in counts          | Counts at, near and over the limit; old counts                    | One alert while over; old count shown as unknown  | As expected                                                                   | [crowd-heatmap.jpg](./screenshots/crowd-heatmap.jpg), automated tests              | Partial    | Camera AI for automatic counts                                            |
| Visitor Tracking                | Done, saved per browser           | Register, check in, check out; duplicate; watchlisted vehicle     | Only valid steps allowed                          | As expected                                                                   | [visitors.jpg](./screenshots/visitors.jpg), automated tests                        | Pass       | Shared database and sign-in before real use                               |
| KYC Verification                | Officer check only                | No consent, full ID number, rejected ID                           | Refused; nobody becomes "Verified"                | As expected                                                                   | [kyc.jpg](./screenshots/kyc.jpg), automated tests                                  | Partial    | Licensed provider                                                         |
| Tailgating                      | Done from plate reads             | Two plates 4 s apart, 7 s apart, one plate misread                | Only the first case flagged                       | As expected                                                                   | Automated tests                                                                    | Partial    | Camera AI, to see people on foot                                          |
| Drone video                     | Filter only                       | None                                                              | None                                              | None                                                                          | None                                                                               | Not tested | Drone with RTMP or RTSP                                                   |

## Automated checks

| Check                         | Result                                                                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests (before shared sign-in) | 164 of 164 passed (110 original, 54 new). In an earlier run one camera test hit its 60-second limit while the app was also running; it passed alone and in the final full run. Three existing test files were updated for the new start page and the dark default |
| Production build              | Passed                                                                                                                                                                                                                                                            |
| Type check                    | 59 errors, the same number in the same files as before this work                                                                                                                                                                                                  |
| Lint                          | Formatting errors only, all in `facility-monitoring-platform.tsx`, which was not formatted before                                                                                                                                                                 |

## Gateway test blocked

MediaMTX 1.23.0 was downloaded and its checksum matched, but Windows Smart App Control blocks the
unsigned program. The protection was left on. Run the gateway on a Linux server or another computer.

## How to finish the pending tests

1. Start the gateway (see [gateway/README.md](../gateway/README.md)).
2. **CCTV:** add the camera's RTSP address in `gateway/mediamtx.yml`, then add the camera in the app.
3. **Phone:** in Live Monitoring choose **Copy phone link**, open it on the phone, enter the gateway
   address and choose **Go Live Stream**. The phone should appear in Live Monitoring within about
   10 seconds.

## Shared database and staff sign-in (build step 1)

**Since connected (28 December 2026).** At the time of this report no real Supabase project was used. The database rules were run on a
temporary PostgreSQL engine on this computer, with made-up accounts and records.

| Check                                                                                                                                                             | Result                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Database rules, on a copy of the existing tables and on an empty database                                                                                         | All passed: roles, own locations only, one open visit per phone, watchlist, no full ID, nobody but a provider can set "verified" |
| Self-promotion to administrator, and reading without sign-in                                                                                                      | Refused                                                                                                                          |
| App in a browser with those rules: sign in, wrong password, switched-off account, staff access, moving browser records, check-in, crowd count, ID check, sign out | Worked                                                                                                                           |
| Phone (375 px) in dark and light                                                                                                                                  | No sideways scrolling on the screens opened                                                                                      |
| Visitor details left in the browser after moving                                                                                                                  | None                                                                                                                             |
| Automated tests                                                                                                                                                   | 176 of 176 passed: 164 earlier and 12 new. One earlier test now waits for saving to finish                                       |
| Production build                                                                                                                                                  | Passed                                                                                                                           |

**Not tested:** a real Supabase project, invitation and password-reset emails, live updates between
two computers, and vehicle photo storage rules.

The existing `phase6` migration needs a `cameras` table that no migration in this repository creates.

## Update, 23 December 2026: Google Sheets, light theme and phone screens

Google Sheets is the only database in use for now. The Supabase option stays switched off.

| Check                            | Result                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Automated tests                  | 185 of 185 pass                                                                                                                  |
| Production build                 | Passes                                                                                                                           |
| `Code.gs` with the app           | Tested on a local stand-in for Google Sheets: add a location, register and check in a visitor, wrong key refused, rules enforced |
| Phone size (390 px), light theme | Every menu and tool opened; nothing is wider than the screen                                                                     |
| Desktop, light theme             | Main screens checked by eye                                                                                                      |
| Dark theme                       | Command Center checked by eye                                                                                                    |

Not tested: the live Google Sheet, a real phone, and any real camera, barrier, sensor or KYC provider.
