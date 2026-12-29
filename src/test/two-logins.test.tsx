import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AccountDialog } from "@/components/anpr/account-dialog";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import { RegisterPage } from "@/components/anpr/register-page";
import { handleAdminLogin, hashLogin } from "@/lib/admin-login";
import { APPS_SCRIPT_STORAGE_KEY } from "@/lib/anpr/apps-script-client";
import { useAuth } from "@/lib/anpr/auth-context";
import { registrationLink, today } from "@/lib/anpr/registration";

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
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("lets a visitor register, log out and log in again with the pass", async () => {
  // Noon, because the sample location is closed at night.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today()}T12:00:00`) });
  render(<RegisterPage view="mobile" />);
  expect(within(screen.getByRole("banner")).getByText("Visitor")).toBeVisible();
  type("Your name", "Asha Sample");
  type("Mobile number", "9876543210");
  type("Who are you meeting?", "Ravi");
  type("Purpose", "Meeting");
  type("Email", "asha@test.in");
  type("ID", "Passport");
  type("Company", "Sample Works");
  type("Emergency contact: name", "Meena Sample");
  type("Emergency contact: mobile number", "9876500002");
  type("Type of visit", "Business Meeting");
  type("Department", "Maintenance");
  const vehicle = within(screen.getByRole("group", { name: /coming by vehicle/ }));
  fireEvent.click(vehicle.getByRole("button", { name: "Yes" }));
  type("Vehicle number", "TN 01 AB 1234");
  fireEvent.click(screen.getByRole("checkbox", { name: /safety rules/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
  press("Send for approval");
  await screen.findByText("GW-SMPL-PASS");
  press("Log out");
  type("Pass number", "GW-SMPL-PASS");
  type("Mobile number", "9000000000");
  press("Log in");
  expect(await screen.findByRole("alert")).toHaveTextContent("only a sample");
  type("Mobile number", "9876543210");
  press("Log in");
  await screen.findByRole("heading", { name: "Hello, Asha Sample" });
  press("Log out");
  // Logging in with just the pass number also works and shows all details.
  type("Pass number", "GW-SMPL-PASS");
  press("Log in");
  await screen.findByRole("heading", { name: "Hello, Asha Sample" });
  const profile = screen.getByRole("region", { name: "My profile" });
  for (const own of ["9876543210", "asha@test.in", "TN01AB1234"]) {
    expect(profile).toHaveTextContent(own);
  }
  expect(screen.queryByText(/admin/i)).toBeNull();
});

it("remembers the location's link, but nothing about the visitor", async () => {
  (server.sandbox["createAdminCode"] as () => void)();
  const post = (body: object) =>
    JSON.parse(
      (server.sandbox["doPost"] as (e: unknown) => string)({
        postData: { contents: JSON.stringify(body) },
      }),
    ) as { data: Record<string, string> };
  const code = /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1];
  const email = "poojasri@trustgrid.ai";
  const password = "admin test phrase";
  const { session } = post({ action: "signIn", email, code, password }).data;
  const rows = [{ id: "a", facility_id: "A", name: "Plant A" }];
  post({ action: "addRecords", session, table: "manufacturing_facilities", rows });
  const setLink = () =>
    post({ action: "setRegistrationLink", session, facility_id: "a", on: true }).data["a"]!;
  window.location.hash = new URL(registrationLink("https://x.test/", URL_, setLink())!).hash;
  render(<RegisterPage view="mobile" />);
  await screen.findByText("Plant A");
  cleanup();

  window.location.hash = "";
  render(<RegisterPage view="mobile" />); // opened again from the home screen
  await screen.findByText("Plant A");
  expect(screen.queryByRole("note")).toBeNull();
  expect(Object.keys(localStorage)).toEqual(["gatewatch_visitor_link_v1"]);
  cleanup();

  setLink(); // replaced by the admin
  render(<RegisterPage view="mobile" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("no longer works");
  expect(localStorage).toHaveLength(0);
});

it("opens sample data from Admin login, stays open, and logs out", async () => {
  open();
  expect(staffShown()).toBe(false);
  expect(screen.getByText("Command Center")).toBeVisible();
  // Visitors go from here to their own page; it never opens the staff screens.
  expect(screen.getByRole("link", { name: "Visitor login" })).toHaveAttribute(
    "href",
    `${window.location.origin}/register`,
  );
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
  expect(screen.getByRole("heading", { name: "Admin login" })).toBeVisible();
});

it("asks for a password once a sheet with sign-in is connected", async () => {
  (server.sandbox["createAdminCode"] as () => void)();
  const code = /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1]!;
  // Someone who opened the sample data before does not get past the sheet's own sign-in.
  localStorage.setItem("gatewatch_staff_entered_v1", "yes");
  localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, JSON.stringify({ webAppUrl: URL_, apiKey: "" }));
  open();
  await screen.findByLabelText("Password");
  for (const gone of [/code/i, /ask for access/i, /another google sheet/i, /forgot/i]) {
    expect(screen.queryByText(gone)).toBeNull();
  }
  expect(staffShown()).toBe(false);
  type("Email", "poojasri@trustgrid.ai");
  type("Password", "wrong password here");
  press("Log in");
  await screen.findByRole("alert");
  expect(staffShown()).toBe(false);
  type("Password", "0000-0000-0000");
  press("Log in");
  type(/New password/, "admin test phrase");
  type("Repeat password", "admin test phrase");
  press("Save password and sign in");
  expect(await screen.findByRole("alert")).toHaveTextContent("code is wrong");
  type("Email", "poojasri@trustgrid.ai");
  type("Password", code);
  press("Log in");
  type(/New password/, "admin test phrase");
  type("Repeat password", "admin test phrase");
  press("Save password and sign in");
  await screen.findByText("Staff screens for poojasri@trustgrid.ai");
  press("Log out");
  await screen.findByRole("heading", { name: "Admin login" });
  expect(staffShown()).toBe(false);
  type("Email", "poojasri@trustgrid.ai");
  type("Password", "admin test phrase");
  press("Log in");
  await screen.findByText("Staff screens for poojasri@trustgrid.ai");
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
