import { OperationsDashboard } from "./operations-dashboard";

/**
 * The app for clients, on the web and on phones. It is the same monitoring as the Admin app, but
 * only for the client's own locations, and with no visitor or setup screens.
 */
export function UserApp({ view }: { view: "web" | "mobile" }) {
  return <OperationsDashboard app="user" demoByDefault tileHome={view === "mobile"} />;
}
