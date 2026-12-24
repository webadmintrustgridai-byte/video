import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { VisitorApp } from "@/components/anpr/visitor-app";

import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <VisitorApp view="web" />
  </StrictMode>,
);
