import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/anpr/supabase-client", async (original) => ({
  ...(await original<typeof import("@/lib/anpr/supabase-client")>()),
  getSupabaseClient: () => ({ rpc }),
  getEnvSupabaseConfig: () => ({ url: "https://db.example.test/", anonKey: "public-key" }),
}));

import { SensorKeyDialog } from "@/components/anpr/sensors-tab";
import type { SensorRecord } from "@/lib/anpr/sensor-types";

const sensor: SensorRecord = {
  id: "s1",
  deviceId: "TEMP-01",
  name: "Server room",
  type: "temperature",
  facilityId: "",
  cameraId: "",
  warnAt: 45,
  criticalAt: 60,
  enabled: true,
  createdAt: "2026-12-29T00:00:00Z",
};

describe("connecting a sensor", () => {
  afterEach(() => rpc.mockReset());

  it("shows the address, the device and the new key", async () => {
    rpc.mockResolvedValue({ data: "abc123", error: null });
    render(<SensorKeyDialog sensor={sensor} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Make a key" }));
    const details = await screen.findByText(/send_sensor_reading/);
    expect(rpc).toHaveBeenCalledWith("make_sensor_key", { code: "TEMP-01" });
    expect(details.textContent).toContain(
      "POST https://db.example.test/rest/v1/rpc/send_sensor_reading",
    );
    expect(details.textContent).toContain('{"device":"TEMP-01","device_key":"abc123","value":25}');
  });

  it("says why no key was made", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Only an administrator can do this" } });
    render(<SensorKeyDialog sensor={sensor} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Make a key" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Only an administrator can do this"),
    );
  });
});
