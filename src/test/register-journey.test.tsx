import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlatformProviders } from "@/components/anpr/platform-providers";
import { RegisterPage } from "@/components/anpr/register-page";
import { RegistrationsTab } from "@/components/anpr/registrations-tab";
import { VisitorsTab } from "@/components/anpr/visitors-tab";
import { APPS_SCRIPT_STORAGE_KEY } from "@/lib/anpr/apps-script-client";
import {
  checkPerson,
  readRegistrationLink,
  registrationLink,
  today,
} from "@/lib/anpr/registration";
import { useRegistry } from "@/lib/anpr/registry-context";
import { saveSheetSession, type StaffRow } from "@/lib/anpr/sheet-session";

import { sheetServer } from "./sheet-server";

type Row = Record<string, unknown>;
const URL_ = "http://localhost:54398/exec";
let server: ReturnType<typeof sheetServer>;
let admin: string;
const post = (action: string, body: Row = {}) =>
  JSON.parse(
    (server.sandbox["doPost"] as (e: unknown) => string)({
      postData: { contents: JSON.stringify({ action, ...body }) },
    }),
  ) as { data?: Row; error?: string };
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const answer = (question: RegExp, reply: "Yes" | "No") =>
  fireEvent.click(
    within(screen.getByRole("group", { name: question })).getByRole("button", { name: reply }),
  );

function useSession(answer: { data?: Row }) {
  const { session, staff } = answer.data as { session: string; staff: StaffRow };
  saveSheetSession({ url: URL_, session, until: Date.now() + 3_600_000, staff });
  return session;
}

