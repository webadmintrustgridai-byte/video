# Gatewatch by TRUSTGRID.AI — Complete Feature & User Guide

**Simple guide to every app, feature, live link, and how all your data connects through Supabase.**

---

## 1. All 4 Live App Links (Desktop & Mobile)

All 4 apps below are connected to the same shared **Supabase** cloud database (`gatewatch-platform`, Mumbai `ap-south-1`). Anything saved on one phone or computer appears live across all authorized devices.

| Portal | Desktop (Web) | Mobile (Phone / PWA) | Who Uses It |
| :--- | :--- | :--- | :--- |
| **Admin** | https://video-chi-ten.vercel.app | https://gatewatch-mobile.vercel.app | Admins, Security Supervisors, and Gate Guards |
| **Visitor / User** | https://gatewatch-visitor.vercel.app | https://gatewatch-visitor-mobile.vercel.app | Visitors and Contractors (Registration & QR Pass — no account needed) |

### Direct Site-Specific Visitor Links (Optional)

Opening the main Visitor link above automatically loads **TRUSTGRID Chennai Plant** and lets the visitor switch to **Bengaluru** or **Madurai**. You can also share a direct link for a specific site (or display its QR code from **Admin → Pre-registrations** or the **Visitor QR code** button):

- **TRUSTGRID Chennai Plant**
  - Desktop: `https://gatewatch-visitor.vercel.app/#db.TGCH-N01A-2026-GATE`
  - Mobile: `https://gatewatch-visitor-mobile.vercel.app/#db.TGCH-N01A-2026-GATE`
- **TRUSTGRID Bengaluru Tech Campus**
  - Desktop: `https://gatewatch-visitor.vercel.app/#db.TGBL-R02A-2026-GATE`
  - Mobile: `https://gatewatch-visitor-mobile.vercel.app/#db.TGBL-R02A-2026-GATE`
- **TRUSTGRID Madurai Logistics Hub**
  - Desktop: `https://gatewatch-visitor.vercel.app/#db.TGMD-U03A-2026-GATE`
  - Mobile: `https://gatewatch-visitor-mobile.vercel.app/#db.TGMD-U03A-2026-GATE`

---

## 2. Roles & Access (Simple Overview)

Access is controlled automatically by Supabase security rules — each role only sees the screens and locations they are allowed to use.

| Role | App Used | What They Can Do |
| :--- | :--- | :--- |
| **Administrator** | Admin Web & Mobile | Full control across all sites: add sites, configure site rules, manage staff roles, cameras, vehicles, visitors, incidents, and reports. |
| **Security Supervisor** | Admin Web & Mobile | Assigned sites only: approve contractors/visitors/equipment, manage vehicle registry & watchlist, handle incident cases, log security checks, and export reports. |
| **Gate Guard (Operator)** | Admin Mobile & Web | Simplified frontline screen: check visitors in/out, scan QR passes, verify IDs (last 4 digits), log area entry/exit, track ambulances, run emergency roll calls, and capture gate photos/videos. |
| **Visitor / Contractor** | Visitor Web & Mobile | No account needed: take a live camera photo or choose one, fill the simple 3-step form, get an instant QR pass, and log back in anytime with just your **Pass Number** to view or edit your details. |

### How to Add Your Own Team Members
1. Open your **Supabase Dashboard → Authentication → Users** and click **Add user / Invite user**.
2. Open **Gatewatch Admin → Staff** (in the left menu).
3. Pick the person's **Role**, tick their **Locations**, and switch their account **On**.

---

## 3. All Features Explained Simply

### A. Command Center & Multi-Site Visibility
- **Command Center**: Your main daily overview — today's vehicle entries/exits, vehicles inside now, visitors inside, crowd counts, online cameras/sensors, open alerts, hourly traffic chart, and interactive **India Sites Map**.
- **Quick Actions Strip**: One-click shortcuts right on the Command Center for **Visitors**, **Visitor QR Code**, **All Sites**, **Live Cameras**, and **Reports**.
- **All Sites Dashboard**: One summary screen showing every site side by side (people inside, contractors, pending approvals, overstays, rule issues, equipment inside/missing, ambulances, and daily meals). Click any number to drill straight into details.
- **Locations Comparison**: Side-by-side comparison of cameras, vehicles, people, and alerts across every campus.
- **Global Search (`Ctrl+K`)**: Instant unified search across vehicles, plates, visitors, passes, employees, companies, incidents, cameras, and locations.

