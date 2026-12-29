// Starts the private test database and all apps against it: node scripts/test-database/start-all.mjs
// Admin web 5481, Visitor web 5482, Integration 5483, Admin mobile 5484, Visitor mobile 5485.
import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const env = {
  ...process.env,
  VITE_SUPABASE_URL: "http://localhost:5490",
  VITE_SUPABASE_ANON_KEY: "test-database-only",
  VITE_SUPABASE_PUBLISHABLE_KEY: "",
  VITE_APPS_SCRIPT_URL: "",
  VITE_APPS_SCRIPT_DEPLOYMENT_ID: "",
  VITE_DEFAULT_VISITOR_LINK_CODE: "",
  // Nothing outside this computer: no Jira, no email.
  JIRA_URL: "",
  SMTP_HOST: "",
};
const start = (args, cwd) => spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
const vite = path.join(root, "node_modules/vite/bin/vite.js");
const withDatabase = !process.argv.includes("--no-database");
const all = [
  ...(withDatabase
    ? [start([path.join(root, "scripts/test-database/server.mjs"), ...process.argv.slice(2)], root)]
    : []),
  ...[
    [".", 5481],
    ["visitor-web-app", 5482],
    ["integration-app", 5483],
    ["mobile-app", 5484],
    ["visitor-mobile-app", 5485],
  ].map(([folder, port]) =>
    start(
      [vite, "dev", "--port", String(port), "--strictPort", "--host", "localhost"],
      path.join(root, folder),
    ),
  ),
];
const stop = () => all.forEach((p) => p.kill());
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);
