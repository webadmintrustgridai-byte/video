import { ClientOnly, createFileRoute } from "@tanstack/react-router";

import { AppLoading } from "@/components/anpr/app-loading";
import { OperationsDashboard } from "@/components/anpr/operations-dashboard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Operations Overview | Gatewatch Vehicle Intelligence" },
      {
        name: "description",
        content:
          "Monitor simulated camera feeds and review local video samples in the Gatewatch ANPR demo.",
      },
      { property: "og:title", content: "Operations Overview | Gatewatch" },
      {
        property: "og:description",
        content:
          "An ISI vehicle intelligence operations dashboard with simulated feeds and browser-local video review.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <ClientOnly fallback={<AppLoading />}>
      <OperationsDashboard demoByDefault withLogins />
    </ClientOnly>
  );
}
