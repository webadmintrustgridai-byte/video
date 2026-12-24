import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { UserApp } from "@/components/anpr/user-app";

import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UserApp view="web" />
  </StrictMode>,
);
