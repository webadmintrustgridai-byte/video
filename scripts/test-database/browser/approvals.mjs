// Registration, approval, check-in, parking, check-out and walk-in, with an administrator and a guard watching.
import { app, wait, people, shots } from "./browser.mjs";
const B = "http://localhost:5490";
const post = async (u, b, t) =>
  (
    await fetch(B + u, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(t ? { authorization: "Bearer " + t } : {}),
      },
      body: JSON.stringify(b),
    })
  ).json();
const t = (await post("/auth/v1/token?grant_type=password", people.admin)).access_token;
const links = await post(
  "/rest/v1/rpc/gatewatch_staff",
  { action: "registrationLinks", body: {} },
  t,
);
const sites = await (
  await fetch(B + "/rest/v1/manufacturing_facilities?facility_id=eq.DEMO-CHN&select=id", {
    headers: { authorization: "Bearer " + t },
  })
).json();
let link = links[sites[0].id];
if (!link)
  link = (
    await post(
      "/rest/v1/rpc/gatewatch_staff",
      { action: "setRegistrationLink", body: { facility_id: sites[0].id, on: true } },
      t,
    )
  )[sites[0].id];
const ok = (s, c, x = "") => console.log((c ? "PASS" : "FAIL") + " " + s + (c ? "" : " -> " + x));
const [a, g] = await Promise.all([
  app(9501, "admin", "http://localhost:5481/"),
  app(9502, "guard", "http://localhost:5481/"),
]);
for (const p of [a, g]) {
  await p.until("T.btn('Visitor Tracking')", 30000);
  await p.click("Visitor Tracking", 1200);
}
await a.until("/Asha Nair|visitors shown|Chennai/.test(T.text())", 20000);
await a.js(
  "const s=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.text==='Chennai Plant'));T.set(s,[...s.options].find(o=>o.text==='Chennai Plant').value)",
);
await wait(4000);
await a.click("Visitor 360", 900);
await a.click("Approval Queue", 700);
const phone = "98" + String(Date.now() % 1e8).padStart(8, "0"),
  name = "Sync Person " + phone.slice(-4);
const soon = (h) => new Date(Date.now() + h * 36e5).toISOString();
await a.js(
  'window.__long=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>__long.push(Math.round(e.duration)))).observe({entryTypes:["longtask"]})',
);
const r = await post("/rest/v1/rpc/gatewatch_visitor", {
  action: "register",
  body: {
    link,
    type: "visitor",
    consent: true,
    person: {
      name,
      phone,
      company: "Sync Ltd",
      host: "Asha Nair",
      purpose: "Sync test",
      visitor_type: "Business Meeting",
      visit_at: soon(0.05),
      leave_at: soon(2),
      vehicle_number: "TN09SY" + phone.slice(-4),
      vehicle_type: "Car",
      parking: "yes",
      id_type: "",
      extra: { safety: true },
    },
  },
});
ok("registered", !!r.pass_number || !!r.pass, JSON.stringify(r).slice(0, 200));
const t0 = Date.now();
ok(
  "appears in the approval queue without reload",
  await a.until(`T.text().includes(${JSON.stringify(name)})`, 15000),
);
console.log("admin after", Date.now() - t0, "ms");
ok(
  "appears for the guard at the gate without reload",
  await g.until(`T.text().includes(${JSON.stringify(name)})`, 15000),
);
const row = `[...document.querySelectorAll('li')].find(l=>l.innerText.includes(${JSON.stringify(name)}))`;
await a.shot(shots + "/flow-approval.jpg");
await a.js(`T.click('Approve',${row})`);
ok(
  "one press saves both approvals",
  await a.until(`T.btn('Check In',${row})`, 15000),
  await a.js(`return ${row}?.innerText`),
);
await a.js(`T.click('Check In',${row})`);
ok(
  "checked in from Visitor 360",
  await a.until(`T.btn('Check Out',${row})`, 15000),
  await a.js(
    `return ${row}?.innerText+' | '+[...document.querySelectorAll('[data-sonner-toast]')].map(x=>x.innerText)`,
  ),
);
const v = (
  await (
    await fetch(B + "/rest/v1/visitors?phone=eq." + phone, {
      headers: { authorization: "Bearer " + t },
    })
  ).json()
)[0];
ok(
  "database has inside, time and a parking place",
  v.status === "inside" && v.check_in_at && v.parking_slot > 0,
  JSON.stringify(v).slice(0, 300),
);
await a.click("Decoupled Visitor Parking", 600);
ok("parking page shows the place", (await a.text()).includes("TN09SY" + phone.slice(-4)));
await a.shot(shots + "/flow-parking.jpg");
await a.click("Approval Queue", 600);
await a.js(`T.click('Check Out',${row})`);
await wait(1500);
const w = (
  await (
    await fetch(B + "/rest/v1/visitors?phone=eq." + phone, {
      headers: { authorization: "Bearer " + t },
    })
  ).json()
)[0];
ok("checked out", w.status === "left" && !!w.check_out_at, w.status);
console.log("long tasks", JSON.stringify(await a.js("return __long")));
await a.click("New Appointment", 600);
const ph2 = "97" + phone.slice(2),
  nm2 = "Walk In " + phone.slice(-4);
await a.js(
  `T.set('#va-name',${JSON.stringify(nm2)});T.set('#va-phone',${JSON.stringify(ph2)});T.set('#va-org','Walk Co');T.set('#va-host','Asha Nair');T.set('#va-purpose','Delivery');document.querySelectorAll('form input[type=checkbox]').forEach((c,i,l)=>{if(i===l.length-1&&!c.checked)c.click()})`,
);
await a.click("Create Appointment", 1800);
const z = (
  await (
    await fetch(B + "/rest/v1/visitors?phone=eq." + ph2, {
      headers: { authorization: "Bearer " + t },
    })
  ).json()
)[0];
ok(
  "walk-in is in the shared visitor list with approvals",
  z?.extra?.approvals?.length === 2,
  JSON.stringify(
    z ??
      (await a.js(
        "return [...document.querySelectorAll('[data-sonner-toast]')].map(x=>x.innerText)",
      )),
  ).slice(0, 300),
);
ok("walk-in reaches the guard", await g.until(`T.text().includes(${JSON.stringify(nm2)})`, 15000));
for (const [n, p] of [
  ["admin", a],
  ["guard", g],
]) {
  const e = await p.js("return [...new Set(__err)].slice(0,4)");
  ok("no page errors " + n, e.length === 0, JSON.stringify(e));
}
await Promise.all([a.close(), g.close()]);
process.exit(0);
