import { readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv, type Plugin, type UserConfig } from "vite";

const root = path.resolve(import.meta.dirname, "..");
type AppName = "visitor" | "integration";

const filesFor = (app: AppName): Record<string, string> => {
  // The Integration app uses the icons of the Command Center.
  const icons = path.join(root, app === "visitor" ? "src/assets/visitor" : "public");
  return {
    "favicon.ico": path.join(icons, "favicon.ico"),
    "trustgrid-logo.svg": path.join(root, "public/trustgrid-logo.svg"),
    "icons/icon-192.png": path.join(icons, "icons/icon-192.png"),
    "icons/icon-512.png": path.join(icons, "icons/icon-512.png"),
    "icons/apple-touch-icon.png": path.join(icons, "icons/apple-touch-icon.png"),
  };
};

/** Apps that can be installed also get the file that opens them without a connection. */
function appFiles(app: AppName, canInstall: boolean): Plugin {
  const files = filesFor(app);
  return {
    name: "gatewatch-app-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files[req.url?.slice(1) ?? ""];
        if (file?.endsWith(".svg")) res.setHeader("content-type", "image/svg+xml");
        if (file) res.end(readFileSync(file));
        else next();
      });
    },
    generateBundle() {
      for (const [fileName, file] of Object.entries(files)) {
        this.emitFile({ type: "asset", fileName, source: readFileSync(file) });
      }
      if (!canInstall) return;
      const worker = readFileSync(path.join(root, "public/sw.js"), "utf8");
      const source = worker.replace('const SCREENS = ["/", "/capture"];', 'const SCREENS = ["/"];');
      if (source === worker) this.error("public/sw.js changed: update SCREENS here too.");
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

/** Only the public address and public key of the database (plus optional default visitor link). */
function databaseSettings(): Record<string, string> {
  const env = loadEnv("production", root, "VITE_SUPABASE_");
  const visitorEnv = loadEnv("production", root, "VITE_DEFAULT_VISITOR_");
  return {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(env["VITE_SUPABASE_URL"] ?? ""),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(
      env["VITE_SUPABASE_ANON_KEY"] || env["VITE_SUPABASE_PUBLISHABLE_KEY"] || "",
    ),
    "import.meta.env.VITE_DEFAULT_VISITOR_LINK_CODE": JSON.stringify(
      visitorEnv["VITE_DEFAULT_VISITOR_LINK_CODE"] ?? "",
    ),
  };
}

export function separateApp(app: AppName, folder: string, canInstall: boolean): UserConfig {
  return {
    root: folder,
    // Settings in .env are for the admin apps, so nothing else from there can reach these.
    envDir: folder,
    define: databaseSettings(),
    plugins: [react(), tailwindcss(), appFiles(app, canInstall)],
    resolve: { alias: { "@": path.join(root, "src") } },
    server: { fs: { allow: [root] } },
    build: { chunkSizeWarningLimit: 1500 },
  };
}
