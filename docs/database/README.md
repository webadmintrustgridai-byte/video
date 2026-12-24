# Connect the shared database

This uses Supabase for staff sign-in, locations, crowd counts, visitors, ID checks,
pre-registrations and hosts. No server of your own is needed. Until it is done, the app keeps
working as before.

## 1. Set up the database

1. In your Supabase project, open **SQL Editor**, paste the whole of
   [shared-access.sql](./shared-access.sql) and press **Run**. It is enough on its own for a new
   project, and it is safe to run again. If Lovable manages the project, ask Lovable to apply it.
2. Under **Authentication**, turn off public sign-up.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon or publishable key) before building
   the admin, user and visitor apps. Never use the service role key.

The script replaces every older access rule, because those let anyone read and change most tables.
After it, nothing can be read without signing in. If another program uses the public key, it will
stop working until it signs in or runs on a server.

Visitors do not sign in. Their page can only call `gatewatch_visitor`, which adds one registration,
or opens one with its pass number and mobile number.

## Host approval

Supabase cannot send these emails by itself. Under **Pre-registrations**, press **Copy link for
host** and send the link to the host. They approve or reject without signing in. A supervisor can
also answer for them.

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

| Role                | Sees                | Can do                                                  |
| ------------------- | ------------------- | ------------------------------------------------------- |
| Security operator   | Their own locations | Count people, register and check in visitors, check IDs |
| Security supervisor | Their own locations | The same, and manage vehicles, the watchlist and gates  |
| Administrator       | Every location      | Everything, including locations, crowd zones and staff  |
| Client              | Their own locations | Uses the User app only. Looks, but never sees visitors  |

A client account opens only the User app, and a staff account opens only the Admin app. A client can
read its own locations, crowd zones and crowd counts. The database refuses everything else.

## 4. Move records already typed in

Sign in as an administrator on each computer that was used before. A yellow bar offers to move its
records. Only records the database accepted are removed from the browser. Demo data is never moved.

## Still open

- **Vehicles, alerts, gates and recordings** need sign-in, but are not split by location: every
  signed-in member of staff sees them all. Cameras and vehicle history are still kept in each browser.
- **The User app** shows a client its locations and crowd counts from the database. Cameras, vehicles,
  sensors, alerts and incidents are not in the database yet, so it cannot show real ones.
- **Vehicle photos** can be opened by anyone who has the exact link. The same may be true of
  recordings.
- **Vehicle readings, alerts and the watchlist** are not moved to a new Supabase project. They stay
  in each browser.
- **Records in Google Sheets** are not copied across automatically.
- **Deleting old visitor records** needs a period from you. Only registrations made online, and the
  visits made from them, are deleted 90 days after they were last used.
