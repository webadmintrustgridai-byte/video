import { readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const web = path.resolve(import.meta.dirname, "..");
const WEB_FILES = [
  "favicon.ico",
  "trustgrid-logo.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

/** Uses the web app's icons and offline file, so there is one copy of each to look after. */
function webAppFiles(): Plugin {
  return {
    name: "gatewatch-web-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = WEB_FILES.find((f) => req.url === `/${f}`);
        if (file) res.end(readFileSync(path.join(web, "public", file)));
        else next();
      });
    },
    generateBundle() {
      for (const fileName of WEB_FILES) {
        const source = readFileSync(path.join(web, "public", fileName));
        this.emitFile({ type: "asset", fileName, source });
      }
      const worker = readFileSync(path.join(web, "public/sw.js"), "utf8");
      const source = worker.replace('const SCREENS = ["/", "/capture"];', 'const SCREENS = ["/"];');
      if (source === worker) this.error("public/sw.js changed: update SCREENS here too.");
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  envDir: web,
  plugins: [react(), tailwindcss(), webAppFiles()],
  resolve: { alias: { "@": path.join(web, "src") } },
  server: { fs: { allow: [web] } },
  build: { chunkSizeWarningLimit: 1500 },
});
