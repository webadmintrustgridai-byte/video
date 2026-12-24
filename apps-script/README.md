# Google Sheets as the Gatewatch database

[`Code.gs`](./Code.gs) (v7.2.0) lets Gatewatch keep its records in a Google Sheet. No other server or database is needed.

## What goes in the sheet

| Tab                   | What it holds                                               |
| --------------------- | ----------------------------------------------------------- |
| `VEHICLES`            | Known vehicles, tags and the watchlist                      |
| `VEHICLE_MOVEMENTS`   | Entries, exits and number plate readings                    |
| `VIDEO_EVIDENCE`      | Details of saved photos and videos (files go to Drive)      |
| `CAMERAS_AND_GATES`   | Cameras, their health, and gate status                      |
| `SECURITY_AND_ALERTS` | Incidents, alerts and the activity log                      |
| `LOCATIONS`           | Your sites and which cameras belong to them (needs sign-in) |
| `CROWD_ZONES`         | Areas with a people limit (needs sign-in)                   |
| `CROWD_COUNTS`        | People counts, newest 20,000 kept (needs sign-in)           |
| `VISITORS`            | Visitors and their ID checks (needs sign-in)                |
| `REGISTRATIONS`       | People who registered before coming (needs sign-in)         |
| `HOSTS`               | Who visitors may meet, and their email (needs sign-in)      |
| `STAFF`               | Who may sign in, their role and locations                   |

Do not rename tabs or reorder columns.

Sample (demo) sites, zones and visitors are never sent to the sheet.

## Set it up

1. Create a Google Sheet, or open the one Gatewatch already uses. If it has data, make a copy first (**File → Make a copy**).
2. Choose **Extensions → Apps Script**. Replace everything in the editor with [`Code.gs`](./Code.gs) and save.
3. Choose `initializeDatabase`, press **Run**, and allow the permissions Google asks for.
4. Choose **Deploy → New deployment → Web app**. Set **Execute as** to _Me_ and **Who has access** to _Anyone_. If it is already deployed, choose **Manage deployments → Edit → New version** instead, so the address stays the same.
5. In Gatewatch, open **System & Tools → Google Sheets & Video**, paste the web app address and press **Save**.
6. When every link you use has the newest version of the app, go back to Apps Script, choose `createAdminCode` and press **Run**. The one-time code is in the **Execution log**.
7. Open the Gatewatch Admin app. Enter the admin email (`FIRST_ADMIN_EMAIL` in the code) and type the one-time code, with its dashes, as the password. Then choose your own password.
8. If this browser already has your own locations or visitors, press **Move to Google Sheets** in the message at the top.

**Updating from an older version:** paste the new `Code.gs`, save, and run `initializeDatabase` once. Google asks for one new permission, to send email for you; the emails to hosts need it. Then choose **Manage deployments → Edit → New version**. New columns are added at the end of the tabs and existing rows are kept.

**Step 6 switches sign-in on for everyone.** From then on, an older version of the app can no longer read or save anything in this sheet.

## Staff

The admin manages everyone under **System & Tools → Staff**.

| Role       | What they can do                                                                             |
| ---------- | -------------------------------------------------------------------------------------------- |
| Admin      | Everything: locations, cameras, settings and staff                                           |
| Supervisor | Incidents, watchlist, vehicle list, reports and gate control                                 |
| Operator   | Watch cameras, check number plates, look up vehicles, register visitors, mark alerts as seen |

- **Add a person:** enter their name, email and role. Give them the one-time code shown; they choose their own password. Tick the locations they may use.
- **Forgotten password:** press **New code**. The old password stops working.
- **Someone leaves:** press **Switch off**. They are signed out at once.
- **The admin forgets the password:** run `createAdminCode` again.

Visitors and vehicle owners do not have accounts.

## Registration before arrival

Visitors, contractors and employees fill in one form on their own phone, without signing in.

1. Staff sign-in must be on, and the location must be in the sheet.
2. The admin opens **Pre-registrations** and presses **Create link** for the location.
3. Share the link, or show the QR code.
4. Visitors go straight to the **Expected** list, or wait for their host (see below). A supervisor or admin approves contractors and employees under **Pre-registrations**, which adds the vehicle to `VEHICLES`.
5. At the gate, the guard opens **Visitor Tracking** and types the vehicle or pass number, or presses **Scan badge**.

### Host approval

1. The admin adds people under **Pre-registrations → Hosts**: name, email and location.
2. When someone registers to meet that person, using the same full name, the host gets an email with a link to approve or reject the visit.
3. Until then the visitor shows as **Waiting for host** and cannot be checked in.

- A location without hosts does not ask for approval. Visitors that staff type in do not need it either.
- If the name is not on the list, or the email could not be sent, a supervisor or admin answers under **Pre-registrations**. The visitor is not told that the name was not found.
- The email comes from the Google account that owns the script. Google limits how many it may send each day; Gatewatch sends one host at most 20 an hour.
- Anyone who has the link in the email can answer that visit, so hosts should not forward it.
- Visitors are not sent a message. They see the answer when they open their pass again.

- Anyone with the link can register for that location, so entries are not proof of who someone is. **Replace link** or **Switch off** stops the old link at once.
- The form can only add a registration, or read and change one with its pass number and mobile number. Wrong tries and the number of registrations per hour are limited.
- The link contains this script's web address, so never switch staff sign-in off while links are in use.
- Only the last 4 characters and the end date of a driving licence are kept.
- Registrations, and the visits and vehicles made from them, are deleted 90 days after they were last used. This happens when staff open the app. Records that staff typed in are not deleted. An employee who is never checked in at the gate counts as not coming.

## Good to know

- **Keep the spreadsheet private.** Anyone who can edit it can change the `STAFF` tab and read every record. Share the app, not the sheet.
- Passwords are not stored, only a one-way code of them. Five wrong tries lock an account for 15 minutes. People are signed out after 12 hours. This is weaker than a dedicated sign-in service: there is no two-step check, and no email is sent about sign-ins.
- The script checks the person and their role on every request. Hidden menus in the app are only for convenience.
- _Anyone_ in step 4 is needed because the app calls the script without a Google login; sign-in is what keeps others out.
- Locations, crowd counts, visitors and vehicles with a known owner are shared between computers. The watchlist, movements and alerts are saved to the sheet, but each browser shows only its own.
- Before sign-in is switched on, `API_KEY` in **Project Settings → Script Properties** (16 characters or more) can protect the sheet with one shared key. It is not used once sign-in is on.
- The script checks the rules again before saving: one open visit per mobile number, no check-in for a watchlisted vehicle, only the last 4 characters of an ID, and no overwriting someone else's newer change.
- Other computers' changes appear within about five minutes, or straight away when you return to the window.
- **Remove unwanted tabs:** choose `removeUnusedTabs` and press **Run**. It deletes old Gatewatch tabs that have no records, and an empty `Sheet1`. The **Execution log** lists what it removed and what it kept. Old tabs with records, and tabs Gatewatch did not make, stay; delete those yourself if you do not need them.
- Google limits how much a script can do each day. This suits a few sites and staff; move to a full database if it becomes slow.
