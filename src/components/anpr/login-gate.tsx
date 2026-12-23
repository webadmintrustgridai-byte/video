import { ArrowLeft, Car, ShieldCheck, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APPS_SCRIPT_CHANGED, APPS_SCRIPT_STORAGE_KEY } from "@/lib/anpr/apps-script-client";
import { useAuth } from "@/lib/anpr/auth-context";
import { LeaveContext } from "@/lib/anpr/login-context";

import { SheetSignIn } from "./account-gate";
import { RegisterPage } from "./register-page";

const ENTERED_KEY = "gatewatch_staff_entered_v1";
/** Kept while the page is open, because connecting a sheet starts this screen again. */
const SIDE_KEY = "gatewatch_login_side_v1";
type Side = "visitor" | "admin" | null;

function readSide(): Side {
  if (localStorage.getItem(ENTERED_KEY) === "yes") return "admin";
  const saved = sessionStorage.getItem(SIDE_KEY);
  return saved === "visitor" || saved === "admin" ? saved : null;
}

/**
 * The first screen: Visitor login or Admin login. A connected Google Sheet checks staff passwords
 * and protects its records itself. Before that, one admin account opens the sample data.
 */
export function LoginGate({ children }: { children: ReactNode }) {
  const { mode, provider, sheetNeedsSignIn } = useAuth();
  const [entered, setEntered] = useState(() => localStorage.getItem(ENTERED_KEY) === "yes");
  const [who, setWho] = useState<Side>(readSide);
  const isInside = mode === "shared" || (entered && !sheetNeedsSignIn);

  const choose = (side: "visitor" | "admin") => {
    sessionStorage.setItem(SIDE_KEY, side);
    setWho(side);
  };
  const enter = useCallback(() => {
    localStorage.setItem(ENTERED_KEY, "yes");
    setEntered(true);
  }, []);
  const leave = useCallback(() => {
    localStorage.removeItem(ENTERED_KEY);
    sessionStorage.removeItem(SIDE_KEY);
    setEntered(false);
    setWho(null);
  }, []);
  // So that a session that runs out comes back to the Admin login.
  useEffect(() => {
    if (provider === "sheets") enter();
  }, [provider, enter]);

  if (isInside) return <LeaveContext.Provider value={leave}>{children}</LeaveContext.Provider>;
  if (who === "visitor") return <RegisterPage onBack={leave} />;
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6">
        <div className="mb-5 flex items-center gap-3">
          <img src="/trustgrid-logo.png" alt="TrustGrid.ai" className="h-10 rounded bg-white" />
          <span className="font-semibold text-primary">Gatewatch</span>
        </div>
        {who === "admin" ? (
          <AdminLogin onEnter={enter} onBack={leave} />
        ) : (
          <>
            <h1 className="text-2xl font-semibold">Who is logging in?</h1>
            <div className="mt-5 grid gap-3">
              <Choice
                icon={Car}
                title="Visitor login"
                text="Register your vehicle before you come, or see your pass."
                onClick={() => choose("visitor")}
              />
              <Choice
                icon={ShieldCheck}
                title="Admin login"
                text="For admins, supervisors and gate guards."
                onClick={() => choose("admin")}
              />
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Choice({
  icon: Icon,
  title,
  text,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-4 rounded-lg border border-border bg-background p-4 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <Icon className="size-8 shrink-0 text-primary" aria-hidden="true" />
      <span>
        <span className="block text-lg font-semibold">{title}</span>
        <span className="block text-sm text-muted-foreground">{text}</span>
      </span>
    </button>
  );
}

function AdminLogin({ onEnter, onBack }: { onEnter: () => void; onBack: () => void }) {
  const { sheetNeedsSignIn } = useAuth();
  return (
    <div className="space-y-4">
      {sheetNeedsSignIn ? (
        <>
          <SheetSignIn onPage />
          <ConnectSheet />
        </>
      ) : (
        <PasswordForm onEnter={onEnter} />
      )}
      <Button type="button" variant="ghost" className="h-11 w-full" onClick={onBack}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back
      </Button>
    </div>
  );
}

/** Used until a Google Sheet with staff sign-in is connected. The server checks the password. */
function PasswordForm({ onEnter }: { onEnter: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setIsChecking(true);
    setError(null);
    try {
      const response = await fetch("/api/admin-login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      const result = (await response.json()) as { ok?: boolean; error?: string };
      if (response.ok && result.ok) return onEnter();
      setError(result.error ?? "Could not log in. Try again");
    } catch {
      setError("Could not log in. Check the connection and try again");
    }
    setIsChecking(false);
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <h1 className="text-xl font-semibold">Admin login</h1>
      <div className="space-y-1.5">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          required
          className="h-11"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="login-password">Password</Label>
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="h-11"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-12 w-full text-base" disabled={isChecking}>
        {isChecking ? "Please wait…" : "Log in"}
      </Button>
    </form>
  );
}

/** For a computer or phone connected to the wrong sheet, where nobody can log in. */
function ConnectSheet() {
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const webAppUrl = String(new FormData(event.currentTarget).get("sheet") ?? "").trim();
    // Passwords are typed after this, so only Google (or this computer) may receive them.
    if (
      !/^https:\/\/script\.google\.com\/\S+\/exec$/.test(webAppUrl) &&
      !/^http:\/\/(localhost|127\.0\.0\.1):\d+\/exec$/.test(webAppUrl)
    ) {
      setError("Paste the web app address from Apps Script. It ends in /exec");
      return;
    }
    localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, JSON.stringify({ webAppUrl, apiKey: "" }));
    window.dispatchEvent(new Event(APPS_SCRIPT_CHANGED));
    setError(null);
  }

  return (
    <details className="border-t border-border pt-3">
      <summary className="min-h-8 cursor-pointer text-sm font-medium text-primary">
        Use another Google Sheet
      </summary>
      <form onSubmit={handleSubmit} className="mt-2 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="login-sheet">Web app address from Apps Script</Label>
          <Input id="login-sheet" name="sheet" type="url" required autoComplete="off" />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" variant="outline" className="h-11 w-full">
          Connect
        </Button>
      </form>
    </details>
  );
}
