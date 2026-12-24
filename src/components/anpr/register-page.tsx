import { Download, LogOut, Pencil } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ALL_VEHICLE_TYPES } from "@/lib/anpr/anpr-types";
import { promptPwaInstall, usePwaStatus } from "@/lib/anpr/pwa-service";
import {
  checkPerson,
  ID_TYPES,
  passKey,
  PERSON_LABEL,
  readRegistrationLink,
  rowToOwn,
  today,
  VISITOR_TYPES,
  visitTimes,
  type OwnRegistration,
  type PersonType,
  type Stay,
} from "@/lib/anpr/registration";
import { saveBadge } from "@/lib/anpr/badge";
import type { Row } from "@/lib/anpr/shared-store";
import { visitorRequests } from "@/lib/anpr/visitor-requests";

import { AppBrand } from "./app-brand";
import { opsPanel, opsSelect } from "./ops-ui";
import { QrImage } from "./qr-image";
import { VisitTime } from "./visit-time";

type Screen = "form" | "find" | "pass";
/** The location's link only. Nothing about the person is kept on the phone. */
const LINK_KEY = "gatewatch_visitor_link_v1";
type Send = (action: string, body: Record<string, unknown>) => Promise<Row>;

const STATUS: Record<string, { label: string; text: string }> = {
  expected: { label: "Expected", text: "Show this pass and your ID at the gate." },
  waiting: {
    label: "Waiting for approval",
    text: "Your vehicle must be approved before you come. To check, open the link again and press I have a pass number.",
  },
  approved: { label: "Approved", text: "Show this pass and your driving licence at the gate." },
  refused: { label: "Not approved", text: "Change your details, or contact the company." },
  inside: { label: "Checked in", text: "You are checked in." },
  left: { label: "Visit finished", text: "Register again for another visit." },
  denied: { label: "Visit closed", text: "Register again, or contact the company." },
};

const SAMPLE_PASS = {
  label: "Not sent",
  text: "To register for a visit, use the link or QR code of the location.",
};

const showDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { dateStyle: "medium" });
const showTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/** "24 Dec 2026, 10:00 am to 12:00 pm", with the second date only when it is another day. */
function showVisit(from: string, until: string): string {
  if (!until) return showTime(from);
  const isSameDay = new Date(from).toDateString() === new Date(until).toDateString();
  const end = isSameDay
    ? new Date(until).toLocaleTimeString("en-IN", { timeStyle: "short" })
    : showTime(until);
  return `${showTime(from)} to ${end}`;
}

const typeName = (own: OwnRegistration) => own.visitor_type || PERSON_LABEL[own.person_type];

/** Lines shown in the saved picture of the pass. */
function passLines(own: OwnRegistration): string[] {
  return [
    own.company || own.department,
    own.host && `Meeting ${own.host}`,
    own.vehicle_number ? `Vehicle ${own.vehicle_number}` : "No vehicle",
    own.site,
    own.visit_at && showVisit(own.visit_at, own.leave_at),
    own.parking && "Parking asked for",
    own.id_type && `Bring your ${own.id_type}`,
    own.work_from && `${showDay(own.work_from)} to ${showDay(own.work_until)}`,
  ].filter(Boolean);
}

/**
 * The visitor app: register, or log in with a pass number and mobile number. People open it from
 * the company's link or QR code. The link is remembered, so the app can be opened again without it.
 */
