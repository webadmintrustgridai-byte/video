import { AlertTriangle, Check, Copy, Download, LogOut, Moon, Pencil, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { promptPwaInstall, usePwaStatus } from "@/lib/anpr/pwa-service";
import {
  passKey,
  passProblem,
  PERSON_LABEL,
  readRegistrationLink,
  rowToOwn,
  SUPABASE_LINK,
  today,
  type OwnRegistration,
} from "@/lib/anpr/registration";
import { saveBadge } from "@/lib/anpr/badge";
import { formRules, NEW_SITE_RULES } from "@/lib/anpr/site-rules";
import { getDefaultVisitorLinkCode } from "@/lib/anpr/supabase-config";
import { MEAL_LABEL, MEALS } from "@/lib/anpr/visit-extra";
import { durationText } from "@/lib/anpr/visit-tracking";
import { visitorRequests } from "@/lib/anpr/visitor-requests";

import { AppBrand } from "./app-brand";
import { Field, Problem } from "./form-field";
import { opsPanel } from "./ops-ui";
import { QrImage } from "./qr-image";
import { RegisterForm, type Send, type SiteChoice } from "./register-form";

type Screen = "form" | "find" | "pass";
/** The location's link only. Nothing about the person is kept on the phone. */
const LINK_KEY = "gatewatch_visitor_link_v1";

/** Shown without a link, so the form can be tried. Nothing is sent anywhere. */
const SAMPLE_FORM = {
  ...formRules(NEW_SITE_RULES),
  form: { ...NEW_SITE_RULES.form, emergencyContact: true },
  hosts: [
    { name: "Sample Host A", department: "Human Resources" },
    { name: "Sample Host B", department: "Maintenance" },
  ],
  hours: { from: "07:00", to: "21:00", days: [1, 2, 3, 4, 5, 6, 7], slotMinutes: 30 },
};
const SAMPLE_SITES: SiteChoice[] = ["Sample location", "Second sample location"].map((site, i) => ({
  id: `sample-${i}`,
  site,
  organization: "",
  form: SAMPLE_FORM,
}));

const STATUS: Record<string, { label: string; text: string }> = {
  expected: { label: "Expected", text: "Show this pass and your ID at the gate." },
  waiting: {
    label: "Waiting for approval",
    text: "You must be approved before you come. To check, open the link again and press I have a pass number.",
  },
  approved: { label: "Approved", text: "Show this pass and your ID at the gate." },
  refused: { label: "Not approved", text: "Change your details, or contact the company." },
  expired: { label: "Expired", text: "The time of this visit is over. Register again." },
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

const departmentOf = (own: OwnRegistration) => own.extra?.department || own.department;
const areasOf = (own: OwnRegistration) => (own.extra?.zones ?? []).map((z) => z.name).join(", ");

/** Lines shown in the saved picture of the pass. */
function passLines(own: OwnRegistration): string[] {
  const areas = areasOf(own);
  return [
    own.company || own.department,
    own.host && `Meeting ${own.host}`,
    own.extra?.department ? `Department ${own.extra.department}` : "",
    areas && `Areas: ${areas}`,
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
  const [hash] = useState(() => {
    if (window.location.hash.length > 1) return window.location.hash;
    const saved = localStorage.getItem(LINK_KEY);
    if (saved && saved.length > 1) return saved;
    const defaultCode = getDefaultVisitorLinkCode();
    return defaultCode ? `#${SUPABASE_LINK}.${defaultCode}` : "";
  });
  const link = useMemo(() => readRegistrationLink(hash), [hash]);
  const isSample = hash.length < 2;
  const { canInstall } = usePwaStatus();
  const [isLightMode, setIsLightMode] = useState(() =>
    typeof window === "undefined" ? true : localStorage.getItem("gatewatch_theme") !== "dark",
  );
  useEffect(() => {
    document.documentElement.classList.toggle("dark", !isLightMode);
    document.documentElement.classList.toggle("light", isLightMode);
  }, [isLightMode]);
  const toggleTheme = () => {
    const next = !isLightMode;
    setIsLightMode(next);
    localStorage.setItem("gatewatch_theme", next ? "light" : "dark");
  };
  const [sites, setSites] = useState<SiteChoice[] | null>(isSample ? SAMPLE_SITES : null);
  const [isOldServer, setIsOldServer] = useState(false);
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
        const typedPhone = String(body["phone"] ?? "").trim();
        if (
          mine &&
          same(body["pass"], mine.pass_number) &&
          (!typedPhone || same(typedPhone, mine.phone))
        ) {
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
        const others = (data["sites"] ?? []) as SiteChoice[];
        setIsOldServer(!("form" in data));
        setSites([
          {
            id: String(data["id"] ?? ""),
            site: String(data["site"]),
            organization: String(data["organization"] ?? ""),
            form: (data["form"] ?? null) as SiteChoice["form"],
          },
          ...others,
        ]);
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
        className="sticky top-0 z-20 border-b border-border/80 bg-card/95 px-4 py-3 backdrop-blur-md"
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
      >
        <div
          className={`mx-auto flex items-center justify-between gap-3 ${view === "web" ? "max-w-5xl" : "max-w-lg"}`}
        >
          <AppBrand app="visitor" />
          <div className="flex items-center gap-2">
            {!isSample && sites && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Live
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-10 shrink-0"
              aria-label={isLightMode ? "Switch to Dark Mode" : "Switch to Light Mode"}
              onClick={toggleTheme}
            >
              {isLightMode ? (
                <Moon className="size-4" aria-hidden="true" />
              ) : (
                <Sun className="size-4" aria-hidden="true" />
              )}
            </Button>
            {view === "mobile" && canInstall && (
              <Button type="button" variant="outline" onClick={() => void promptPwaInstall()}>
                Install app
              </Button>
            )}
          </div>
        </div>
      </header>
      <div
        className={
          view === "web"
            ? `mx-auto grid max-w-5xl gap-8 px-4 py-8 ${screen === "pass" ? "" : "lg:grid-cols-[1fr_18rem]"}`
            : "mx-auto max-w-lg px-4 py-5"
        }
      >
        <main className="min-w-0 space-y-5">
          {sites && !problem && screen !== "pass" && !isChanging && (
            <div
              role="group"
              aria-label="Visitor login"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-border/80 bg-muted/50 p-1.5"
            >
              {(
                [
                  ["form", "New registration"],
                  ["find", "I have a pass number"],
                ] as const
              ).map(([id, label]) => (
                <Button
                  key={id}
                  type="button"
                  variant={screen === id ? "default" : "ghost"}
                  aria-pressed={screen === id}
                  className="h-11 rounded-lg px-2 font-medium"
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
          ) : !sites ? (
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
              sites={
                isChanging && own
                  ? [{ id: "own", site: own.site, organization: "", form: own.form ?? null }]
                  : sites
              }
              own={isChanging ? own : null}
              isSample={isSample}
              canSendPhoto={isSample || link?.sheetUrl === SUPABASE_LINK}
              isOldServer={isOldServer}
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
      <ol className="mt-3 list-decimal space-y-3 pl-5 text-muted-foreground">
        <li>Fill in your details and get your pass number right away.</li>
        <li>Log in anytime using your pass number to see your QR pass and full details.</li>
        <li>Show the QR pass and your ID at the gate.</li>
      </ol>
    </aside>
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
          await send("myRegistration", {
            pass: form.get("pass"),
            phone: String(form.get("phone") ?? "").trim(),
          }),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
      setIsSending(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs sm:p-6"
    >
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Visitor login</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter your pass number to open your QR pass and view all your details.
        </p>
      </div>
      <Field name="pass" label="Pass number">
        <Input
          id="reg-pass"
          name="pass"
          required
          autoCapitalize="characters"
          placeholder="GW-XXXX-XXXX"
          className="h-11 font-mono text-base uppercase tracking-wider"
        />
      </Field>
      <Field name="find-phone" label="Mobile number">
        <Input
          id="reg-find-phone"
          name="phone"
          type="tel"
          placeholder="Optional"
          className="h-11"
        />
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
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const scheduledEnd = useMemo(() => {
    if (own.status === "inside" && own.check_in_at) {
      const checkIn = Date.parse(own.check_in_at);
      if (!own.leave_at) return checkIn + 8 * 3_600_000;
      const leave = Date.parse(own.leave_at);
      const expected = own.visit_at ? Date.parse(own.visit_at) : checkIn;
      return Math.max(leave, checkIn + (leave - expected));
    }
    return own.leave_at ? Date.parse(own.leave_at) : null;
  }, [own.status, own.check_in_at, own.leave_at, own.visit_at]);

  const overdueMs =
    !isSample && own.status === "inside" && scheduledEnd !== null && now > scheduledEnd
      ? now - scheduledEnd
      : 0;
  const isOverstaying = overdueMs > 0;
  const endingSoonMs =
    !isSample &&
    own.status === "inside" &&
    scheduledEnd !== null &&
    scheduledEnd >= now &&
    scheduledEnd - now <= 15 * 60_000
      ? scheduledEnd - now
      : 0;

  const status = isSample
    ? SAMPLE_PASS
    : isOverstaying
      ? {
          label: "Overstaying",
          text: "Your approved visit time is over. Please check out at the gate now or contact your host.",
        }
      : (STATUS[own.status] ?? STATUS["waiting"]!);
  const canChange = ["expected", "waiting", "approved", "refused"].includes(own.status);
  const lines = passLines(own);
  // Keep QR scannable for exit check-out when someone is currently inside and overstaying.
  const problem = isSample || isOverstaying ? null : passProblem(own, now);
  const { extra = {} } = own;
  const meals = MEALS.filter((m) => extra.meals?.[m]).map(
    (m) => `${MEAL_LABEL[m]}: ${extra.meals![m]}`,
  );
  const statusTone = isSample
    ? "bg-muted text-foreground"
    : isOverstaying
      ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
      : ["expected", "approved", "inside"].includes(own.status)
        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
        : own.status === "waiting"
          ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
          : "bg-rose-500/15 text-rose-700 dark:text-rose-300";

  const copyPass = () => {
    void navigator.clipboard?.writeText(own.pass_number).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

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
      {isOverstaying && scheduledEnd !== null && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border-2 border-rose-500/60 bg-rose-500/10 p-4 text-rose-950 shadow-xs dark:text-rose-100"
        >
          <AlertTriangle
            className="mt-0.5 size-5 shrink-0 text-rose-600 dark:text-rose-400"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1">
            <p className="text-base font-bold">
              Overstay Alert — {durationText(overdueMs)} past check-out time
            </p>
            <p className="text-sm leading-relaxed">
              Your approved visit at <span className="font-semibold">{own.site}</span> ended at{" "}
              <span className="font-semibold">
                {showTime(new Date(scheduledEnd).toISOString())}
              </span>
              {own.current_area ? ` (currently tracked in ${own.current_area})` : ""}. Please show
              your QR pass at the exit gate to check out now, or contact{" "}
              <span className="font-semibold">{own.host || "your host"}</span> to extend your visit.
            </p>
          </div>
        </div>
      )}
      {!isOverstaying && endingSoonMs > 0 && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-amber-500/60 bg-amber-500/10 p-3.5 text-sm text-amber-950 dark:text-amber-100"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <p>
            Check-out reminder: your visit ends in{" "}
            <span className="font-semibold">{durationText(endingSoonMs)}</span>. Please head to the
            gate in time.
          </p>
        </div>
      )}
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
            {own.photo && (
              <img
                src={own.photo}
                alt={`Photo of ${own.name}`}
                className="mx-auto size-24 rounded-lg object-cover"
              />
            )}
            <div>
              <p className="text-sm text-muted-foreground">Visitor ID</p>
              <div className="mt-0.5 flex items-center justify-center gap-2">
                <p className="text-3xl font-bold tracking-wide text-primary">{own.pass_number}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0"
                  aria-label="Copy pass number"
                  onClick={copyPass}
                >
                  {copied ? (
                    <Check className="size-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </div>
            <p
              className={`inline-block rounded-full px-3.5 py-1 text-sm font-semibold ${statusTone}`}
            >
              {status.label}
            </p>
            {problem ? (
              <p role="status" className="text-sm">
                {problem}
              </p>
            ) : (
              <>
                <QrImage
                  text={own.pass_number}
                  alt="QR code of your pass number"
                  className="w-44"
                />
                {isOverstaying && (
                  <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
                    Show this QR code at the exit gate to check out.
                  </p>
                )}
              </>
            )}
          </section>
          <Button
            type="button"
            className="h-12 w-full text-base"
            disabled={problem !== null}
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
              ["Gender", extra.gender ?? ""],
              ["Registered as", typeName(own)],
              ["Mobile number", own.phone],
              ["Email", own.email],
              ["Company", own.company],
              ["Employee number", own.employee_number],
              [
                "Emergency contact",
                extra.emergencyName ? `${extra.emergencyName}, ${extra.emergencyPhone}` : "",
              ],
              ["Vehicle", own.vehicle_number || "No vehicle"],
              ["Vehicle type", own.vehicle_type],
            ]}
          />
          <Details
            title={own.person_type === "visitor" ? "My visit" : "My work"}
            rows={[
              ["Location", own.site],
              ["Current area", own.current_area ?? ""],
              ["Type of visit", own.visitor_type],
              ["Department", departmentOf(own)],
              ["Meeting", own.host],
              ["Areas", areasOf(own)],
              ["Purpose", own.purpose],
              ["When", own.visit_at && showVisit(own.visit_at, own.leave_at)],
              ["Checked in", own.check_in_at ? showTime(own.check_in_at) : ""],
              [
                "Work dates",
                own.work_from && `${showDay(own.work_from)} to ${showDay(own.work_until)}`,
              ],
              [
                "Parking",
                own.parking_slot
                  ? `Parking place ${own.parking_slot}`
                  : own.parking
                    ? "Asked for"
                    : "",
              ],
              ["ID", own.id_type],
              ["Meals", meals.length ? `${meals.join(", ")} at ${extra.mealAt}` : ""],
              [
                "Equipment",
                (extra.equipment ?? [])
                  .map((e) => [`${e.quantity} ${e.kind}`, e.detail].filter(Boolean).join(", "))
                  .join("; "),
              ],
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
      <p className="rounded-xl border border-border/70 bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        Keep this pass number. You can log in anytime using your pass number to view your QR pass
        and full details.
      </p>
    </>
  );
}
