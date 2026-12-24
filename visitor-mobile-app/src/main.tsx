import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { VisitorApp } from "@/components/anpr/visitor-app";
import { registerServiceWorker } from "@/lib/anpr/pwa-service";

import "./styles.css";

if (import.meta.env.PROD) registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <VisitorApp view="mobile" />
  </StrictMode>,
);
