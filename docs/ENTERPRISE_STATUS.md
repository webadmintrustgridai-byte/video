# Gatewatch: what is done, what is not

Written on 26 December 2026. One document for the audit, the gaps, the design, the database, the tests and
what is left before real use.

**Updated on 28 December 2026 — LIVE & CONNECTED TO SUPABASE:** All six web and mobile apps are published with the visitor form, site rules, approvals, overstay alerts, areas, equipment, ambulances, canteen, roll call, and a shared Supabase cloud database (`gatewatch-platform`, `ap-south-1`). See the [complete simple user & feature guide](./GATEWATCH_USER_AND_FEATURE_GUIDE.md) and the [visitor and site safety report](./VISITOR_SAFETY_REPORT.md).

![How the app works](./design/gatewatch-workflow.png)

## 1. In short

- The six apps are online and work with sample data.
- The code and scripts for a shared Supabase database are finished and tested on a local copy.
- **No Supabase project is connected yet.** Until then each browser keeps its own records.
- **Number plates are not really read yet.** The readings on screen are samples. A plate reading service must be connected.
- No real camera, barrier, RFID reader, sensor, email, SMS or WhatsApp service is connected.

| App      | Web                                  | Phone                                       |
| -------- | ------------------------------------ | ------------------------------------------- |
| Admin    | https://video-chi-ten.vercel.app     | https://gatewatch-mobile.vercel.app         |
| Customer | https://gatewatch-user.vercel.app    | https://gatewatch-user-mobile.vercel.app    |
| Visitor  | https://gatewatch-visitor.vercel.app | https://gatewatch-visitor-mobile.vercel.app |

The customer app is called "Gatewatch User" on screen.

## 2. Audit and gaps

**Working** was checked by an automatic test or by using the screen. **Partly** means it is there but something
named is missing. **Not connected** needs equipment or an account.

| Module                 | What exists                                                                                                                                | Status        | Still missing                                                                                                                  | Priority |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------- |
| A Master data          | Companies, employees, contractors, vehicles, links between people and vehicles with dates. Vehicles can be added from an Excel or CSV file | Working       | External vehicle register: needs an authorised provider                                                                        | Low      |
| B Visitor registration | Web and phone form, pass number, QR link, consent, contractor and employee approval                                                        | Working       | Visitor photo                                                                                                                  | Medium   |
| B Visitor lifecycle    | Walk-in, group, multi-day, no-show, reschedule, overstay, Visitor 360                                                                      | Partly        | A recurring visit stores its rule, but later visits are not created by themselves                                              | Medium   |
| B Approvals            | Approval steps for restricted visits; pre-registration approval for contractors and employees                                              | Partly        | Messages to approvers. Ordinary visitors need no approval, as you decided on 24 December                                       | Medium   |
| B Parking              | Place given at check-in, released at check-out, visitor and vehicle exit tracked apart                                                     | Working       | Sensors for empty places                                                                                                       | Low      |
| C Plate reading        | Code to send pictures to a plate reading service, and a queue that tries again                                                             | Not connected | The service itself. Until then the app shows 10 sample plates, marked as simulated, and keeps them out of a connected database | High     |
| C Vehicle 360          | Visits, time inside, calendar, charts, history, unresolved records                                                                         | Working       | Real plate readings. The figures come from sample or typed records today                                                       | High     |
| C Mismatch checks      | Type, colour, impossible travel, low confidence, side-by-side pictures                                                                     | Working       | Real camera readings to tune the limits                                                                                        | High     |
| D Customer dashboard   | Own locations only, no visitor details, no cases                                                                                           | Working       | Employee and visitor totals are not shown to customers, on purpose                                                             | Low      |
| E Command Post         | Shift handover, device list, scanner, quick checks                                                                                         | Working       | Use on a real gate                                                                                                             | High     |
| F Command Center       | Totals, map, comparison, search, full screen                                                                                               | Partly        | Storage use, a layout each person can arrange                                                                                  | Low      |
| G Video evidence       | Private files, links that end after 15 minutes, file check, bookmarks, protection from deletion                                            | Working       | Real recordings. WordPress code exists but has no site or account and was not tried                                            | Medium   |
| H Alerts               | Rules, duplicates joined, acknowledge, false alarm                                                                                         | Working       | A camera-offline alert is raised by each open screen, not centrally                                                            | Medium   |
| H Incidents            | Eight stages, time limits, assignment, notes, history, closure approval                                                                    | Working       | Messages to the assigned person                                                                                                | Medium   |
| I Devices              | One list of 15 kinds of source, shown as "Unconfigured" until connected                                                                    | Not connected | All hardware                                                                                                                   | High     |
| J Reports              | 18 reports, CSV, Excel and PDF, hidden phone numbers                                                                                       | Working       | Forecasts show only when there is enough history                                                                               | Low      |
| K Phone apps           | Installable, open offline, unsent changes kept and sent later                                                                              | Partly        | Visitor check-in is not kept while offline. Push messages. A reopened offline page shows only unsent                           | Medium   |
| L Security             | Four roles, access by location, private files, log that cannot be edited                                                                   | Partly        | Second sign-in step (MFA) for administrators, backups, and a period after which records are deleted                            | High     |
| Notifications          | Bell and list inside the app                                                                                                               | Not connected | Email, SMS, WhatsApp and webhooks. The screen used to claim messages were delivered; this is fixed                             | High     |

