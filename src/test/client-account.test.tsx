import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { AccountGate } from "@/components/anpr/account-gate";
import { AuthContext } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS, type AppRole } from "@/lib/anpr/auth-types";

afterEach(cleanup);

const openAs = (role: AppRole) => {
  const value = {
    mode: "shared",
    provider: "supabase",
    status: "ready",
    needsPassword: false,
    currentUser: { id: "one", role },
    logout: vi.fn(),
  } as unknown as ComponentProps<typeof AuthContext.Provider>["value"];
  render(
    <AuthContext.Provider value={value}>
      <AccountGate>Staff screens</AccountGate>
    </AuthContext.Provider>,
  );
};

it("keeps an old client account out of the staff screens", () => {
  openAs("client");
  expect(screen.queryByText("Staff screens")).toBeNull();
  expect(screen.getByText(/This account is not a staff account/)).toBeInTheDocument();
});

it("lets staff in", () => {
  openAs("security_operator");
  expect(screen.getByText("Staff screens")).toBeInTheDocument();
});

it("gives a client account no way to see visitors or change setup", () => {
  const { permissions } = ROLE_DEFINITIONS.client;
  for (const p of [
    "visitors:view",
    "registry:view",
    "cameras:manage",
    "settings:manage",
    "gates:control",
    "audit:view",
  ] as const) {
    expect(permissions).not.toContain(p);
  }
});
