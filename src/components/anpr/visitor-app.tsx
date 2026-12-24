import { useState } from "react";

import { readHostLink } from "@/lib/anpr/registration";

import { HostPage } from "./host-page";
import { RegisterPage } from "./register-page";

/** Visitors register here. The link in a host's email opens that one visit instead. */
export function VisitorApp({ view = "web" }: { view?: "web" | "mobile" }) {
  const [host] = useState(() => readHostLink(window.location.hash));
  return host ? <HostPage {...host} /> : <RegisterPage view={view} />;
}
