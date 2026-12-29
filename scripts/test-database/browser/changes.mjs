// Adds, changes and removes records in the real forms, also without a connection. node changes.mjs <a|b>
import { app, wait, people, shots } from "./browser.mjs";
const B = "http://localhost:5490";
const post = async (u, b) =>
  (
    await fetch(B + u, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(b),
    })
  ).json();
const t = (await post("/auth/v1/token?grant_type=password", people.admin)).access_token;
const recs = async (k) =>
  await (
    await fetch(B + `/rest/v1/app_records?collection=eq.${k}&select=id,data&limit=1000`, {
      headers: { authorization: "Bearer " + t },
    })
  ).json();
const has = async (f, ms = 6000) => {
  const z = Date.now();
  for (;;) {
    if (await f()) return true;
    if (Date.now() - z > ms) return false;
    await wait(300);
  }
};
const ok = (s, c, x = "") =>
  console.log(
    (c ? "PASS" : "FAIL") +
      " " +
      s +
      (c ? "" : " -> " + String(x).replace(/\s+/g, " ").slice(0, 300)),
  );
const n = String(Date.now() % 10000).padStart(4, "0");
const open = (p, h) =>
  p.js(
    `[...document.querySelectorAll('aside button')].find(b=>b.innerText.split('\\n')[0].trim()===${JSON.stringify(h)})?.click()`,
  );
