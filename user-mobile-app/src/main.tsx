import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { UserApp } from "@/components/anpr/user-app";
import { registerServiceWorker } from "@/lib/anpr/pwa-service";

import "./styles.css";

if (import.meta.env.PROD) registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UserApp view="mobile" />
  </StrictMode>,
);
