// A new registration: one press on Approve, or Deny, in the visitor list. node one-press.mjs <desktop|phone>
import { app, wait, people, shots } from "./browser.mjs";
const DB = "http://localhost:5490";
const phoneView = process.argv[2] === "phone";
const post = async (u, b, t) =>
  (
    await fetch(DB + u, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(t ? { authorization: "Bearer " + t } : {}),
      },
      body: JSON.stringify(b),
    })
  ).json();
const token = (await post("/auth/v1/token?grant_type=password", people.admin)).access_token;
const get = async (q) =>
  (await fetch(DB + "/rest/v1/" + q, { headers: { authorization: "Bearer " + token } })).json();
const ok = (s, c, x = "") =>
  console.log(`${c ? "PASS" : "FAIL"} ${s}${c ? "" : " -> " + String(x).slice(0, 400)}`);
const [site] = await get("manufacturing_facilities?facility_id=eq.DEMO-CHN&select=id");
const rpc = (action, body) => post("/rest/v1/rpc/gatewatch_staff", { action, body }, token);
let links = await rpc("registrationLinks", {});
if (!links[site.id]) links = await rpc("setRegistrationLink", { facility_id: site.id, on: true });
const at = (h) => new Date(Date.now() + h * 36e5).toISOString();
const register = async (name, phone) =>
  post("/rest/v1/rpc/gatewatch_visitor", {
    action: "register",
    body: {
      link: links[site.id],
      type: "visitor",
      consent: true,
      person: {
        name,
        phone,
        company: "One Press Ltd",
        host: "Asha Nair",
        purpose: "Meeting",
        visitor_type: "Business Meeting",
        visit_at: at(0.1),
        leave_at: at(2),
        id_type: "",
        extra: { safety: true },
      },
    },
  });
const p = await app(
  phoneView ? 9591 : 9590,
  "admin",
  phoneView ? "http://localhost:5484/" : "http://localhost:5481/",
  phoneView ? { w: 390, h: 844, mobile: true } : {},
);
await p.until("T.btn('Visitors')||T.btn('Visitor Tracking')", 20000);
await wait(2500);
await p.click(phoneView ? "Visitors" : "Visitor Tracking", 1200);
const n = String(Date.now() % 1e7).padStart(7, "0");
setTimeout(() => {
  console.log("STOPPED after 45 s");
  process.exit(1);
}, 45000);
const people2 = [
  ["Press Yes " + n.slice(-3), "981" + n],
  ["Press No " + n.slice(-3), "982" + n],
];
for (const [name, phone] of people2) {
  const r = await register(name, phone);
  if (!r.pass_number && !r.pass) console.log("register", JSON.stringify(r).slice(0, 300));
}
const row = (name) =>
  `[...document.querySelectorAll('li')].find(l=>l.innerText.includes(${JSON.stringify(name)}))`;
const [[yes, yesPhone], [no, noPhone]] = people2;
ok("both registrations appear by themselves", await p.until(`${row(yes)}&&${row(no)}`, 15000));
const buttons = await p.js(
  `return [...${row(yes)}.querySelectorAll('button')].filter(T.vis).map(b=>b.innerText.trim())`,
);
ok(
  "the row shows only Approve and Deny",
  buttons.filter((b) => b !== yes).join() === "Approve,Deny",
  buttons,
);
await p.js(`${row(yes)}.scrollIntoView({block:'center'})`);
await wait(400);
await p.shot(`${shots}/one-press-${phoneView ? "phone" : "desktop"}.jpg`);
const visit = async (phone) => (await get("visitors?phone=eq." + phone))[0];
const until = async (f) => {
  for (let i = 0; i < 40; i++) {
    if (await f()) return true;
    await wait(250);
  }
  return false;
};
await p.js(`T.click('Approve',${row(yes)})`);
ok(
  "one press approves every step",
  await until(async () =>
    (await visit(yesPhone)).extra.approvals.every((a) => a.status === "approved"),
  ),
  JSON.stringify((await visit(yesPhone)).extra.approvals),
);
ok(
  "then the row offers Check in",
  await p.until(`T.btn('Check in',${row(yes)})`, 6000),
  await p.js(`return ${row(yes)}?.innerText`),
);
await p.js(`T.click('Deny',${row(no)})`);
await p.until("document.querySelector('#deny-reason')", 4000);
ok(
  "Deny has a reason ready",
  (await p.js("return document.querySelector('#deny-reason')?.value")) === "Not approved",
);
await p.js("document.querySelector('#deny-reason').form.requestSubmit()");
ok(
  "the visit is denied",
  await until(async () => (await visit(noPhone)).status === "denied"),
  (await visit(noPhone)).status,
);
await p.js(`T.click('Check in',${row(yes)})`);
ok(
  "the approved visitor can be checked in",
  await until(async () => (await visit(yesPhone)).status === "inside"),
  (await visit(yesPhone)).status,
);
const e = await p.js(
  "return {over:document.documentElement.scrollWidth-innerWidth,err:[...new Set(__err)]}",
);
ok("no sideways scroll and no page errors", e.over <= 1 && !e.err.length, JSON.stringify(e));
await p.close();
process.exit(0);
