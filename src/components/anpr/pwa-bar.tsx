import { WifiOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useAuth } from "@/lib/anpr/auth-context";
import { usePwaStatus } from "@/lib/anpr/pwa-service";

import { SheetSignIn } from "./account-gate";

export function OfflineBar() {
  const { isOnline } = usePwaStatus();
  if (isOnline) return <SheetSignInBar />;
  return (
    <div
      role="status"
      className="mb-4 flex items-center gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      <p>
        No internet. You can still look around, but live cameras and Google Sheets will not update
        until you are back online.
      </p>
    </div>
  );
}

/** Without this, people would think their records reach the sheet when they do not. */
function SheetSignInBar() {
  const { sheetNeedsSignIn } = useAuth();
  if (!sheetNeedsSignIn) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
      <p>Records stay on this device. Sign in to use Google Sheets.</p>
      <Dialog>
        <DialogTrigger asChild>
          <Button type="button" size="sm" variant="outline">
            Sign in
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-sm">
          <SheetSignIn />
        </DialogContent>
      </Dialog>
    </div>
  );
}
