import { zodResolver } from "@hookform/resolvers/zod";
import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { assignZoneSchema, type AssignZoneValues } from "@/lib/anpr/camera-validation";
import type { CameraRecord } from "@/lib/anpr/types";

export function AssignZoneDialog({
  camera,
  open,
  onOpenChange,
}: {
  camera: CameraRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { zones, assignCameraZone } = useCameraPlatform();
  const [isSaving, setIsSaving] = useState(false);

  const form = useForm<AssignZoneValues>({
    resolver: zodResolver(assignZoneSchema),
    defaultValues: {
      zone: camera?.zone ?? "",
      location: camera?.location ?? "",
    },
  });

  useEffect(() => {
    if (!open || !camera) return;
    form.reset({
      zone: camera.zone,
      location: camera.location,
    });
  }, [open, camera, form]);

  if (!camera) return null;

  async function onSubmit(values: AssignZoneValues) {
    if (!camera) return;
    setIsSaving(true);
    try {
      await assignCameraZone(camera.id, values.zone, values.location);
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md border-border bg-card text-foreground">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-md bg-primary/10 text-primary">
              <MapPin className="size-4" aria-hidden="true" />
            </div>
            <div>
              <DialogTitle className="text-sm font-semibold">
                Assign Zone · {camera.cameraId}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Reassign {camera.name} to a building, zone, or gate location.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="assign-zone-input" className="text-xs">
              Building / Zone
            </Label>
            <Input
              id="assign-zone-input"
              list="assign-zones-datalist"
              className="text-xs"
              placeholder="Building A"
              {...form.register("zone")}
            />
            <datalist id="assign-zones-datalist">
              {zones.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
            <div className="flex flex-wrap gap-1 pt-1">
              {zones.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => form.setValue("zone", z, { shouldValidate: true })}
                  className="rounded-sm border border-border/80 bg-ops-panel px-2 py-0.5 text-[10px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                >
                  {z}
                </button>
              ))}
            </div>
            {form.formState.errors.zone && (
              <p className="text-[11px] text-destructive">{form.formState.errors.zone.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="assign-location-input" className="text-xs">
              Camera Location
            </Label>
            <Input
              id="assign-location-input"
              className="text-xs"
              placeholder="North Gate · Entry Lane 1"
              {...form.register("location")}
            />
            {form.formState.errors.location && (
              <p className="text-[11px] text-destructive">
                {form.formState.errors.location.message}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSaving}>
              {isSaving ? "Saving…" : "Save Assignment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
