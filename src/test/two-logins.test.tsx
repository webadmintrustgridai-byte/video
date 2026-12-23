import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AccountDialog } from "@/components/anpr/account-dialog";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import { useAuth } from "@/lib/anpr/auth-context";

import { sheetServer } from "./sheet-server";

const URL_ = "http://localhost:54398/exec";
let server: ReturnType<typeof sheetServer>;
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

function Staff() {
  return (
    <>
      <p>Staff screens for {useAuth().currentUser?.email}</p>
      <AccountDialog open onOpenChange={() => {}} />
    </>
  );
}
const open = () =>
  render(
    <PlatformProviders withLogins>
      <Staff />
    </PlatformProviders>,
  );
const staffShown = () => screen.queryByText(/Staff screens/) !== null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.location.hash = "";
  window.scrollTo = vi.fn();
  server = sheetServer();
  vi.stubGlobal("fetch", server.fetchFn);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("lets a visitor register, log out and log in again with the pass", async () => {
  open();
  press(/^Visitor login/);
  type("Your name", "Asha Sample");
  type("Mobile number", "9876543210");
  type("Who are you meeting?", "Ravi");
  type("Purpose", "Meeting");
  type("Date and time", new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
  type("Vehicle number", "TN 01 AB 1234");
  fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
  press("Register");
  await screen.findByText("GW-SMPL-PASS");
  press("Log out");
  type("Pass number", "GW-SMPL-PASS");
  type("Mobile number", "9000000000");
  press("Log in");
  expect(await screen.findByRole("alert")).toHaveTextContent("only a sample");
  type("Mobile number", "9876543210");
  press("Log in");
  await screen.findByText("Vehicle TN01AB1234");
  expect(staffShown()).toBe(false);
  press("Back");
  expect(screen.getByRole("button", { name: /^Admin login/ })).toBeVisible();
});

it("opens sample data from Admin login, stays open, and logs out", async () => {
  open();
  expect(staffShown()).toBe(false);
  press(/^Admin login/);
  press("Open sample data");
  await screen.findByText(/Staff screens/);
  cleanup();
  open();
  expect(staffShown()).toBe(true);
  press("Log out");
  expect(staffShown()).toBe(false);
  cleanup();
  open();
  expect(screen.getByRole("button", { name: /^Visitor login/ })).toBeVisible();
});

it("asks for a password once a sheet with sign-in is connected", async () => {
  (server.sandbox["createAdminCode"] as () => void)();
  const code = /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1]!;
  localStorage.setItem("gatewatch_staff_entered_v1", "yes");
  open(); // opened with sample data before
  press("Log out");
  press(/^Admin login/);
  type(/Web app address/, "https://evil.test/exec");
  press("Connect");
  expect(screen.getByRole("alert")).toHaveTextContent("ends in /exec");
  type(/Web app address/, URL_);
  press("Connect");
  await screen.findByLabelText("Password");
  expect(screen.queryByRole("button", { name: /Open/ })).toBeNull();
  type("Email", "poojasri@trustgrid.ai");
  type("Password", "wrong password here");
  press("Sign in");
  await screen.findByRole("alert");
  expect(staffShown()).toBe(false);
  press("I have a code");
  type("Email", "poojasri@trustgrid.ai");
  type("One-time code", code);
  type(/New password/, "admin test phrase");
  type("Repeat password", "admin test phrase");
  press("Save password and sign in");
  await screen.findByText("Staff screens for poojasri@trustgrid.ai");
  press("Log out");
  await screen.findByRole("button", { name: /^Visitor login/ });
  expect(staffShown()).toBe(false);
});