### B. Visitor & Contractor Management
- **Self-Registration, Live Camera Photo & Digital QR Pass**: Visitors and contractors register from their phone or computer with live camera photo capture (*Take a photo* opens the camera directly), pick their site, ID, date/time slot, and optional extras — and immediately get a **Pass Number (`GW-XXXX-XXXX`)** and downloadable QR badge image. They can log back in anytime with just their **Pass Number** to see their QR pass and full details.
- **Site Rules (Per-Site Customization)**: Every facility can configure its own form fields (photo, emergency contact, gender, DOB, safety agreement), visiting hours, departments, host directory, approval steps, capacity limit, and equipment rules.
- **Multi-Step Approvals**: Supports instant pass issuance (no wait) or step-by-step approval by **Host → Department → Security** depending on site rules. Editing a visit automatically re-checks approval.
- **Live Visitor Tracking, Male/Female Counts & Area Tracking**: Found under **Visitors** (Admin Desktop sidebar & Admin Mobile bottom tab), **Safety & Overstay**, **Command Center** KPI strip, and **Admin Mobile Home**. Shows live **Female** and **Male** counts (inside now + total), current tracked area for each visitor, quick **Overstaying** filter, vehicle camera match, and List / Table / Calendar views.
- **Overstay Alerts Inside Profiles**: If any visitor stays past their scheduled check-out time, a clear red **Overstay Alert** banner (with exact overdue time, scheduled exit, current area, and host contact) appears immediately inside:
  1. The **Visitor's own profile** when they log in with their pass number on Visitor Web or Visitor Mobile (while keeping their QR pass scannable for exit check-out),
  2. **Admin → Visitors → Details** (visitor profile dialog),
  3. **Admin → Visitors → Visitor 360°** profile, and **Safety & Overstay** alerts.
- **ID / KYC Verification (Privacy-First)**: Records ID type and **only the last 4 characters** with visitor consent timestamp and officer name. Full ID numbers are never stored.
- **Visitor 360° & Lifecycle**: Complete visit history per visitor, gender badge, live area & overstay alert, group visits, multi-day passes, no-show handling, and decoupled visitor vs. vehicle exit tracking.

### C. Site Safety, Compliance & Facility Operations
- **Safety & Overstay Watcher**: Live view of everyone currently inside by site, area, and department, with countdown time remaining and **6-stage overstay escalation** (from 15 minutes before exit up to senior management), logging who responded and what action was taken.
- **Areas & Restricted Permits**: Define open vs. restricted zones (e.g., Production Area, Chemical Storage, Data Center, R&D Lab) with required safety permits and occupancy caps. Guards log area entries/exits and automatic refusals.
- **Equipment Tracking**: Visitors declare laptops, cameras, USB drives, or tools on the form. Restricted items require supervisor clearance; guards mark items **In**, **Returned**, or **Missing**, and can add undeclared items found at the gate.
- **Compliance Checks**: Enforces confirmed site-level rules (minimum age, contractor permits, contractor hours, required PPE, and institutional visit details). Legal rules remain inactive until explicitly confirmed by a named officer.
- **Ambulances & Emergency Vehicles**: Priority tracking for ambulances and fire vehicles (**On the Way → Arrived → Left**), duration on site, priority gate notice, and daily/weekly/monthly charts.
- **Canteen & Meal Planning**: Combines visitor/contractor meal requests from registration forms with daily employee meal counts for the kitchen, with CSV export and kitchen summary.
- **Emergency Roll Call**: One-click assembly-point headcount during a fire drill or real emergency — lists every visitor and contractor currently inside so officers mark each person **Safe** and track anyone unaccounted for.
- **Security Checks Log**: Supervisor-only log for recording official authority verification requests, legal grounds, and outcomes (never visible to guards).

### D. Vehicles, ANPR & Gate Operations
- **Live Multi-Camera Wall**: View live camera grids (`1×1`, `2×2`, `3×3`, `4×4`) with HLS, WebRTC, MediaMTX gateway, uploaded video clips, or simulated test feeds.
- **Mobile Gate Capture**: Use a phone camera directly at the gate to capture a vehicle photo/clip and log its plate.
- **Analyze Video Clip**: Upload a local video file in the browser to inspect frames and test plate detection.
- **Vehicle Registry & Bulk Import**: Manage Employee, Company, Visitor, Contractor, Vendor, Delivery, Commercial, and Emergency vehicles — including bulk import from **Excel / CSV** files.
- **Watchlist (Blacklist) & Alerts**: Flag restricted vehicles with threat levels (`Critical`, `Warning`, `Informational`). Any match triggers an immediate alert and blocks automatic check-in.
- **Vehicle 360° & Presence Calendar**: Full history for any plate: visits, dwell time, daily calendar, charts, movement timeline, and unresolved entries.
- **Attribute Mismatch & Anomaly Verification**: Detects vehicle type/color mismatches, impossible travel times (cloned plates), and low-confidence reads with side-by-side comparison.
- **Gate / Barrier Operations**: Track gate status (`OPEN`, `CLOSED`, `HOLD_CLOSED`, `EMERGENCY_LOCKED`) and log manual overrides with full audit trail.

