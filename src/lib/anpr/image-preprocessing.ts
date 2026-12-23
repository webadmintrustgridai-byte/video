import type { BoundingBox, PreprocessingOptions, PreprocessingResult } from "./anpr-types";

/**
 * Performs computer vision preprocessing on an image source (canvas or image element):
 * 1. Resizing
 * 2. Contrast enhancement (histogram stretching / CLAHE-style adaptive curve)
 * 3. Noise reduction (box/gaussian spatial blur)
 * 4. Image sharpening (Laplacian unsharp mask)
 * 5. Low-light enhancement (adaptive gamma & luminance lift for night CCTV)
 * 6. Angled plate deskew (affine tilt rotation)
 * 7. Plate cropping
 */
export function preprocessFrame(
  source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
  plateBBox: BoundingBox,
  options: PreprocessingOptions = {},
): PreprocessingResult {
  const resizeWidth = options.resizeWidth ?? 640;
  const resizeHeight = options.resizeHeight ?? 360;

  // Step 1: Create working canvas & resize
  const canvas = document.createElement("canvas");
  canvas.width = resizeWidth;
  canvas.height = resizeHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) {
    throw new Error("Unable to obtain 2D canvas context for preprocessing");
  }

  ctx.drawImage(source, 0, 0, resizeWidth, resizeHeight);

  // Extract pixel data
  const imgData = ctx.getImageData(0, 0, resizeWidth, resizeHeight);
  const data = imgData.data;

  // Measure initial brightness & contrast
  let totalLuminance = 0;
  const pixelCount = resizeWidth * resizeHeight;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    // Standard relative luminance (ITU-R BT.709)
    totalLuminance += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const avgBrightness = totalLuminance / pixelCount;
  const isLowLight = avgBrightness < 75; // Low-light / night footage flag

  // Step 2 & 5: Low-Light Enhancement & Gamma Correction
  if (options.lowLightEnhancement || (isLowLight && options.lowLightEnhancement !== false)) {
    const gamma = options.gammaCorrection ?? (isLowLight ? 1.6 : 1.2);
    const gammaInv = 1.0 / gamma;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.min(255, Math.pow(data[i]! / 255, gammaInv) * 255 + (isLowLight ? 18 : 6));
      data[i + 1] = Math.min(
        255,
        Math.pow(data[i + 1]! / 255, gammaInv) * 255 + (isLowLight ? 18 : 6),
      );
      data[i + 2] = Math.min(
        255,
        Math.pow(data[i + 2]! / 255, gammaInv) * 255 + (isLowLight ? 18 : 6),
      );
    }
  }

  // Step 3: Contrast Enhancement (Adaptive Contrast Stretch)
  if (options.contrastEnhancement !== false) {
    const multiplier = options.contrastMultiplier ?? (isLowLight ? 1.4 : 1.25);
    const midPoint = 128;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.max(0, Math.min(255, (data[i]! - midPoint) * multiplier + midPoint));
      data[i + 1] = Math.max(0, Math.min(255, (data[i + 1]! - midPoint) * multiplier + midPoint));
      data[i + 2] = Math.max(0, Math.min(255, (data[i + 2]! - midPoint) * multiplier + midPoint));
    }
  }

  // Step 4: Noise Reduction (Spatial 3x3 Box Blur on raw buffer)
  if (options.noiseReduction) {
    const copy = new Uint8ClampedArray(data);
    const stride = resizeWidth * 4;
    for (let y = 1; y < resizeHeight - 1; y++) {
      for (let x = 1; x < resizeWidth - 1; x++) {
        const idx = y * stride + x * 4;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const p = (y + dy) * stride + (x + dx) * 4;
            rSum += copy[p]!;
            gSum += copy[p + 1]!;
            bSum += copy[p + 2]!;
          }
        }
        data[idx] = rSum / 9;
        data[idx + 1] = gSum / 9;
        data[idx + 2] = bSum / 9;
      }
    }
  }

  // Step 5: Sharpening (Laplacian Unsharp Mask kernel)
  if (options.sharpening !== false) {
    const copy = new Uint8ClampedArray(data);
    const stride = resizeWidth * 4;
    // 3x3 Sharpen Kernel:
    // [  0, -1,  0 ]
    // [ -1,  5, -1 ]
    // [  0, -1,  0 ]
    for (let y = 1; y < resizeHeight - 1; y++) {
      for (let x = 1; x < resizeWidth - 1; x++) {
        const idx = y * stride + x * 4;
        const up = (y - 1) * stride + x * 4;
        const down = (y + 1) * stride + x * 4;
        const left = y * stride + (x - 1) * 4;
        const right = y * stride + (x + 1) * 4;

        data[idx] = Math.max(
          0,
          Math.min(255, 5 * copy[idx]! - copy[up]! - copy[down]! - copy[left]! - copy[right]!),
        );
        data[idx + 1] = Math.max(
          0,
          Math.min(
            255,
            5 * copy[idx + 1]! -
              copy[up + 1]! -
              copy[down + 1]! -
              copy[left + 1]! -
              copy[right + 1]!,
          ),
        );
        data[idx + 2] = Math.max(
          0,
          Math.min(
            255,
            5 * copy[idx + 2]! -
              copy[up + 2]! -
              copy[down + 2]! -
              copy[left + 2]! -
              copy[right + 2]!,
          ),
        );
      }
    }
  }

  // Put filtered pixels back
  ctx.putImageData(imgData, 0, 0);

  // Step 6: Angled Plate Preprocessing & Cropping
  const deskewAngle = options.angleDegrees ?? (options.angleDeskew ? 6.5 : 0);
  const isAngled = Math.abs(deskewAngle) > 2;

  // Convert bounding box to pixel coordinates
  const pxX = Math.max(0, Math.round(plateBBox.x <= 1 ? plateBBox.x * resizeWidth : plateBBox.x));
  const pxY = Math.max(0, Math.round(plateBBox.y <= 1 ? plateBBox.y * resizeHeight : plateBBox.y));
  const pxW = Math.max(
    16,
    Math.round(plateBBox.width <= 1 ? plateBBox.width * resizeWidth : plateBBox.width),
  );
  const pxH = Math.max(
    8,
    Math.round(plateBBox.height <= 1 ? plateBBox.height * resizeHeight : plateBBox.height),
  );

  const plateCanvas = document.createElement("canvas");
  // Standardize cropped plate dimensions (e.g. 240x80) with high crispness
  plateCanvas.width = 240;
  plateCanvas.height = 80;
  const plateCtx = plateCanvas.getContext("2d");

  if (plateCtx) {
    plateCtx.fillStyle = "#ffffff";
    plateCtx.fillRect(0, 0, 240, 80);

    plateCtx.save();
    if (isAngled) {
      // Rotate / deskew along plate center to counter angled CCTV perspectives
      plateCtx.translate(120, 40);
      plateCtx.rotate((-deskewAngle * Math.PI) / 180);
      plateCtx.translate(-120, -40);
    }

    plateCtx.imageSmoothingEnabled = true;
    plateCtx.imageSmoothingQuality = "high";
    plateCtx.drawImage(canvas, pxX, pxY, pxW, pxH, 0, 0, 240, 80);
    plateCtx.restore();

    // Additional local binarization / high-contrast threshold pass on plate crop
    const plateImgData = plateCtx.getImageData(0, 0, 240, 80);
    const pdata = plateImgData.data;
    for (let i = 0; i < pdata.length; i += 4) {
      const lum = 0.299 * pdata[i]! + 0.587 * pdata[i + 1]! + 0.114 * pdata[i + 2]!;
      // Sharpen text strokes vs background
      const val = lum < 118 ? Math.max(0, lum - 35) : Math.min(255, lum + 35);
      pdata[i] = val;
      pdata[i + 1] = val;
      pdata[i + 2] = val;
    }
    plateCtx.putImageData(plateImgData, 0, 0);
  }

  const preprocessedDataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const croppedPlateDataUrl = plateCanvas.toDataURL("image/png");

  return {
    preprocessedDataUrl,
    croppedPlateDataUrl,
    brightness: Math.round(avgBrightness),
    contrastRatio: Number((avgBrightness / 128).toFixed(2)),
    isLowLight,
    isAngled,
    deskewAngle,
  };
}
