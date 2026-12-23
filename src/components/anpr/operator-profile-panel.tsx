import { CheckCircle2, KeyRound, Save, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS } from "@/lib/anpr/auth-types";

export function OperatorProfilePanel() {
  const { currentUser, updateUser, requestPasswordReset } = useAuth();
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (!currentUser) {
    return (
      <div className="rounded-xl border border-border/80 bg-card p-6 text-sm text-muted-foreground">
        The operator profile is unavailable. Refresh the application to restore the configured
        account.
      </div>
    );
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentUser) return;

    const formData = new FormData(event.currentTarget);
    setIsSaving(true);
    const result = await updateUser(currentUser.id, {
      fullName: String(formData.get("fullName") || ""),
      email: String(formData.get("email") || ""),
      badgeNumber: String(formData.get("badgeNumber") || ""),
      department: String(formData.get("department") || ""),
    });
    setIsSaving(false);
    setFeedbackMessage(
      result.success
        ? { type: "success", text: "Operator profile saved." }
        : { type: "error", text: result.error || "Could not save operator profile." },
    );
  }

  async function handlePasswordReset() {
    if (!currentUser) return;
    const result = await requestPasswordReset(currentUser.email);
    setFeedbackMessage({
      type: result.success ? "success" : "error",
      text: result.message,
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <section className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <UserRound className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-foreground">Operator Profile</h1>
              <p className="mt-1 text-xs text-muted-foreground">
                Review your profile details and sign-in settings.
              </p>
            </div>
          </div>
          <Badge variant="outline">{ROLE_DEFINITIONS[currentUser.role].title}</Badge>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border/70 bg-ops-panel/50 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Access role
            </p>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {ROLE_DEFINITIONS[currentUser.role].title}
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-ops-panel/50 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Status
            </p>
            <p className="mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              Active
            </p>
          </div>
        </div>
      </section>

      {feedbackMessage && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs ${
            feedbackMessage.type === "success"
              ? "border-emerald-500/35 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
              : "border-destructive/35 bg-destructive/5 text-destructive"
          }`}
        >
          {feedbackMessage.type === "success" && <CheckCircle2 className="size-4 shrink-0" />}
          {feedbackMessage.text}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-border/80 bg-card p-5 shadow-2xs sm:p-6"
      >
        <div>
          <h2 className="text-sm font-semibold text-foreground">Account details</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Sign-in and permissions are managed by the configured authentication provider.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="operatorFullName">Full name</Label>
            <Input
              id="operatorFullName"
              name="fullName"
              defaultValue={currentUser.fullName}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="operatorEmail">Email address</Label>
            <Input
              id="operatorEmail"
              name="email"
              type="email"
              defaultValue={currentUser.email}
              readOnly
              required
            />
            <p className="text-[11px] text-muted-foreground">
              Sign-in email is managed by the configured authentication provider.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="operatorBadge">Badge number</Label>
            <Input
              id="operatorBadge"
              name="badgeNumber"
              defaultValue={currentUser.badgeNumber}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="operatorDepartment">Department</Label>
            <Input
              id="operatorDepartment"
              name="department"
              defaultValue={currentUser.department}
              required
            />
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-border/70 pt-4">
          <Button type="button" variant="outline" onClick={() => void handlePasswordReset()}>
            <KeyRound className="mr-2 size-4" aria-hidden="true" />
            Reset password
          </Button>
          <Button type="submit" disabled={isSaving}>
            <Save className="mr-2 size-4" aria-hidden="true" />
            {isSaving ? "Saving…" : "Save profile"}
          </Button>
        </div>
      </form>
    </div>
  );
}
