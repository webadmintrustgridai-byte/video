import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { registerServiceWorker } from "@/lib/anpr/pwa-service";

import { MobileApp } from "./mobile-app";
import "./styles.css";

if (import.meta.env.PROD) registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MobileApp />
  </StrictMode>,
);
