// Runs the seven workflows from start to end against the private test database, with the same
// calls the apps make and the app's own vehicle movement rules.
//
//   node scripts/test-database/workflows.mjs [file for the results.json]
//
// server.mjs must be running. It refuses any address that is not this computer.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createServer } from "vite";

const here = import.meta.dirname;
const root = path.resolve(here, "../..");
const base = process.env.TEST_DATABASE ?? "http://localhost:5490";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base))
  throw new Error("Only a database on this computer");
const signIns = JSON.parse(readFileSync(path.join(here, ".sign-ins.json"), "utf8"));

const results = [];
let flow = "";
const check = (step, ok, seen = "") => {
  results.push({ flow, step, status: ok ? "PASS" : "FAIL", seen: String(seen).slice(0, 160) });
  console.log(
    `${ok ? "PASS" : "FAIL"} ${flow} ${step}${ok ? "" : ` -> ${String(seen).slice(0, 300)}`}`,
  );
};

async function call(token, method, address, body, headers = {}) {
  const r = await fetch(base + address, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  return r.ok ? { data } : { error: data?.message ?? data?.msg ?? r.status };
}
async function signIn(who) {
  const s = signIns.find((x) => x.who === who);
  const { data, error } = await call(null, "POST", "/auth/v1/token?grant_type=password", {
    email: s.email,
    password: s.password,
  });
  if (error) throw new Error(`${who}: ${error}`);
  const token = data.access_token;
  return {
    who,
    read: async (address) => (await call(token, "GET", `/rest/v1/${address}`)).data ?? [],
    rpc: (fn, body) => call(token, "POST", `/rest/v1/rpc/${fn}`, body),
    add: (table, row) => call(token, "POST", `/rest/v1/${table}`, row),
    change: (table, filter, row) =>
      call(token, "PATCH", `/rest/v1/${table}?${filter}`, row, { prefer: "return=representation" }),
    remove: (table, filter) => call(token, "DELETE", `/rest/v1/${table}?${filter}`),
    save: (kind, id, record, expected = null) =>
      call(token, "POST", "/rest/v1/rpc/save_app_record", {
        kind,
        record_id: id,
        record,
        expected,
      }),
    records: async (kind) =>
      (
        await call(
          token,
          "GET",
          `/rest/v1/app_records?collection=eq.${kind}&select=id,data,version,facility_id&limit=1000&order=created_at.desc`,
        )
      ).data ?? [],
  };
}
const visitor = (action, body) =>
  call(null, "POST", "/rest/v1/rpc/gatewatch_visitor", { action, body });

const vite = await createServer({
  root,
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  resolve: { alias: { "@": path.join(root, "src") } },
  optimizeDeps: { noDiscovery: true },
});
const { processMovementEvent } = await vite.ssrLoadModule("/src/lib/anpr/movement-engine.ts");

const [admin, supervisor, guard, guard2] = await Promise.all(
  ["admin", "supervisor", "guard", "guard2"].map(signIn),
);
const run = Date.now().toString(36).toUpperCase();
const number = String(Date.now() % 10000).padStart(4, "0");
const phone = (n) => `9${String(Date.now() % 1e8).padStart(8, "0")}${n}`;
const inHours = (h) => new Date(Date.now() + h * 3_600_000).toISOString();

// ---- 1. Company and location setup ----------------------------------------------------------
flow = "1 Setup";
const [pattern] = await admin.read("manufacturing_facilities?facility_id=eq.DEMO-CHN");
const siteId = crypto.randomUUID();
const camera = (part) => `TEST-${run}-${part}`;
const site = {
  id: siteId,
  facility_id: `TEST-${run}`,
  name: `Test Site ${run}`,
  company_name: pattern.company_name,
  category: pattern.category,
  description: "Made by the workflow test. DEMO_DATA",
  status: "ACTIVE",
  contact_name: "Test Person",
  contact_email: "test@demo-data.test",
  contact_phone: "9000000000",
  country: "India",
  state: "Tamil Nadu",
  city: "Chennai",
  address: "1 Test Road",
  latitude: 13.1,
  longitude: 80.2,
  location_type: "Both",
  visitor_parking: 1,
  rules: { ...pattern.rules, approvals: ["host", "security"], maxInside: 3 },
  locations: [{ ...pattern.locations[0], id: `A1-${run}`, internalReference: `A1-${run}` }],
  video_sources: ["IN", "OUT"].map((p) => ({
    ...pattern.video_sources[0],
    id: `S-${p}-${run}`,
    sourceId: `S-${p}-${run}`,
    cameraId: camera(p),
    locationId: `A1-${run}`,
  })),
};
let r = await guard.add("manufacturing_facilities", {
  ...site,
  id: crypto.randomUUID(),
  facility_id: `NO-${run}`,
});
check("A guard cannot add a location", !!r.error, r.error);
r = await admin.add("manufacturing_facilities", site);
check("Admin adds company location with building, floor, area and gate", !r.error, r.error);
r = await admin.add("manufacturing_facilities", { ...site, id: crypto.randomUUID() });
check("The same location code cannot be added twice", !!r.error, r.error ?? "accepted");
check(
  "Location is in the shared list the Admin app reads",
  (await admin.read(`manufacturing_facilities?id=eq.${siteId}`)).length === 1,
);
check(
  "Gates and areas are copied to the location tables",
  (await admin.read(`company_gates?location_id=eq.${siteId}`)).length === 2,
);
r = await admin.rpc("gatewatch_staff", {
  action: "setRegistrationLink",
  body: { facility_id: siteId, on: true },
});
const link = r.data?.[siteId];
check("Admin makes the visitor link", !!link, r.error);
r = await visitor("registrationSite", { link });
check("Visitor app shows the new location through the link", r.data?.site === site.name, r.error);
await admin.change("manufacturing_facilities", `id=eq.${siteId}`, { name: `${site.name} B` });
r = await visitor("registrationSite", { link });
check("A changed name reaches the Visitor app", r.data?.site === `${site.name} B`, r.data?.site);
check(
  "Another site's guard cannot see this location",
  (await guard2.read(`manufacturing_facilities?id=eq.${siteId}`)).length === 0,
);
r = await visitor("registrationSite", { link: "WRONG-LINK" });
check("A wrong visitor link is refused", !!r.error, r.error);

// ---- 2. Registration, vehicle, appointment, approval ----------------------------------------
flow = "2 Registration";
const plate = `TN09AB${number}`;
const person = (over = {}) => ({
  name: "Test Visitor",
  phone: phone(1),
  company: "Test Supplies",
  host: "Test Person",
  purpose: "Meeting",
  vehicle_number: plate,
  vehicle_type: "Car",
  visitor_type: "Business Meeting",
  visit_at: inHours(0.1),
  leave_at: inHours(3),
  parking: "yes",
  id_type: "Driving licence",
  extra: {
    safety: true,
    meals: { refreshments: 1 },
    equipment: [{ kind: "Laptop", quantity: 1, serial: "T-1" }],
  },
  ...over,
});
r = await visitor("register", {
  link,
  type: "visitor",
  person: person({ phone: "123" }),
  consent: true,
});
check("A wrong mobile number is refused", !!r.error, r.error);
r = await visitor("register", { link, type: "visitor", person: person(), consent: false });
check("No consent, no registration", !!r.error, r.error);
r = await visitor("register", {
  link,
  type: "visitor",
  person: person({ vehicle_number: "ABC" }),
  consent: true,
});
check("A wrong vehicle number is refused", !!r.error, r.error);
const me = person();
r = await visitor("register", { link, type: "visitor", person: me, consent: true });
const pass = r.data?.pass_number ?? r.data?.pass;
check(
  "Visitor registers and gets a pass number",
  /^GW-/.test(pass ?? ""),
  r.error ?? JSON.stringify(r.data).slice(0, 200),
);
let [visit] = await admin.read(`visitors?facility_id=eq.${siteId}&phone=eq.${me.phone}`);
check(
  "The visit is in the Admin app with host, time, vehicle and equipment",
  visit?.status === "expected" &&
    visit.vehicle_number === plate &&
    visit.host === me.host &&
    visit.extra.equipment?.length === 1,
  JSON.stringify(visit)?.slice(0, 200),
);
check(
  "The visit starts as waiting for approval",
  visit?.extra.approvals?.every((a) => a.status === "waiting"),
  JSON.stringify(visit?.extra.approvals),
);
r = await admin.change("visitors", `id=eq.${visit.id}`, { status: "inside" });
check("No check-in before approval", /approval/.test(r.error ?? ""), r.error);
const steps = (status) =>
  visit.extra.approvals.map((a) => ({
    ...a,
    status,
    note: status === "refused" ? "Not needed" : "",
  }));
r = await guard2.change("visitors", `id=eq.${visit.id}`, {
  extra: { ...visit.extra, approvals: steps("approved") },
});
check(
  "Staff of another site cannot approve",
  !!r.error || r.data?.length === 0,
  JSON.stringify(r.data ?? r.error),
);
r = await admin.change("visitors", `id=eq.${visit.id}`, {
  extra: { ...visit.extra, approvals: steps("approved") },
});
check(
  "Approval is saved with the approver's name",
  r.data?.[0]?.extra.approvals.every((a) => a.status === "approved" && a.by),
  r.error,
);
r = await visitor("myRegistration", { pass, phone: me.phone });
check(
  "Visitor sees the approval on the phone",
  !r.error && JSON.stringify(r.data).includes("approved"),
  r.error,
);
r = await visitor("myRegistration", { pass, phone: "9999999999" });
check(
  "A pass does not open with another mobile number",
  !!(r.error ?? r.data?.error),
  JSON.stringify(r.data),
);
const other = person({ phone: phone(2), name: "Test Refused", vehicle_number: "" });
await visitor("register", { link, type: "visitor", person: other, consent: true });
let [refusedVisit] = await admin.read(`visitors?facility_id=eq.${siteId}&phone=eq.${other.phone}`);
await admin.change("visitors", `id=eq.${refusedVisit.id}`, {
  extra: {
    ...refusedVisit.extra,
    approvals: refusedVisit.extra.approvals.map((a) => ({
      ...a,
      status: "refused",
      note: "Not needed",
    })),
  },
});
r = await admin.change("visitors", `id=eq.${refusedVisit.id}`, { status: "inside" });
check("A refused visit cannot check in", !!r.error, r.error);
// A contractor's vehicle joins the vehicle registry after approval.
const contractorPlate = `TN10CD${number}`;
const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const contractor = person({
  phone: phone(3),
  name: "Test Contractor",
  vehicle_number: contractorPlate,
  vehicle_type: "Van",
  work_from: today,
  work_until: today,
  licence_last4: "1234",
  licence_valid_until: "2030-01-01",
  visitor_type: "Contractor Visit",
});
r = await visitor("register", { link, type: "contractor", person: contractor, consent: true });
check("Contractor registers", !r.error, r.error);
r = await visitor("register", { link, type: "contractor", person: contractor, consent: true });
check("The same contractor cannot register twice", !!r.error, r.error ?? "accepted");
const listed = async () =>
  (await admin.rpc("gatewatch_staff", { action: "listRegistrations", body: {} })).data;
let reg = (await listed()).registrations.find((x) => x.phone === contractor.phone);
check(
  "The vehicle is not in the registry before approval",
  !(await listed()).vehicles.some((v) => v.number === contractorPlate),
);
r = await guard.rpc("gatewatch_staff", {
  action: "reviewRegistration",
  body: { id: reg.id, version: reg.version, approve: true },
});
check("A guard cannot approve a contractor", !!r.error, r.error);
r = await admin.rpc("gatewatch_staff", {
  action: "reviewRegistration",
  body: { id: reg.id, version: reg.version, approve: true },
});
check("Admin approves the contractor", !r.error, r.error);
check(
  "After approval the vehicle is in the registry of every gate",
  (await listed()).vehicles.some((v) => v.number === contractorPlate),
);

const typed = {
  id: crypto.randomUUID(),
  facility_id: siteId,
  name: "Test Walk In",
  phone: phone(8),
  company: "Test",
  purpose: "Meeting",
  host: "Test Person",
  vehicle_number: "",
  status: "expected",
  expected_at: inHours(0),
  visitor_type: "Guest",
  extra: {
    category: "visitor",
    approvals: [{ step: "host", status: "approved", by: "Nobody", at: null, note: "" }],
  },
};
r = await admin.add("visitors", typed);
const [typedVisit] = await admin.read(`visitors?id=eq.${typed.id}`);
check(
  "A visit typed in by staff waits for the approvals of the site",
  typedVisit?.extra.approvals?.length === 2 &&
    typedVisit.extra.approvals.every((a) => a.status === "waiting"),
  r.error ?? JSON.stringify(typedVisit?.extra),
);
r = await admin.change("visitors", `id=eq.${typed.id}`, { status: "inside" });
check("It cannot check in before that", /approval/.test(r.error ?? ""), r.error);

// ---- 3. Entry -------------------------------------------------------------------------------
flow = "3 Entry";
const cam = (part, direction) => ({
  id: camera(part),
  cameraId: camera(part),
  name: `${site.name} ${part}`,
  location: site.name,
  zone: "Reception",
  ipAddress: "127.0.0.1",
  direction,
  streamType: "simulated",
  streamUrl: "",
  resolution: "1920x1080",
  fps: 25,
  status: "ONLINE",
  enabled: true,
  installationDate: today,
  lastHeartbeat: inHours(0),
  description: "DEMO_DATA",
  createdAt: inHours(0),
  updatedAt: inHours(0),
  tag: "DEMO_DATA",
});
for (const c of [cam("IN", "Entry"), cam("OUT", "Exit")]) await admin.save("cameras", c.id, c);
const [entryCam, exitCam] = [cam("IN", "Entry"), cam("OUT", "Exit")];
const reading = (c, number, minutes = 0) => ({
  id: `DET-${crypto.randomUUID()}`,
  cameraId: c.cameraId,
  cameraName: c.name,
  cameraLocation: c.location,
  zone: c.zone,
  plateNumber: number,
  vehicleType: "Car",
  vehicleColor: "White",
  confidence: 95,
  ocrConfidence: 95,
  detectionTimestamp: inHours(minutes / 60),
  verificationStatus: "verified",
  vehicleSnapshotUrl: "",
  isDuplicateSuppressed: false,
  tag: "DEMO_DATA",
});
/** What the Admin app does with each reading: read the lists, apply the rules, save. */
async function atGate(who, c, number, minutes = 0) {
  const detection = reading(c, number, minutes);
  await who.save("detections", detection.id, detection);
  const all = async (kind) => (await who.records(kind)).map((x) => x.data);
  const [vehicles, blacklist, visits] = await Promise.all([
    all("vehicles"),
    all("blacklist"),
    all("visits"),
  ]);
  const out = processMovementEvent(
    detection,
    c,
    vehicles,
    blacklist,
    visits.filter((v) => v.status === "ACTIVE"),
    visits,
  );
  for (const v of [out.updatedVisit, out.newVisit].filter(Boolean)) {
    const old = (await who.records("visits")).find((x) => x.id === v.id);
    out.saveError = (
      await who.save("visits", v.id, { ...v, tag: "DEMO_DATA" }, old?.version ?? null)
    ).error;
  }
  if (out.securityAlert)
    out.saveError = (
      await who.save("alerts", out.securityAlert.id, { ...out.securityAlert, tag: "DEMO_DATA" })
    ).error;
  return out;
}
const spaced = (p) => p.replace(/^(..)(..)(..)(....)$/, "$1 $2 $3 $4");
let move = await atGate(admin, entryCam, spaced(plate));
check(
  "Entry camera reads the plate and opens a vehicle movement",
  move.newVisit?.status === "ACTIVE" && !move.saveError,
  move.saveError ?? move.actionReason,
);
check("The simulated barrier gets Open", move.barrierAction === "OPEN", move.barrierAction);
move = await atGate(admin, entryCam, spaced(plate), 0.3);
check(
  "The same reading within 45 seconds is not counted twice",
  !move.newVisit && !move.updatedVisit,
  move.actionReason,
);
[visit] = await admin.read(`visitors?id=eq.${visit.id}`);
check(
  "Vehicle entry alone does not check the visitor in",
  visit.status === "expected" && !visit.check_in_at,
  visit.status,
);
check(
  "The plate leads to the right visitor",
  (await admin.read(`visitors?vehicle_number=eq.${plate}&status=eq.expected`)).some(
    (v) => v.id === visit.id,
  ),
);
await admin.change("visitors", `id=eq.${visit.id}`, { arrived_at: inHours(0) });
r = await admin.change("visitors", `id=eq.${visit.id}`, { status: "inside" });
visit = r.data?.[0] ?? visit;
check(
  "Security confirms the check-in, the database writes the time",
  visit.status === "inside" && !!visit.check_in_at,
  r.error,
);
check("A parking place is given", visit.parking_slot === 1, visit.parking_slot);
check(
  "The laptop is noted as inside",
  visit.extra.equipment?.[0]?.status === "inside",
  JSON.stringify(visit.extra.equipment),
);
r = await admin.change("visitors", `id=eq.${visit.id}`, {
  status: "inside",
  check_in_at: "2020-01-01T00:00:00Z",
});
check(
  "Nobody can change the check-in time",
  new Date(r.data?.[0]?.check_in_at ?? visit.check_in_at).getFullYear() > 2020,
  r.data?.[0]?.check_in_at,
);
r = await visitor("register", {
  link,
  type: "visitor",
  person: { ...me, name: "Again" },
  consent: true,
});
check("A person who is inside has one open visit only", !!r.error, r.error ?? "accepted");
reg = (await listed()).registrations.find((x) => x.phone === contractor.phone);
r = await admin.rpc("gatewatch_staff", {
  action: "gateRegistration",
  body: { id: reg.id, version: reg.version, enter: true },
});
check("Contractor cannot enter before the licence is seen", !!r.error, r.error);
r = await admin.rpc("gatewatch_staff", {
  action: "gateRegistration",
  body: { id: reg.id, version: reg.version, enter: true, licence_seen: true },
});
check("Contractor enters after the licence is seen", !r.error, r.error);
const insideNow = await admin.read(`visitors?facility_id=eq.${siteId}&status=eq.inside`);
check(
  "Dashboard count from stored records is right (2 inside)",
  insideNow.length === 2,
  insideNow.length,
);
const full = [];
for (const n of [4, 5]) {
  const p = person({ phone: phone(n), name: `Test Full ${n}`, vehicle_number: "" });
  await visitor("register", { link, type: "visitor", person: p, consent: true });
  const [v] = await admin.read(`visitors?facility_id=eq.${siteId}&phone=eq.${p.phone}`);
  await admin.change("visitors", `id=eq.${v.id}`, {
    extra: { ...v.extra, approvals: v.extra.approvals.map((a) => ({ ...a, status: "approved" })) },
  });
  full.push(await admin.change("visitors", `id=eq.${v.id}`, { status: "inside" }));
}
check(
  "The site limit (3) stops the fourth person",
  !full[0].error && /full/.test(full[1].error ?? ""),
  `${full[0].error} / ${full[1].error}`,
);

// ---- 4. Exit --------------------------------------------------------------------------------
flow = "4 Exit";
move = await atGate(admin, exitCam, spaced(plate), 90);
check(
  "Exit camera closes the vehicle movement",
  move.updatedVisit?.status === "COMPLETED" && !move.saveError,
  move.saveError ?? move.actionReason,
);
check(
  "The stay of the vehicle is right (90 minutes)",
  move.updatedVisit?.durationMinutes === 90,
  move.updatedVisit?.durationMinutes,
);
[visit] = await admin.read(`visitors?id=eq.${visit.id}`);
check("Vehicle exit alone does not check the visitor out", visit.status === "inside", visit.status);
r = await admin.change("visitors", `id=eq.${visit.id}`, { status: "left" });
visit = r.data?.[0] ?? visit;
check(
  "Security confirms the check-out with the time",
  visit.status === "left" && !!visit.check_out_at,
  r.error,
);
r = await admin.change("visitors", `id=eq.${visit.id}`, { status: "inside" });
check("A finished visit cannot be opened again", !!r.error, r.error);
const again = person({ phone: phone(6), name: "Test Parking", vehicle_number: `TN09EF${number}` });
await visitor("register", { link, type: "visitor", person: again, consent: true });
let [second] = await admin.read(`visitors?facility_id=eq.${siteId}&phone=eq.${again.phone}`);
second = (
  await admin.change("visitors", `id=eq.${second.id}`, {
    extra: {
      ...second.extra,
      approvals: second.extra.approvals.map((a) => ({ ...a, status: "approved" })),
    },
  })
).data[0];
r = await admin.change("visitors", `id=eq.${second.id}`, { status: "inside" });
check(
  "The free parking place is given to the next visitor",
  r.data?.[0]?.parking_slot === 1,
  r.error ?? r.data?.[0]?.parking_slot,
);
move = await atGate(admin, exitCam, `TN 22 ZZ ${number}`, 95);
check(
  "An exit without an entry is kept as missing entry",
  !!move.newVisit?.missingEntry || /MISSING/.test(move.newVisit?.id ?? ""),
  move.actionReason,
);

// ---- 5. Security ----------------------------------------------------------------------------
flow = "5 Security";
const bad = `TN66XX${number}`;
const ban = {
  id: `BL-${run}`,
  vehicleNumber: spaced(bad),
  normalizedPlate: spaced(bad),
  reason: "Test entry",
  threatLevel: "Critical",
  status: "ACTIVE",
  addedBy: "Workflow test",
  addedDate: inHours(0),
  createdAt: inHours(0),
  updatedAt: inHours(0),
  tag: "DEMO_DATA",
};
r = await guard.save("blacklist", ban.id, ban);
check("A guard cannot change the watchlist", !!r.error, r.error);
r = await admin.save("blacklist", ban.id, ban);
check("Admin puts a vehicle on the watchlist", !r.error, r.error);
move = await atGate(admin, entryCam, spaced(bad));
check(
  "The watchlist vehicle is held, no entry is written",
  move.barrierAction === "HOLD_CLOSED" && !move.newVisit,
  move.actionReason,
);
let alert = (await admin.records("alerts")).find((a) => a.id === move.securityAlert?.id);
check(
  "An alert is stored at the right location",
  alert?.facility_id === siteId,
  alert?.facility_id,
);
check(
  "The alert is not shown to another site",
  !(await guard2.records("alerts")).some((a) => a.id === alert?.id),
);
const badVisitor = person({ phone: phone(7), name: "Test Watchlist", vehicle_number: bad });
await visitor("register", { link, type: "visitor", person: badVisitor, consent: true });
let [badVisit] = await admin.read(`visitors?facility_id=eq.${siteId}&phone=eq.${badVisitor.phone}`);
if (badVisit) {
  await admin.change("visitors", `id=eq.${badVisit.id}`, {
    extra: {
      ...badVisit.extra,
      approvals: badVisit.extra.approvals.map((a) => ({ ...a, status: "approved" })),
    },
  });
  r = await admin.change("visitors", `id=eq.${badVisit.id}`, { status: "inside" });
}
check("A visitor with that vehicle cannot check in", /watchlist/.test(r.error ?? ""), r.error);
r = await admin.change("visitors", `id=eq.${badVisit?.id}`, { status: "denied" });
check("Refusing entry needs a reason", !!r.error, r.error);
r = await admin.change("visitors", `id=eq.${badVisit?.id}`, {
  status: "denied",
  denied_reason: "Vehicle on the watchlist",
});
check("Entry is refused with the reason", r.data?.[0]?.status === "denied", r.error);
r = await admin.save(
  "alerts",
  alert.id,
  {
    ...alert.data,
    status: "RESOLVED",
    resolvedBy: "Demo Admin",
    resolvedAt: inHours(0),
    resolutionNotes: "Sent away",
  },
  alert.version,
);
check("The alert is resolved with a note", !r.error, r.error);
r = await admin.save("alerts", alert.id, { ...alert.data, status: "ACKNOWLEDGED" }, alert.version);
check(
  "Two people cannot overwrite each other",
  !!r.error || r.data === null || r.data === 0,
  r.error ?? JSON.stringify(r.data),
);
const logs = await admin.read("security_audit_logs?order=seq.desc&limit=5");
check("The audit log can be read", logs.length > 0, logs.length);
r = await admin.change("security_audit_logs", `id=eq.${logs[0]?.id}`, { summary: "changed" });
check(
  "The audit log cannot be changed",
  !!r.error || r.data?.length === 0,
  JSON.stringify(r.data ?? r.error),
);

// ---- 6. Integration monitoring --------------------------------------------------------------
flow = "6 Integration";
const sensor = {
  id: `SEN-${run}`,
  deviceId: `sen-${run.toLowerCase()}`,
  name: "Test gas sensor",
  type: "gas",
  unit: "ppm",
  facilityId: siteId,
  zone: "Reception",
  threshold: 50,
  enabled: true,
  createdAt: inHours(0),
  updatedAt: inHours(0),
  tag: "DEMO_DATA",
};
r = await admin.save("sensors", sensor.id, sensor);
check("A sensor is added", !r.error, r.error);
const send = (key, value) =>
  call(null, "POST", "/rest/v1/rpc/send_sensor_reading", {
    device: sensor.deviceId,
    device_key: key,
    value,
  });
check("A reading without the right key is refused (failure)", !!(await send("wrong", 10)).error);
r = await admin.rpc("make_sensor_key", { code: sensor.deviceId });
const key = r.data;
check("Admin makes the sensor key", !!key, r.error);
r = await send(key, 72);
check("With the key the reading arrives (retry works)", !r.error, r.error);
check(
  "The reading is stored for the dashboards",
  (await admin.read(`sensor_readings?device_code=eq.${sensor.deviceId}`)).length >= 1,
);
await admin.rpc("make_sensor_key", { code: sensor.deviceId });
check("A new key switches the old key off", !!(await send(key, 20)).error);
const [cameraRow] = (await admin.records("cameras")).filter((c) => c.id === camera("IN"));
r = await admin.save(
  "cameras",
  camera("IN"),
  { ...cameraRow.data, status: "OFFLINE" },
  cameraRow.version,
);
check("A camera failure is stored", !r.error, r.error);
check(
  "The failure is seen in the camera list of the other apps",
  (await supervisor.records("cameras")).length > 0 &&
    (await admin.records("cameras")).find((c) => c.id === camera("IN"))?.data.status === "OFFLINE",
);
const failed = (await admin.records("cameras")).find((c) => c.id === camera("IN"));
r = await admin.save("cameras", camera("IN"), { ...failed.data, status: "ONLINE" }, failed.version);
check(
  "Recovery is stored",
  !r.error &&
    (await admin.records("cameras")).find((c) => c.id === camera("IN"))?.data.status === "ONLINE",
  r.error,
);
r = await supervisor.save("cameras", `X-${run}`, { ...cam("X", "Entry") });
check("Only an administrator changes the setup", !!r.error, r.error);

// ---- 7. History -----------------------------------------------------------------------------
flow = "7 History";
const visits = (await admin.records("visits")).map((x) => x.data);
const days = new Set(
  visits.map((v) =>
    new Date(Date.parse(v.entryTimestamp) + 5.5 * 3_600_000).toISOString().slice(0, 10),
  ),
);
check(
  "Vehicle movements of 30 days are stored",
  days.size >= 28,
  `${days.size} days, ${visits.length} movements`,
);
const past = await admin.read(
  "visitors?select=id,facility_id,registration_id,phone,status,check_in_at,check_out_at,expected_at&limit=1000",
);
check(
  "Visits of 30 days are stored",
  new Set(past.map((v) => v.expected_at.slice(0, 10))).size >= 28,
  past.length,
);
check(
  "No visit ends before it starts",
  past.every((v) => !v.check_out_at || v.check_out_at >= v.check_in_at),
);
check(
  "Everyone inside has a check-in time and no check-out time",
  past.filter((v) => v.status === "inside").every((v) => v.check_in_at && !v.check_out_at),
);
const open = past.filter((v) => ["inside", "expected"].includes(v.status)).map((v) => v.phone);
check(
  "No person has two open visits",
  new Set(open).size === open.length,
  open.length - new Set(open).size,
);
const sites = new Set((await admin.read("manufacturing_facilities?select=id")).map((f) => f.id));
check(
  "Every visit belongs to an existing location",
  past.every((v) => sites.has(v.facility_id)),
);
const forGuard = await guard.read("visitors?select=facility_id&limit=1000");
const allowed = new Set((await guard.read("manufacturing_facilities?select=id")).map((f) => f.id));
check(
  "A guard sees visits of the own locations only",
  forGuard.length > 0 && forGuard.every((v) => allowed.has(v.facility_id)),
  forGuard.length,
);
const anonymous = await call(null, "GET", "/rest/v1/visitors?limit=5");
check(
  "Without a sign-in no visitor can be read",
  !!anonymous.error || anonymous.data.length === 0,
  JSON.stringify(anonymous),
);

const failedCount = results.filter((x) => x.status === "FAIL").length;
console.log(`\n${results.length - failedCount} of ${results.length} passed`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(results, null, 1));
await vite.close();
process.exit(failedCount ? 1 : 0);
