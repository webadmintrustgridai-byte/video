// Builds the finished app and runs it on this computer: npm run app
// Installing and offline use work here. They do not work in "npm run dev".
import { spawn, spawnSync } from "node:child_process";

const port = process.env.PORT ?? "3000";
const build = spawnSync("npx vite build", {
  shell: true,
  stdio: "inherit",
  env: { ...process.env, NITRO_PRESET: "node-server" },
});
if (build.status !== 0) process.exit(build.status ?? 1);

console.log(`\nGatewatch is starting at http://localhost:${port}  (Ctrl+C stops it)\n`);
const server = spawn(process.execPath, [".output/server/index.mjs"], {
  stdio: "inherit",
  env: { ...process.env, PORT: port, HOST: "localhost" },
});
server.on("exit", (code) => process.exit(code ?? 0));
