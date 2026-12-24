import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { RegisterPage } from "@/components/anpr/register-page";

import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RegisterPage view="web" />
  </StrictMode>,
);
