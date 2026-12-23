import { Fragment, type ReactNode } from "react";

import { AccountGate } from "@/components/anpr/account-gate";
import { LoginGate } from "@/components/anpr/login-gate";
import { ANPRProvider } from "@/lib/anpr/anpr-context";
import { AuthProvider } from "@/lib/anpr/auth-context";
import { CameraPlatformProvider } from "@/lib/anpr/camera-context";
import { NotificationProvider } from "@/lib/anpr/notification-context";
import { RecordsDbProvider } from "@/lib/anpr/records-db";
import { RegistrationsProvider } from "@/lib/anpr/registrations-context";
import { RegistryProvider } from "@/lib/anpr/registry-context";
import { SettingsProvider } from "@/lib/anpr/settings-context";
import { VideoEvidenceProvider } from "@/lib/anpr/video-evidence-context";
import { SensorProvider } from "@/lib/anpr/sensor-context";
import { SiteOpsProvider } from "@/lib/anpr/site-ops-context";
import { FacilityProvider } from "@/lib/anpr/facility-context";

export function PlatformProviders({
  children,
  withLogins = false,
}: {
  children: ReactNode;
  /** Starts with a choice of Visitor or Admin login. */
  withLogins?: boolean;
}) {
  const Gate = withLogins ? LoginGate : Fragment;
  return (
    <AuthProvider>
      <Gate>
        <AccountGate>
          <SettingsProvider>
            <CameraPlatformProvider>
              <ANPRProvider>
                <RegistryProvider>
                  <NotificationProvider>
                    <VideoEvidenceProvider>
                      <RecordsDbProvider>
                        <FacilityProvider>
                          <SensorProvider>
                            <SiteOpsProvider>
                              <RegistrationsProvider>{children}</RegistrationsProvider>
                            </SiteOpsProvider>
                          </SensorProvider>
                        </FacilityProvider>
                      </RecordsDbProvider>
                    </VideoEvidenceProvider>
                  </NotificationProvider>
                </RegistryProvider>
              </ANPRProvider>
            </CameraPlatformProvider>
          </SettingsProvider>
        </AccountGate>
      </Gate>
    </AuthProvider>
  );
}
