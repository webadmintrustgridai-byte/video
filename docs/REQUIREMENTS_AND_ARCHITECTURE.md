# Gate Management Platform: Requirements, Architecture and Plan

Status: 23 December 2026. Results are in [VERIFICATION_REPORT.md](./VERIFICATION_REPORT.md).

## 1. Scope of this phase

This covers section 8 of the brief, "Today's implementation priorities", and the later request for
Location with an India map, Crowd Analytics, Visitor Tracking and KYC Verification (section 7).

## 2. Gap analysis

| Area                   | Before                                                                    | Now                                                                               |
| ---------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Locations              | Sites could be recorded, but nothing filtered by them                     | One selector filters counts, alerts, live wall, vehicles and reports              |
| Entry and exit counts  | Blacklisted vehicles counted as entries; exits of earlier arrivals missed | Blocked attempts are separate; exits count on the day they happen                 |
| KPI trends             | Fixed percentages written into the code                                   | Removed. A trend appears only when it is calculated                               |
| Phone live streaming   | Video stayed inside the same browser tab                                  | Publishes to the media gateway (WHIP), so another device can watch (WHEP)         |
| Alert priority         | Alerts listed, not linked to feeds                                        | Feeds are ordered by their most severe open alert                                 |
| Repeated camera alerts | One new alert per reconnect attempt                                       | One alert until someone acknowledges it                                           |
| IoT                    | None                                                                      | Sensor register, thresholds, history and incidents. No device connected yet       |
| Visitors, KYC, crowd   | None                                                                      | Built for typed-in and sample data; see the verification report                   |
| Sign-in and roles      | One built-in administrator account in the browser                         | Staff sign-in, roles and locations are built; off until the database is connected |

## 3. Architecture

```
CCTV (RTSP) ──► MediaMTX gateway ──HLS / WHEP──► Dashboard
Phone /capture ──WHIP──► MediaMTX gateway ──WHEP──► Dashboard
IoT device ──MQTT──► IoT gateway ──► Supabase sensor_readings ──realtime──► Dashboard   (pending)
Dashboard ──► Google Apps Script ──► Google Sheets                                      (existing)
```

- **A location is an existing facility.** Its assigned cameras decide what belongs to it, because
  every visit, plate read, alert, gate and recording already carries a camera ID. No stored record
  had to change. A camera belongs to one location at a time.
- **Long-lived connections stay off Vercel.** RTSP and MQTT need a process that keeps running, so
  they belong on the gateway computer.
- **Phone path:** `mobile/<location code>/<phone id>`. The dashboard reads the location from it.
- **Sensor alerts fire when a level rises**, not on each reading. Late readings are kept but do not
  alert.
- **AI does not open safety-critical gates.** A plate match can hold a gate; releasing it stays with
  an operator.

### Where data is stored

Staff sign-in and shared records use Supabase, connected on 28 December 2026: see
[database/README.md](./database/README.md). Without Supabase, locations, camera assignments, sensors and incident status are saved **in that
browser only**. Another computer will not see them. Supabase must be connected before several
control rooms can share a setup.

## 4. Database changes (proposal)

`AGENTS.md` says schema changes go through Lovable, so no migration was added. The existing
facility tables are enough for locations. Sensors need:

```sql
create table public.sensors (
  id uuid primary key default gen_random_uuid(),
  device_id text not null unique,
  name text not null,
  type text not null,
  facility_id uuid references public.manufacturing_facilities(id) on delete set null,
  camera_id text,
  warn_at double precision,
  critical_at double precision,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.sensor_readings (
  id bigint generated always as identity primary key,
  device_id text not null references public.sensors(device_id) on delete cascade,
  value double precision not null,
  battery smallint check (battery between 0 and 100),
  recorded_at timestamptz not null default now(),
  unique (device_id, recorded_at)
);
create index on public.sensor_readings (device_id, recorded_at desc);
```

Row-level security must be enabled on both, with inserts allowed only for the gateway's
service role. Check the facility table name against the live schema before running this. The
dashboard listens to `sensor_readings`; saving the sensor list itself to Supabase is still to be
written.

## 5. Feasibility

| Item                                                   | Feasible | Needs                                                                                                                          |
| ------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Phone streaming                                        | Yes      | A running gateway with HTTPS. Phones allow the camera only on secure pages                                                     |
| CCTV / IP cameras                                      | Yes      | RTSP address and login for each camera, on the gateway's network. H.264 for browsers                                           |
| Remote viewing                                         | Yes      | A public gateway address, open UDP port 8189 or a TURN server, and gateway sign-in                                             |
| IoT sensors                                            | Yes      | Devices, an MQTT broker, a small bridge service and the tables above                                                           |
| Drone video                                            | Depends  | A drone or controller that can send RTMP or RTSP                                                                               |
| Crowd counting, fire or intrusion detection from video | Yes      | A GPU or edge device running a vision model. The browser cannot do this reliably for many feeds                                |
| KYC                                                    | Yes      | A licensed verification provider, encrypted storage, consent and retention rules. Reading a document (OCR) is not verification |
| Automatic barriers                                     | Yes      | A relay or PLC, a manual override and a site safety review                                                                     |

## 6. Plan

1. **Pilot one site:** connect Supabase, run the gateway, and test one CCTV camera and one phone.
2. **Real sign-in** with roles and access by location: built, to be connected with
   [these steps](./database/README.md).
3. **Visitors and KYC:** move the built screens to secure storage, then connect a KYC provider.
4. **IoT:** the bridge service and the first sensor.
5. **Vision models:** crowd counting, intrusion and tailgating.
6. **Drone video**, once the hardware is chosen.

## 7. People modules and map

Crowd zones, counts, visitors and ID checks are kept in `site-ops-context.tsx`, in browser storage.
Their rules are in `crowd-engine.ts`, `visitor-engine.ts` and `tailgating-engine.ts`, and their alerts
join the normal incident list. Visitor details in browser storage are readable by anyone using that
computer, so do not enter real visitors until the shared database exists.

The map is drawn in the app and needs no map service. State boundaries come from
[DataMeet](https://github.com/datameet/maps) (CC BY 4.0), simplified.

See also [the design image](./design/app-flow.png) and [the implementation prompt](./IMPLEMENTATION_PROMPT.md).
