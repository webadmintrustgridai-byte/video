// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Intelligent Vehicle Tagging & Profiling Engine
// ============================================================================

import { getSupabaseClient } from "./supabase-client";
import type { DetectionRecord } from "./anpr-types";
import { auditService } from "./audit-service";
import { googleSheetsSync } from "./google-sheets-sync-service";
import type { BlacklistRecord, VehicleMovementRecord, VehicleRecord } from "./registry-types";

export type VehicleTypeTag =
  "Sedan" | "SUV" | "Hatchback" | "Truck" | "Bus" | "Motorcycle" | "Van" | "Commercial Vehicle";

export type VehicleColorTag =
  "White" | "Black" | "Silver" | "Grey" | "Red" | "Blue" | "Green" | "Other";

export type VehicleCategoryTag =
  | "Registered"
  | "Resident"
  | "Employee"
  | "Visitor"
  | "VIP"
  | "Delivery"
  | "Contractor"
  | "Commercial"
  | "Unregistered"
  | "Blacklisted";

export type VehicleActivityTag =
  | "Frequent Visitor"
  | "First-Time Visitor"
  | "Daily Visitor"
  | "Regular Employee"
  | "Long-Stay Vehicle"
  | "Overstay Vehicle"
  | "Recently Detected"
  | "Inactive Vehicle";

export type SecurityTag =
  "Authorized" | "Unauthorized" | "Under Review" | "Blacklisted" | "Security Alert";

export type IntelligentTag =
  VehicleTypeTag | VehicleColorTag | VehicleCategoryTag | VehicleActivityTag | SecurityTag | string;

export interface VehicleIntelligenceProfile {
  plateNumber: string;
  normalizedPlate: string;
  vehicleType: string;
  vehicleColor: string;
  category: string;
  frequencyOfVisits: number;
  averageStayDurationMinutes: number;
  averageStayFormatted: string;
  lastSeen: string;
  assignedTags: IntelligentTag[];
  manualTags: string[];
  securityStatus: SecurityTag;
  ownerName?: string | undefined;
  department?: string | undefined;
}

const TAG_STORAGE_KEY = "gatewatch_vehicle_tags_v7";

export class VehicleTaggingEngine {
  private manualTagsByPlate: Record<string, string[]> = {};

  constructor() {
    this.loadManualTags();
  }

  /** Tags from the shared database. */
  public replaceManualTags(tags: Record<string, string[]>) {
    this.manualTagsByPlate = { ...tags };
  }

  public onTagsChanged: ((tags: Record<string, string[]>) => void) | null = null;

  private loadManualTags() {
    if (typeof window === "undefined" || getSupabaseClient()) return;
    try {
      const raw = localStorage.getItem(TAG_STORAGE_KEY);
      if (raw) {
        this.manualTagsByPlate = JSON.parse(raw);
      }
    } catch {
      // Ignore parse failure
    }
  }

  private saveManualTags() {
    this.onTagsChanged?.({ ...this.manualTagsByPlate });
    if (typeof window === "undefined" || getSupabaseClient()) return;
    try {
      localStorage.setItem(TAG_STORAGE_KEY, JSON.stringify(this.manualTagsByPlate));
    } catch {
      // Ignore quota failure
    }
  }

