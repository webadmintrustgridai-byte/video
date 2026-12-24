import { useEffect, useRef, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isBadgeCode } from "@/lib/anpr/badge";

const LOOK_EVERY_MS = 200;

/** Reads the QR code on a badge or pass with this device's camera. Nothing is recorded. */
export function BadgeScanner({
  onFound,
  onClose,
}: {
  onFound: (code: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onFound);
  const [message, setMessage] = useState("Starting the camera…");

  useEffect(() => {
    found.current = onFound;
  }, [onFound]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const typeIt = "Type the pass number instead.";

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        return setMessage(`This browser cannot use a camera. ${typeIt}`);
      }
      try {
        const [{ default: jsQR }, camera] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }),
        ]);
        stream = camera;
        const view = video.current;
        if (stopped || !view) return camera.getTracks().forEach((t) => t.stop());
        view.srcObject = camera;
        await view.play();
        setMessage("Hold the QR code in front of the camera.");
        const canvas = document.createElement("canvas");
        const draw = canvas.getContext("2d", { willReadFrequently: true });
        const look = () => {
          if (stopped || !draw) return;
          if (view.videoWidth > 0) {
            // Smaller is faster, and still sharp enough for a badge.
            const scale = Math.min(1, 640 / view.videoWidth);
            canvas.width = Math.round(view.videoWidth * scale);
            canvas.height = Math.round(view.videoHeight * scale);
            draw.drawImage(view, 0, 0, canvas.width, canvas.height);
            const { data, width, height } = draw.getImageData(0, 0, canvas.width, canvas.height);
            const text = jsQR(data, width, height)?.data;
            if (text && isBadgeCode(text)) return found.current(text);
            if (text) setMessage("This QR code is not a Gatewatch pass or badge.");
          }
          timer = setTimeout(look, LOOK_EVERY_MS);
        };
        look();
      } catch (error) {
        const refused = error instanceof DOMException && error.name === "NotAllowedError";
        if (!stopped) {
          setMessage(
            `${refused ? "The camera is not allowed for this page." : "The camera could not start."} ${typeIt}`,
          );
        }
      }
    }
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scan badge</DialogTitle>
          <DialogDescription role="status">{message}</DialogDescription>
        </DialogHeader>
        <video
          ref={video}
          muted
          playsInline
          className="aspect-square w-full bg-black object-cover"
        />
      </DialogContent>
    </Dialog>
  );
}
