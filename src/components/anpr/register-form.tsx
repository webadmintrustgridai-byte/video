import {
  Camera,
  ImagePlus,
  Laptop as LaptopIcon,
  Minus,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ALL_VEHICLE_TYPES } from "@/lib/anpr/anpr-types";
import {
  checkPerson,
  FORM_TYPES,
  ID_TYPES,
  PERSON_LABEL,
  rowToOwn,
  today,
  VISITOR_TYPES,
  visitTimes,
  type OwnRegistration,
  type PersonType,
  type Stay,
} from "@/lib/anpr/registration";
import type { Row } from "@/lib/anpr/shared-store";
import {
  EMERGENCY_VISIT,
  EQUIPMENT_KINDS,
  formRules,
  GENDERS,
  hoursProblem,
  INSTITUTION_VISITS,
  NO_RULES,
  VISIT_TYPES,
  type FormRules,
} from "@/lib/anpr/site-rules";
import {
  MAIN_MEALS,
  MEAL_LABEL,
  MEAL_TIME,
  type Meal,
  type MealCounts,
} from "@/lib/anpr/visit-extra";
import { itemPhoto, photoFromVideo, smallPhoto } from "@/lib/anpr/visit-photo";

import { Field, Problem } from "./form-field";
import { opsSelect } from "./ops-ui";
import { PlaceNote } from "./place-note";
import { VisitTime } from "./visit-time";

export type Send = (action: string, body: Record<string, unknown>) => Promise<Row>;

/** One place the form can be sent to. */
export interface SiteChoice {
  id: string;
  site: string;
  organization: string;
  form: FormRules | null;
}

