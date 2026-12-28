import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth, useWhichApp, type StaffOrUserApp } from "@/lib/anpr/auth-context";
import { useLeave } from "@/lib/anpr/login-context";
import { visitorAppUrl } from "@/lib/anpr/registration";

import { AppBrand } from "./app-brand";
import { AppLoading } from "./app-loading";

/**
 * With a shared database, nothing below this is mounted until an active member of staff has signed
 * in. Changing user starts again with empty screens, so no one sees the last person's records.
 */
export function AccountGate({ children }: { children: ReactNode }) {
  const { mode, status, needsPassword, currentUser, demoRole } = useAuth();
  const app = useWhichApp();

  if (mode === "local") {
    return <div key={demoRole}>{children}</div>;
  }
  if (status === "loading") return <AppLoading />;
  if (status === "signed_out") return <SignInForm />;
  if (needsPassword) return <NewPasswordForm />;
  if (status === "unavailable") return <Unavailable />;
  if (status === "no_access" || !currentUser) return <NoAccess />;
  if ((currentUser.role === "client") !== (app === "user")) return <WrongApp app={app} />;
  return <div key={currentUser.id}>{children}</div>;
}

/** Staff and clients each have their own app, so neither opens the other's screens. */
function WrongApp({ app }: { app: StaffOrUserApp }) {
  return (
    <Frame
      title={app === "user" ? "This is the User app" : "This is the Admin app"}
      text={
        app === "user"
          ? "Your account is a staff account. Open the Admin app instead."
          : "This account is not a staff account. Ask an administrator to change its role."
      }
    >
      <SignOutButton />
    </Frame>
  );
}

function Frame({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const app = useWhichApp();
  const { provider } = useAuth();
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-background via-background to-muted/40 p-4 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-border/80 bg-card p-6 shadow-sm sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <AppBrand app={app} />
          {provider === "supabase" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Live DB
            </span>
          )}
        </div>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{text}</p>
        <div className="mt-5">{children}</div>
      </div>
    </main>
  );
}

/** Visitors have no staff account: they register, or log in with their pass, in their own app. */
export function VisitorWay() {
  return (
    <div className="mt-5 border-t border-border/70 pt-5">
      <p className="mb-2 text-center text-xs text-muted-foreground">
        Visiting a site? Register or open your QR pass here.
      </p>
      <Button asChild variant="outline" className="h-11 w-full text-sm font-medium">
        <a href={visitorAppUrl(window.innerWidth < 768 ? "mobile" : "web")}>Visitor login</a>
      </Button>
    </div>
  );
}

