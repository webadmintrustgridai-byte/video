import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HostPage } from "@/components/anpr/host-page";
import { RegisterPage } from "@/components/anpr/register-page";
import { supabaseRecords } from "@/lib/anpr/records-db";
import {
  hostLink,
  readHostLink,
  readRegistrationLink,
  registrationLink,
  SUPABASE_LINK,
} from "@/lib/anpr/registration";
import { visitorRequests } from "@/lib/anpr/visitor-requests";

// The rules themselves are in docs/database/shared-access.sql. These check what the app sends.
const CODE = "a1".repeat(20);
let sent: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }>;
let answer: (body: { action: string }) => { status?: number; data: unknown };

beforeEach(() => {
  sent = [];
  vi.stubEnv("VITE_SUPABASE_URL", "https://db.example.test/");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "public-key");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { action: string };
    sent.push({ url, headers: init.headers as Record<string, string>, body });
    const { status = 200, data } = answer(body);
    return new Response(JSON.stringify(data), { status });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.location.hash = "";
  window.localStorage.clear();
});

describe("links for a Supabase database", () => {
  it("can be read back, and hold neither the address nor the key", () => {
    const link = registrationLink("https://visitor.example/", SUPABASE_LINK, "ABCD-EFGHJKLM-NPQR")!;
    expect(readRegistrationLink(new URL(link).hash)).toEqual({
      sheetUrl: SUPABASE_LINK,
      code: "ABCD-EFGHJKLM-NPQR",
    });
    expect(readHostLink(new URL(hostLink(CODE)).hash)).toEqual({
      sheetUrl: SUPABASE_LINK,
      code: CODE,
    });
    expect(link).not.toMatch(/example\.test|public-key/);
  });
});

describe("visitor requests", () => {
  const ask = () => visitorRequests(SUPABASE_LINK)("myRegistration", { pass: "x" });

  it("uses only the public key and the one function visitors may call", async () => {
    answer = () => ({ data: { name: "Test" } });
    expect(await ask()).toEqual({ name: "Test" });
    expect(sent[0]).toEqual({
      url: "https://db.example.test/rest/v1/rpc/gatewatch_visitor",
      headers: { apikey: "public-key", "content-type": "application/json" },
      body: { action: "myRegistration", body: { pass: "x" } },
    });
  });

  it("shows refusals in plain words, and hides database details", async () => {
    answer = () => ({ data: { error: "The pass number or mobile number is wrong" } });
    await expect(ask()).rejects.toThrow("The pass number or mobile number is wrong");
    answer = () => ({ status: 400, data: { code: "P0001", message: "Too many wrong tries" } });
    await expect(ask()).rejects.toThrow("Too many wrong tries");
    answer = () => ({ status: 500, data: { code: "XX000", message: "secret detail" } });
    await expect(ask()).rejects.toThrow("Not saved");
    answer = () => ({ status: 404, data: { code: "PGRST202", message: "no function" } });
    await expect(ask()).rejects.toThrow("not set up yet");
  });

  it("says so when the page was built without a database", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    await expect(ask()).rejects.toThrow("not connected yet");
    expect(sent).toHaveLength(0);
  });
});

describe("the visitor and host pages", () => {
  it("opens the registration form for the link's location", async () => {
    answer = () => ({ data: { site: "Site One" } });
    window.location.hash = `#${SUPABASE_LINK}.ABCD-EFGHJKLM-NPQR`;
    render(<RegisterPage />);
    await screen.findByText(/Site One/);
    expect(sent[0]!.body).toEqual({
      action: "registrationSite",
      body: { link: "ABCD-EFGHJKLM-NPQR" },
    });
  });

  it("lets a host approve", async () => {
    answer = ({ action }) => ({
      data: { name: "Test Visitor", status: action === "hostDecision" ? "approved" : "waiting" },
    });
    render(<HostPage sheetUrl={SUPABASE_LINK} code={CODE} />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await screen.findByText(/You approved this visit/);
    expect(sent.at(-1)!.body).toEqual({
      action: "hostDecision",
      body: { approve: true, code: CODE },
    });
  });
});

describe("staff requests", () => {
  it("go through the function that checks the role", async () => {
    const rpc = vi.fn(async (_name: string, _input: unknown) => ({
      data: { registrations: [], vehicles: [] } as unknown,
      error: null as { code: string; message: string } | null,
    }));
    const { gate } = supabaseRecords({ rpc } as unknown as SupabaseClient);
    expect(await gate!.load()).toEqual({ registrations: [], vehicles: [] });
    expect(rpc).toHaveBeenCalledWith("gatewatch_staff", { action: "listRegistrations", body: {} });
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Enter a reason" } });
    await waitFor(() =>
      expect(gate!.send("reviewRegistration", {})).rejects.toThrow("Enter a reason"),
    );
  });
});
