import { Download, Printer } from "lucide-react";
import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { drawBadge, printBadge, saveBadge, type BadgeDetails } from "@/lib/anpr/badge";

/** The badge as it will be printed. */
export function BadgeDialog({
  badge,
  onClose,
}: {
  badge: BadgeDetails | null;
  onClose: () => void;
}) {
  const picture = useMemo(() => badge && drawBadge(badge), [badge]);
  return (
    <Dialog open={badge !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Visitor badge</DialogTitle>
          <DialogDescription>Scan the QR code at the gate to find this visit.</DialogDescription>
        </DialogHeader>
        {badge && picture ? (
          <>
            <img
              src={picture}
              alt={`Badge for ${badge.name}, ${badge.type}`}
              className="mx-auto w-full max-w-64"
            />
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" className="h-11" onClick={() => printBadge(picture)}>
                <Printer className="size-4" aria-hidden="true" />
                Print
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => saveBadge(badge, "gatewatch-badge")}
              >
                <Download className="size-4" aria-hidden="true" />
                Save
              </Button>
            </div>
          </>
        ) : (
          <p role="alert">This browser cannot draw the badge.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
