import type { ReactNode } from "react";

import { ANPRProvider } from "@/lib/anpr/anpr-context";
import { AuthProvider } from "@/lib/anpr/auth-context";
import { CameraPlatformProvider } from "@/lib/anpr/camera-context";
import { NotificationProvider } from "@/lib/anpr/notification-context";
import { RegistryProvider } from "@/lib/anpr/registry-context";
import { SettingsProvider } from "@/lib/anpr/settings-context";
import { VideoEvidenceProvider } from "@/lib/anpr/video-evidence-context";
import { FacilityProvider } from "@/lib/anpr/facility-context";

export function PlatformProviders({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <SettingsProvider>
        <CameraPlatformProvider>
          <ANPRProvider>
            <RegistryProvider>
              <NotificationProvider>
                <VideoEvidenceProvider>
                  <FacilityProvider>{children}</FacilityProvider>
                </VideoEvidenceProvider>
              </NotificationProvider>
            </RegistryProvider>
          </ANPRProvider>
        </CameraPlatformProvider>
      </SettingsProvider>
    </AuthProvider>
  );
}