  /**
   * Computes multi-dimensional intelligent tags for a given vehicle plate.
   */
  public generateProfile(
    plateOrParams:
      | string
      | {
          plateNumber: string;
          registryRecord?: VehicleRecord | undefined;
          blacklistRecord?: BlacklistRecord | undefined;
          visits?: VehicleMovementRecord[];
          latestDetection?: DetectionRecord | undefined;
        },
    sources?: {
      vehicles?: VehicleRecord[];
      visits?: VehicleMovementRecord[];
      alerts?: any[];
      blacklist?: BlacklistRecord[];
    },
  ): VehicleIntelligenceProfile {
    let plateNumber: string;
    let registryRecord: VehicleRecord | undefined;
    let blacklistRecord: BlacklistRecord | undefined;
    let visits: VehicleMovementRecord[] = [];
    let latestDetection: DetectionRecord | undefined;

    if (typeof plateOrParams === "string") {
      plateNumber = plateOrParams;
      const compact = plateNumber.replace(/\s+/g, "").toUpperCase();
      registryRecord = sources?.vehicles?.find(
        (v) =>
          v.registrationNumber.replace(/\s+/g, "").toUpperCase() === compact ||
          v.normalizedPlate.replace(/\s+/g, "").toUpperCase() === compact,
      );
      blacklistRecord = sources?.blacklist?.find(
        (b) =>
          b.normalizedPlate?.replace(/\s+/g, "").toUpperCase() === compact ||
          b.vehicleNumber?.replace(/\s+/g, "").toUpperCase() === compact,
      );
      visits = sources?.visits || [];
    } else {
      plateNumber = plateOrParams.plateNumber;
      registryRecord = plateOrParams.registryRecord;
      blacklistRecord = plateOrParams.blacklistRecord;
      visits = plateOrParams.visits || [];
      latestDetection = plateOrParams.latestDetection;
    }

    const cleanPlate = (plateNumber || "").trim().toUpperCase();
    const compactPlate = cleanPlate.replace(/\s+/g, "");

    // 1. Vehicle Type & Color Resolution
    const vehicleType =
      registryRecord?.vehicleType ||
      latestDetection?.vehicleType ||
      visits[0]?.vehicleType ||
      "Car";
    const vehicleColor =
      registryRecord?.vehicleColor ||
      latestDetection?.vehicleColor ||
      visits[0]?.vehicleColor ||
      "Unknown";

    // 2. Category Resolution
    const category = registryRecord
      ? registryRecord.vehicleCategory
      : blacklistRecord
        ? "Blacklisted"
        : "Unregistered";

    // 3. Historical Metrics Calculation
    const vehicleVisits = visits.filter(
      (v) =>
        v.plateNumber.replace(/\s+/g, "") === compactPlate ||
        v.normalizedPlate.replace(/\s+/g, "") === compactPlate,
    );

    const frequencyOfVisits = vehicleVisits.length;

    let totalDuration = 0;
    let completedCount = 0;
    for (const v of vehicleVisits) {
      if (v.durationMinutes && v.durationMinutes > 0) {
        totalDuration += v.durationMinutes;
        completedCount++;
      }
    }

    const averageStayDurationMinutes =
      completedCount > 0 ? Math.round(totalDuration / completedCount) : 0;
    const avgH = Math.floor(averageStayDurationMinutes / 60);
    const avgM = averageStayDurationMinutes % 60;
    const averageStayFormatted = avgH > 0 ? `${avgH}h ${avgM}m` : `${avgM}m`;

    const lastSeen =
      latestDetection?.detectionTimestamp ||
      vehicleVisits[0]?.exitTimestamp ||
      vehicleVisits[0]?.entryTimestamp ||
      new Date().toISOString();

    // 4. Tag Generation Across All Dimensions
    const tags = new Set<string>();

    // Dimension A: Vehicle Type Tag
    tags.add(vehicleType);

    // Dimension B: Vehicle Color Tag
    if (vehicleColor && vehicleColor !== "Unknown") {
      tags.add(vehicleColor);
    }

    // Dimension C: Vehicle Category Tag
    if (registryRecord) {
      tags.add("Registered");
      tags.add(registryRecord.vehicleCategory);
    } else if (blacklistRecord) {
      tags.add("Blacklisted");
    } else {
      tags.add("Unregistered");
    }

    // Dimension D: Vehicle Activity Tag
    if (frequencyOfVisits >= 5) {
      tags.add("Frequent Visitor");
    } else if (frequencyOfVisits === 1) {
      tags.add("First-Time Visitor");
    }

    if (registryRecord?.vehicleCategory === "Employee") {
      tags.add("Regular Employee");
    }

    // Check visit dates for Daily Visitor pattern (visited on >= 3 distinct calendar days)
    const distinctDays = new Set(
      vehicleVisits.map((v) => (v.entryTimestamp || "").slice(0, 10)).filter(Boolean),
    );
    if (distinctDays.size >= 3) {
      tags.add("Daily Visitor");
    }

    // Check Dwell Times
    if (
      averageStayDurationMinutes > 720 ||
      vehicleVisits.some((v) => (v.durationMinutes || 0) > 720)
    ) {
      tags.add("Overstay Vehicle");
    } else if (
      averageStayDurationMinutes > 300 ||
      vehicleVisits.some((v) => (v.durationMinutes || 0) > 300)
    ) {
      tags.add("Long-Stay Vehicle");
    }

    // Recency Tags
    const diffHours = (Date.now() - new Date(lastSeen).getTime()) / 3600000;
    if (diffHours <= 1) {
      tags.add("Recently Detected");
    } else if (diffHours > 720) {
      // 30 days = 720 hours
      tags.add("Inactive Vehicle");
    }

    // Dimension E: Security Status
    let securityStatus: SecurityTag = "Authorized";
    if (blacklistRecord && blacklistRecord.status === "ACTIVE") {
      securityStatus = "Blacklisted";
      tags.add("Blacklisted");
      tags.add("Security Alert");
    } else if (!registryRecord) {
      securityStatus = "Under Review";
      tags.add("Under Review");
    } else if (registryRecord.status === "Suspended") {
      securityStatus = "Unauthorized";
      tags.add("Unauthorized");
    } else {
      securityStatus = "Authorized";
      tags.add("Authorized");
    }

    // Incorporate Manual Tags assigned by Operators
    const customManual = this.manualTagsByPlate[compactPlate] || [];
    customManual.forEach((t) => tags.add(t));

    const assignedTags = Array.from(tags);

    return {
      plateNumber: cleanPlate,
      normalizedPlate: cleanPlate,
      vehicleType,
      vehicleColor,
      category,
      frequencyOfVisits,
      averageStayDurationMinutes,
      averageStayFormatted,
      lastSeen,
      assignedTags,
      manualTags: customManual,
      securityStatus,
      ownerName: registryRecord?.ownerName,
      department: registryRecord?.departmentOrFlat,
    };
  }

