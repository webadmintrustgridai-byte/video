# Implementation prompt

Copy everything below the line into your AI coding tool. Attach
[the design image](./design/app-flow.png). It describes the whole product, so it can be used to
continue this app or to explain it to a new developer.

---

Extend the existing Gatewatch app (TanStack Start, React, Tailwind, shadcn/ui, recharts). Do not
rebuild it. Read `AGENTS.md` and `docs/REQUIREMENTS_AND_ARCHITECTURE.md` first. Reuse existing
components, keep existing data and features working, and add no dependency without a reason.

**Main idea.** Every camera, sensor, visitor and count belongs to one location. One location selector
filters every screen. The flow is: sources, connect, check, see, act.

**Modules**

1. **Command Center:** vehicles in, out, inside and blocked; people; visitors; devices online; open
   alerts; India map; feeds with the most serious alerts first.
2. **Location:** India map with a pin per site. Pin colour shows alert status and pin size the chosen
   figure. Choosing a pin zooms in and filters the app. Compare sites in a table. Site, building,
   zone, camera and gate structure.
3. **Vehicles and gates:** a blocked vehicle is never an entry. "Inside" includes earlier days.
   Repeated reads of one vehicle count once.
4. **Tailgating:** two different plates at one gate within 6 seconds raise "Possible tailgating".
   Ignore misreads of the same plate. An officer checks the video.
5. **Crowd Analytics:** zones with a people limit; nearly full at 80%, alert above 100%; hourly line,
   zone or site heatmap, weekly heatmap. A count older than 2 hours is unknown, not zero.
6. **Visitor Tracking:** register, check in, deny with a reason, check out. One open visit per mobile
   number. Watchlisted vehicles cannot check in. Flag stays over 8 hours. Arrival heatmap.
7. **KYC Verification:** consent first. Store ID type and last 4 characters only. "ID seen by officer"
   is not "Verified". Only a licensed provider's answer may set "Verified". A rejected ID blocks
   check-in.
8. **Live video:** CCTV, IP cameras, phones and drones through one MediaMTX gateway.
9. **IoT sensors:** vibration, temperature, smoke, with warning and critical limits, linked to the
   nearest camera.
10. **Incidents and reports:** all alerts in one list; acknowledge, investigate, resolve; reports by
    location.

**Rules**

- Label sample data and simulated feeds everywhere they appear. Never show a simulation as working
  hardware.
- AI never controls a barrier or alarm alone.
- No RTSP or MQTT connections inside Vercel functions; run them in a separate service.
- Never store full ID numbers, ID photos, or passwords in the browser or the repository.
- Database changes go through Lovable; do not edit migrations.
- Works on a phone (390 px) and a computer, in dark and light mode, and with a keyboard.
- Heatmaps use one colour from weak to strong. Status always has words as well as colour.

**Build next, one step at a time, stopping for approval after each**

1. (Built; connect it with docs/database/README.md.) Shared database and real sign-in, with roles and access by location. Move locations, crowd
   counts, visitors and ID checks out of browser storage.
2. Pilot the gateway with one CCTV camera and one phone.
3. KYC provider, called from the server only.
4. Sensor bridge and the first sensor.
5. Video AI for people counting and tailgating. Save its counts with source `model`.
6. Drone video.

**Done means** all existing tests pass, new rules have tests, the production build passes, each screen
is checked in a browser, and a report says what worked, what was simulated and what was not tested.
