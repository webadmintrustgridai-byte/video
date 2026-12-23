import { ClientOnly, createFileRoute } from "@tanstack/react-router";

import { AppLoading } from "@/components/anpr/app-loading";
import { MobileCapturePWA } from "@/components/anpr/mobile-capture-pwa";
import { PlatformProviders } from "@/components/anpr/platform-providers";

export const Route = createFileRoute("/capture")({
  head: () => ({
    meta: [
      { title: "Field Video Capture PWA | Gatewatch · TrustGrid.ai" },
      {
        name: "description",
        content:
          "Mobile-first PWA for security guards to capture videos, photos, live mobile streams, GPS, and incident notes.",
      },
    ],
  }),
  component: CapturePwaRoutePage,
});

function CapturePwaRoutePage() {
  return (
    <ClientOnly fallback={<AppLoading />}>
      <PlatformProviders withLogins>
        <div className="min-h-screen bg-background px-3 py-4 text-foreground sm:px-6">
          <div className="mx-auto max-w-5xl">
            <MobileCapturePWA standaloneRoute />
          </div>
        </div>
      </PlatformProviders>
    </ClientOnly>
  );
}