### E. Incidents, Evidence, IoT & Reports
- **Incidents & 8-Stage Case Management**: Track alerts from generation through verification, assignment, investigation, action taken, resolution, and supervisor-approved closure with SLA timers.
- **Private Evidence & Video Recordings**: Encrypted private Supabase storage buckets (`vehicle-snapshots`, `cctv-recordings`, `evidence`) using expiring signed URLs, SHA-256 integrity hashes, and **Legal Hold** protection so case evidence cannot be deleted.
- **IoT Sensors & Crowd Zones**: Track gate, fire, smoke, and motion sensors alongside manual/camera crowd counts and capacity alerts.
- **Shift Handover & 15-Source Device Registry**: Digital shift handover checklists between outgoing and incoming guards, plus unified health tracking across 15 hardware/connector types.
- **Reports & Exports**: 18 ready-to-export operational, vehicle, visitor, incident, and compliance reports in **CSV, Excel, and PDF** formats with masked phone numbers for privacy.
- **Tamper-Evident Audit Log**: Hash-chained immutable security audit log recording every sensitive action (cannot be edited or deleted).

---

## 4. How All Databases Are Connected (Supabase)

Everything flows into one central **Supabase PostgreSQL + Auth + Realtime + Private Storage** project (`gatewatch-platform`).

```mermaid
flowchart LR
  VW["Visitor / User Web & Mobile"] -->|gatewatch_visitor RPC| SB[("Supabase Cloud DB\nPostgreSQL + RLS + Realtime")]
  AW["Admin Web & Mobile"] -->|Supabase Auth + RLS| SB
  AW -->|Private Signed URLs| ST[("Supabase Storage\nSnapshots, CCTV, Evidence")]
  ST --> SB
```

### What Is Stored in Supabase (100% Connected)

| Data Area | Supabase Tables / Storage | Live Sync |
| :--- | :--- | :--- |
| **Staff, Roles & Site Access** | `auth.users`, `public.user_profiles`, `public.user_locations` | Instant |
| **Sites, Areas, Parking & Rules** | `public.manufacturing_facilities`, `public.organizations`, `public.buildings`, `public.zones`, `public.gates`, `public.lanes` | Realtime |
| **Visitors, Passes, Approvals & Photos** | `public.registrations`, `public.registration_links`, `public.registration_photos`, `public.visitors`, `public.visitor_appointments`, `public.approval_steps`, `public.visitor_sessions` | Realtime |
| **Crowd Zones & Counts** | `public.crowd_zones`, `public.crowd_readings` | Realtime |
| **Vehicles, Movements, Watchlist & Gates** | `public.app_records` (`vehicles`, `visits`, `detections`, `blacklist`, `gates`, `vehicle_tags`, `vehicle_meta`, `vehicle_associations`, `vehicle_permissions`) + `public.blacklist` mirror | Realtime |
| **Master Directories** | `public.app_records` (`organizations`, `companies`, `employees`, `contractors`) | Realtime |
| **Site Safety & Facility Ops** | `public.app_records` (`access_events`, `safety_permits`, `escalations`, `ambulance_trips`, `meal_plans`, `security_checks`, `roll_calls`) + reporting views (`visitor_visits`, `visit_approvals`, `equipment_declarations`, `meal_requests`, `site_zones`) | Realtime |
| **Alerts, Incidents, Cases & Notifications** | `public.app_records` (`alerts`, `mismatch_alerts`, `incidents`, `incident_overrides`, `incident_cases`, `policies`, `anomaly_rules`, `handovers`, `devices`, `sensors`, `sensor_events`) + `public.notifications` + `public.sensor_readings` | Realtime |
| **System Settings & Audit Trail** | `public.system_settings`, `public.security_audit_logs` (immutable SHA-256 hash chain) | Instant |
| **Photos & Evidence Media** | Private buckets: `vehicle-snapshots`, `cctv-recordings`, `evidence` | Signed URLs |

### Offline Safety
- Mobile and desktop apps work as installable **PWAs** (Progressive Web Apps).
- If internet drops at a gate, changes queue safely on the device (`gatewatch_unsent_v1`) and sync automatically to Supabase as soon as the connection returns.
- Optimistic version locking prevents two officers from silently overwriting each other's edits.

---

## 5. Desktop vs. Mobile Experience

