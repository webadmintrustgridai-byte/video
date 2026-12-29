// Opens every page and presses its buttons. node pages.mjs <admin|integ|mobile> <part> <parts> <desktop|phone> <admin|supervisor|guard> [nobuttons]
import { app, wait, shots } from "./browser.mjs";
import { writeFileSync } from "node:fs";
const [, , which, part, parts, view, who = "admin", nob] = process.argv;
const phone = view === "phone";
const base = {
  admin: "http://localhost:5481/",
  integ: "http://localhost:5483/#start",
  mobile: "http://localhost:5484/",
}[which];
const port =
  9320 +
  { admin: 0, integ: 10, mobile: 20 }[which] +
  Number(part) +
  (phone ? 5 : 0) +
  { admin: 0, supervisor: 40, guard: 50 }[who];
const p = await app(port, who, base, phone ? { w: 390, h: 844, mobile: true } : {});
await p.until("document.querySelectorAll('button').length>12", 30000);
await wait(2500);
const out = [];
const t0 = Date.now();
const ids = which === "integ" ? await p.js(`return null`) : null;
let pages;
if (which === "integ")
  pages =
    "start company team employees vehicles gates areas plans places rules overview cameras drones sensors devices cms database messages servers tests control".split(
      " ",
    );
else {
  if (phone) {
    await p.js(
      "(T.btn('Open menu')||T.btn('Menu')||document.querySelector('header button'))?.click()",
    );
    await wait(700);
  }
  await p.click("More screens", 900);
  pages = await p.js(
    `return [...new Set([...document.querySelectorAll('aside button, nav button, [role=dialog] button')].filter(T.vis).filter(b=>!/More screens|Fewer|Close|Supabase|^$/.test(b.innerText)).map(b=>b.innerText.split('\\n')[0].trim()).filter(t=>t.length>2&&t.length<40))]`,
  );
}
const mine = pages.filter((_, i) => i % parts == part);
if (part == 0) console.log("PAGES", pages.join("|"));
for (const name of mine) {
  await p.js("__err.length=0");
  if (which === "integ") await p.js(`location.hash=${JSON.stringify(name)}`);
  else {
    const has = () =>
      p.js(
        `return !![...document.querySelectorAll('aside button,nav button,[role=dialog] button')].filter(T.vis).find(b=>b.innerText.split('\\n')[0].trim()===${JSON.stringify(name)})`,
      );
    if (
      (await p.js('return !!document.querySelector("[role=dialog]")')) &&
      !(phone && (await has()))
    ) {
      await p.key("Escape");
      await wait(350);
    }
    for (let k = 0; k < 4 && !(await has()); k++) {
      if (phone && !(await p.js("return !!T.btn('More screens')||!!T.btn('Fewer')")))
        await p.js(
          "(T.btn('Open menu')||T.btn('Menu')||document.querySelector('header button'))?.click()",
        );
      else await p.js("T.click('More screens')");
      await wait(600);
    }
    if (
      !(await p.js(
        `const b=[...document.querySelectorAll('aside button,nav button,[role=dialog] button')].filter(T.vis).find(b=>b.innerText.split('\\n')[0].trim()===${JSON.stringify(name)});if(!b)return false;b.click();return true`,
      ))
    ) {
      out.push({ name, fail: "not found" });
      continue;
    }
  }
  await wait(1100);
  const r = await p.js(
    `const m=document.querySelector('[role=dialog]')||document.querySelector('main')||document.body;const t=T.text();return {h:(m.querySelector('h1,h2')?.innerText||'').slice(0,60),len:m.innerText.length,over:document.documentElement.scrollWidth-innerWidth,bad:(t.match(/Something went wrong|This page didn|undefined|NaN|\\[object Object\\]|Invalid Date/g)||[]).slice(0,3),imgs:[...m.querySelectorAll('img')].filter(i=>i.complete&&!i.naturalWidth&&i.src).length}`,
  );
  await p.shot(`${shots}/${which}-${view}-${who}-${name.replace(/[^a-z0-9]+/gi, "_")}.jpg`);
  let clicked = 0;
  const btnErr = [];
  if (!nob) {
    const n = await p.js(
      `window.__b=[...(document.querySelector('[role=dialog]')||document.querySelector('main')||document.body).querySelectorAll('button,[role=tab]')].filter(T.vis).filter(b=>!b.disabled&&!/delete|remove|reset|clear|sign out|log out|lock|close|check out|logout|stop|refuse|approve|enter full/i.test(b.innerText+(b.getAttribute('aria-label')||''))).slice(0,45);return __b.length`,
    );
    for (let i = 0; i < n && Date.now() - t0 < 52000; i++) {
      const l = await p.js(
        `const b=__b[${i}];if(!b.isConnected||!T.vis(b))return null;const n=__err.length;b.click();await new Promise(r=>setTimeout(r,90));const l=(b.innerText||b.getAttribute('aria-label')||'').replace(/\\s+/g,' ').slice(0,40);const e=__err.slice(n);const bad=/Something went wrong|This page didn/.test(document.body.innerText);const d=[...document.querySelectorAll('[role=dialog],[role=menu],[role=listbox]')].filter(T.vis);if(d.length>${name && which !== "integ" ? 0 : 0})document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return {l,e,bad}`,
      );
      if (l) {
        clicked++;
        if (l.e.length || l.bad) btnErr.push(l);
      }
      if (l?.bad) {
        await p.go(base, 2500);
        break;
      }
    }
    await p.key("Escape");
    await wait(150);
    await p.key("Escape");
    if (which !== "integ" && !(await p.js("return !!document.querySelector('aside')||" + phone)))
      await p.go(base, 3000);
  }
  const err = await p.js("return [...new Set(__err)].slice(0,4)");
  out.push({ name, ...r, clicked, err, btnErr: btnErr.slice(0, 4) });
  if (Date.now() - t0 > 54000) {
    out.push({ name: "TIME, left: " + mine.slice(mine.indexOf(name) + 1).join("|") });
    break;
  }
}
for (const o of out)
  console.log(
    `${o.fail || o.over > 2 || o.bad?.length || o.err?.length || o.btnErr?.length ? "!!" : "ok"} ${o.name} | ${o.h ?? ""} | text ${o.len} over ${o.over} imgs ${o.imgs} clicked ${o.clicked} ${o.fail ?? ""} ${JSON.stringify(o.bad ?? [])} ${JSON.stringify(o.err ?? [])} ${JSON.stringify(o.btnErr ?? [])}`.slice(
      0,
      700,
    ),
  );
await p.close();
process.exit(0);
