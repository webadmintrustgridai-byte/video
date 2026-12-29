import { defineConfig } from "vite";

import { separateApp } from "../scripts/app-vite";

export default defineConfig(separateApp("integration", import.meta.dirname, true));
