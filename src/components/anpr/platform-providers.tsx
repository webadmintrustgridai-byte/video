import { Fragment, type ReactNode } from "react";

import { AlertSender } from "@/components/anpr/alert-sender";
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
import { SiteSafetyProvider } from "@/lib/anpr/site-safety-context";
import { FacilityProvider } from "@/lib/anpr/facility-context";
import { MasterDataProvider } from "@/lib/anpr/master-data-context";

export function PlatformProviders({
  children,
  withLogins = false,
}: {
  children: ReactNode;
  /** Asks for the Admin login first. */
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
                          <MasterDataProvider>
                            <SensorProvider>
                              <SiteOpsProvider>
                                <SiteSafetyProvider>
                                  <RegistrationsProvider>
                                    <AlertSender />
                                    {children}
                                  </RegistrationsProvider>
                                </SiteSafetyProvider>
                              </SiteOpsProvider>
                            </SensorProvider>
                          </MasterDataProvider>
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
