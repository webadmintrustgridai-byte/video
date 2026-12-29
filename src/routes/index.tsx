import { ClientOnly, createFileRoute } from "@tanstack/react-router";

import { AppLoading } from "@/components/anpr/app-loading";
import { OperationsDashboard } from "@/components/anpr/operations-dashboard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TRUSTGRID.AI Command Center" },
      {
        name: "description",
        content: "Visitors, vehicles, cameras and alerts of all sites on one screen.",
      },
      { property: "og:title", content: "TRUSTGRID.AI Command Center" },
      {
        property: "og:description",
        content: "Visitors, vehicles, cameras and alerts of all sites on one screen.",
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
