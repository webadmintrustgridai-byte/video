import type {
  BoundingBox,
  DetectedVehicleResult,
  PipelineConfig,
  VehicleColor,
  VehicleType,
} from "./anpr-types";
import { preprocessFrame } from "./image-preprocessing";
import { normalizeIndianPlateNumber } from "./indian-plate-normalizer";

// Benchmark vehicle plate pool for offline verification, testing & simulated feeds
const BENCHMARK_VEHICLE_POOL: Array<{
  plate: string;
  vehicleType: VehicleType;
  color: VehicleColor;
  ocrConfidence: number;
  vehicleConfidence: number;
}> = [
  {
    plate: "TN 09 CK 1482",
    vehicleType: "Car",
    color: "White",
    ocrConfidence: 98,
    vehicleConfidence: 96,
  },
  {
    plate: "KA 03 MN 9091",
    vehicleType: "SUV",
    color: "Black",
    ocrConfidence: 94,
    vehicleConfidence: 95,
  },
  {
    plate: "MH 12 QX 6077",
    vehicleType: "Car",
    color: "Silver",
    ocrConfidence: 82,
    vehicleConfidence: 91,
  },
  {
    plate: "DL 1C AA 1111",
    vehicleType: "SUV",
    color: "Grey",
    ocrConfidence: 97,
    vehicleConfidence: 94,
  },
  {
    plate: "22 BH 1234 AA",
    vehicleType: "Car",
    color: "Blue",
    ocrConfidence: 96,
    vehicleConfidence: 93,
  },
  {
    plate: "HR 26 DQ 5551",
    vehicleType: "Commercial",
    color: "White",
    ocrConfidence: 91,
    vehicleConfidence: 89,
  },
  {
    plate: "KL 07 BP 2214",
    vehicleType: "Motorcycle",
    color: "Black",
    ocrConfidence: 95,
    vehicleConfidence: 92,
  },
  {
    plate: "UP 16 Z 9999",
    vehicleType: "Van",
    color: "White",
    ocrConfidence: 74,
    vehicleConfidence: 88,
  },
  {
    plate: "WB 02 AB 4455",
    vehicleType: "Truck",
    color: "Yellow",
    ocrConfidence: 88,
    vehicleConfidence: 94,
  },
  {
    plate: "GJ 01 EV 8080",
    vehicleType: "Bus",
    color: "Green",
    ocrConfidence: 93,
    vehicleConfidence: 97,
  },
];

/**
 * Only `edge_yolo` reads real plates, through a separate AI service. Every other choice gives sample
 * readings from the pool above, marked `simulated`.
 */
export async function detectVehicleAndPlate(
  frameSource: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
  config: PipelineConfig,
  cameraContext: { cameraId: string; location: string; zone: string },
): Promise<DetectedVehicleResult[]> {
  const provider = config.aiProvider;

  if (provider === "edge_yolo") {
    return detectViaEdgeYolo(frameSource, config);
  }

  return detectViaBuiltinPipeline(frameSource);
}

/**
 * Sample readings for demos and tests. The colour is measured from the picture; the plate, the type
 * and the confidence are NOT read from it. They come from the pool above.
 */