function Section({
  step,
  title,
  subtitle,
  children,
}: {
  step?: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="min-w-0 space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-xs sm:p-5"
    >
      <div className="flex items-center gap-2.5 border-b border-border/60 pb-3">
        {step !== undefined && (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
            {step}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-tight text-foreground">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function YesNo({
  question,
  value,
  onChange,
}: {
  question: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <p id={id} className="text-sm font-medium">
        {question}
      </p>
      <div role="group" aria-labelledby={id} className="grid grid-cols-2 gap-2 sm:max-w-xs">
        {[true, false].map((answer) => (
          <Button
            key={String(answer)}
            type="button"
            variant={answer === value ? "default" : "outline"}
            aria-pressed={answer === value}
            className="h-11"
            onClick={() => onChange(answer)}
          >
            {answer ? "Yes" : "No"}
          </Button>
        ))}
      </div>
    </div>
  );
}

const MOST_MEALS = 20;

/** A number with buttons to add or remove one. */
function HowMany({
  id,
  label,
  note,
  value,
  onChange,
}: {
  id: string;
  label: string;
  note?: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const set = (n: number) => onChange(Math.min(MOST_MEALS, Math.max(0, Math.round(n) || 0)));
  const button = "size-11 shrink-0 p-0";
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {note && (
          <p id={`${id}-note`} className="text-xs text-muted-foreground">
            {note}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          className={button}
          aria-label={`${label}, one less`}
          disabled={value === 0}
          onClick={() => set(value - 1)}
        >
          <Minus className="size-4" aria-hidden="true" />
        </Button>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={MOST_MEALS}
          aria-describedby={note && `${id}-note`}
          className="h-11 w-14 [appearance:textfield] text-center tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          value={String(value)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set(Number(e.target.value))}
        />
        <Button
          type="button"
          variant="outline"
          className={button}
          aria-label={`${label}, one more`}
          disabled={value === MOST_MEALS}
          onClick={() => set(value + 1)}
        >
          <Plus className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

function Tick({ children, ...props }: { children: ReactNode } & React.ComponentProps<"input">) {
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" {...props} />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

function PhotoField({
  photo,
  isNeeded,
  onChange,
}: {
  photo: string;
  isNeeded: boolean;
  onChange: (photo: string) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fallbackCaptureRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOpen(false);
    setStarting(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = useCallback(
    async (mode: "user" | "environment") => {
      setProblem(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        fallbackCaptureRef.current?.click();
        return;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setStarting(true);
      setCameraOpen(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: mode }, width: { ideal: 640 }, height: { ideal: 640 } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setFacingMode(mode);
      } catch (err) {
        stopCamera();
        const name = err instanceof DOMException ? err.name : "";
        setProblem(
          name === "NotAllowedError" || name === "PermissionDeniedError"
            ? "Camera access was blocked. Allow camera permission in your browser, or use Choose a photo."
            : "No camera available right now. Use Choose a photo instead.",
        );
      } finally {
        setStarting(false);
      }
    },
    [stopCamera],
  );

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setProblem("Camera is still starting. Wait a moment and tap Capture again.");
      return;
    }
    try {
      onChange(photoFromVideo(video));
      setProblem(null);
      stopCamera();
    } catch (e) {
      setProblem((e as Error).message);
    }
  };

  const takeFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(await smallPhoto(file));
      setProblem(null);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-3.5">
      <div className="flex flex-wrap items-center gap-4">
        {photo ? (
          <img
            src={photo}
            alt="Your photo"
            className="size-20 shrink-0 rounded-xl border border-border object-cover shadow-xs"
          />
        ) : (
          <div
            aria-hidden="true"
            className="grid size-20 shrink-0 place-items-center rounded-xl border border-dashed border-border bg-background text-muted-foreground"
          >
            <Camera className="size-6" />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-sm font-medium text-foreground">
              {isNeeded ? "Your photo" : "Your photo (optional)"}
            </p>
            <p className="text-xs text-muted-foreground">
              Opens your camera for a quick pass photo, or pick one from your device.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={cameraOpen ? "secondary" : "default"}
              size="sm"
              className="h-10 gap-1.5"
              onClick={() => void startCamera(facingMode)}
            >
              <Camera className="size-4" aria-hidden="true" />
              {photo ? "Retake photo" : "Take a photo"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 gap-1.5"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="size-4" aria-hidden="true" />
              Choose a photo
            </Button>
            {photo && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10 gap-1.5 text-muted-foreground hover:text-destructive"
                onClick={() => onChange("")}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
            onChange={(e) => {
              void takeFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={fallbackCaptureRef}
            type="file"
            accept="image/*"
            capture="user"
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
            onChange={(e) => {
              void takeFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {cameraOpen && (
        <div className="space-y-3 rounded-xl border border-primary/30 bg-background p-3">
          <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`size-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
            />
            {starting && (
              <div className="absolute inset-0 grid place-items-center bg-black/50 text-sm text-white">
                Opening camera…
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              className="h-11 min-w-36 gap-1.5"
              disabled={starting}
              onClick={captureFrame}
            >
              <Camera className="size-4" aria-hidden="true" />
              Capture photo
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-1.5"
              disabled={starting}
              onClick={() => void startCamera(facingMode === "user" ? "environment" : "user")}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Flip camera
            </Button>
            <Button type="button" variant="ghost" className="h-11 gap-1.5" onClick={stopCamera}>
              <X className="size-4" aria-hidden="true" />
              Cancel
            </Button>
          </div>
        </div>
      )}

      <Problem text={problem} />
    </div>
  );
}

interface Laptop {
  detail: string;
  serial: string;
  photo: string;
}

/** Model, serial number and a picture, so the gate can see that the same laptop leaves. */
function LaptopFields({
  laptop,
  canSendPhoto,
  onChange,
}: {
  laptop: Laptop;
  canSendPhoto: boolean;
  onChange: (laptop: Laptop) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const take = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      onChange({ ...laptop, photo: await itemPhoto(chosen) });
      setProblem(null);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field name="laptop-model" label="Laptop make and model">
        <Input
          id="reg-laptop-model"
          required
          maxLength={120}
          className="h-11"
          placeholder="Dell Latitude 5440"
          value={laptop.detail}
          onChange={(e) => onChange({ ...laptop, detail: e.target.value })}
        />
      </Field>
      <Field name="laptop-serial" label="Laptop serial number">
        <Input
          id="reg-laptop-serial"
          required
          maxLength={60}
          autoCapitalize="characters"
          autoComplete="off"
          className="h-11"
          placeholder="On the sticker under the laptop"
          value={laptop.serial}
          onChange={(e) => onChange({ ...laptop, serial: e.target.value })}
        />
      </Field>
      {canSendPhoto && (
        <div className="flex items-center gap-3 sm:col-span-2">
          {laptop.photo ? (
            <img
              src={laptop.photo}
              alt="Your laptop"
              className="h-20 w-28 rounded-lg border border-border bg-white object-contain"
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid h-20 w-28 place-items-center rounded-lg border border-dashed border-border text-muted-foreground"
            >
              <LaptopIcon className="size-7" />
            </span>
          )}
          <div className="space-y-1.5">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => file.current?.click()}
            >
              <ImagePlus className="size-4" aria-hidden="true" />
              {laptop.photo ? "Change laptop photo" : "Add laptop photo"}
            </Button>
            <p className="text-xs text-muted-foreground">Optional</p>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            aria-label="Laptop photo"
            className="hidden"
            onChange={(e) => {
              void take(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}
      <Problem text={problem} />
    </div>
  );
}

interface Item {
  key: number;
  kind: string;
  detail: string;
  serial: string;
  quantity: string;
}
const newItem = (key: number): Item => ({ key, kind: "", detail: "", serial: "", quantity: "1" });

function EquipmentFields({
  items,
  onChange,
}: {
  items: Item[];
  onChange: (items: Item[]) => void;
}) {
  const change = (key: number, patch: Partial<Item>) =>
    onChange(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {items.map((item, n) => (
          <li key={item.key} className="space-y-3 rounded-md border border-border p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Item {n + 1}</p>
              {items.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove item ${n + 1}`}
                  onClick={() => onChange(items.filter((i) => i.key !== item.key))}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                aria-label={`What is item ${n + 1}?`}
                required
                className={`${opsSelect} h-11`}
                value={item.kind}
                onChange={(e) => change(item.key, { kind: e.target.value })}
              >
                <option value="">What is it?</option>
                {EQUIPMENT_KINDS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <Input
                aria-label={`How many of item ${n + 1}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                required
                className="h-11"
                value={item.quantity}
                onChange={(e) => change(item.key, { quantity: e.target.value })}
              />
              <Input
                aria-label={`Make and model of item ${n + 1}`}
                placeholder="Make and model"
                maxLength={120}
                className="h-11"
                value={item.detail}
                onChange={(e) => change(item.key, { detail: e.target.value })}
              />
              <Input
                aria-label={`Serial number of item ${n + 1}`}
                placeholder="Serial number (optional)"
                maxLength={60}
                className="h-11"
                value={item.serial}
                onChange={(e) => change(item.key, { serial: e.target.value })}
              />
            </div>
          </li>
        ))}
      </ul>
      {items.length < 20 && (
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => onChange([...items, newItem(Math.max(...items.map((i) => i.key)) + 1)])}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add another item
        </Button>
      )}
    </div>
  );
}

/** Visitors and contractors register here before they come. Each site decides what is asked. */
export function RegisterForm({
  sites,
  own,
  isSample,
  canSendPhoto,
  canSendItemPhoto,
  isOldServer,
  send,
  onDone,
}: {
  /** The first one is the site of the link. */
  sites: SiteChoice[];
  /** Set when someone changes what they entered before. */
  own: OwnRegistration | null;
  isSample: boolean;
  /** Google Sheets has no room for photos. */
  canSendPhoto: boolean;
  /** Whether the database was updated to keep a picture of a laptop. */
  canSendItemPhoto: boolean;
  /** A script that was not updated yet knows only the older questions. */
  isOldServer: boolean;
  send: Send;
  onDone: (own: OwnRegistration) => void;
}) {
  const before = own?.extra;
  const [type, setType] = useState<PersonType>(own?.person_type ?? "visitor");
  const [siteId, setSiteId] = useState(sites[0]!.id);
  const [visitType, setVisitType] = useState(own?.visitor_type ?? "");
  const [department, setDepartment] = useState(before?.department ?? "");
  const [hasVehicle, setHasVehicle] = useState(Boolean(own?.vehicle_number));
  const [hasMeals, setHasMeals] = useState(MAIN_MEALS.some((m) => before?.meals?.[m]));
  // Tea and snacks are ready for everyone. Someone who said no before keeps that answer.
  const [food, setFood] = useState<MealCounts>(own ? (before?.meals ?? {}) : { refreshments: 1 });
  const [mealTime, setMealTime] = useState(before?.mealAt ?? "");
  const [oldLaptop] = useState(() => before?.equipment?.find((e) => e.kind === "Laptop"));
  const oldItems = before?.equipment?.filter((e) => e !== oldLaptop) ?? [];
  const [hasLaptop, setHasLaptop] = useState(oldLaptop !== undefined);
  const [laptop, setLaptop] = useState<Laptop>({
    detail: oldLaptop?.detail ?? "",
    serial: oldLaptop?.serial ?? "",
    photo: oldLaptop?.photo ?? "",
  });
  const [hasEquipment, setHasEquipment] = useState(oldItems.length > 0);
  const [items, setItems] = useState<Item[]>(
    oldItems.length
      ? oldItems.map((e, key) => ({
          key,
          kind: e.kind,
          detail: e.detail,
          serial: e.serial,
          quantity: String(e.quantity),
        }))
      : [newItem(0)],
  );
  const [photo, setPhoto] = useState(own?.photo ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const site = sites.find((s) => s.id === siteId) ?? sites[0]!;
  const rules = site.form ?? formRules(NO_RULES);
  const { form: asks } = rules;
  const isEmployee = type === "employee";
  const isContractor = type === "contractor";
  const needsApproval = type !== "visitor" || rules.needsApproval;
  const isStudent = INSTITUTION_VISITS.includes(visitType);
  const needsLicence = isEmployee || (isContractor && hasVehicle);
  const asksEmergency = asks.emergencyContact;
  // A place saved before these two questions existed offers both.
  const offersTea = asks.tea !== false;
  const offersMeals = asks.meals !== false;
  const firstMeal = MAIN_MEALS.find((m) => food[m]);
  const mealAt = mealTime || (firstMeal ? MEAL_TIME[firstMeal] : "");
  const howMany = (meal: Meal, note?: string) => (
    <HowMany
      key={meal}
      id={`reg-meal-${meal}`}
      label={MEAL_LABEL[meal]}
      {...(note ? { note } : {})}
      value={food[meal] ?? 0}
      onChange={(count) => setFood((old) => ({ ...old, [meal]: count }))}
    />
  );
  const hosts = rules.hosts.filter(
    (h) => !department || !h.department || h.department === department,
  );
  const types: readonly string[] = isOldServer ? VISITOR_TYPES : VISIT_TYPES;
  const oldType = visitType && !types.includes(visitType) ? [visitType] : [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = Object.fromEntries([...form].map(([key, value]) => [key, String(value)]));
    const times = isEmployee
      ? { visit_at: "", leave_at: "" }
      : visitTimes({
          now: input["when"] === "now",
          day: input["day"] ?? "",
          time: input["time"] ?? "",
          stay: input["stay"] as Stay,
          leave: input["leave"] ?? "",
        });
    const visitDay = times.visit_at ? today(Date.parse(times.visit_at)) : "";
    const leaveDay = times.leave_at ? today(Date.parse(times.leave_at)) : "";
    const checked = checkPerson(type, {
      vehicle_number: "",
      ...input,
      ...times,
      ...(isContractor
        ? {
            work_from: own?.work_from && own.work_from <= visitDay ? own.work_from : visitDay,
            work_until: input["work_until"] || leaveDay,
          }
        : {}),
      ...(own ? { phone: own.phone } : {}),
    });
    if (!checked.ok) return setError(checked.error);
    const { person } = checked;
    if (!isEmployee) {
      const closed = hoursProblem(person["visit_at"]!, rules.hours, visitType);
      if (closed) return setError(closed);
    }
    if (canSendPhoto && asks.photo && !photo) return setError("Add your photo");

    const meals: MealCounts = {};
    if (offersMeals && hasMeals) {
      if (!firstMeal) return setError("Choose breakfast, lunch or dinner, or answer No");
      for (const meal of MAIN_MEALS) if (food[meal]) meals[meal] = food[meal];
    }
    const eats = Object.keys(meals).length > 0;
    if (offersTea && food.refreshments) meals.refreshments = food.refreshments;
    const extra: Record<string, unknown> = {
      department,
      gender: input["gender"] ?? "",
      bornOn: input["bornOn"] ?? "",
      emergencyName: input["emergencyName"] ?? "",
      emergencyPhone: input["emergencyPhone"] ?? "",
      institution: input["institution"] ?? "",
      ...(Object.keys(meals).length ? { meals } : {}),
      ...(eats ? { mealAt } : {}),
      ...(hasLaptop || hasEquipment
        ? {
            equipment: [
              ...(hasLaptop
                ? [
                    {
                      kind: "Laptop",
                      detail: laptop.detail,
                      serial: laptop.serial,
                      quantity: oldLaptop?.quantity ?? 1,
                      ...(canSendItemPhoto && laptop.photo ? { photo: laptop.photo } : {}),
                    },
                  ]
                : []),
              ...(hasEquipment
                ? items.map(({ key: _key, ...item }) => ({
                    ...item,
                    quantity: Number(item.quantity),
                  }))
                : []),
            ].map((item) => ({ ...item, reason: person["purpose"] })),
          }
        : {}),
      safety: input["safety"] === "on",
    };
    const sent = {
      ...person,
      ...(isEmployee || isOldServer ? {} : { extra }),
      ...(canSendPhoto && photo ? { photo } : {}),
    };
    setError(null);
    if (isSample) {
      onDone(
        rowToOwn({
          ...sent,
          person_type: type,
          status: needsApproval ? "waiting" : "expected",
          site: site.site,
          form: site.form,
          pass_number: "GW-SMPL-PASS",
        }),
      );
      return;
    }
    setIsSending(true);
    try {
      const data = own
        ? await send("changeMyRegistration", {
            pass: own.pass_number,
            phone: own.phone,
            person: sent,
          })
        : await send("register", {
            type,
            person: sent,
            consent: input["consent"] === "on",
            ...(sites.length > 1 ? { site: site.id } : {}),
          });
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
  const pick = (
    name: string,
    label: string,
    choices: readonly string[],
    props: React.ComponentProps<"select"> = {},
  ) => (
    <Field name={name} label={label}>
      <select id={`reg-${name}`} name={name} required className={`${opsSelect} h-11`} {...props}>
        <option value="">Choose</option>
        {choices.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </Field>
  );

  const vehicleFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      {box("vehicle_number", "Vehicle number", {
        placeholder: "TN 01 AB 1234",
        autoCapitalize: "characters",
        autoComplete: "off",
      })}
      {pick(
        "vehicle_type",
        needsLicence ? "Vehicle type" : "Vehicle type (optional)",
        isOldServer
          ? ALL_VEHICLE_TYPES.filter((t) => t !== "Ambulance" && t !== "Fire vehicle")
          : ALL_VEHICLE_TYPES,
        { required: needsLicence, defaultValue: own?.vehicle_type ?? "" },
      )}
      {needsLicence && (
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
    </div>
  );

  return (
    <>
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {own ? "Change my details" : "Quick visitor registration"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {[site.organization, site.site].filter(Boolean).join(" · ")}
        </p>
      </div>
      {!own && (
        <div
          role="group"
          aria-label="I am a"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-border/80 bg-card p-1.5 shadow-xs"
        >
          {FORM_TYPES.map((t) => (
            <Button
              key={t}
              type="button"
              variant={t === type ? "default" : "ghost"}
              aria-pressed={t === type}
              className="h-11 rounded-lg px-2 font-medium"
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
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <Section
          step={1}
          title="Your details"
          subtitle="Basic contact details and ID for your gate pass"
        >
          {canSendPhoto && !isEmployee && (
            <PhotoField photo={photo} isNeeded={asks.photo} onChange={setPhoto} />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {box("name", "Your name", { autoComplete: "name", placeholder: "Full name" })}
            {box("phone", "Mobile number", {
              type: "tel",
              autoComplete: "tel-national",
              placeholder: "10-digit mobile number",
              disabled: Boolean(own),
            })}
            {isEmployee ? (
              <>
                {box("department", "Department")}
                {box("employee_number", "Employee number (optional)", { required: false })}
              </>
            ) : (
              <>
                {box("company", "Company", {
                  autoComplete: "organization",
                  placeholder: "Company name or Self",
                })}
                {box("email", asks.email ? "Email" : "Email (optional)", {
                  type: "email",
                  autoComplete: "email",
                  placeholder: "name@example.com",
                  maxLength: 120,
                  required: asks.email,
                })}
                {pick("id_type", "ID", ID_TYPES, {
                  defaultValue: own?.id_type ?? "",
                })}
                {asks.gender &&
                  pick("gender", "Gender", GENDERS, { defaultValue: before?.gender ?? "" })}
                {asks.birthDate && (
                  <Field name="bornOn" label="Date of birth">
                    <Input
                      id="reg-bornOn"
                      name="bornOn"
                      type="date"
                      required
                      max={today()}
                      className="h-11"
                      defaultValue={before?.bornOn ?? ""}
                    />
                  </Field>
                )}
                {asksEmergency && (
                  <>
                    <Field name="emergencyName" label="Emergency contact: name">
                      <Input
                        id="reg-emergencyName"
                        name="emergencyName"
                        required
                        maxLength={80}
                        className="h-11"
                        defaultValue={before?.emergencyName ?? ""}
                      />
                    </Field>
                    <Field name="emergencyPhone" label="Emergency contact: mobile number">
                      <Input
                        id="reg-emergencyPhone"
                        name="emergencyPhone"
                        type="tel"
                        required
                        className="h-11"
                        defaultValue={before?.emergencyPhone ?? ""}
                      />
                    </Field>
                  </>
                )}
              </>
            )}
          </div>
        </Section>

        {isEmployee ? (
          <Section step={2} title="Your vehicle">
            {vehicleFields}
          </Section>
        ) : (
          <>
            <Section
              step={2}
              title={isContractor ? "Your work" : "Your visit"}
              subtitle="Where you are visiting, who you are meeting, and when"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {!own && sites.length > 1 && (
                  <Field name="site" label="Location">
                    <select
                      id="reg-site"
                      className={`${opsSelect} h-11`}
                      value={site.id}
                      onChange={(e) => {
                        setSiteId(e.target.value);
                        setDepartment("");
                      }}
                    >
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.site}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <PlaceNote
                  place={rules.form.place}
                  hasVehicle={hasVehicle}
                  className="sm:col-span-2"
                />
                {pick("visitor_type", "Type of visit", [...oldType, ...types], {
                  value: visitType,
                  onChange: (e) => setVisitType(e.target.value),
                })}
                {!isOldServer &&
                  (rules.departments.length > 0 ? (
                    <Field name="visit_department" label="Department">
                      <select
                        id="reg-visit_department"
                        required
                        className={`${opsSelect} h-11`}
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                      >
                        <option value="">Choose</option>
                        {rules.departments.map((d) => (
                          <option key={d}>{d}</option>
                        ))}
                      </select>
                    </Field>
                  ) : (
                    <Field name="visit_department" label="Department (optional)">
                      <Input
                        id="reg-visit_department"
                        maxLength={80}
                        className="h-11"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                      />
                    </Field>
                  ))}
                {box("host", "Who are you meeting?", {
                  placeholder: "Full name",
                  autoComplete: "off",
                  ...(hosts.length > 0 ? { list: "reg-hosts" } : {}),
                })}
                <datalist id="reg-hosts">
                  {hosts.map((h) => (
                    <option key={`${h.name}-${h.department}`} value={h.name}>
                      {h.department}
                    </option>
                  ))}
                </datalist>
                {box("purpose", "Purpose")}
                {!isOldServer && isStudent && (
                  <Field
                    name="institution"
                    label={
                      rules.needsInstitution
                        ? "School, college or training body"
                        : "School, college or training body (optional)"
                    }
                  >
                    <Input
                      id="reg-institution"
                      name="institution"
                      required={rules.needsInstitution}
                      maxLength={80}
                      className="h-11"
                      defaultValue={before?.institution ?? ""}
                    />
                  </Field>
                )}
              </div>
              <VisitTime
                key={site.id}
                from={own?.visit_at ?? ""}
                until={own?.leave_at ?? ""}
                hours={visitType === EMERGENCY_VISIT ? null : rules.hours}
              />
              {isContractor && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {box("work_until", "Last day of work (if more than one day)", {
                    type: "date",
                    min: today(),
                    required: false,
                  })}
                </div>
              )}
            </Section>

            <Section
              step={3}
              title="Vehicle, laptop and food"
              subtitle="Change only what applies to you"
            >
              <div className="divide-y divide-border/60 *:pb-4 *:last:pb-0">
                <div className="space-y-4">
                  <YesNo
                    question="Are you coming by vehicle?"
                    value={hasVehicle}
                    onChange={setHasVehicle}
                  />
                  {hasVehicle && (
                    <>
                      {vehicleFields}
                      <Tick name="parking" value="yes" defaultChecked={own?.parking === "yes"}>
                        I need a parking place
                      </Tick>
                    </>
                  )}
                </div>

                {!isOldServer && (
                  <>
                    <div className="space-y-4 pt-4">
                      <YesNo
                        question="Are you bringing a laptop?"
                        value={hasLaptop}
                        onChange={setHasLaptop}
                      />
                      {hasLaptop && (
                        <LaptopFields
                          laptop={laptop}
                          canSendPhoto={canSendItemPhoto}
                          onChange={setLaptop}
                        />
                      )}
                    </div>
                    {(offersTea || offersMeals) && (
                      <div className="space-y-4 pt-4">
                        {offersTea &&
                          howMany("refreshments", "Ready for you. Choose 0 if you do not want it.")}
                        {offersMeals && (
                          <YesNo
                            question={
                              offersTea ? "Do you also need a meal?" : "Do you need a meal?"
                            }
                            value={hasMeals}
                            onChange={setHasMeals}
                          />
                        )}
                        {offersMeals && hasMeals && (
                          <div className="space-y-3 rounded-xl bg-muted/40 p-3">
                            {MAIN_MEALS.map((meal) => howMany(meal))}
                            {firstMeal && (
                              <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
                                <label htmlFor="reg-mealAt" className="text-sm font-medium">
                                  Meal time
                                </label>
                                <Input
                                  id="reg-mealAt"
                                  type="time"
                                  required
                                  className="h-11 w-36"
                                  value={mealAt}
                                  onChange={(e) => setMealTime(e.target.value)}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="space-y-4 pt-4">
                      <YesNo
                        question="Are you bringing a camera, tools or other equipment?"
                        value={hasEquipment}
                        onChange={setHasEquipment}
                      />
                      {hasEquipment && <EquipmentFields items={items} onChange={setItems} />}
                    </div>
                  </>
                )}
              </div>
            </Section>
          </>
        )}

        {!isOldServer && !isEmployee && asks.safetyText && (
          <Section title="Safety">
            <Tick name="safety" required>
              {asks.safetyText}
            </Tick>
          </Section>
        )}
        {!own && (
          <Tick name="consent" required>
            I agree that the company uses these details to manage entry at the gate. They are
            deleted 90 days after{" "}
            {type === "visitor" ? "the visit" : "they were last used or the work ends"}.
          </Tick>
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
