# Connect the shared database

This turns on staff sign-in and moves locations, crowd counts, visitors and ID checks out of each
browser. Until it is done, the app keeps working as before, with one demo account.

## 1. Ask Lovable to change the database

Paste this into Lovable, followed by the whole of [shared-access.sql](./shared-access.sql):

> Apply this SQL as a new migration, exactly as written. It adds staff roles, access by location,
> crowd zones and counts, and visitors. It also replaces every existing access rule, because the
> current ones let anyone read and change most tables, including staff roles. Then turn off public
> sign-up, and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for this app. Never put the
> service role key in the app.

After this, nothing in the database can be read without signing in. If another program uses the
public key, it will stop working until it signs in or runs on a server.

## 2. Create the first administrator

1. In Supabase, open **Authentication**, then **Users**, and invite yourself.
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

## 4. Move records already typed in

Sign in as an administrator on each computer that was used before. A yellow bar offers to move its
records. Only records the database accepted are removed from the browser. Demo data is never moved.

## Still open

- **Vehicles, alerts, gates and recordings** need sign-in, but are not split by location: every
  signed-in member of staff sees them all. Cameras and vehicle history are still kept in each browser.
- **Vehicle photos** can be opened by anyone who has the exact link. The same may be true of
  recordings.
- **Deleting old visitor records** needs a period from you. Nothing is deleted automatically.