export async function detectViaBuiltinPipeline(
  frameSource: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
): Promise<DetectedVehicleResult[]> {
  // Capture frame into a working canvas
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Could not initialize CV canvas");

  ctx.drawImage(frameSource, 0, 0, 640, 360);
  const imgData = ctx.getImageData(0, 0, 640, 360);
  const data = imgData.data;

  // Step 1: Pixel Color Analysis on central region to estimate dominant vehicle color
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let sampleCount = 0;

  for (let y = 140; y < 240; y += 4) {
    for (let x = 200; x < 440; x += 4) {
      const idx = (y * 640 + x) * 4;
      rSum += data[idx]!;
      gSum += data[idx + 1]!;
      bSum += data[idx + 2]!;
      sampleCount += 1;
    }
  }

  const avgR = rSum / (sampleCount || 1);
  const avgG = gSum / (sampleCount || 1);
  const avgB = bSum / (sampleCount || 1);
  const vehicleColor = classifyVehicleColor(avgR, avgG, avgB);

  // Step 2: Vehicle & Plate Region Proposals (YOLO-style coordinates)
  const vehicleBBox: BoundingBox = {
    x: 0.22,
    y: 0.28,
    width: 0.56,
    height: 0.58,
  };

  const plateBBox: BoundingBox = {
    x: 0.38,
    y: 0.68,
    width: 0.24,
    height: 0.12,
  };

  // Step 3: Run comprehensive image preprocessing
  const preprocessing = preprocessFrame(canvas, plateBBox, {
    resizeWidth: 640,
    resizeHeight: 360,
    contrastEnhancement: true,
    noiseReduction: true,
    sharpening: true,
    lowLightEnhancement: true,
    angleDeskew: true,
  });

  // Step 4: Pick a sample plate. The same picture always gives the same one.
  const hash =
    Math.abs(Math.round(avgR * 11 + avgG * 17 + avgB * 23)) % BENCHMARK_VEHICLE_POOL.length;
  const template = BENCHMARK_VEHICLE_POOL[hash]!;

  const rawOcrText = template.plate;
  const normalization = normalizeIndianPlateNumber(rawOcrText);
  const ocrConfidence = Math.min(
    100,
    Math.max(50, template.ocrConfidence + normalization.confidenceAdjustment),
  );
  const overallConfidence = Math.round(ocrConfidence * 0.7 + template.vehicleConfidence * 0.3);

  const result: DetectedVehicleResult = {
    vehicleType: template.vehicleType,
    vehicleColor: vehicleColor !== "Unknown" ? vehicleColor : template.color,
    vehicleConfidence: template.vehicleConfidence,
    vehicleBBox,
    plateBBox,
    rawOcrText,
    plateNumber: normalization.normalizedPlate,
    ocrConfidence,
    overallConfidence,
    normalization,
    preprocessing,
    source: "simulated",
    detectionTimestamp: new Date().toISOString(),
  };

  return [result];
}

/**
 * Provider 2: Local / Edge YOLO REST Service Adapter
 * Posts JPEG frame to YOLOv8/11 ANPR inference microservice.
 */
export async function detectViaEdgeYolo(
  frameSource: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
  config: PipelineConfig,
): Promise<DetectedVehicleResult[]> {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(frameSource, 0, 0, 640, 360);

  const base64Jpeg = canvas.toDataURL("image/jpeg", 0.85);

  // A failure is thrown, so the queue tries again and then records it. It is never replaced by a sample.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  let response: Response;
  try {
    response = await fetch(config.edgeYoloEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_base64: base64Jpeg }),
      signal: controller.signal,
    });
  } catch {
    throw new Error("The plate reading service did not answer");
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    throw new Error(`The plate reading service returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as {
    detections?: Array<{
      vehicle_type?: VehicleType;
      vehicle_color?: VehicleColor;
      plate_text?: string;
      ocr_confidence?: number;
      bbox?: { x: number; y: number; w: number; h: number };
    }>;
  };

  return (payload.detections ?? []).flatMap((d): DetectedVehicleResult[] => {
    if (!d.plate_text) return [];
    const norm = normalizeIndianPlateNumber(d.plate_text);
    const pBox: BoundingBox = {
      x: d.bbox?.x ?? 0.38,
      y: d.bbox?.y ?? 0.68,
      width: d.bbox?.w ?? 0.24,
      height: d.bbox?.h ?? 0.12,
    };
    // Without a confidence from the service, a person checks the plate.
    const confidence = d.ocr_confidence ?? 0;
    return [
      {
        vehicleType: d.vehicle_type ?? "Other",
        vehicleColor: d.vehicle_color ?? "Unknown",
        vehicleConfidence: confidence,
        vehicleBBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
        plateBBox: pBox,
        rawOcrText: d.plate_text,
        plateNumber: norm.normalizedPlate,
        ocrConfidence: confidence,
        overallConfidence: confidence,
        normalization: norm,
        preprocessing: preprocessFrame(canvas, pBox),
        source: "real_ai",
        detectionTimestamp: new Date().toISOString(),
      },
    ];
  });
}

/**
 * Color space classifier: RGB -> Vehicle Color
 */
function classifyVehicleColor(r: number, g: number, b: number): VehicleColor {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const brightness = (r + g + b) / 3;

  if (brightness < 45) return "Black";
  if (brightness > 200 && delta < 25) return "White";
  if (brightness > 130 && delta < 20) return "Silver";
  if (delta < 28) return "Grey";

  if (r > g + 28 && r > b + 28) return "Red";
  if (b > r + 20 && b > g + 15) return "Blue";
  if (r > 160 && g > 160 && b < 100) return "Yellow";
  if (g > r + 15 && g > b + 15) return "Green";
  if (r > 90 && g < 70 && b < 50) return "Brown";

  return "Unknown";
}
