import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { StaffApp } from "@/components/anpr/app-shell";
import { IntegrationApp } from "@/components/anpr/integration-app";
import { registerServiceWorker } from "@/lib/anpr/pwa-service";

import "./styles.css";

if (import.meta.env.PROD) registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StaffApp app="integration">
      <IntegrationApp />
    </StaffApp>
  </StrictMode>,
);