## 3. How it is built

```mermaid
flowchart LR
  V[Visitor apps] -->|one database function, no sign-in| DB[(Supabase)]
  A[Admin apps] -->|sign-in, own role and locations| DB
  C[Customer apps] -->|sign-in, own locations| DB
  A --> F[(Private files)]
  F --> DB
```

- There is no server of your own. The database itself decides who may read or change each record.
- The apps contain only the public key. The service role key is never used.
- Two people changing the same record: the first change stays, and the second person is told.
- Changes made offline wait on the device and are sent later.

### Database

```mermaid
erDiagram
  LOCATIONS ||--o{ VISITORS : "expected at"
  LOCATIONS ||--o{ REGISTRATIONS : "made for"
  LOCATIONS ||--o{ APP_RECORDS : "belongs to"
  STAFF ||--o{ STAFF_LOCATIONS : "may see"
  LOCATIONS ||--o{ STAFF_LOCATIONS : ""
  REGISTRATIONS ||--o| VISITORS : "becomes"
  STAFF ||--o{ AUDIT_LOG : "writes"
```

`app_records` holds the newer lists: vehicles, movements, alerts, cases, evidence, employees, companies and more. Each
row has a kind, a location, a version number and the record.

**Please note:** scripts 001 to 004 also create separate tables such as `employees` and `incidents`. The app does not
use most of them; it uses `app_records`. They are protected, and are there for reports or other programs later.

### Database scripts

Run `docs/database/setup-all.sql` once. It contains everything, deletes nothing, and can be run again.

| Script          | What it does                                                                 |
| --------------- | ---------------------------------------------------------------------------- |
| `000`           | The basic tables, for a new project                                          |
| `shared-access` | Sign-in, roles, locations, visitors, registrations                           |
| `001` to `004`  | Organisations, master data, visitor and incident tables                      |
| `005`           | Closes older open rules, makes files private, links the log entries together |
| `006`           | `app_records`, rules by role and location, evidence rules, search            |

After changing a script, run `node scripts/build-database-setup.mjs`.

### Functions the apps call

| Function                                             | Who can call it      | What it does                                                |
| ---------------------------------------------------- | -------------------- | ----------------------------------------------------------- |
| `gatewatch_visitor(action, body)`                    | Anyone with a link   | Register, open or change one's own registration             |
| `gatewatch_staff(action, body)`                      | Signed-in staff      | Approve registrations, manage links and gate checks         |
| `save_app_record(kind, record_id, record, expected)` | By role and location | Save one record if nobody changed it meanwhile              |
| `delete_app_record(kind, record_id)`                 | By role and location | Delete one record. Protected evidence is refused            |
| `search_security_intelligence(search, how_many)`     | Signed-in staff      | Search, limited to what the person may see                  |
| `POST /api/admin-login`                              | Anyone               | Admin login until Supabase is connected. Limits wrong tries |

## 4. Tests

| Check                                                                                 | Result                                                                                                         |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Automatic tests, including the 25 situations of section 37                            | All 322 pass. One slow screen test sometimes runs out of time when the computer is busy, and passes on its own |
| Database scripts on a new project and on the older database layout                    | 60 and 61 checks passed                                                                                        |
| Several people at once through the real Supabase code: conflicts, photos, other sites | Passed                                                                                                         |
| Visitor registers, guard checks in and out, customer and other site cannot see it     | Passed                                                                                                         |
| Every Admin and Customer menu opened in a browser with the database on                | No crash                                                                                                       |
| A case from opening to approved closure, with a file                                  | Passed                                                                                                         |
| Search in 50,000 records                                                              | About 0.2 seconds                                                                                              |
| The six online links                                                                  | Open and show the right app                                                                                    |

The database checks ran on a local copy of the same kind of database, not on Supabase itself.

**Not tested:** live updates between screens through Supabase, many people using it at once, real phones, real
cameras, and long video files.

## 5. Risks and limits

- Records typed online today stay in that one browser. Clearing the browser removes them.
- Each screen loads the newest 5,000 movements and 200 camera readings.
- The Google Sheets script in `apps-script/Code.gs` was changed in the project. If you use a sheet, paste it in again.
- Records in Google Sheets are not copied to Supabase by themselves.
- India's data protection law (DPDP Act) applies to visitor details. Ask a legal adviser before real use.

## 6. Before real use

1. Connect Supabase: follow [the database steps](./database/README.md).
2. Create the first administrator and switch off public sign-up.
3. Decide how long visitor and vehicle records are kept.
4. Turn on backups and a second sign-in step for administrators in Supabase.
5. Connect one real camera at one gate and check a full day against what the guard sees.
6. Choose a service for email or WhatsApp messages, if you want them.

## 7. Documents not written

These need answers from you: a comparison with named competitors, wireframes, and separate BRD, FRD and SRS documents. The
earlier [requirements and architecture](./REQUIREMENTS_AND_ARCHITECTURE.md) covers the first phase.
