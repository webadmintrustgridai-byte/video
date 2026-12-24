import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { RegisterPage } from "@/components/anpr/register-page";
import { registerServiceWorker } from "@/lib/anpr/pwa-service";

import "./styles.css";

if (import.meta.env.PROD) registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RegisterPage view="mobile" />
  </StrictMode>,
);
