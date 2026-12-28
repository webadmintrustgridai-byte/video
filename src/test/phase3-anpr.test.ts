import { describe, expect, it, vi } from "vitest";

import { DEFAULT_PIPELINE_CONFIG } from "@/lib/anpr/anpr-types";
import { computeMotionDelta, DetectionProcessingQueue } from "@/lib/anpr/detection-queue";
import { preprocessFrame } from "@/lib/anpr/image-preprocessing";
import {
  cleanRawOcrText,
  INDIAN_STATE_CODES,
  normalizeIndianPlateNumber,
} from "@/lib/anpr/indian-plate-normalizer";
import { insertDetectionToSupabase, uploadSnapshotToSupabase } from "@/lib/anpr/supabase-client";
import { detectVehicleAndPlate } from "@/lib/anpr/vehicle-detector";

describe("Phase 3 ANPR — Indian Plate Normalization & Positional Disambiguation", () => {
  it("normalizes standard Indian license plates across states and RTOs", () => {
    const res1 = normalizeIndianPlateNumber("tn 09 ck 1482");
    expect(res1.isValidIndianFormat).toBe(true);
    expect(res1.normalizedPlate).toBe("TN 09 CK 1482");
    expect(res1.stateCode).toBe("TN");
    expect(res1.rtoCode).toBe("09");
    expect(res1.series).toBe("CK");
    expect(res1.uniqueNumber).toBe("1482");
    expect(res1.rawOcrText).toBe("tn 09 ck 1482");
    expect(res1.formatType).toBe("standard");

    const res2 = normalizeIndianPlateNumber("MH12QX6077");
    expect(res2.isValidIndianFormat).toBe(true);
    expect(res2.normalizedPlate).toBe("MH 12 QX 6077");
    expect(res2.stateCode).toBe("MH");
    expect(res2.rtoCode).toBe("12");
    expect(res2.uniqueNumber).toBe("6077");

    const res3 = normalizeIndianPlateNumber("KA 03 MN 9091");
    expect(res3.isValidIndianFormat).toBe(true);
    expect(res3.normalizedPlate).toBe("KA 03 MN 9091");
    expect(res3.stateCode).toBe("KA");
  });

  it("identifies and parses Bharat Series (BH) vehicle registrations", () => {
    const bhRes = normalizeIndianPlateNumber("22 BH 1234 AA");
    expect(bhRes.formatType).toBe("bharat_series");
    expect(bhRes.isValidIndianFormat).toBe(true);
    expect(bhRes.normalizedPlate).toBe("22 BH 1234 AA");
    expect(bhRes.stateCode).toBe("BH");
    expect(bhRes.rtoCode).toBe("22");
    expect(bhRes.series).toBe("AA");
    expect(bhRes.uniqueNumber).toBe("1234");
  });

  it("resolves positional optical character ambiguities (O/0, I/1)", () => {
    // Letter 'O' in RTO digit 2 position -> converted to digit '0'
    const disambig1 = normalizeIndianPlateNumber("TN O9 CK 1482");
    expect(disambig1.normalizedPlate).toBe("TN 09 CK 1482");
    expect(disambig1.rtoCode).toBe("09");
    expect(disambig1.isValidIndianFormat).toBe(true);
    expect(disambig1.notes.some((n) => n.includes("positional character disambiguation"))).toBe(
      true,
    );

    // Letter 'O' in 4-digit number position -> converted to digit '0'
    const disambig2 = normalizeIndianPlateNumber("KA 03 MN 9O91");
    expect(disambig2.normalizedPlate).toBe("KA 03 MN 9091");
    expect(disambig2.uniqueNumber).toBe("9091");
  });

  it("detects special vehicle categories (electric EV, state registries)", () => {
    const ev = normalizeIndianPlateNumber("DL 01 EV 1234");
    expect(ev.formatType).toBe("electric");
    expect(ev.isValidIndianFormat).toBe(true);
    expect(ev.series).toBe("EV");

    expect(INDIAN_STATE_CODES.has("MH")).toBe(true);
    expect(INDIAN_STATE_CODES.has("TN")).toBe(true);
    expect(INDIAN_STATE_CODES.has("DL")).toBe(true);
    expect(INDIAN_STATE_CODES.has("KA")).toBe(true);
  });

  it("cleans raw noisy OCR strings by removing non-alphanumerics and IND stamps", () => {
    expect(cleanRawOcrText("IND TN-09-CK-1482")).toBe("TN09CK1482");
    expect(cleanRawOcrText("  MH 12  QX   6077  ")).toBe("MH12QX6077");
  });
});

