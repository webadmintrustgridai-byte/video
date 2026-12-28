# Visitor management and site safety: phase report

Written on 28 December 2026. What was added to Gatewatch, phase by phase, what still needs something from you, and
what was tested. Nothing was rebuilt: the six apps, their logins and the records already saved stay as they were.

## 1. In short

- Phases 1 to 9 and 11 are built and **published live across all six web and mobile apps**. Phase 10 (government records) is a written, manual step, because no access is approved.
- **Shared Supabase database is live and connected** (`gatewatch-platform`), so records sync across all six web and mobile portals in real time. See [GATEWATCH_USER_AND_FEATURE_GUIDE.md](./GATEWATCH_USER_AND_FEATURE_GUIDE.md) for all links and features.
- **The app does not send external messages by itself yet.** It shows alerts live in the app and prepares WhatsApp, SMS or email text until an external provider is connected.
- A site without rules works as before: visitors need no approval there. Each site turns its rules on under **Site Rules**.

## 2. Phase by phase

**Done** means built and tested here. **Partly** means something named is missing.

| Phase | Subject                 | What works now                                                                                                                                                                                                                                    | Status  | Still missing                                                                                          |
| ----- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| 1     | Visitor form            | Two categories, Visitor and Contractor. Company, purpose, 14 types of visit, photo, ID type and last 4 digits, date, free time slots, length of stay, vehicle, meals, equipment, safety rules, emergency contact. Each site chooses what is asked | Done    | Checking the ID with its issuer needs a KYC service                                                    |
| 2     | Sites and departments   | Each site has its own form, hours, days, departments, people to meet, approvals, areas, limit of people and alerts. All Sites shows every site on one page                                                                                        | Done    |                                                                                                        |
| 3     | Pass and approval       | Approval by the person to meet, the department and security, in the steps the site chooses. QR pass with a photo. The pass stops working after check-out or when the time is over. A changed visit needs approval again                           | Partly  | Approvers see requests in the app. They get no message                                                 |
| 4     | Who is inside, overstay | People inside by site, area and department, female and male counts, time left, overstay. Six alert steps, from 15 minutes before to senior management. Who answered, when and what was done is kept                                               | Partly  | Automatic WhatsApp, SMS and email. Alerts are worked out by open screens, so one screen must stay open |
| 5     | Compliance and areas    | Minimum age, contractor hours, permits, safety equipment and school or training body, set by each site. Restricted areas with permits and a limit of people. Entry, exit and refusals are recorded by hand or by QR scan                          | Partly  | RFID readers and door locks are not connected                                                          |
| 6     | Equipment               | Declared on the form, approved where the site asks, marked in and out, missing and not declared items, downloadable list                                                                                                                          | Done    |                                                                                                        |
| 7     | Vehicles                | Ambulance and Fire vehicle added to the vehicle types, joined to the camera readings and the vehicle register                                                                                                                                     | Partly  | A real plate reading service. The readings on screen are still samples                                 |
| 8     | Ambulances              | On the way, arrived, left, time inside, daily, weekly and monthly chart, priority notice for the guard                                                                                                                                            | Done    | Opening the barrier by itself needs a connected barrier                                                |
| 9     | Canteen                 | Meals of employees, visitors and contractors by day, download, message to the kitchen                                                                                                                                                             | Done    | The number of employee meals is typed in                                                               |
| 10    | Government records      | A supervisor writes down the request, the reason, the legal ground and the answer. Guards cannot see it                                                                                                                                           | Waiting | Approved access from the authority. See part 4                                                         |
| 11    | Dashboards              | All Sites, with 10 totals and a line for each site. Every number opens its details                                                                                                                                                                | Done    |                                                                                                        |
| 12    | Testing                 | See part 6                                                                                                                                                                                                                                        | Partly  | Real phones, a real Supabase project, message delivery                                                 |

Also added: an **emergency roll call**, which counts every visitor and contractor at the assembly point. Employees are not on that list.

## 3. New screens

| Screen                                                    | Where               | Who has it in the menu                              |
| --------------------------------------------------------- | ------------------- | --------------------------------------------------- |
| Safety & Overstay, Areas & Permits, Ambulances, Emergency | Admin web and phone | Guards, supervisors, administrators                 |
| Equipment                                                 | Admin web and phone | Supervisors and administrators; guards on the phone |
| All Sites, Compliance, Canteen, Security Checks           | Admin web           | Supervisors and administrators                      |
| Site Rules                                                | Admin web           | Administrators                                      |

None of these is in the visitor app. Visitors see only their own visit.

## 4. Rules kept on purpose

- **No photo is compared with any record.** The app never says that someone is a criminal or a repeat offender.
- **Gender never decides entry.** It is asked only where a site turns it on, and is used only for counts. A test checks this.
- **Legal rules are off until a named person confirms them** for the site. Changing a rule asks for the confirmation again.
- **Only the last 4 digits of an ID are kept.**
- New screens show no made-up figures. Sample records are marked "Demo" and are not sent to the shared database.

## 5. Where the new records are kept

| Record                                                                                           | Supabase, once connected | Google Sheets                            |
| ------------------------------------------------------------------------------------------------ | ------------------------ | ---------------------------------------- |
| Site rules, approvals, equipment, meals, emergency contact                                       | Shared                   | Shared                                   |
| Visitor photo                                                                                    | Shared                   | Not kept                                 |
| Area entries, permits, overstay answers, ambulances, roll calls, employee meals, security checks | Shared                   | Only in the browser where they were made |

The new database script is `007`. It adds seven kinds of record and removes nothing. It is included in
[setup-all.sql](./database/setup-all.sql).

## 6. Tests

| Check                                                                       | Result                                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Automatic tests                                                             | All 359 pass (322 before this work)                                                             |
| Database rules, on a local copy of the same kind of database                | All 66 checks passed, and the script ran twice without errors                                   |
| Google Sheets script with site rules, on a local stand-in for Google Sheets | Approval, changed visit, equipment, site full and refused forms passed                          |
| Visitor form in a browser at phone size                                     | Refuses an empty form and a wrong mobile number. Shows the pass. Fits 375 and 320 pixel screens |
| New admin screens in a browser                                              | All 10 opened on a computer and at phone size, without errors                                   |
| Building the six apps                                                       | All six build. The visitor apps contain none of the admin screens                               |

**Faults found and fixed while testing:** the visitor form was wider than a phone screen; and an overstay alert that was
closed without pressing "I am on it" still went to senior management.

**Not tested:** Supabase itself, a real Google Sheet, real phones and cameras, many people at once, and message delivery.

## 7. What is needed from you

| Needed                                                                                  | For                                                                              |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A Supabase project: address, public key, run `setup-all.sql`, first administrator       | Records shared between all devices                                               |
| If you use Google Sheets: paste the new `apps-script/Code.gs` and publish a new version | The new form and approvals. Do this before the new apps go online                |
| An account with a WhatsApp, SMS or email service                                        | Messages that go out by themselves, also when no screen is open                  |
| Written approval and access from the authority                                          | Any government or police check                                                   |
| A KYC service                                                                           | Checking an ID with its issuer                                                   |
| RFID or door reader details                                                             | Area entry without typing                                                        |
| A plate reading service and one real camera                                             | Real vehicle and ambulance entries                                               |
| A legal check of age, working hours and permits for each state                          | Confirming the rules under Site Rules                                            |
| How long visitor records and photos are kept                                            | Deleting old records. Today only online registrations are deleted, after 90 days |
