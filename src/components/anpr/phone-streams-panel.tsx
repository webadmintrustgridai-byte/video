import { Link2, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import { probeMediaMtxGateway, type GatewayHealthResult } from "@/lib/anpr/gateway";
import { parsePhonePath, siteSlug, whepUrl } from "@/lib/anpr/whip-publisher";

const POLL_MS = 8000;

/** Finds phones publishing to the media gateway and puts them on the camera wall. */
export function PhoneStreamsPanel() {
  const { gatewayConfig, cameras, addCamera, focusCameraInWall } = useCameraPlatform();
  const { facilities, selectedFacility, assignCameraToFacility } = useFacilities();
  const [gateway, setGateway] = useState<GatewayHealthResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const poll = async () => {
      const result = await probeMediaMtxGateway(gatewayConfig);
      if (cancelled) return;
      setGateway(result);
      timer = window.setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [gatewayConfig]);

  const phones = (gateway?.readyPaths ?? []).flatMap((path) => {
    const parsed = parsePhonePath(path);
    if (!parsed) return [];
    const facility = facilities.find((f) => siteSlug(f.facilityId) === parsed.siteSlug) ?? null;
    if (selectedFacility && facility?.id !== selectedFacility.id) return [];
    return [{ path, ...parsed, facility }];
  });

  async function watch(phone: (typeof phones)[number]) {
    const cameraId = phone.deviceId.toUpperCase();
    const existing = cameras.find((c) => c.cameraId === cameraId);
    const camera =
      existing ??
      (await addCamera({
        cameraId,
        name: `Phone ${phone.deviceId.replace(/^phone-/, "")}`,
        location: phone.facility?.name ?? "Mobile patrol",
        zone: "Mobile",
        ipAddress: "0.0.0.0",
        streamType: "webrtc",
        streamUrl: whepUrl(gatewayConfig.webrtcBaseUrl, phone.path),
        sourceCategory: "Mobile Phone Streams",
        resolution: "1280x720",
        fps: 30,
        direction: "Bidirectional",
        enabled: true,
        installationDate: new Date().toISOString().slice(0, 10),
        description: "Phone camera published through the media gateway.",
      }));
    if (phone.facility) await assignCameraToFacility(camera, phone.facility.id);
    focusCameraInWall(camera.id);
  }

  async function copyLink() {
    const url = new URL("/capture", window.location.origin);
    if (selectedFacility) url.searchParams.set("site", selectedFacility.facilityId);
    try {
      await navigator.clipboard.writeText(url.toString());
      toast.success("Link copied. Open it on the phone.");
    } catch {
      toast.message("Open this on the phone", { description: url.toString() });
    }
  }

  return (
    <section
      aria-label="Phone cameras"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3 text-sm"
    >
      <Smartphone className="size-4 text-primary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Phone cameras</p>
        <p className="text-xs text-muted-foreground">
          {gateway === null
            ? "Checking the video gateway…"
            : !gateway.reachable
              ? `Video gateway not reachable at ${gatewayConfig.apiBaseUrl}. Phones cannot stream to this wall until it is running.`
              : phones.length === 0
                ? "Gateway connected. No phone is streaming right now."
                : `${phones.length} streaming now`}
        </p>
      </div>
      {phones.map((phone) => (
        <Button key={phone.path} type="button" size="sm" onClick={() => void watch(phone)}>
          Watch {phone.deviceId}
          {phone.facility && ` at ${phone.facility.name}`}
        </Button>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => void copyLink()}>
        <Link2 className="size-4" aria-hidden="true" />
        Copy phone link
      </Button>
    </section>
  );
}
