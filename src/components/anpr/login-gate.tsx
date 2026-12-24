import { useCallback, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { LeaveContext } from "@/lib/anpr/login-context";

import { SheetSignIn, VisitorWay } from "./account-gate";
import { AppBrand } from "./app-brand";

const ENTERED_KEY = "gatewatch_staff_entered_v1";

/**
 * The first screen of the admin apps. A connected Google Sheet checks staff passwords and protects
 * its records itself. Before that, one admin account opens the sample data.
 */
export function LoginGate({ children }: { children: ReactNode }) {
  const { mode, sheetNeedsSignIn } = useAuth();
  const [entered, setEntered] = useState(() => localStorage.getItem(ENTERED_KEY) === "yes");

  const enter = useCallback(() => {
    localStorage.setItem(ENTERED_KEY, "yes");
    setEntered(true);
  }, []);
  const leave = useCallback(() => {
    localStorage.removeItem(ENTERED_KEY);
    setEntered(false);
  }, []);

  if (mode === "shared" || (entered && !sheetNeedsSignIn)) {
    return <LeaveContext.Provider value={leave}>{children}</LeaveContext.Provider>;
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      <div className="w-full max-w-md space-y-5 rounded-lg border border-border bg-card p-6">
        <AppBrand app="admin" />
        {sheetNeedsSignIn ? <SheetSignIn onPage /> : <PasswordForm onEnter={enter} />}
        <VisitorWay />
      </div>
    </main>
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
