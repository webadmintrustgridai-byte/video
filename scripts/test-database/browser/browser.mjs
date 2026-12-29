// Opens the test copy of the apps in a hidden browser window. Made for localhost only.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const temp = path.join(tmpdir(), "gatewatch-test");
/** Screenshots of the last run. */
export const shots = path.join(temp, "pictures");
mkdirSync(shots, { recursive: true });
const EDGE = [
  process.env.EDGE_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
].find((f) => f && existsSync(f));
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(port, dir) {
  const edge = spawn(
    EDGE,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--hide-scrollbars",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${dir}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let t;
  for (let i = 0; i < 40 && !t; i++) {
    await wait(300);
    t = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json())
      .then((l) => l.find((x) => x.type === "page"))
      .catch(() => null);
  }
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (waiting.has(d.id)) {
      waiting.get(d.id)(d);
      waiting.delete(d.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      const id = ++n;
      waiting.set(id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const js = async (code) => {
    const r = await send("Runtime.evaluate", {
      expression: `(async()=>{${code}})()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.result?.exceptionDetails)
      console.log("JS", r.result.exceptionDetails.exception?.description?.slice(0, 200));
    return r.result?.result?.value;
  };
  await send("Page.enable");
  return {
    send,
    js,
    size: (width, height, scale, mobile) =>
      send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: scale,
        mobile,
      }),
    go: async (url, ms = 3500) => {
      await send("Page.navigate", { url });
      await wait(ms);
    },
    key: async (key) => {
      for (const type of ["keyDown", "keyUp"])
        await send("Input.dispatchKeyEvent", {
          type,
          key,
          code: key,
          windowsVirtualKeyCode: { Escape: 27, Enter: 13 }[key],
        });
    },
    shot: async (file) => {
      const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
      writeFileSync(file, Buffer.from(r.result.data, "base64"));
    },
    close: async () => {
      await send("Browser.close");
      edge.kill();
    },
  };
}
export const people = Object.fromEntries(
  JSON.parse(readFileSync(new URL("../.sign-ins.json", import.meta.url), "utf8")).map((p) => [
    p.who,
    p,
  ]),
);
export const HELP = `
window.T={
 vis:e=>e&&e.getClientRects().length>0,
 btn:(t,root=document)=>[...root.querySelectorAll('button,a,[role=tab],[role=menuitem],[role=option],summary,label')].filter(T.vis).find(b=>(b.innerText||b.getAttribute('aria-label')||'').trim().replace(/\\s+/g,' ')===t)||[...root.querySelectorAll('button,a,[role=tab],[role=menuitem],[role=option],summary,label')].filter(T.vis).find(b=>((b.innerText||'')+' '+(b.getAttribute('aria-label')||'')).replace(/\\s+/g,' ').includes(t)),
 click:(t,root)=>{const b=T.btn(t,root);if(!b)return false;b.scrollIntoView({block:'center'});for(const k of ['pointerdown','mousedown','pointerup','mouseup'])b.dispatchEvent(new (k[0]=='p'?PointerEvent:MouseEvent)(k,{bubbles:true,button:0}));b.click();return true},
 set:(e,v)=>{if(typeof e==='string')e=document.querySelector(e);if(!e)return false;const p=e.tagName==='SELECT'?HTMLSelectElement:e.tagName==='TEXTAREA'?HTMLTextAreaElement:HTMLInputElement;Object.getOwnPropertyDescriptor(p.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true},
 text:()=>document.body.innerText.replace(/[ \\t]+/g,' '),
};`;
export async function app(port, who, url, { w = 1440, h = 900, mobile = false } = {}) {
  const p = await open(port, path.join(temp, `browser-${port}`));
  await p.size(w, h, 1, mobile);
  await p.send("Page.addScriptToEvaluateOnNewDocument", {
    source:
      HELP +
      `window.__err=[];addEventListener('error',e=>__err.push(e.message));addEventListener('unhandledrejection',e=>__err.push('promise '+(e.reason?.message||e.reason)));const ce=console.error;console.error=(...a)=>{__err.push(a.map(x=>x?.message||String(x)).join(' ').slice(0,300));ce(...a)};`,
  });
  p.until = async (code, ms = 15000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await p.js(`try{return !!(${code})}catch{return false}`)) return true;
      await wait(250);
    }
    return false;
  };
  p.click = async (t, ms = 600) => {
    const r = await p.js(`return T.click(${JSON.stringify(t)})`);
    await wait(ms);
    return r;
  };
  p.text = () => p.js("return T.text()");
  await p.go(url, 800);
  await p.js("localStorage.clear();sessionStorage.clear()");
  await p.go("about:blank", 50);
  await p.go(url, 1500);
  if (who) {
    await p.until(
      "document.querySelector('input[type=password]')||/Command Center|Setup/.test(document.body.innerText)",
      25000,
    );
    if (await p.js("return !!document.querySelector('input[type=password]')")) {
      const c = people[who];
      await p.js(
        `T.set('input[type=email]',${JSON.stringify(c.email)});T.set('input[type=password]',${JSON.stringify(c.password)});document.querySelector('input[type=password]').form.requestSubmit()`,
      );
      await wait(3000);
    }
  }
  return p;
}