| Experience | Designed For | Highlights |
| :--- | :--- | :--- |
| **Admin Desktop** | Control Room / Office | Organized 4-section sidebar, Quick Actions strip, full multi-site tables, India map, charts, analytics, global `Ctrl+K` search, full-screen SOC mode, and 18 report exports. |
| **Admin Mobile (Post)** | Gate Guards & Field Supervisors | Live At-a-Glance summary bar (Visitors In, Vehicles In, Open Alerts), 1-tap Visitor QR Code, clean "Gate Desk" & "Site Safety" tile groups, Back-to-Home bar on every sub-screen, bottom 5-tab bar, and phone camera capture. |
| **Visitor / User Desktop & Mobile** | Guests & Contractors | Distraction-free mobile-friendly form, instant site selection, date/time picker, pass lookup, 1-tap Copy Pass Number, downloadable QR badge image, and light/dark mode toggle. |

---

## 6. Current Pre-Configured Sites & 10 Connected Demo Visitors

Three ready-to-use sites and **10 connected demo visitors (`Visitor 1` to `Visitor 10`)** are live in Supabase so you can test every workflow immediately (5 Female, 5 Male; 6 inside now — 3 Female & 3 Male; 3 overstaying; 2 expected; 2 checked out — all connected to areas, vehicles, ANPR detections, parking slots, permits, meals, crowd counts, and notifications):

### Sites
1. **TRUSTGRID Chennai Plant** (`TG-CHN-01`) — Chennai, Tamil Nadu · 25 visitor parking spots · Instant visitor QR pass · 5 areas · 2 cameras (`CAM-01`, `CAM-02`).
2. **TRUSTGRID Bengaluru Tech Campus** (`TG-BLR-02`) — Bengaluru, Karnataka · 30 visitor parking spots · Host approval enabled · 4 areas · 1 camera (`CAM-03`).
3. **TRUSTGRID Madurai Logistics Hub** (`TG-MDU-03`) — Madurai, Tamil Nadu · 20 visitor parking spots · Instant visitor QR pass · 2 areas · 1 camera (`CAM-04`).

### 10 Connected Demo Visitors (Try Logging In with Any Pass Number!)

| Visitor | Pass Number | Gender | Type | Site | Status | Tracked Area / Vehicle |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Visitor 1** | `GW-VIS1-0001` | Female | Visitor | Chennai Plant | **Inside — Overstaying (+1h 15m)** | Meeting Rooms · `TN 09 AB 1001` |
| **Visitor 2** | `GW-VIS2-0002` | Male | Visitor | Chennai Plant | **Inside — Overstaying (+45m)** | Production Area · `TN 01 CD 2002` |
| **Visitor 3** | `GW-VIS3-0003` | Female | Visitor | Bengaluru Campus | **Inside — Overstaying (+30m)** | Meeting Rooms · `KA 01 EF 3003` |
| **Visitor 4** | `GW-VIS4-0004` | Male | Visitor | Chennai Plant | Inside (on time) | Administration · `TN 07 GH 4004` |
| **Visitor 5** | `GW-VIS5-0005` | Female | Contractor | Bengaluru Campus | Inside (on time) | Research Laboratory · `KA 03 IJ 5005` |
| **Visitor 6** | `GW-VIS6-0006` | Male | Contractor | Madurai Hub | Inside (on time) | Warehouse · `TN 58 KL 6006` |
| **Visitor 7** | `GW-VIS7-0007` | Female | Visitor | Chennai Plant | Expected today | `TN 09 MN 7007` |
| **Visitor 8** | `GW-VIS8-0008` | Male | Visitor | Bengaluru Campus | Expected (waiting approval) | On foot |
| **Visitor 9** | `GW-VIS9-0009` | Female | Visitor | Chennai Plant | Checked out | `TN 02 PQ 9009` |
| **Visitor 10** | `GW-VIS0-0010` | Male | Visitor | Madurai Hub | Checked out | `TN 58 RS 1010` |

---

## 7. Optional Next Steps for Full Field Production

All software features and the Supabase cloud database are live and connected. When you are ready to connect physical site hardware and messaging accounts:

1. **Security Hardening in Supabase**: Turn off public sign-up under **Authentication → Providers → Email**, enable **MFA** for administrators, and change the starter passwords.
2. **Real CCTV & ANPR Service**: Connect RTSP cameras through the included `gateway/mediamtx.yml` bridge and plug in your live ANPR OCR endpoint (until connected, simulated plate detections remain marked as simulated).
3. **Automated Messaging**: Connect a WhatsApp Business, SMS, or Email provider if you want automated alerts sent when no dashboard screen is open.
4. **Hardware Integrations (Optional)**: Connect physical barrier relays, RFID door readers, or external KYC verification APIs as needed per site.
