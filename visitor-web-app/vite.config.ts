import { defineConfig } from "vite";

import { visitorApp } from "../scripts/visitor-vite";

export default defineConfig(visitorApp(import.meta.dirname, false));
