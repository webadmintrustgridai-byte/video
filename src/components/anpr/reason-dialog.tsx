import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Asks why before refusing someone. It closes once `onSubmit` says it was saved. */
export function ReasonDialog({
  title,
  name,
  suggestion,
  onSubmit,
  onClose,
}: {
  title: string;
  /** Who is refused. The dialog is open while this is set. */
  name: string | undefined;
  /** Already filled in, so that one more press is enough. */
  suggestion?: string | undefined;
  onSubmit: (reason: string) => Promise<boolean>;
  onClose: () => void;
}) {
  return (
    <Dialog open={name !== undefined} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{name}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
            void onSubmit(reason).then((saved) => saved && onClose());
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="deny-reason">Reason</Label>
            <Input
              id="deny-reason"
              name="reason"
              required
              maxLength={200}
              defaultValue={suggestion}
            />
          </div>
          <Button type="submit" variant="destructive" className="w-full">
            {title}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
