import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AccountDialog } from "@/components/anpr/account-dialog";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import { handleAdminLogin, hashLogin } from "@/lib/admin-login";
import { APPS_SCRIPT_STORAGE_KEY } from "@/lib/anpr/apps-script-client";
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

const tryLogin = (body: string, from = "") =>
  handleAdminLogin(
    new Request("http://x.test/", { method: "POST", body, headers: { "x-forwarded-for": from } }),
  );

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  window.location.hash = "";
  window.scrollTo = vi.fn();
  server = sheetServer();
  vi.stubEnv(
    "ADMIN_LOGIN_HASH",
    await hashLogin("admin@test.in", "only for tests", "0".repeat(32)),
  );
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url === "/api/admin-login" ? tryLogin(init.body as string) : server.fetchFn(url, init),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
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
  type("Email", "admin@test.in");
  type("Password", "not the password");
  press("Log in");
  expect(await screen.findByRole("alert")).toHaveTextContent("email or password is wrong");
  expect(staffShown()).toBe(false);
  type("Password", "only for tests");
  press("Log in");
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
  // Someone who opened the sample data before does not get past the sheet's own sign-in.
  localStorage.setItem("gatewatch_staff_entered_v1", "yes");
  localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, JSON.stringify({ webAppUrl: URL_, apiKey: "" }));
  open();
  await screen.findByLabelText("Password");
  type(/Web app address/, "https://evil.test/exec");
  press("Connect");
  expect(screen.getByRole("alert")).toHaveTextContent("ends in /exec");
  type(/Web app address/, URL_);
  press("Connect");
  await screen.findByLabelText("Password");
  expect(staffShown()).toBe(false);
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

it("stops after five wrong tries and stays shut when it is not set up", async () => {
  const login = (password: string) => JSON.stringify({ email: "Admin@test.in", password });
  expect((await tryLogin("nonsense", "1.1.1.1")).status).toBe(400);
  const tries = await Promise.all(
    ["a", "b", "c", "d", "e"].map((p) => tryLogin(login(p), "1.1.1.1")),
  );
  expect(tries.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
  expect((await tryLogin(login("only for tests"), "1.1.1.1")).status).toBe(429);
  expect((await tryLogin(login("only for tests"), "2.2.2.2")).status).toBe(200);
  vi.stubEnv("ADMIN_LOGIN_HASH", "wrong");
  expect((await tryLogin(login("only for tests"), "3.3.3.3")).status).toBe(503);
});
