// Compares the numbers on the screens with the database, and downloads a report.
import { readdirSync, statSync, mkdirSync } from "node:fs";
import { app, wait, people, shots } from "./browser.mjs";
const DB = "http://localhost:5490";
const token = (
  await (
    await fetch(DB + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(people.admin),
    })
  ).json()
).access_token;
const get = async (q) =>
  (await fetch(DB + "/rest/v1/" + q, { headers: { authorization: "Bearer " + token } })).json();
const ok = (s, c, x = "") => console.log((c ? "PASS " : "FAIL ") + s + (c ? "" : " -> " + x));
const [visitors, movements, sites, vehicles, incidents] = await Promise.all([
  get("visitors?select=status,vehicle_number&limit=1000"),
  get("app_records?collection=eq.visits&select=data&limit=1000"),
  get("manufacturing_facilities?select=id"),
  get("app_records?collection=eq.vehicles&select=data&limit=1000"),
  get("app_records?collection=eq.incidents&select=data&limit=1000"),
]);
const inside = visitors.filter((v) => v.status === "inside").length;
const cars = movements.filter((m) => !m.data.exitTimestamp && !m.data.missingEntry).length;
// Vehicles of approved contractors from the Visitor app are in the registry too.
const plate = (x) =>
  String(x ?? "")
    .replace(/[^A-Z0-9]/gi, "")
    .toUpperCase();
const contractors = await get("registrations?status=eq.approved&select=status,details&limit=1000");
const known = new Set(
  [
    ...vehicles.map((v) => plate(v.data.registrationNumber)),
    ...contractors.map((r) => plate(r.details?.vehicle_number)),
  ].filter(Boolean),
);
const p = await app(9581, "admin", "http://localhost:5481/");
await p.until("T.btn('Visitor Tracking')", 20000);
await wait(3500);
await p.click("More screens", 700);
const open = async (name) => {
  await p.key("Escape");
  await wait(300);
  await p.js(
    `[...document.querySelectorAll('aside button')].find(b=>b.innerText.split('\\n')[0].trim()===${JSON.stringify(name)})?.click()`,
  );
  await wait(1500);
  return (
    await p.js(
      "return (document.querySelector('[role=dialog]')||document.querySelector('main')).innerText",
    )
  ).replace(/\s+/g, " ");
};
const shows = (t, label, n) => new RegExp(`${label} ${n}\\b`, "i").test(t);
for (const [page, label, n] of [
  ["All Sites", "Inside", inside],
  ["Safety & Overstay", "Inside", inside],
  ["Vehicle Registry", "Inside now", cars],
  ["Vehicle Registry", "Registered", known.size],
  ["Locations", "Vehicles inside", cars],
  ["Locations", "Visitors inside", inside],
  ["Locations", "Locations", sites.length],
  ["Command Center", "Inside now", cars],
]) {
  const t = await open(page);
  ok(`${page}: "${label}" is ${n}, as in the database`, shows(t, label, n), t.slice(0, 400));
}
const v = await open("Vehicles");
const count = (l) => Number(v.match(new RegExp(`${l} (\\d+)`))?.[1]);
ok(
  "Vehicles: the groups add up to all vehicles",
  count("Inside") + count("Outside") + count("Waiting") + count("Overstayed") + count("Blocked") ===
    count("All vehicles"),
  v.slice(0, 300),
);
console.log(
  `INFO Vehicles page: inside ${count("Inside")}, overstayed ${count("Overstayed")}, blocked ${count("Blocked")}; movements still inside ${cars}`,
);
const i = await open("Incidents");
const openOnes = incidents.filter((x) => x.data.status === "Open").length;
ok(
  `Incidents: ${openOnes} stored open incidents are on the page`,
  Number(i.match(/Open (\d+)/)?.[1]) >= openOnes,
  i.slice(0, 300),
);
const folder = shots + "/downloads-" + Date.now();
mkdirSync(folder);
await p.send("Browser.setDownloadBehavior", {
  behavior: "allow",
  downloadPath: folder.replaceAll("/", "\\"),
});
await open("Reports");
for (const name of [
  "Daily Operations Report",
  "Vehicle Report",
  "Gate Report",
  "Incident Report",
  "Security Report",
]) {
  await p.click(name, 900);
  ok(
    name + ": opens with rows",
    (await p.js("return document.querySelectorAll('main table tbody tr').length")) > 0,
  );
}
for (const kind of ["PDF", "Excel", "CSV"]) {
  await p.js(
    `[...document.querySelectorAll('main button')].find(b=>/${kind}/i.test(b.innerText)&&/export|download|pdf|excel|csv/i.test(b.innerText))?.click()`,
  );
  await wait(1500);
}
const files = readdirSync(folder).map((f) => [f, statSync(folder + "/" + f).size]);
for (const ending of ["pdf", "xls", "csv"])
  ok(
    `Report downloads as ${ending}`,
    files.some(([f, size]) => f.includes("." + ending) && size > 200),
    JSON.stringify(files),
  );
const errors = await p.js("return [...new Set(__err)]");
ok("no page errors", !errors.length, JSON.stringify(errors));
await p.close();
process.exit(0);
