import { defineConfig } from "vite";

import { separateApp } from "../scripts/app-vite";

export default defineConfig(separateApp("visitor", import.meta.dirname, false));
