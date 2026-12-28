import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/anpr/auth-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  countLocalRecords,
  deleteLocalRecords,
  moveLocalRecords,
  readLocalRecords,
} from "@/lib/anpr/local-move";
import { useRecordsDb } from "@/lib/anpr/records-db";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useUnsentCount } from "@/lib/anpr/use-shared-list";

const bar =
  "mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm";

/** Says when shared records may be out of date, and clears out records from before the database. */
export function SharedDataNotice() {
  const { hasRole } = useAuth();
  const db = useRecordsDb();
  const { refresh } = useFacilities();
  const { loadError, reload } = useSiteOps();
  const [local, setLocal] = useState(() => countLocalRecords(readLocalRecords()));
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const unsent = useUnsentCount();

  if (!db) return null;

  async function handleMove() {
    if (!db) return;
    setBusy(true);
    try {
      const result = await moveLocalRecords(db);
      await Promise.all([refresh(), reload()]);
      if (result.left === 0) toast.success(`${result.moved} records moved`);
      else {
        toast.error(
          `${result.moved} moved, ${result.left} still in this browser. ${result.problems.join(". ")}`,
        );
      }
    } catch {
      toast.error("The move stopped. Nothing was lost; try again");
    } finally {
      setLocal(countLocalRecords(readLocalRecords()));
      setBusy(false);
    }
  }

  return (
    <>
      {unsent > 0 && (
        <div role="status" className={bar}>
          <p className="min-w-0 flex-1">
            {unsent} {unsent === 1 ? "change is" : "changes are"} saved on this device and will be
            sent when the connection is back.
          </p>
        </div>
      )}
      {loadError && (
        <div role="alert" className={bar}>
          <p className="min-w-0 flex-1">
            Crowd and visitor records could not be updated, so they may be missing or old.{" "}
            {loadError}.
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void reload()}>
            Try again
          </Button>
        </div>
      )}
      {local > 0 && (
        <div role="note" className={bar}>
          <p className="min-w-0 flex-1 basis-60">
            {local} {local === 1 ? "record is" : "records are"} still saved only in this browser,
            from before {db.name} was connected.
            {!hasRole("admin") && " Ask an administrator to sign in here and move them."}
          </p>
          {hasRole("admin") && (
            <>
              <Button type="button" size="sm" disabled={busy} onClick={() => void handleMove()}>
                {busy ? "Moving…" : `Move to ${db.name}`}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                Delete from browser
              </Button>
            </>
          )}
        </div>
      )}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {local} records from this browser?</AlertDialogTitle>
            <AlertDialogDescription>
              They are not in {db.name}, so they cannot be recovered.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                deleteLocalRecords();
                setLocal(0);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
