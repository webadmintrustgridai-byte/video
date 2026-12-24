import { readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin, UserConfig } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const icons = path.join(root, "src/assets/visitor");
const FILES: Record<string, string> = {
  "favicon.ico": path.join(icons, "favicon.ico"),
  "trustgrid-logo.png": path.join(root, "public/trustgrid-logo.png"),
  "icons/icon-192.png": path.join(icons, "icons/icon-192.png"),
  "icons/icon-512.png": path.join(icons, "icons/icon-512.png"),
  "icons/apple-touch-icon.png": path.join(icons, "icons/apple-touch-icon.png"),
};

/** Both visitor apps use the same logo files. Only the mobile one works offline. */
function visitorFiles(isMobile: boolean): Plugin {
  return {
    name: "gatewatch-visitor-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = FILES[req.url?.slice(1) ?? ""];
        if (file) res.end(readFileSync(file));
        else next();
      });
    },
    generateBundle() {
      for (const [fileName, file] of Object.entries(FILES)) {
        this.emitFile({ type: "asset", fileName, source: readFileSync(file) });
      }
      if (!isMobile) return;
      const worker = readFileSync(path.join(root, "public/sw.js"), "utf8");
      const source = worker.replace('const SCREENS = ["/", "/capture"];', 'const SCREENS = ["/"];');
      if (source === worker) this.error("public/sw.js changed: update SCREENS here too.");
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export function visitorApp(folder: string, isMobile: boolean): UserConfig {
  return {
    root: folder,
    // Settings in .env are for the admin apps, so nothing from there can reach visitors.
    envDir: folder,
    plugins: [react(), tailwindcss(), visitorFiles(isMobile)],
    resolve: { alias: { "@": path.join(root, "src") } },
    server: { fs: { allow: [root] } },
  };
}
