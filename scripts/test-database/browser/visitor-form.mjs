// Fills in the visitor form. node visitor-form.mjs <5482|5485> <desktop|phone> [Visitor|Contractor]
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
const get = async (u, t) =>
  (await fetch(B + u, { headers: { authorization: "Bearer " + t } })).json();
const t = (await post("/auth/v1/token?grant_type=password", people.admin)).access_token;
const id = (await get("/rest/v1/manufacturing_facilities?facility_id=eq.DEMO-CHN&select=id", t))[0]
  .id;
let links = await post(
  "/rest/v1/rpc/gatewatch_staff",
  { action: "registrationLinks", body: {} },
  t,
);
if (!links[id])
  links = await post(
    "/rest/v1/rpc/gatewatch_staff",
    { action: "setRegistrationLink", body: { facility_id: id, on: true } },
    t,
  );
const [, , port, view, type = "Visitor"] = process.argv;
const ph = view === "phone";
const tag = view + "-" + type;
const ok = (s, c, x = "") =>
  console.log(
    (c ? "PASS" : "FAIL") + ` ${tag}: ${s}` + (c ? "" : " -> " + String(x).slice(0, 500)),
  );
const p = await app(
  9530 + (Number(port) % 10) + (type === "Visitor" ? 0 : 20),
  null,
  `http://localhost:${port}/#db.${links[id]}`,
  ph ? { w: 390, h: 844, mobile: true } : {},
);
await p.until("/Chennai Plant/.test(T.text())", 12000);
ok(
  "opens with the right location",
  /Chennai Plant/.test(await p.text()),
  (await p.text()).slice(0, 300),
);
await p.shot(`${shots}/visitor-${tag}-1.jpg`);
if (type !== "Visitor") await p.click(type, 500);
(await p.click("Send for approval", 700)) || (await p.click("Register", 700));
ok(
  "empty form is stopped at the first missing field",
  await p.js("return document.activeElement?.id==='reg-name'&&!/GW-[A-Z0-9]{4}-/.test(T.text())"),
  await p.js("return document.activeElement?.id"),
);
const n = String(Date.now() % 1e8).padStart(8, "0"),
  phone = (ph ? "96" : "95") + n,
  plate = "TN 09 WF " + n.slice(-4),
  name = (ph ? "Phone " : "Web ") + type + " " + n.slice(-3);
await p.js(`const v={name:${JSON.stringify(name)},phone:${JSON.stringify(phone)},company:'Form Test Ltd',email:'form@demo-data.test',purpose:'Form test'};for(const k in v)T.set('#reg-'+k,v[k]);
 for(const s of document.querySelectorAll('select')){if(!T.vis(s)||s.value)continue;const o=[...s.options].find(o=>o.value);if(o)T.set(s,o.value)}`);
await wait(400);
await p.js(
  `const h=document.querySelector('#reg-host');if(h){if(h.tagName==='SELECT')T.set(h,[...h.options].find(o=>o.value).value);else T.set(h,'Asha Nair')}`,
);
await p.click("I am coming now", 300);
await p.js(
  "const y=[...document.querySelectorAll('button')].filter(T.vis).filter(b=>b.innerText.trim()==='Yes');y[0]?.click()",
);
await wait(500);
await p.js(`T.set('#reg-vehicle_number',${JSON.stringify(plate)});for(const s of document.querySelectorAll('select')){if(T.vis(s)&&!s.value){const o=[...s.options].find(o=>/Car/.test(o.text))||[...s.options].find(o=>o.value);if(o)T.set(s,o.value)}}
 T.set('#reg-licence_last4','1234');T.set('#reg-licence_valid_until','2030-01-01');for(const c of document.querySelectorAll('input[type=checkbox]'))if(T.vis(c)&&!c.checked)c.click()`);
await wait(400);
await p.shot(`${shots}/visitor-${tag}-2.jpg`);
(await p.click("Send for approval", 400)) || (await p.click("Register", 400));
const got = await p.until("/GW-[A-Z0-9]{4}-[A-Z0-9]{4}/.test(T.text())", 9000);
const text = await p.text();
ok(
  "form is sent and a pass is shown",
  got,
  await p.js(
    "return [...document.querySelectorAll('[role=alert],[id$=error],.text-destructive')].map(e=>e.innerText).join(' | ')+' :: '+[...document.querySelectorAll('input,select')].filter(e=>T.vis(e)).map(e=>e.id+'='+e.value).join(' ')",
  ),
);
await wait(500);
await p.shot(`${shots}/visitor-${tag}-3.jpg`);
ok("status is shown to the person", /approv|wait/i.test(text), text.slice(0, 300));
const v = (await get(`/rest/v1/registrations?phone=eq.${phone}`, t))[0];
ok(
  "stored in the shared database",
  v?.details?.name === name && v.details.vehicle_number === plate.replace(/ /g, ""),
  JSON.stringify(v),
);
const e = await p.js("return {o:document.documentElement.scrollWidth-innerWidth,e:__err}");
ok("no sideways scroll and no page errors", e.o <= 1 && !e.e.length, JSON.stringify(e));
if (v && type === "Visitor") {
  const x = (await get(`/rest/v1/visitors?id=eq.${v.id}`, t))[0];
  await fetch(B + `/rest/v1/visitors?id=eq.${v.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: "Bearer " + t },
    body: JSON.stringify({
      extra: {
        ...x.extra,
        approvals: x.extra.approvals.map((a) => ({ ...a, status: "approved" })),
      },
    }),
  });
  const s = await p.until(
    "!/Waiting for approval/i.test(T.text())&&document.querySelector('main svg, main canvas')",
    24000,
  );
  ok(
    "approval appears on the open pass by itself, with the QR code",
    s,
    (await p.text()).slice(0, 300),
  );
  await p.shot(`${shots}/visitor-${tag}-4.jpg`);
  const l = await app(
    9560 + (Number(port) % 10),
    null,
    `http://localhost:${port}/#db.${links[id]}`,
    ph ? { w: 390, h: 844, mobile: true } : {},
  );
  await l.click("I have a pass number", 600);
  await l.js(
    `const i=[...document.querySelectorAll('input')].filter(T.vis);for(const e of i){if(/phone|mobile/i.test((e.id||'')+(e.labels?.[0]?.innerText||'')))T.set(e,${JSON.stringify(phone)});else if(e.type!=='checkbox')T.set(e,${JSON.stringify(v.pass_number)})}i[0]?.form?.requestSubmit()`,
  );
  ok(
    "opens again with pass number and mobile",
    await l.until(`T.text().includes(${JSON.stringify(name)})`, 7000),
    (await l.text()).slice(0, 300),
  );
  await l.close();
}
await p.close();
process.exit(0);