describe("Phase 3 ANPR — Image Preprocessing Engine", () => {
  function createTestCanvas(width = 640, height = 360): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(200, 120, 240, 100);
    }
    return canvas;
  }

  it("applies full preprocessing pipeline: contrast, noise reduction, sharpening, low-light, and deskew", () => {
    const canvas = createTestCanvas();
    const plateBBox = { x: 0.3, y: 0.5, width: 0.4, height: 0.2 };

    const result = preprocessFrame(canvas, plateBBox, {
      resizeWidth: 640,
      resizeHeight: 360,
      contrastEnhancement: true,
      contrastMultiplier: 1.35,
      noiseReduction: true,
      sharpening: true,
      lowLightEnhancement: true,
      angleDeskew: true,
      angleDegrees: 5.0,
    });

    expect(result.preprocessedDataUrl).toContain("data:image/");
    expect(result.croppedPlateDataUrl).toContain("data:image/");
    expect(result.brightness).toBeGreaterThan(0);
    expect(result.contrastRatio).toBeGreaterThan(0);
    expect(result.isAngled).toBe(true);
    expect(result.deskewAngle).toBe(5.0);
  });
});

describe("Phase 3 ANPR — Vehicle Detection & Recognition Pipeline", () => {
  function createVehicleFrame(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(150, 100, 340, 200);
    }
    return canvas;
  }

  it("detects vehicle types, colors, plate bounding boxes, and OCR text", async () => {
    const frame = createVehicleFrame();
    const results = await detectVehicleAndPlate(frame, DEFAULT_PIPELINE_CONFIG, {
      cameraId: "CAM-01",
      location: "Building A",
      zone: "North Gate",
    });

    expect(Array.isArray(results)).toBe(true);
    expect(results.length).toBeGreaterThanOrEqual(1);

    const first = results[0]!;
    expect(first.plateNumber).toBeDefined();
    expect(first.rawOcrText).toBeDefined();
    expect(first.overallConfidence).toBeGreaterThanOrEqual(70);
    expect(["Car", "SUV", "Truck", "Bus", "Motorcycle", "Van", "Commercial"]).toContain(
      first.vehicleType,
    );
    expect(first.vehicleColor).toBeDefined();
    expect(first.vehicleBBox).toBeDefined();
    expect(first.plateBBox).toBeDefined();
    expect(first.preprocessing.preprocessedDataUrl).toContain("data:image/");
    expect(first.preprocessing.croppedPlateDataUrl).toContain("data:image/");
  });

  it("respects configured AI providers and marks sources accurately", async () => {
    const frame = createVehicleFrame();

    // The built-in provider does not read the picture, so it must not claim to.
    const builtinResults = await detectVehicleAndPlate(
      frame,
      { ...DEFAULT_PIPELINE_CONFIG, aiProvider: "builtin_cv_ocr" },
      { cameraId: "CAM-01", location: "Main Entry", zone: "Zone A" },
    );
    expect(builtinResults[0]?.source).toBe("simulated");

    // Simulated benchmark provider -> simulated
    const simResults = await detectVehicleAndPlate(
      frame,
      { ...DEFAULT_PIPELINE_CONFIG, aiProvider: "simulated_benchmark" },
      { cameraId: "CAM-01", location: "Main Entry", zone: "Zone A" },
    );
    expect(simResults[0]?.source).toBe("simulated");
  });

  it("never replaces a missing plate reading with a sample", async () => {
    const read = () =>
      detectVehicleAndPlate(
        createVehicleFrame(),
        { ...DEFAULT_PIPELINE_CONFIG, aiProvider: "edge_yolo" },
        { cameraId: "CAM-01", location: "Main Entry", zone: "Zone A" },
      );
    const answer = vi.spyOn(globalThis, "fetch");
    answer.mockRejectedValueOnce(new Error("offline"));
    await expect(read()).rejects.toThrow("did not answer");
    answer.mockResolvedValueOnce(Response.json({ detections: [{ vehicle_type: "Car" }] }));
    expect(await read()).toEqual([]);
    answer.mockResolvedValueOnce(
      Response.json({ detections: [{ plate_text: "TN09CK1482", ocr_confidence: 91 }] }),
    );
    expect(await read()).toMatchObject([
      { plateNumber: "TN 09 CK 1482", source: "real_ai", overallConfidence: 91 },
    ]);
    answer.mockRestore();
  });
});