export function RegisterPage({ view = "web" }: { view?: "web" | "mobile" }) {
  const [hash] = useState(() =>
    window.location.hash.length > 1 ? window.location.hash : (localStorage.getItem(LINK_KEY) ?? ""),
  );
  const link = useMemo(() => readRegistrationLink(hash), [hash]);
  const isSample = hash.length < 2;
  const { canInstall } = usePwaStatus();
  const [site, setSite] = useState<string | null>(isSample ? "Sample location" : null);
  const [problem, setProblem] = useState<string | null>(
    link || isSample ? null : "This link is not complete. Ask the company to send it again.",
  );
  const [screen, setScreen] = useState<Screen>("form");
  const [own, setOwn] = useState<OwnRegistration | null>(null);
  const [isChanging, setIsChanging] = useState(false);

  // The sample form remembers only the last person, until the page is closed.
  const sample = useRef<OwnRegistration | null>(null);

  const send = useMemo<Send>(() => {
    const ask = link && visitorRequests(link.sheetUrl);
    return async (action, body) => {
      if (!ask) {
        const mine = sample.current;
        const same = (a: unknown, b: string) => passKey(String(a)) === passKey(b);
        if (mine && same(body["pass"], mine.pass_number) && same(body["phone"], mine.phone)) {
          return { ...mine };
        }
        throw new Error("This is only a sample. Register first, then use that pass number");
      }
      return ask(action, { ...body, link: link.code });
    };
  }, [link]);

  useEffect(() => {
    if (!link) return;
    send("registrationSite", {}).then(
      (data) => {
        localStorage.setItem(LINK_KEY, hash);
        setSite(String(data["site"]));
      },
      (error: Error) => {
        if (/no longer works/.test(error.message)) localStorage.removeItem(LINK_KEY);
        setProblem(error.message);
      },
    );
  }, [link, send, hash]);

  function showPass(next: OwnRegistration) {
    if (isSample) sample.current = next;
    setOwn(next);
    setIsChanging(false);
    setScreen("pass");
    window.scrollTo(0, 0);
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header
        className="border-b border-border bg-card px-4 py-3"
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
      >
        <div
          className={`mx-auto flex items-center justify-between gap-3 ${view === "web" ? "max-w-5xl" : "max-w-lg"}`}
        >
          <AppBrand app="visitor" />
          {view === "mobile" && canInstall && (
            <Button type="button" variant="outline" onClick={() => void promptPwaInstall()}>
              Install app
            </Button>
          )}
        </div>
      </header>
      <div
        className={
          view === "web"
            ? `mx-auto grid max-w-5xl gap-8 px-4 py-8 ${screen === "pass" ? "" : "lg:grid-cols-[1fr_18rem]"}`
            : "mx-auto max-w-lg px-4 py-5"
        }
      >
        <main className="space-y-5">
          {site && !problem && screen !== "pass" && !isChanging && (
            <div role="group" aria-label="Visitor login" className="grid grid-cols-2 gap-2">
              {(
                [
                  ["form", "New registration"],
                  ["find", "I have a pass number"],
                ] as const
              ).map(([id, label]) => (
                <Button
                  key={id}
                  type="button"
                  variant={screen === id ? "default" : "outline"}
                  aria-pressed={screen === id}
                  className="h-11 px-2"
                  onClick={() => setScreen(id)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
          {problem ? (
            <p role="alert" className={opsPanel}>
              {problem}
            </p>
          ) : !site ? (
            <p role="status" className="text-muted-foreground">
              Opening the form…
            </p>
          ) : screen === "pass" && own ? (
            <Profile
              own={own}
              isWide={view === "web"}
              isSample={isSample}
              onChange={() => {
                setIsChanging(true);
                setScreen("form");
              }}
              onLogOut={() => {
                setOwn(null);
                setScreen("find");
              }}
            />
          ) : screen === "find" ? (
            <FindPass send={send} onFound={showPass} />
          ) : (
            <RegisterForm
              key={isChanging ? own?.pass_number : "new"}
              site={site}
              own={isChanging ? own : null}
              isSample={isSample}
              send={send}
              onDone={showPass}
            />
          )}
        </main>
        {view === "web" && screen !== "pass" && <Steps />}
      </div>
    </div>
  );
}

/** Shown beside the form where there is room for it. */
function Steps() {
  return (
    <aside aria-label="How it works" className={`${opsPanel} hidden self-start text-sm lg:block`}>
      <h2 className="text-base font-semibold">How it works</h2>
      <ol className="mt-3 list-decimal space-y-3 pl-5">
        <li>Enter your details and vehicle number, and get a pass number.</li>
        <li>Contractors and employees wait for approval. Visitors do not.</li>
        <li>Show the pass and your ID at the gate.</li>
      </ol>
    </aside>
  );
}

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;
}

function Field({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`reg-${name}`}>{label}</Label>
      {children}
    </div>
  );
}

function RegisterForm({
  site,
  own,
  isSample,
  send,
  onDone,
}: {
  site: string;
  /** Set when someone changes what they entered before. */
  own: OwnRegistration | null;
  isSample: boolean;
  send: Send;
  onDone: (own: OwnRegistration) => void;
}) {
  const [type, setType] = useState<PersonType>(own?.person_type ?? "visitor");
  const [noVehicle, setNoVehicle] = useState(Boolean(own) && !own?.vehicle_number);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const isVisitor = type === "visitor";
  const needsApproval = !isVisitor;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = Object.fromEntries([...form].map(([key, value]) => [key, String(value)]));
    const times = isVisitor
      ? visitTimes({
          now: input["when"] === "now",
          day: input["day"] ?? "",
          time: input["time"] ?? "",
          stay: input["stay"] as Stay,
          leave: input["leave"] ?? "",
        })
      : {};
    const checked = checkPerson(type, {
      vehicle_number: "",
      ...input,
      ...times,
      ...(own ? { phone: own.phone } : {}),
    });
    if (!checked.ok) return setError(checked.error);
    const { person } = checked;
    setError(null);
    if (isSample) {
      const status = isVisitor ? "expected" : "waiting";
      onDone(rowToOwn({ ...person, person_type: type, status, site, pass_number: "GW-SMPL-PASS" }));
      return;
    }
    setIsSending(true);
    try {
      const data = own
        ? await send("changeMyRegistration", { pass: own.pass_number, phone: own.phone, person })
        : await send("register", { type, person, consent: input["consent"] === "on" });
      onDone(rowToOwn(data));
    } catch (e) {
      setError((e as Error).message);
      setIsSending(false);
    }
  }

  const box = (
    name: keyof OwnRegistration,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field name={name} label={label}>
      <Input
        id={`reg-${name}`}
        name={name}
        required
        maxLength={80}
        className="h-11"
        defaultValue={String(own?.[name] ?? "")}
        {...props}
      />
    </Field>
  );

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">
          {own ? "Change my details" : "Register before you arrive"}
        </h1>
        <p className="text-muted-foreground">{site}</p>
      </div>
      {!own && (
        <div role="group" aria-label="I am a" className="grid grid-cols-3 gap-2">
          {(Object.keys(PERSON_LABEL) as PersonType[]).map((t) => (
            <Button
              key={t}
              type="button"
              variant={t === type ? "default" : "outline"}
              aria-pressed={t === type}
              className="h-11 px-2"
              onClick={() => {
                setType(t);
                setError(null);
              }}
            >
              {PERSON_LABEL[t]}
            </Button>
          ))}
        </div>
      )}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {isVisitor && (
            <Field name="visitor_type" label="Type of visitor">
              <select
                id="reg-visitor_type"
                name="visitor_type"
                defaultValue={own?.visitor_type || "Guest"}
                className={`${opsSelect} h-11`}
              >
                {VISITOR_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
          )}
          {box("name", "Your name", { autoComplete: "name" })}
          {box("phone", "Mobile number", {
            type: "tel",
            autoComplete: "tel-national",
            disabled: Boolean(own),
          })}
          {isVisitor &&
            box("email", "Email", { type: "email", autoComplete: "email", maxLength: 120 })}
          {type === "contractor" && box("company", "Company", { autoComplete: "organization" })}
          {isVisitor && box("company", "Company (optional)", { required: false })}
          {type === "employee" && (
            <>
              {box("department", "Department")}
              {box("employee_number", "Employee number (optional)", { required: false })}
            </>
          )}
          {type !== "employee" && (
            <>
              {box("host", "Who are you meeting?", { placeholder: "Full name" })}
              {box("purpose", "Purpose")}
            </>
          )}
          {isVisitor && (
            <Field name="id_type" label="ID you will bring">
              <select
                id="reg-id_type"
                name="id_type"
                required
                defaultValue={own?.id_type ?? ""}
                className={`${opsSelect} h-11`}
              >
                <option value="">Choose</option>
                {ID_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
          )}
          {isVisitor && <VisitTime from={own?.visit_at ?? ""} until={own?.leave_at ?? ""} />}
          {!(isVisitor && noVehicle) && (
            <>
              {box("vehicle_number", "Vehicle number", {
                placeholder: "TN 01 AB 1234",
                autoCapitalize: "characters",
                autoComplete: "off",
              })}
              <Field
                name="vehicle_type"
                label={isVisitor ? "Vehicle type (optional)" : "Vehicle type"}
              >
                <select
                  id="reg-vehicle_type"
                  name="vehicle_type"
                  required={!isVisitor}
                  defaultValue={own?.vehicle_type ?? ""}
                  className={`${opsSelect} h-11`}
                >
                  <option value="">Choose</option>
                  {ALL_VEHICLE_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
            </>
          )}
          {!isVisitor && (
            <>
              {box("licence_last4", "Driving licence: last 4 characters only", {
                maxLength: 4,
                autoCapitalize: "characters",
                autoComplete: "off",
              })}
              {box("licence_valid_until", "Driving licence valid until", {
                type: "date",
                min: today(),
              })}
            </>
          )}
          {type === "contractor" && (
            <>
              {box("work_from", "Work starts", { type: "date" })}
              {box("work_until", "Work ends", { type: "date", min: today() })}
            </>
          )}
        </div>
        {isVisitor && (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={noVehicle}
              onChange={(e) => setNoVehicle(e.target.checked)}
            />
            I am coming without a vehicle
          </label>
        )}
        {isVisitor && !noVehicle && (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="parking"
              value="yes"
              defaultChecked={own?.parking === "yes"}
              className="size-5 accent-primary"
            />
            I need a parking place
          </label>
        )}
        {!own && (
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="consent"
              required
              className="mt-0.5 size-5 shrink-0 accent-primary"
            />
            <span>
              I agree that the company uses these details to manage entry at the gate. They are
              deleted 90 days after{" "}
              {isVisitor ? "the visit" : "they were last used or the work ends"}.
            </span>
          </label>
        )}
        <Problem text={error} />
        <Button type="submit" className="h-12 w-full text-base" disabled={isSending}>
          {isSending
            ? "Sending…"
            : needsApproval
              ? "Send for approval"
              : own
                ? "Save changes"
                : "Register"}
        </Button>
      </form>
    </>
  );
}

function FindPass({ send, onFound }: { send: Send; onFound: (own: OwnRegistration) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setIsSending(true);
    setError(null);
    try {
      onFound(
        rowToOwn(
          await send("myRegistration", { pass: form.get("pass"), phone: form.get("phone") }),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
      setIsSending(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <h1 className="text-2xl font-semibold">Visitor login</h1>
      <Field name="pass" label="Pass number">
        <Input id="reg-pass" name="pass" required placeholder="GW-XXXX-XXXX" className="h-11" />
      </Field>
      <Field name="find-phone" label="Mobile number">
        <Input id="reg-find-phone" name="phone" type="tel" required className="h-11" />
      </Field>
      <Problem text={error} />
      <Button type="submit" className="h-12 w-full text-base" disabled={isSending}>
        {isSending ? "Looking…" : "Log in"}
      </Button>
    </form>
  );
}

function Details({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section aria-label={title} className={opsPanel}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <dl className="mt-2 divide-y divide-border">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="grid grid-cols-[8rem_1fr] gap-3 py-2">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

/** What a visitor sees after logging in: their pass, their own details and their visit. */
function Profile({
  own,
  isWide,
  isSample,
  onChange,
  onLogOut,
}: {
  own: OwnRegistration;
  isWide: boolean;
  /** Made without a location's link, so no gate knows about it. */
  isSample: boolean;
  onChange: () => void;
  onLogOut: () => void;
}) {
  const status = isSample ? SAMPLE_PASS : (STATUS[own.status] ?? STATUS["waiting"]!);
  const canChange = ["expected", "waiting", "approved", "refused"].includes(own.status);
  const lines = passLines(own);

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold">Hello, {own.name}</h1>
          <p className="text-muted-foreground">{status.text}</p>
        </div>
        <Button type="button" variant="outline" className="h-11 shrink-0" onClick={onLogOut}>
          <LogOut className="size-4" aria-hidden="true" />
          Log out
        </Button>
      </div>
      {own.change_waiting && (
        <p role="status" className={`${opsPanel} text-sm`}>
          Your changes are waiting for approval. Your old vehicle stays valid until then.
        </p>
      )}
      {own.note && (
        <p role="status" className={`${opsPanel} text-sm`}>
          Message from the company: {own.note}
        </p>
      )}
      <div className={`grid items-start gap-5 ${isWide ? "lg:grid-cols-[20rem_1fr]" : ""}`}>
        <div className="space-y-3">
          <section aria-label="Pass" className={`${opsPanel} space-y-3 text-center`}>
            <h2 className="text-lg font-semibold">{isSample ? "Sample pass" : "My pass"}</h2>
            <p className="text-3xl font-bold tracking-wide text-primary">{own.pass_number}</p>
            <p className="inline-block rounded-md bg-primary/10 px-3 py-1 text-sm font-semibold">
              {status.label}
            </p>
            <QrImage text={own.pass_number} alt="QR code of your pass number" className="w-44" />
          </section>
          <Button
            type="button"
            className="h-12 w-full text-base"
            onClick={() =>
              saveBadge(
                {
                  type: typeName(own),
                  name: own.name,
                  pass: own.pass_number,
                  lines: [...lines, `${status.label} on ${showDay(today())}`],
                  code: own.pass_number,
                },
                `gatewatch-pass-${own.pass_number}`,
              )
            }
          >
            <Download className="size-4" aria-hidden="true" />
            Save as picture
          </Button>
        </div>
        <div className="space-y-5">
          <Details
            title="My profile"
            rows={[
              ["Name", own.name],
              ["Registered as", typeName(own)],
              ["Mobile number", own.phone],
              ["Email", own.email],
              ["Company", own.company],
              ["Department", own.department],
              ["Employee number", own.employee_number],
              ["Vehicle", own.vehicle_number || "No vehicle"],
              ["Vehicle type", own.vehicle_type],
            ]}
          />
          <Details
            title={own.person_type === "visitor" ? "My visit" : "My work"}
            rows={[
              ["Location", own.site],
              ["Meeting", own.host],
              ["Purpose", own.purpose],
              ["When", own.visit_at && showVisit(own.visit_at, own.leave_at)],
              [
                "Work dates",
                own.work_from && `${showDay(own.work_from)} to ${showDay(own.work_until)}`,
              ],
              ["Parking", own.parking && "Asked for"],
              ["ID to bring", own.id_type],
            ]}
          />
          {canChange && (
            <Button type="button" variant="outline" className="h-11 w-full" onClick={onChange}>
              <Pencil className="size-4" aria-hidden="true" />
              Change my details
            </Button>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Keep the pass number. You need it to log in again. Registering does not guarantee entry: the
        guard decides at the gate.
      </p>
    </>
  );
}
