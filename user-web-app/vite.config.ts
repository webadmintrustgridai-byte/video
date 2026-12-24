import { defineConfig } from "vite";

import { separateApp } from "../scripts/app-vite";

export default defineConfig(separateApp("user", import.meta.dirname, false));
