/** The database refuses anything longer. */
export const MAX_PHOTO = 60_000;

function cropSquareToJpeg(source: CanvasImageSource, width: number, height: number): string {
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This device cannot prepare the photo");
  const side = Math.min(width, height);
  if (side <= 0) throw new Error("Camera is still starting. Try again");
  for (const [size, quality] of [
    [320, 0.8],
    [240, 0.7],
    [160, 0.6],
  ] as const) {
    canvas.width = canvas.height = size;
    pen.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    const photo = canvas.toDataURL("image/jpeg", quality);
    if (photo.length < MAX_PHOTO) return photo;
  }
  throw new Error("This picture is too large. Choose another one");
}

/** Captures a centered square JPEG directly from a live camera video element. */
export function photoFromVideo(video: HTMLVideoElement): string {
  return cropSquareToJpeg(video, video.videoWidth, video.videoHeight);
}

/** Makes a small JPEG of the middle of a picture. The original never leaves the phone. */
export async function smallPhoto(file: Blob): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) throw new Error("This picture cannot be opened. Choose another one");
  try {
    return cropSquareToJpeg(picture, picture.width, picture.height);
  } finally {
    picture.close();
  }
}