function SignInForm() {
  const app = useWhichApp();
  const { login, requestPasswordReset, linkError } = useAuth();
  const [email, setEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(
    linkError ? { error: true, text: linkError } : null,
  );
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setBusy(true);
    setMessage(null);
    const result = await login(email, password);
    setBusy(false);
    if (!result.success) setMessage({ error: true, text: result.error ?? "Could not sign in" });
  }

  async function handleReset() {
    if (!email.trim()) {
      setMessage({ error: true, text: "Enter your email address first" });
      return;
    }
    setBusy(true);
    const result = await requestPasswordReset(email);
    setBusy(false);
    setMessage({ error: !result.success, text: result.message });
  }

  return (
    <Frame
      title={app === "user" ? "Sign in to Gatewatch User" : "Sign in to Gatewatch"}
      text={
        app === "user"
          ? "View live cameras, vehicles, alerts and reports for your locations."
          : "Use the account your administrator gave you."
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="sign-in-email">Email</Label>
          <Input
            id="sign-in-email"
            type="email"
            autoComplete="username"
            placeholder="name@company.com"
            className="h-11"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sign-in-password">Password</Label>
          <div className="relative">
            <Input
              id="sign-in-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              className="h-11 pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        {message && (
          <p
            role={message.error ? "alert" : "status"}
            className={`rounded-lg border px-3 py-2 text-sm ${
              message.error
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {message.text}
          </p>
        )}
        <Button type="submit" className="h-11 w-full text-base" disabled={busy}>
          {busy ? "Please wait…" : "Sign in"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-10 w-full text-muted-foreground"
          disabled={busy}
          onClick={() => void handleReset()}
        >
          Forgot password
        </Button>
      </form>
      {app !== "user" && <VisitorWay />}
    </Frame>
  );
}

type SheetForm = "password" | "code" | "ask";

const SHEET_FORMS: Record<SheetForm, { title: string; text: string; button: string }> = {
  password: {
    title: "Sign in to Gatewatch",
    text: "Use your own email and password.",
    button: "Sign in",
  },
  code: {
    title: "Use your one-time code",
    text: "Enter the code from your administrator and choose your own password.",
    button: "Save password and sign in",
  },
  ask: {
    title: "Ask for access",
    text: "Your administrator approves you and gives you a one-time code.",
    button: "Send request",
  },
};

const ONE_TIME_CODE = /^\s*[0-9a-f]{4}(-[0-9a-f]{4}){2}\s*$/i;

/**
 * Sign-in for staff kept in the Google Sheet, in a dialog or on the Admin login page. The page asks
 * only for email and password; a one-time code typed as the password leads to choosing a password.
 */
export function SheetSignIn({ onPage = false }: { onPage?: boolean }) {
  const { login, signInWithCode, askForAccess } = useAuth();
  const [form, setForm] = useState<SheetForm>("password");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [first, setFirst] = useState({ email: "", code: "" });
  const { title, text, button } = SHEET_FORMS[form];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "");
    if (onPage && form === "password" && ONE_TIME_CODE.test(value("password"))) {
      setFirst({ email: value("email"), code: value("password").trim() });
      setForm("code");
      setMessage(null);
      return;
    }
    const email = onPage && form === "code" ? first.email : value("email");
    const code = onPage ? first.code : value("code");
    if (form === "code" && value("password") !== value("repeat")) {
      setMessage({ error: true, text: "The two passwords are different" });
      return;
    }
    setBusy(true);
    setMessage(null);
    const result =
      form === "password"
        ? await login(email, value("password"))
        : form === "code"
          ? await signInWithCode?.(email, code, value("password"))
          : await askForAccess?.(email, value("name"));
    setBusy(false);
    if (!result?.success) {
      setMessage({ error: true, text: result?.error ?? "That did not work. Try again" });
      // The code itself was refused, so go back to where it was typed.
      if (onPage && /code is wrong/.test(result?.error ?? "")) setForm("password");
    } else if (form === "ask") {
      setForm("password");
      setMessage({ error: false, text: "Request sent. Your administrator will give you a code." });
    }
  }

  const field = (name: string, label: string, props: ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`sign-in-${name}`}>{label}</Label>
      <Input id={`sign-in-${name}`} name={name} required {...props} />
    </div>
  );
  const newPassword = { type: "password", autoComplete: "new-password", minLength: 12 };

  return (
    <div>
      {onPage ? (
        <h1 className="mb-4 text-xl font-semibold">
          {form === "code" ? "Choose your password" : "Admin login"}
        </h1>
      ) : (
        <DialogHeader className="mb-5">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
      )}
      <form key={form} onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {form === "ask" && field("name", "Your name", { autoComplete: "name", minLength: 2 })}
        {!(onPage && form === "code") &&
          field("email", "Email", { type: "email", autoComplete: "username" })}
        {form === "password" &&
          field("password", "Password", { type: "password", autoComplete: "current-password" })}
        {form === "code" && (
          <>
            {!onPage && field("code", "One-time code", { autoComplete: "one-time-code" })}
            {field("password", "New password (12 characters or more)", newPassword)}
            {field("repeat", "Repeat password", newPassword)}
          </>
        )}
        {message && (
          <p
            role={message.error ? "alert" : "status"}
            className={`text-sm ${message.error ? "text-destructive" : ""}`}
          >
            {message.text}
          </p>
        )}
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {busy ? "Please wait…" : onPage && form === "password" ? "Log in" : button}
        </Button>
      </form>
      {!onPage && (
        <div className="mt-3 grid gap-2 border-t border-border pt-3">
          {(
            [
              ["password", "Sign in with a password"],
              ["code", "I have a code"],
              ["ask", "Ask for access"],
            ] as const
          )
            .filter(([id]) => id !== form)
            .map(([id, label]) => (
              <Button
                key={id}
                type="button"
                variant="ghost"
                className="h-11 w-full"
                disabled={busy}
                onClick={() => {
                  setForm(id);
                  setMessage(null);
                }}
              >
                {label}
              </Button>
            ))}
        </div>
      )}
      {!onPage && form === "password" && (
        <p className="mt-2 text-center text-sm text-muted-foreground">
          Forgot your password? Ask your administrator for a new code.
        </p>
      )}
    </div>
  );
}

function NewPasswordForm() {
  const { setPassword } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("new-password") ?? "");
    if (password !== String(data.get("repeat-password") ?? "")) {
      setError("The two passwords are different");
      return;
    }
    setBusy(true);
    const result = await setPassword(password);
    setBusy(false);
    if (!result.success) setError(result.error ?? "Could not save the password");
  }

  return (
    <Frame title="Choose a password" text="Use at least 12 characters.">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {[
          ["new-password", "New password"],
          ["repeat-password", "Repeat password"],
        ].map(([name, label]) => (
          <div key={name} className="space-y-1.5">
            <Label htmlFor={name}>{label}</Label>
            <Input
              id={name}
              name={name}
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
            />
          </div>
        ))}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </Button>
      </form>
    </Frame>
  );
}

function NoAccess() {
  return (
    <Frame
      title="Access is not switched on"
      text="Your account exists, but an administrator still needs to switch it on and choose your locations."
    >
      <div className="space-y-2">
        <Button type="button" className="w-full" onClick={() => window.location.reload()}>
          Check again
        </Button>
        <SignOutButton />
      </div>
    </Frame>
  );
}

function Unavailable() {
  // Comes back on its own once the connection does.
  const { retry } = useAuth();
  useEffect(() => {
    const timer = setInterval(() => void retry(), 15_000);
    return () => clearInterval(timer);
  }, [retry]);
  return (
    <Frame
      title="Cannot reach the shared database"
      text="Your access could not be checked. Trying again every 15 seconds."
    >
      <div className="space-y-2">
        <Button type="button" className="w-full" onClick={() => void retry()}>
          Try now
        </Button>
        <SignOutButton />
      </div>
    </Frame>
  );
}

export function SignOutButton() {
  const { logout } = useAuth();
  const leave = useLeave();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => {
          leave?.();
          void logout().catch((e: Error) => setError(e.message));
        }}
      >
        {leave ? "Log out" : "Sign out"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