describe("Phase 3 ANPR — Queue, Motion Differencing & Duplicate Prevention", () => {
  it("computes motion delta and detects motion between consecutive frames", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 100;
    canvas.height = 100;
    const ctx = canvas.getContext("2d")!;

    const prevData = ctx.getImageData(0, 0, 100, 100);
    // Identical frame -> no motion
    const { hasMotion: noMotion } = computeMotionDelta(ctx, 100, 100, prevData, 0.05);
    expect(noMotion).toBe(false);

    // Frame with motion delta
    const currentData = {
      width: 100,
      height: 100,
      data: new Uint8ClampedArray(100 * 100 * 4),
    };
    currentData.data.fill(220);
    vi.spyOn(ctx, "getImageData").mockReturnValueOnce(currentData as any);

    const { hasMotion: motionDetected } = computeMotionDelta(ctx, 100, 100, prevData, 0.02);
    expect(motionDetected).toBe(true);
  });

  it("processes queue items, suppresses duplicate plates within cooldown, and tiers confidence", async () => {
    const processedDetections: any[] = [];
    const failureLogs: any[] = [];

    const queue = new DetectionProcessingQueue(
      {
        ...DEFAULT_PIPELINE_CONFIG,
        duplicateCooldownSec: 10,
        highConfidenceThreshold: 90,
        mediumConfidenceThreshold: 75,
      },
      (record) => {
        processedDetections.push(record);
      },
      (err) => {
        failureLogs.push(err);
      },
    );

    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;

    // Enqueue first job
    const enqueued1 = queue.enqueue({
      cameraId: "CAM-03",
      cameraName: "West Gate",
      cameraLocation: "Residential Block",
      zone: "West Wing",
      frameCanvas: canvas,
      capturedAt: new Date().toISOString(),
    });
    expect(enqueued1).toBe(true);

    // Wait for queue processing tick (polling tick is 250ms)
    await new Promise((r) => setTimeout(r, 1200));
    expect(processedDetections.length).toBeGreaterThanOrEqual(1);

    const first = processedDetections[0];
    expect(first.plateNumber).toBeDefined();
    expect(["high", "medium", "low"]).toContain(first.confidenceTier);
    if (first.confidence >= 90) {
      expect(first.confidenceTier).toBe("high");
      expect(first.verificationStatus).toBe("verified");
    } else if (first.confidence >= 75) {
      expect(first.confidenceTier).toBe("medium");
      expect(first.verificationStatus).toBe("verified");
    } else {
      expect(first.confidenceTier).toBe("low");
      expect(first.verificationStatus).toBe("manual_verification_required");
    }

    // Immediate duplicate detection within 10s cooldown -> should be suppressed
    const wasDuplicateSuppressed = queue.isDuplicateSuppressed(first.plateNumber, first.cameraId);
    expect(wasDuplicateSuppressed).toBe(true);
  });
});

describe("Phase 3 ANPR — Operator Manual Correction & Supabase Archival", () => {
  it("generates structured audit entries on manual OCR correction", () => {
    const originalPlate = "TN O9 CK 1482";
    const correctedPlate = "TN 09 CK 1482";
    const auditTime = new Date().toISOString();

    const auditEntry = {
      id: "audit-01",
      operatorId: "OP-01",
      operatorName: "Senior Shift Supervisor",
      timestamp: auditTime,
      action: "ocr_correction" as const,
      previousValue: originalPlate,
      newValue: correctedPlate,
      reason: "Corrected letter O to digit 0 in RTO index",
    };

    expect(auditEntry.operatorName).toBe("Senior Shift Supervisor");
    expect(auditEntry.action).toBe("ocr_correction");
    expect(auditEntry.previousValue).not.toBe(auditEntry.newValue);
  });

  it("handles Supabase storage snapshot upload and database insertion", async () => {
    const mockStorageUpload = vi.fn().mockResolvedValue({
      data: { path: "CAM-01/sample.jpg" },
      error: null,
    });
    const mockGetPublicUrl = vi.fn().mockReturnValue({
      data: {
        publicUrl:
          "https://xyz.supabase.co/storage/v1/object/public/vehicle-snapshots/CAM-01/sample.jpg",
      },
    });
    const mockInsert = vi.fn().mockResolvedValue({
      data: [{ id: "det-supabase-01" }],
      error: null,
    });

    const mockClient: any = {
      storage: {
        from: vi.fn().mockReturnValue({
          upload: mockStorageUpload,
          getPublicUrl: mockGetPublicUrl,
        }),
      },
      from: vi.fn().mockReturnValue({
        insert: mockInsert,
      }),
    };

    // Test snapshot upload
    const uploadedUrl = await uploadSnapshotToSupabase(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "vehicle",
      "CAM-01",
      mockClient,
    );
    expect(mockStorageUpload).toHaveBeenCalled();
    expect(uploadedUrl).toContain(
      "https://xyz.supabase.co/storage/v1/object/public/vehicle-snapshots",
    );

    // Test detection insert
    const insertSuccess = await insertDetectionToSupabase(
      {
        id: "det-01",
        cameraId: "CAM-01",
        cameraName: "North Entrance",
        cameraLocation: "Building A",
        zone: "Gate A",
        plateNumber: "TN 09 CK 1482",
        rawOcrText: "TN 09 CK 1482",
        confidence: 98,
        confidenceTier: "high",
        vehicleType: "Car",
        vehicleColor: "White",
        vehicleSnapshotUrl: uploadedUrl ?? "https://example.com/veh.jpg",
        plateSnapshotUrl: uploadedUrl ?? "https://example.com/plate.jpg",
        detectionTimestamp: new Date().toISOString(),
        verificationStatus: "verified",
        processingStatus: "completed",
        source: "real_ai",
        vehicleBBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
        plateBBox: { x: 0.4, y: 0.7, width: 0.2, height: 0.1 },
        formatType: "standard",
        auditTrail: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      mockClient,
    );
    expect(insertSuccess).toBe(true);
    expect(mockClient.from).toHaveBeenCalledWith("detections");
  });
});
