# Connect the shared database

This uses Supabase for staff sign-in and all shared records: locations, visitors, registrations, vehicles,
movements, alerts, cases, evidence and settings. No server of your own is needed. Until it is done, the
app keeps working as before.

## 1. Set up the database

1. In your Supabase project, open **SQL Editor**, paste the whole of
   [setup-all.sql](./setup-all.sql) and press **Run**. It is enough on its own for a new project,
   deletes no records, and is safe to run again. If Lovable manages the project, ask Lovable to apply it.
2. Under **Authentication**, turn off public sign-up.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon or publishable key) before building
   the admin, visitor, integration, setup and control room apps. Never use the service role key.

The script replaces every older access rule, because those let anyone read and change most tables.
After it, nothing can be read without signing in. If another program uses the public key, it will
stop working until it signs in or runs on a server.

Visitors do not sign in. Their page can only call `gatewatch_visitor`, which adds one registration,
or opens one with its pass number and mobile number.

If you ran an older `setup-all.sql` before, run the new one again. It adds the site safety records (script `007`) and
the site rules, and keeps everything already saved.

For a project that is already set up, run these:

| File                                     | What it does                                                                                                                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [update-now.sql](./update-now.sql)       | **Run this once.** Adds the tables for company locations, gates and IP cameras, the list of alerts sent to Jira and email, and the visitor's laptop photo. It keeps everything already saved. |
| [rename-to-isi.sql](./rename-to-isi.sql) | Writes the company name as ISI in the names of locations.                                                                                                                                     |

The apps save locations as before. Three tables are filled from them by the database itself, and can
only be read:

| Table               | One row for each                                                               |
| ------------------- | ------------------------------------------------------------------------------ |
| `company_locations` | Location: company, address, latitude and longitude                             |
| `company_gates`     | Gate: its location, and if visitors and vehicles may use it                    |
| `ip_cameras`        | IP camera: its location and address, always without the user name and password |

Since script `010`, a visit typed in by staff also waits for the approvals of the location. It is in both
`setup-all.sql` and `update-now.sql`. Run it before the new version of the apps is published.

### Sample data

[demo/seed-demo-data.sql](./demo/seed-demo-data.sql) adds 30 days of made-up records with the tag `DEMO_DATA`. It is safe to
run two times. [demo/remove-demo-data.sql](./demo/remove-demo-data.sql) removes only those. Never run
`demo/seed-demo-audit.sql` in a live database: the activity log cannot be deleted.

### Sensors

After `update-now.sql`, an administrator opens **Integration**, **Sensors**, presses **Connect** on a
sensor and makes a key. The window shows the address, the headers and the message to enter in the
sensor or its gateway. The key is shown one time; the database keeps only a fingerprint of it. A new
key replaces the old one. A sensor may send one reading in a second, and nothing older than one day.

### Jira and email

Major alerts become one Jira ticket and one email to the security team. In Vercel, open the project
**gatewatch-integration**, then **Settings**, **Environment Variables**, add these yourself, and
publish again. They stay on the server.

| For   | Names                                                                          |
| ----- | ------------------------------------------------------------------------------ |
| Jira  | `JIRA_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`                 |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (optional) |

For Jira, use a project of its own for alerts. Then the tickets do not mix with other work.
`JIRA_URL` can be any link of your Jira site. Tickets are made as type Task; if the project has no
Task, write its type in `JIRA_ISSUE_TYPE`. Make the token at
<https://id.atlassian.com/manage-profile/security/api-tokens> with **Create API token**, the one
without scopes. After publishing, open **Integration**, **Jira & messages** and press **Test Jira**.

## 2. Create the first administrator

1. In Supabase, open **Authentication**, then **Users**, and add yourself.
2. In the **SQL Editor**, run this with your own email address:

```sql
update public.user_profiles set role = 'admin', is_active = true
where email = 'your-email';
```

3. Check who else is switched on. Anyone could edit this list under the old rules, so switch off
   every person you do not recognise:

```sql
select email, role, is_active from public.user_profiles where is_active;
```

## 3. Add staff

1. Invite each person in Supabase, as above.
2. In the app, open **System & Tools**, then **Operator Profile**.
3. Under **Staff access**, choose their role and locations, then **Switch on**.

| Role                | Sees                | Can do                                                 |
| ------------------- | ------------------- | ------------------------------------------------------ |
| Security operator   | Their own locations | Count people, check visitors in and out, check IDs     |
| Security supervisor | Their own locations | The same, and manage vehicles, the watchlist and gates |
| Administrator       | Every location      | Everything, including locations, crowd zones and staff |

Visitors have no account. They use the Visitor app with the link of the location.

## 4. Move records already typed in

Sign in as an administrator on each computer that was used before. A yellow bar offers to move its
records. Only records the database accepted are removed from the browser. Demo data is never moved.

## Still open

- **Live updates between screens** and the file links have been tried on a local copy only, not on Supabase.
- **Vehicle photos and recordings** are private. The app opens them with links that end after 15 minutes.
- **Vehicles, movements, alerts and the watchlist** already in a browser are not moved to a new project.
- **Records in Google Sheets** are not copied across automatically.
- **Deleting old visitor records** needs a period from you. Only registrations made online, and the
  visits made from them, are deleted 90 days after they were last used.