function VehicleCount() {
  const { vehicles } = useRegistry();
  return <p>shared: {vehicles.filter((v) => v.shared).map((v) => v.registrationNumber)}</p>;
}

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
  window.scrollTo = vi.fn();
  server = sheetServer();
  vi.stubGlobal("fetch", server.fetchFn);
  localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, JSON.stringify({ webAppUrl: URL_, apiKey: "" }));
  (server.sandbox["createAdminCode"] as () => void)();
  const code = /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1];
  admin = useSession(
    post("signIn", { email: "poojasri@trustgrid.ai", code, password: "admin test phrase" }),
  );
  post("addRecords", {
    session: admin,
    table: "manufacturing_facilities",
    rows: [{ id: "site-a", facility_id: "A", name: "Plant A" }],
  });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("from the link to the gate", () => {
  it("registers, approves and checks in a contractor", async () => {
    const write = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal("navigator", Object.assign(navigator, { clipboard: { writeText: write } }));
    render(<RegistrationsTab />, { wrapper: PlatformProviders });
    fireEvent.click(await screen.findByRole("button", { name: "Create link" }));
    fireEvent.click(await screen.findByRole("button", { name: "QR code" }));
    expect(screen.getByAltText(/QR code/)).toHaveAttribute("src", expect.stringMatching(/^data:/));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    const link = write.mock.calls[0]![0];
    cleanup();

    window.location.hash = new URL(link).hash;
    render(<RegisterPage />);
    await screen.findByText("Plant A");
    press("Contractor");
    type("Your name", "Karthik Sample");
    type("Mobile number", "98765 00001");
    type("Company", "Sample Works");
    type("Who are you meeting?", "Ravi");
    type("Purpose", "Repairs");
    type("ID", "Company ID");
    type("Type of visit", "Maintenance and Service");
    type("Email", "karthik@test.in");
    press("I am coming now");
    answer(/coming by vehicle/, "Yes");
    type("Vehicle number", "tn 02 cd 5678");
    type("Vehicle type", "Truck");
    type(/last 4 characters only/, "4321");
    type("Driving licence valid until", "2099-01-01");
    type(/^Last day of work/, today());
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    press("Send for approval");
    const pass = (await screen.findByText(/^GW-/)).textContent!;
    expect(screen.getByText("Waiting for approval")).toBeVisible();
    cleanup();

    render(<RegistrationsTab />, { wrapper: PlatformProviders });
    await screen.findByText("Karthik Sample");
    press("Approve");
    await screen.findByText("Nobody here.");
    cleanup();

    const staff = { email: "guard@test.in", full_name: "Test Guard", location_ids: ["site-a"] };
    const code = post("addStaff", { session: admin, staff }).data?.["code"];
    useSession(post("signIn", { email: staff.email, code, password: "guard test phrase" }));
    render(
      <PlatformProviders>
        <VisitorsTab searchTerm="" onOpenKyc={() => {}} />
        <VehicleCount />
      </PlatformProviders>,
    );
    await screen.findByText("shared: TN02CD5678");
    // Shared details must not stay in this browser.
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/Karthik/);
    type("Vehicle or pass number", pass.toLowerCase());
    const found = await screen.findByRole("list", { name: "Contractors and employees" });
    expect(within(found).getByRole("button", { name: "Check in" })).toBeDisabled();
    fireEvent.click(within(found).getByRole("checkbox"));
    fireEvent.click(within(found).getByRole("button", { name: "Check in" }));
    type("Vehicle or pass number", "TN 02 CD");
    await screen.findByRole("button", { name: "Check out" });
    expect(screen.queryByRole("list", { name: "Contractors and employees" })).toBeNull();
    expect(screen.getByText("Registered online")).toBeVisible();
  });

  it("lets a visitor find and change a registration", async () => {
    const link = post("setRegistrationLink", { session: admin, facility_id: "site-a", on: true })
      .data!["site-a"] as string;
    window.location.hash = new URL(registrationLink("https://x.test/", URL_, link)!).hash;
    render(<RegisterPage />);
    await screen.findByText("Plant A");
    type("Your name", "Asha Sample");
    type("Mobile number", "9876543210");
    type("Company", "Sample Works");
    type("Type of visit", "Business Meeting");
    type("Who are you meeting?", "Ravi");
    type("Purpose", "Meeting");
    type("Email", "asha@test.in");
    type("ID", "Passport");
    answer(/coming by vehicle/, "Yes");
    type("How long will you stay?", "4");
    type("Vehicle number", "HELLO");
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    press("Register");
    expect(await screen.findByRole("alert")).toHaveTextContent("Check the vehicle number");
    answer(/coming by vehicle/, "No");
    press("Register");
    const pass = (await screen.findByText(/^GW-/)).textContent!;
    cleanup();

    render(<RegisterPage />);
    fireEvent.click(await screen.findByRole("button", { name: "I have a pass number" }));
    type("Pass number", pass);
    type("Mobile number", "9876543210");
    press("Log in");
    fireEvent.click(await screen.findByRole("button", { name: "Change my details" }));
    answer(/coming by vehicle/, "Yes");
    type("Vehicle number", "TN01AB1234");
    fireEvent.click(screen.getByRole("checkbox", { name: /parking place/ }));
    expect(screen.getByLabelText("Email")).toHaveValue("asha@test.in");
    press("Save changes");
    const shown = await screen.findByRole("region", { name: "My visit" });
    expect(screen.getByRole("region", { name: "My profile" })).toHaveTextContent("TN01AB1234");
    expect(shown).toHaveTextContent("ParkingAsked for");
    expect(shown).toHaveTextContent("IDPassport");
    const { data } = post("listRecords", { session: admin, tables: ["visitors"] });
    expect(data?.["visitors"]).toMatchObject([{ vehicle_number: "TN01AB1234", parking: "yes" }]);
    const visit = (data!["visitors"] as Array<Record<string, string>>)[0]!;
    const hours = Date.parse(visit["leave_at"]!) - Date.parse(visit["expected_at"]!);
    expect(hours).toBe(4 * 3_600_000);
    cleanup();

    render(<VisitorsTab searchTerm="" onOpenKyc={() => {}} />, { wrapper: PlatformProviders });
    await screen.findByText("Needs parking · Bringing Passport · asha@test.in");
    expect(screen.getByText(/leaves by/)).toBeVisible();
  });

  it("books a day on the calendar, or now", async () => {
    // Noon, because the sample location is closed at night.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today()}T12:00:00`) });
    render(<RegisterPage />);
    type("Your name", "Asha Sample");
    type("Mobile number", "9876543210");
    type("Email", "asha@test.in");
    type("Who are you meeting?", "Ravi");
    type("Purpose", "Meeting");
    type("ID", "Aadhaar");
    type("Company", "Self");
    type("Type of visit", "Interview");
    type("Department", "Human Resources");
    type("Emergency contact: name", "Meena Sample");
    type("Emergency contact: mobile number", "9876500002");
    fireEvent.click(screen.getByRole("checkbox", { name: /safety rules/ }));
    expect(screen.queryByRole("checkbox", { name: /parking/ })).toBeNull();
    expect(screen.queryByRole("grid")).toBeNull();
    press("Another day");
    fireEvent.click(screen.getByRole("button", { name: /next month/i }));
    const day = screen.getAllByRole("button", { name: /15th/ }).at(-1)!;
    fireEvent.click(day);
    type("Check-in time", "10:30");
    type("How long will you stay?", "overnight");
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    press("Send for approval");
    const line = await screen.findByText(/\d{4}, .* to /);
    expect(line).toHaveTextContent(/^15 .* 10:30 am to 16 .* 9:00 am$/i);
    press("Change my details");
    press("I am coming now");
    expect(screen.queryByRole("grid")).toBeNull();
    type("How long will you stay?", "1");
    fireEvent.click(screen.getByRole("checkbox", { name: /safety rules/ }));
    press("Send for approval");
    expect(await screen.findByText(/\d{4}, .* to /)).not.toHaveTextContent(/^15 /);
  });

  it("opens without a message, and marks a pass that was not sent", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today()}T12:00:00`) });
    render(<RegisterPage />);
    expect(screen.queryByRole("note")).toBeNull();
    // Employees are managed elsewhere.
    expect(screen.queryByRole("button", { name: "Employee" })).toBeNull();
    press("Contractor");
    type("Your name", "Sample Person");
    type("Mobile number", "9876543210");
    type("Company", "Sample Works");
    type("Email", "sample@test.in");
    type("ID", "Company ID");
    type("Emergency contact: name", "Meena Sample");
    type("Emergency contact: mobile number", "9876500002");
    type("Type of visit", "Contractor Visit");
    type("Department", "Maintenance");
    type("Who are you meeting?", "Ravi");
    type("Purpose", "Repairs");
    answer(/need a meal/, "Yes");
    expect(screen.queryByLabelText("Meal time")).toBeNull();
    press("Dinner, one more");
    expect(screen.getByLabelText("Meal time")).toHaveValue("20:00");
    press("Dinner, one less");
    answer(/bringing a laptop/, "Yes");
    type("Laptop make and model", "Dell Latitude");
    type("Laptop serial number", "SN-77");
    answer(/camera, tools or other/, "Yes");
    type("What is item 1?", "Maintenance tools");
    fireEvent.click(screen.getByRole("checkbox", { name: /safety rules/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    press("Send for approval");
    expect(screen.getByRole("alert")).toHaveTextContent("Choose breakfast, lunch or dinner");
    type("Lunch", "2");
    expect(screen.getByLabelText("Meal time")).toHaveValue("13:00");
    press("Send for approval");
    await screen.findByText("GW-SMPL-PASS");
    expect(screen.getByRole("heading", { name: "Sample pass" })).toBeInTheDocument();
    expect(screen.getByText("Not sent")).toBeInTheDocument();
    expect(screen.getByText("Lunch: 2 at 13:00, Tea and snacks: 1")).toBeInTheDocument();
    expect(
      screen.getByText(/1 Laptop, Dell Latitude, serial SN-77; 1 Maintenance tools/),
    ).toBeInTheDocument();
    expect(server.urls).toHaveLength(0);
  });

  it("explains a link that was switched off", async () => {
    const link = registrationLink("https://x.test/", URL_, "ABCD-2345WXYZ-6789")!;
    window.location.hash = new URL(link).hash;
    render(<RegisterPage />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("no longer works"));
  });
});

describe("the link", () => {
  const id = "AKfycb_test-deployment-id-1234567890";
  it("works for normal and company Google addresses", () => {
    for (const path of [`/macros/s/${id}/exec`, `/a/macros/x.in/s/${id}/exec`]) {
      const link = registrationLink(
        "https://x.test",
        `https://script.google.com${path}`,
        "ABCD2345",
      );
      expect(readRegistrationLink(new URL(link!).hash)).toEqual({
        sheetUrl: `https://script.google.com/macros/s/${id}/exec`,
        code: "ABCD2345",
      });
    }
  });

  it("never sends details to another website", () => {
    const evil = encodeURIComponent("https://evil.test/exec");
    expect(readRegistrationLink(`#${evil}.ABCD2345`)).toBeNull();
    expect(readRegistrationLink("#nonsense")).toBeNull();
    expect(registrationLink("https://x.test", "https://evil.test/exec", "ABCD2345")).toBeNull();
  });
});

it("asks only visitors for no licence, and never takes a full number", () => {
  const person = { name: "Asha", phone: "9876543210", department: "Stores" };
  const vehicle = { vehicle_number: "TN01AB1234", vehicle_type: "Car" };
  const licence = { licence_valid_until: "2099-01-01", licence_last4: "TN0120200001234" };
  expect(checkPerson("employee", { ...person, ...vehicle, ...licence })).toEqual({
    ok: false,
    error: "Enter only the last 4 characters of the driving licence",
  });
});
