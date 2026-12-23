import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS, type AppRole } from "@/lib/anpr/auth-types";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useLeave } from "@/lib/anpr/login-context";

import { SignOutButton } from "./account-gate";

export function AccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { mode, currentUser, activeRole, demoRole, chooseDemoRole } = useAuth();
  const { facilities } = useFacilities();
  const leave = useLeave();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === "shared" ? "Your account" : "Account"}</DialogTitle>
          <DialogDescription>
            {mode === "shared"
              ? "Your administrator sets your role and locations."
              : "Choose a role to see what that person sees."}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-4 text-sm">
          <dt className="text-muted-foreground">Name</dt>
          <dd className="font-medium">{currentUser?.fullName}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd className="min-w-0 break-words">{currentUser?.email}</dd>
          <dt className="text-muted-foreground">Role</dt>
          <dd>{ROLE_DEFINITIONS[activeRole].title}</dd>
          {mode === "shared" && (
            <>
              <dt className="text-muted-foreground">Locations</dt>
              <dd>
                {activeRole === "admin"
                  ? "All"
                  : facilities.map((f) => f.name).join(", ") || "None assigned yet"}
              </dd>
            </>
          )}
        </dl>
        {mode === "local" && (
          <div role="group" aria-label="View as" className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(ROLE_DEFINITIONS) as AppRole[]).map((role) => (
              <Button
                key={role}
                type="button"
                variant={role === demoRole ? "default" : "outline"}
                aria-pressed={role === demoRole}
                className="h-11"
                onClick={() => chooseDemoRole?.(role)}
              >
                {ROLE_DEFINITIONS[role].title}
              </Button>
            ))}
          </div>
        )}
        {(mode === "shared" || leave) && <SignOutButton />}
      </DialogContent>
    </Dialog>
  );
}
