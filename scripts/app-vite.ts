import { readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv, type Plugin, type UserConfig } from "vite";

const root = path.resolve(import.meta.dirname, "..");
type AppName = "visitor" | "user";

const filesFor = (app: AppName): Record<string, string> => {
  const icons = path.join(root, "src/assets", app);
  return {
    "favicon.ico": path.join(icons, "favicon.ico"),
    "trustgrid-logo.png": path.join(root, "public/trustgrid-logo.png"),
    "icons/icon-192.png": path.join(icons, "icons/icon-192.png"),
    "icons/icon-512.png": path.join(icons, "icons/icon-512.png"),
    "icons/apple-touch-icon.png": path.join(icons, "icons/apple-touch-icon.png"),
  };
};

/** The web and mobile app of one kind use the same logo files. Only the mobile one works offline. */
function appFiles(app: AppName, isMobile: boolean): Plugin {
  const files = filesFor(app);
  return {
    name: "gatewatch-app-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files[req.url?.slice(1) ?? ""];
        if (file) res.end(readFileSync(file));
        else next();
      });
    },
    generateBundle() {
      for (const [fileName, file] of Object.entries(files)) {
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

/** Only the public address and public key of the database. */
function databaseSettings(): Record<string, string> {
  const env = loadEnv("production", root, "VITE_SUPABASE_");
  return {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(env["VITE_SUPABASE_URL"] ?? ""),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(
      env["VITE_SUPABASE_ANON_KEY"] || env["VITE_SUPABASE_PUBLISHABLE_KEY"] || "",
    ),
  };
}

export function separateApp(app: AppName, folder: string, isMobile: boolean): UserConfig {
  return {
    root: folder,
    // Settings in .env are for the admin apps, so nothing else from there can reach these.
    envDir: folder,
    define: databaseSettings(),
    plugins: [react(), tailwindcss(), appFiles(app, isMobile)],
    resolve: { alias: { "@": path.join(root, "src") } },
    server: { fs: { allow: [root] } },
    build: { chunkSizeWarningLimit: 1500 },
  };
}