  /**
   * Adds or removes a manual tag for a vehicle plate (with audit trail)
   */
  public async setManualTags(
    plateNumber: string,
    tags: string[],
    actor: { userId: string; userName: string; userRole: any },
  ): Promise<void> {
    const compact = plateNumber.replace(/\s+/g, "").toUpperCase();
    const prev = this.manualTagsByPlate[compact] || [];
    this.manualTagsByPlate[compact] = tags;
    this.saveManualTags();

    // Record immutable audit log
    try {
      await auditService.log({
        userId: actor.userId,
        userName: actor.userName,
        userRole: actor.userRole,
        action: "PLATE_CORRECTION",
        category: "VEHICLE",
        entity: "VEHICLE_TAGS",
        entityId: plateNumber,
        previousValue: { manualTags: prev },
        newValue: { manualTags: tags },
        summary: `Updated intelligent vehicle tags for ${plateNumber}: [${tags.join(", ")}]`,
      });
    } catch {
      // Ignore
    }

    // Trigger sync to Google Sheets VEHICLE_TAGS
    googleSheetsSync.syncVehicleTags({
      vehicleNumber: plateNumber,
      vehicleType: "Vehicle",
      vehicleColor: "Unknown",
      vehicleCategory: "General",
      frequencyOfVisits: 1,
      averageStayDuration: "0m",
      lastSeen: new Date().toISOString(),
      assignedTags: tags,
    });
  }

  /**
   * Multi-tag filter matching
   */
  public matchesTags(profile: VehicleIntelligenceProfile, filterTags: string[]): boolean {
    if (!filterTags || filterTags.length === 0) return true;
    return filterTags.every((req) =>
      profile.assignedTags.some((t) => t.toLowerCase() === req.toLowerCase()),
    );
  }
}

export const vehicleTaggingEngine = new VehicleTaggingEngine();
