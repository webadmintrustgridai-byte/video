const activeMobileStreams = new Map<string, MediaStream>();
const streamListeners = new Set<() => void>();

function notifyMobileStreamListeners(): void {
  streamListeners.forEach((fn) => fn());
}

export function registerMobileMediaStream(cameraId: string, stream: MediaStream): void {
  const existing = activeMobileStreams.get(cameraId);
  if (existing && existing !== stream) {
    existing.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        /* Ignore track stop errors */
      }
    });
  }
  activeMobileStreams.set(cameraId, stream);
  notifyMobileStreamListeners();
}

export function getMobileMediaStream(cameraId: string): MediaStream | null {
  return activeMobileStreams.get(cameraId) ?? null;
}

export function stopMobileMediaStream(cameraId: string): void {
  const existing = activeMobileStreams.get(cameraId);
  if (existing) {
    existing.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        /* Ignore track stop errors */
      }
    });
    activeMobileStreams.delete(cameraId);
    notifyMobileStreamListeners();
  }
}

export function listActiveMobileStreamIds(): string[] {
  return Array.from(activeMobileStreams.keys());
}

export function subscribeMobileStreams(cb: () => void): () => void {
  streamListeners.add(cb);
  return () => {
    streamListeners.delete(cb);
  };
}