const part = process.argv[2];
setTimeout(() => {
  console.log("STOPPED after 85 s");
  process.exit(1);
}, 85000);
if (part === "a") {
  const [i, a] = await Promise.all([
    app(9551, "admin", "http://localhost:5483/#start"),
    app(9552, "admin", "http://localhost:5481/"),
  ]);
  await a.until("T.btn('Vehicle Registry')", 20000);
  await a.click("Vehicle Registry", 800);
  await i.js("location.hash='vehicles'");
  await wait(1200);
  const plate = "TN09QQ" + n;
  await i.click("Add a vehicle", 500);
  await i.js(`T.set('#reg-car-plate','${plate}');T.set('#reg-car-owner','COMPANY')`);
  await i.click("Save vehicle", 700);
  ok(
    "Integration: add a company vehicle",
    await has(async () =>
      (await recs("vehicles")).some((v) =>
        JSON.stringify(v.data).replace(/ /g, "").includes(plate),
      ),
    ),
    await i.js("return document.querySelector('[role=dialog]')?.innerText||T.text().slice(-300)"),
  );
  ok(
    "Admin web shows it without reload",
    await a.until(`T.text().replace(/ /g,'').includes('${plate}')`, 9000),
  );
  // Connection lost and back
  await i.send("Network.enable");
  await i.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  const p2 = "TN09QR" + n;
  await i.key("Escape");
  await i.click("Add a vehicle", 500);
  await i.js(`T.set('#reg-car-plate','${p2}');T.set('#reg-car-owner','COMPANY')`);
  await i.click("Save vehicle", 900);
  ok(
    "Without a connection the change is kept and the person is told",
    await i.until("/saved on this device|connection/i.test(T.text())", 6000),
    (await i.text()).slice(-300),
  );
  await i.shot(shots + "/flow-offline.jpg");
  await i.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await i.js("window.dispatchEvent(new Event('online'))");
  ok(
    "It is sent when the connection is back",
    await has(
      async () =>
        (await recs("vehicles")).some((v) => JSON.stringify(v.data).replace(/ /g, "").includes(p2)),
      25000,
    ),
  );
  ok("The notice goes away", await i.until("!/saved on this device/i.test(T.text())", 9000));
  await i.key("Escape");
  await wait(300);
  for (const p of [plate, p2]) {
    await i.js(
      `[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||'').replace(/ /g,'')==='Remove${p}')?.click()`,
    );
    await wait(500);
    await i.js(
      "const d=document.querySelector('[role=alertdialog],[role=dialog]');d&&[...d.querySelectorAll('button')].find(b=>/^(Remove|Delete|Yes)/.test(b.innerText.trim()))?.click()",
    );
    await wait(700);
  }
  ok(
    "Integration: remove vehicles",
    await has(
      async () =>
        !(await recs("vehicles")).some((v) =>
          [plate, p2].some(
            (p) =>
              JSON.stringify(v.data).replace(/ /g, "").includes(p) && v.data.status !== "Revoked",
          ),
        ),
    ),
    await i.js("return document.querySelector('[role=alertdialog],[role=dialog]')?.innerText"),
  );
  // Sensor
  await i.js("location.hash='sensors'");
  await wait(900);
  await i.click("Register sensor", 600);
  await i.js(
    `T.set('#sensor-name','Form sensor ${n}');T.set('#sensor-device','FORM-${n}');const f=document.querySelector('#sensor-facility');T.set(f,[...f.options].find(o=>/Chennai Plant/.test(o.text)).value);document.querySelector('#sensor-name').form.requestSubmit()`,
  );
  ok(
    "Integration: register a sensor",
    await has(async () => (await recs("sensors")).some((s) => s.data.deviceId === "FORM-" + n)),
    await i.js("return document.querySelector('[role=dialog]')?.innerText"),
  );
  await i.key("Escape");
  await wait(300);
  // Area
  await i.js("location.hash='areas'");
  await wait(900);
  await i.js(
    `const s=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>/Chennai Plant/.test(o.text)));T.set(s,[...s.options].find(o=>/Chennai Plant/.test(o.text)).value)`,
  );
  await wait(400);
  await i.js(
    `T.set('#reg-area-name','Form Area ${n}');T.set('#reg-area-building','Annexe');T.set('#reg-area-floor','Second')`,
  );
  await i.click("Add area", 900);
  const site = async () =>
    (
      await (
        await fetch(B + "/rest/v1/manufacturing_facilities?facility_id=eq.DEMO-CHN", {
          headers: { authorization: "Bearer " + t },
        })
      ).json()
    )[0];
  ok(
    "Integration: add an area with building and floor",
    await has(async () => (await site()).locations.some((l) => l.name === "Form Area " + n)),
    (await i.text()).slice(0, 300),
  );
  // Floor plan
  await i.js("location.hash='plans'");
  await wait(900);
  await i.js(
    `const s=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>/Chennai Plant/.test(o.text)));if(s)T.set(s,[...s.options].find(o=>/Chennai Plant/.test(o.text)).value);const c=document.createElement('canvas');c.width=600;c.height=400;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,600,400);g.strokeRect(40,40,300,200);const b=await new Promise(r=>c.toBlob(r,'image/png'));const d=new DataTransfer();d.items.add(new File([b],'plan.png',{type:'image/png'}));const f=document.querySelector('input[type=file]');f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))`,
  );
  await i.until("document.querySelector('#reg-plan-name')", 5000);
  await i.js("T.set('#reg-plan-name','Form plan ${n}')".replace("${n}", n));
  await i.click("Save plan", 1200);
  await i.shot(shots + "/flow-plan.jpg");
  ok(
    "Integration: upload a floor plan",
    await has(async () =>
      JSON.stringify((await recs("organizations")).map((o) => o.data.plans)).includes(
        "Form plan " + n,
      ),
    ),
    JSON.stringify(Object.keys((await site()).rules)),
  );
  // Camera
  await i.js("location.hash='cameras'");
  await wait(900);
  const cam = async () =>
    (await recs("cameras")).find((c) => c.id === "DEMO-AMD-IN" || c.data.cameraId === "DEMO-AMD-IN")
      .data;
  const was = (await cam()).enabled;
  await i.js("T.btn('Enable or disable DEMO-AMD-IN').click()");
  ok("Integration: switch a camera off", await has(async () => (await cam()).enabled !== was));
  await wait(800);
  await i.js("T.btn('Enable or disable DEMO-AMD-IN').click()");
  ok("and on again", await has(async () => (await cam()).enabled === was));
  for (const [k, p] of [
    ["Integration", i],
    ["Admin", a],
  ]) {
    const e = (await p.js("return [...new Set(__err)]")).filter(
      (x) => !/Failed to fetch|network|ERR_INTERNET/i.test(x),
    );
    ok("no page errors in " + k, !e.length, JSON.stringify(e));
  }
} else {
  const [a, g] = await Promise.all([
    app(9553, "admin", "http://localhost:5481/"),
    app(9554, "guard", "http://localhost:5481/"),
  ]);
  await a.until("T.btn('Incidents')", 20000);
  await a.click("Incidents", 1200);
  await a.click("New Incident", 1100);
  const title = "Form incident " + n;
  await a.js(
    `const d=document.querySelector('[role=dialog]');const i=[...d.querySelectorAll('input,textarea')].filter(T.vis);T.set(i[0],'KA 03 MN ${n}');T.set(i[1],'${title}')`,
  );
  await a.click("Create Incident", 900);
  ok(
    "Admin: create an incident",
    await has(async () =>
      (await recs("incidents")).some((x) => JSON.stringify(x.data).includes(title)),
    ),
    await a.js("return document.querySelector('[role=dialog]')?.innerText"),
  );
  await g.until("T.btn('Incidents')||T.btn('More screens')", 15000);
  if (!(await g.js("return !!T.btn('Incidents')"))) await g.click("More screens", 500);
  const names = await g.js(
    "return [...document.querySelectorAll('aside button')].map(b=>b.innerText.split('\\n')[0].trim())",
  );
  ok(
    "Guard does not get Staff, Site Rules or Master Data",
    !names.some((x) => /^(Staff|Site Rules|Master Data|Rules & Policies)$/.test(x)),
    names.join(","),
  );
  const loc = await g.js(
    "return [...document.querySelectorAll('select')].flatMap(s=>[...s.options].map(o=>o.text)).filter(x=>/Plant|Unit|Office|Warehouse/.test(x))",
  );
  ok("Guard sees only the own two locations", new Set(loc).size === 2, [...new Set(loc)].join(","));
  await a.click("More screens", 600);
  await wait(400);
  await open(a, "Rules & Policies");
  await wait(900);
  await a.until("T.btn('Add Rule')", 6000);
  await a.click("Add Rule", 500);
  await a.until("document.querySelector('[role=dialog] textarea,[role=dialog] input')", 6000);
  const rule = "Form rule " + n;
  await a.js(
    `const i=[...document.querySelector('[role=dialog]').querySelectorAll('input,textarea')].filter(T.vis);T.set(i[0],'${rule}');T.set(i[1],'Only for a test');if(i[2]&&!i[2].value)T.set(i[2],'Test')`,
  );
  await a.click("Save Policy", 900);
  ok(
    "Admin: add a rule",
    await has(async () =>
      (await recs("policies")).some((x) => JSON.stringify(x.data).includes(rule)),
    ),
    await a.js("return document.querySelector('[role=dialog]')?.innerText"),
  );
  await a.key("Escape");
  await open(a, "Gate Operations");
  await wait(1000);
  await a.click("Open Barrier", 900);
  let txt = await a.js(
    "return [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].map(d=>d.innerText).join('||')+[...document.querySelectorAll('[data-sonner-toast]')].map(x=>x.innerText)",
  );
  const pin = await a.js("return !!document.querySelector('input[type=password]')");
  console.log("INFO barrier:", txt.slice(-250).replace(/\s+/g, " "), "pin", pin);
  if (!pin) {
    ok(
      "Admin: open a simulated barrier",
      await has(async () => (await recs("gates")).some((x) => x.data.status === "OPEN")),
    );
    await a.click("Close Barrier", 900);
    ok(
      "Admin: close it",
      await has(async () => !(await recs("gates")).some((x) => x.data.status === "OPEN")),
    );
  }
  const logs = await (
    await fetch(B + "/rest/v1/security_audit_logs?order=seq.desc&limit=8&select=action,summary", {
      headers: { authorization: "Bearer " + t },
    })
  ).json();
  ok(
    "The barrier action is in the audit log",
    /barrier|gate/i.test(JSON.stringify(logs)),
    JSON.stringify(logs),
  );
  for (const [k, p] of [
    ["Admin", a],
    ["Guard", g],
  ]) {
    const e = await p.js("return [...new Set(__err)]");
    ok("no page errors for " + k, !e.length, JSON.stringify(e));
  }
  const w = await app(9555, null, "http://localhost:5483/#start");
  await w.until("document.querySelector('input[type=password]')", 9000);
  await w.js(
    "T.set('input[type=email]','admin@demo-data.test');T.set('input[type=password]','not-the-password');document.querySelector('input[type=password]').form.requestSubmit()",
  );
  ok(
    "A wrong password is refused with a message",
    await w.until("/wrong|invalid|not correct|check/i.test(T.text())", 5000),
    (await w.text()).slice(0, 200),
  );
  const gi = await app(9556, "guard", "http://localhost:5483/#start");
  await wait(1500);
  ok(
    "A guard cannot open the Integration app",
    !/Add a location|Security team/.test(await gi.text()),
    (await gi.text()).slice(0, 200),
  );
  console.log("INFO guard in integration:", (await gi.text()).slice(0, 160).replace(/\s+/g, " "));
}
process.exit(0);
