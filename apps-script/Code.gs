/**
 * Gatewatch ANPR & Video Intelligence Platform (v5.0.0)
 * Consolidated 5-Tab Google Sheets + Apps Script (.gs) Storage Engine
 *
 * SPREADSHEET NAME: ANPR_VEHICLE_MONITORING_DATABASE
 *
 * Clean 5-Tab Architecture (Zero Tab Clutter — 100% Data Preserved):
 *   1. VEHICLES            - Master registry + AI/visit tags + Blacklist BOLO details
 *   2. VEHICLE_MOVEMENTS   - Ingress/Egress visits + Live Currently Inside + ANPR Detections
 *   3. VIDEO_EVIDENCE      - Mobile PWA videos, photos, GPS, remarks & Google Drive links
 *   4. CAMERAS_AND_GATES   - CCTV stream inventory + Live health telemetry + Barrier gates
 *   5. SECURITY_AND_ALERTS - Perimeter security alerts + Camera alerts + Operator audit trail
 *
 * Internal Apps Script (.gs) ScriptProperties Stores (No Extra Tabs Needed):
 *   - DAILY_REPORTS_STORE     - Daily KPI report aggregates (getDailyReport / syncDailyReport)
 *   - WEEKLY_REPORTS_STORE    - Weekly traffic trend aggregates (getWeeklyReport / syncWeeklyReport)
 *   - CURRENTLY_PARKED_STORE  - Live parked vehicle snapshot mirror (getCurrentlyParked)
 *   - CAMERA_HEALTH_STORE     - Rolling camera heartbeat history (getHealthLogs / recordHeartbeat)
 *   - SYSTEM_LOGS_STORE       - Sync & execution diagnostic logs (getSystemLogs)
 *
 * Running initializeDatabase() (or hitting ?action=health / ?action=cleanupTabs)
 * automatically migrates any existing rows from legacy tabs and removes all unwanted tabs
 * (including Sheet1 and the old 16-tab extras).
 */

const SHEET_NAMES = {
  VEHICLES: "VEHICLES",
  VEHICLE_MOVEMENTS: "VEHICLE_MOVEMENTS",
  VIDEO_EVIDENCE: "VIDEO_EVIDENCE",
  CAMERAS_AND_GATES: "CAMERAS_AND_GATES",
  SECURITY_AND_ALERTS: "SECURITY_AND_ALERTS",
};

const ORDERED_CORE_TABS = [
  SHEET_NAMES.VEHICLES,
  SHEET_NAMES.VEHICLE_MOVEMENTS,
  SHEET_NAMES.VIDEO_EVIDENCE,
  SHEET_NAMES.CAMERAS_AND_GATES,
  SHEET_NAMES.SECURITY_AND_ALERTS,
];

// Legacy / unwanted sheet names that are migrated into the 5 core tabs and then removed
const LEGACY_UNWANTED_TABS = [
  "Sheet1",
  "Sheet2",
  "VEHICLE_MASTER",
  "VEHICLE_DETECTIONS",
  "DAILY_INGRESS_EGRESS",
  "CURRENTLY_PARKED",
  "DAILY_REPORT",
  "WEEKLY_REPORT",
  "VEHICLE_TAGS",
  "SYSTEM_LOGS",
  "Cameras",
  "CameraHealthLogs",
  "CameraAlerts",
  "BLACKLIST",
  "SECURITY_ALERTS",
  "BARRIER_GATES",
  "SECURITY_AUDIT",
];

const DRIVE_EVIDENCE_FOLDER_NAME = "Gatewatch_Video_Evidence";
const SCHEMA_CLEANUP_PROP = "GATEWATCH_SCHEMA_V5_CLEANED";

const SCRIPT_STORES = {
  DAILY_REPORTS: "GW_DAILY_REPORTS",
  WEEKLY_REPORTS: "GW_WEEKLY_REPORTS",
  CURRENTLY_PARKED: "GW_CURRENTLY_PARKED",
  CAMERA_HEALTH: "GW_CAMERA_HEALTH",
  SYSTEM_LOGS: "GW_SYSTEM_LOGS",
};

/**
 * Authorized Collaborators & Security Notification Recipients
 */
const AUTHORIZED_COLLABORATORS = [
  "poojasri.trustgrid@gmail.com",
];

// 1. VEHICLES Headers (24 cols: Master + Tags + Blacklist)
const VEHICLES_HEADERS = [
  "Vehicle_ID",
  "Registration_Number",
  "Normalized_Plate",
  "Owner_Name",
  "Contact_Number",
  "Vehicle_Category",
  "Vehicle_Type",
  "Vehicle_Color",
  "Department",
  "Registration_Date",
  "Authorization_Status",
  "Frequency_Of_Visits",
  "Average_Stay_Duration",
  "Last_Seen",
  "Assigned_Tags",
  "Blacklist_ID",
  "Blacklist_Status",
  "Threat_Level",
  "Blacklist_Reason",
  "Added_By",
  "Added_Date",
  "Supporting_Evidence",
  "Created_At",
  "Updated_At",
];

// 2. VEHICLE_MOVEMENTS Headers (21 cols: Movements + Currently Parked + ANPR Detections)
const VEHICLE_MOVEMENTS_HEADERS = [
  "Record_ID",
  "Record_Type",
  "Date",
  "Vehicle_Number",
  "Vehicle_Type",
  "Vehicle_Color",
  "Vehicle_Category",
  "Entry_Time",
  "Entry_Camera",
  "Exit_Time",
  "Exit_Camera",
  "Total_Stay_Duration",
  "Visit_Status",
  "Parking_Status",
  "Camera_ID",
  "Camera_Location",
  "OCR_Confidence",
  "Vehicle_Snapshot_URL",
  "Number_Plate_Snapshot_URL",
  "Verification_Status",
  "Last_Updated",
];

// 3. VIDEO_EVIDENCE Headers (21 cols: Mobile Capture PWA + CCTV Clips + Drive Backup)
const VIDEO_EVIDENCE_HEADERS = [
  "Evidence_ID",
  "Captured_Date",
  "Captured_Time",
  "Captured_At",
  "Media_Type",
  "Source_Type",
  "Title",
  "Vehicle_Number",
  "Gate_ID",
  "Gate_Name",
  "Camera_ID",
  "Camera_Name",
  "Incident_Category",
  "Location",
  "GPS_Coordinates",
  "Operator_Name",
  "Notes",
  "Incident_Remarks",
  "Sync_Status",
  "Drive_File_ID",
  "Media_URL",
];

// 4. CAMERAS_AND_GATES Headers (32 cols: Cameras + Live Health Telemetry + Barrier Gates)
const CAMERAS_AND_GATES_HEADERS = [
  "id",
  "Asset_Type",
  "cameraId",
  "name",
  "location",
  "zone",
  "ipAddress",
  "streamType",
  "streamUrl",
  "rtspSourceUrl",
  "gatewayProtocol",
  "resolution",
  "fps",
  "direction",
  "status",
  "enabled",
  "installationDate",
  "lastHeartbeat",
  "description",
  "previewImage",
  "Live_FPS",
  "Latency_Ms",
  "Uptime_Percent",
  "Connection_Failures",
  "Reconnection_Count",
  "Gate_Mode",
  "Real_Hardware",
  "Hardware_Confirmed",
  "Last_Action",
  "Last_Action_By",
  "Created_At",
  "Updated_At",
];

// 5. SECURITY_AND_ALERTS Headers (25 cols: Security Alerts + Camera Alerts + Security Audit)
const SECURITY_AND_ALERTS_HEADERS = [
  "Record_ID",
  "Record_Category",
  "Severity_Or_Threat",
  "Event_Or_Action",
  "Vehicle_Number",
  "Reason_Or_Summary",
  "Camera_ID",
  "Camera_Name",
  "Location",
  "Zone",
  "Timestamp",
  "Status",
  "Acknowledged",
  "Acknowledged_By",
  "Acknowledged_At",
  "Resolved_By",
  "Resolved_At",
  "Resolution_Notes",
  "Barrier_Action",
  "Operator_ID",
  "Operator_Name",
  "Target_Type",
  "Target_ID",
  "Snapshot_URL",
  "Details_JSON",
];

const MAX_MOVEMENT_ROWS = 8000;
const MAX_VIDEO_EVIDENCE_ROWS = 3000;
const MAX_SECURITY_ROWS = 6000;

/**
 * Idempotent Database Initializer & Unwanted Tab Cleaner
 * Creates the 5 consolidated sheets, migrates any data from old tabs,
 * deletes all unwanted/legacy tabs (including Sheet1), and orders tabs 1..5.
 */
function initializeDatabase() {
  const ss = getSpreadsheet_();

  ensureSheet_(ss, SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);

  const cleanupSummary = migrateAndRemoveUnwantedTabs_(ss);
  orderCoreTabs_(ss);
  shareWithCollaborators_(ss);

  try {
    PropertiesService.getScriptProperties().setProperty(SCHEMA_CLEANUP_PROP, "true");
  } catch (_propErr) {
    // Non-fatal
  }

  return {
    ok: true,
    version: "5.0.0",
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    collaborators: AUTHORIZED_COLLABORATORS,
    activeSheets: ORDERED_CORE_TABS,
    migratedRecords: cleanupSummary.migratedRecords,
    removedUnwantedTabs: cleanupSummary.removedTabs,
  };
}

/**
 * Standalone function you can run anytime from the Apps Script Editor
 * to migrate & remove any unwanted tabs.
 */
function cleanupUnwantedTabs() {
  return initializeDatabase();
}

function ensureCleanSchemaOnce_() {
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(SCHEMA_CLEANUP_PROP) !== "true") {
      initializeDatabase();
    }
  } catch (_err) {
    // Ignore auto-migration lock errors
  }
}

/**
 * Migrates all rows from legacy 16-tab layout into the 5 core tabs + .gs ScriptProperties,
 * then deletes all unwanted tabs (including Sheet1 and any blank non-core sheets).
 */
function migrateAndRemoveUnwantedTabs_(ss) {
  let migratedRecords = 0;
  const removedTabs = [];

  // 1. Migrate VEHICLE_MASTER -> VEHICLES
  const oldMaster = readExistingSheetObjects_(ss, "VEHICLE_MASTER");
  oldMaster.forEach(function (r) {
    if (r.Registration_Number || r.Vehicle_ID) {
      handleSyncVehicleMaster_({
        vehicleId: r.Vehicle_ID,
        registrationNumber: r.Registration_Number,
        ownerName: r.Owner_Name,
        contactNumber: r.Contact_Number,
        vehicleCategory: r.Vehicle_Category,
        vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color,
        department: r.Department,
        registrationDate: r.Registration_Date,
        authorizationStatus: r.Authorization_Status,
        createdAt: r.Created_At,
      });
      migratedRecords++;
    }
  });

  // 2. Migrate VEHICLE_TAGS -> VEHICLES
  const oldTags = readExistingSheetObjects_(ss, "VEHICLE_TAGS");
  oldTags.forEach(function (r) {
    if (r.Vehicle_Number) {
      handleSyncVehicleTags_({
        vehicleNumber: r.Vehicle_Number,
        vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color,
        vehicleCategory: r.Vehicle_Category,
        frequencyOfVisits: Number(r.Frequency_Of_Visits || 1),
        averageStayDuration: r.Average_Stay_Duration,
        lastSeen: r.Last_Seen,
        assignedTags: r.Assigned_Tags,
      });
      migratedRecords++;
    }
  });

  // 3. Migrate BLACKLIST -> VEHICLES
  const oldBlacklist = readExistingSheetObjects_(ss, "BLACKLIST");
  oldBlacklist.forEach(function (r) {
    if (r.Vehicle_Number || r.Blacklist_ID) {
      handleSyncBlacklist_({
        id: r.Blacklist_ID,
        vehicleNumber: r.Vehicle_Number,
        normalizedPlate: r.Normalized_Plate,
        threatLevel: r.Threat_Level,
        reason: r.Reason,
        addedBy: r.Added_By,
        addedDate: r.Added_Date,
        status: r.Status,
        supportingEvidence: r.Supporting_Evidence,
        createdAt: r.Created_At,
        updatedAt: r.Updated_At,
      });
      migratedRecords++;
    }
  });

  // 4. Migrate DAILY_INGRESS_EGRESS -> VEHICLE_MOVEMENTS
  const oldMovements = readExistingSheetObjects_(ss, "DAILY_INGRESS_EGRESS");
  oldMovements.forEach(function (r) {
    if (r.Record_ID || r.Vehicle_Number) {
      handleSyncMovement_({
        id: r.Record_ID || "MOV-MIG-" + Date.now().toString(36) + "-" + migratedRecords,
        date: r.Date,
        vehicleNumber: r.Vehicle_Number,
        vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color,
        vehicleCategory: r.Vehicle_Category,
        entryTime: r.Entry_Time,
        entryCamera: r.Entry_Camera,
        exitTime: r.Exit_Time,
        exitCamera: r.Exit_Camera,
        totalStayDuration: r.Total_Stay_Duration,
        visitStatus: r.Visit_Status,
        verificationStatus: r.Verification_Status,
      });
      migratedRecords++;
    }
  });

  // 5. Migrate CURRENTLY_PARKED -> VEHICLE_MOVEMENTS + ScriptProperties
  const oldParked = readExistingSheetObjects_(ss, "CURRENTLY_PARKED");
  if (oldParked.length > 0) {
    const mappedParked = oldParked
      .filter(function (r) {
        return Boolean(r.Vehicle_Number);
      })
      .map(function (r) {
        return {
          vehicleNumber: r.Vehicle_Number,
          vehicleType: r.Vehicle_Type,
          vehicleColor: r.Vehicle_Color,
          vehicleCategory: r.Vehicle_Category,
          entryDate: r.Entry_Date,
          entryTime: r.Entry_Time,
          entryCamera: r.Entry_Camera,
          totalStayDuration: r.Total_Stay_Duration,
          parkingStatus: r.Parking_Status || "ACTIVE",
        };
      });
    if (mappedParked.length > 0) {
      handleSyncCurrentlyParked_(mappedParked);
      migratedRecords += mappedParked.length;
    }
  }

  // 6. Migrate VEHICLE_DETECTIONS -> VEHICLE_MOVEMENTS
  const oldDetections = readExistingSheetObjects_(ss, "VEHICLE_DETECTIONS");
  oldDetections.forEach(function (r) {
    if (r.Detection_ID || r.Registration_Number) {
      handleSyncDetection_({
        id: r.Detection_ID || "DET-MIG-" + Date.now().toString(36) + "-" + migratedRecords,
        detectionDate: r.Detection_Date,
        detectionTime: r.Detection_Time,
        cameraId: r.Camera_ID,
        cameraLocation: r.Camera_Location,
        plateNumber: r.Registration_Number,
        vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color,
        confidence: r.OCR_Confidence,
        vehicleSnapshotUrl: r.Vehicle_Snapshot_URL,
        plateSnapshotUrl: r.Number_Plate_Snapshot_URL,
        verificationStatus: r.Verification_Status,
      });
      migratedRecords++;
    }
  });

  // 7. Migrate Cameras -> CAMERAS_AND_GATES
  const oldCameras = readExistingSheetObjects_(ss, "Cameras");
  oldCameras.forEach(function (r) {
    if (r.id || r.cameraId || r.name) {
      handleCreateCamera_(r);
      migratedRecords++;
    }
  });

  // 8. Migrate CameraHealthLogs -> CAMERAS_AND_GATES + ScriptProperties
  const oldHealth = readExistingSheetObjects_(ss, "CameraHealthLogs");
  if (oldHealth.length > 0) {
    handleRecordHeartbeat_(oldHealth.slice(-100));
    migratedRecords += Math.min(oldHealth.length, 100);
  }

  // 9. Migrate BARRIER_GATES -> CAMERAS_AND_GATES
  const oldGates = readExistingSheetObjects_(ss, "BARRIER_GATES");
  oldGates.forEach(function (r) {
    if (r.Gate_ID) {
      handleSyncBarrierGate_({
        gateId: r.Gate_ID,
        name: r.Gate_Name,
        cameraId: r.Camera_ID,
        direction: r.Direction,
        status: r.Status,
        mode: r.Mode,
        isRealHardware: r.Real_Hardware === true || String(r.Real_Hardware).toLowerCase() === "true",
        hardwareConfirmed:
          r.Hardware_Confirmed === true || String(r.Hardware_Confirmed).toLowerCase() === "true",
        lastAction: r.Last_Action,
        lastActionBy: r.Last_Action_By,
        lastActionAt: r.Last_Action_At,
      });
      migratedRecords++;
    }
  });

  // 10. Migrate SECURITY_ALERTS -> SECURITY_AND_ALERTS
  const oldSecAlerts = readExistingSheetObjects_(ss, "SECURITY_ALERTS");
  oldSecAlerts.forEach(function (r) {
    if (r.Alert_ID || r.Vehicle_Number) {
      handleSyncSecurityAlert_({
        id: r.Alert_ID,
        vehicleNumber: r.Vehicle_Number,
        threatLevel: r.Threat_Level,
        reason: r.Reason,
        cameraId: r.Camera_ID,
        cameraName: r.Camera_Name,
        location: r.Location,
        zone: r.Zone,
        detectionTimestamp: r.Detection_Timestamp,
        status: r.Status,
        acknowledgedBy: r.Acknowledged_By,
        acknowledgedAt: r.Acknowledged_At,
        resolvedBy: r.Resolved_By,
        resolvedAt: r.Resolved_At,
        resolutionNotes: r.Resolution_Notes,
        barrierActionTaken: r.Barrier_Action,
        snapshotUrl: r.Snapshot_URL,
        createdAt: r.Created_At,
      });
      migratedRecords++;
    }
  });

  // 11. Migrate CameraAlerts -> SECURITY_AND_ALERTS
  const oldCamAlerts = readExistingSheetObjects_(ss, "CameraAlerts");
  oldCamAlerts.forEach(function (r) {
    if (r.id || r.cameraId) {
      handleRecordAlert_({
        id: r.id,
        cameraId: r.cameraId,
        cameraName: r.cameraName,
        zone: r.zone,
        severity: r.severity,
        eventType: r.eventType,
        message: r.message,
        acknowledged: r.acknowledged === true || String(r.acknowledged).toLowerCase() === "true",
        createdAt: r.createdAt,
      });
      migratedRecords++;
    }
  });

  // 12. Migrate SECURITY_AUDIT -> SECURITY_AND_ALERTS
  const oldAudits = readExistingSheetObjects_(ss, "SECURITY_AUDIT");
  oldAudits.forEach(function (r) {
    if (r.Audit_ID || r.Action) {
      handleSyncSecurityAudit_({
        id: r.Audit_ID,
        timestamp: r.Timestamp,
        operatorId: r.Operator_ID,
        operatorName: r.Operator_Name,
        action: r.Action,
        targetType: r.Target_Type,
        targetId: r.Target_ID,
        summary: r.Summary,
        details: r.Details_JSON,
      });
      migratedRecords++;
    }
  });

  // 13. Migrate DAILY_REPORT, WEEKLY_REPORT, SYSTEM_LOGS -> .gs ScriptProperties
  const oldDaily = readExistingSheetObjects_(ss, "DAILY_REPORT");
  oldDaily.forEach(function (r) {
    if (r.Report_Date) {
      handleSyncDailyReport_({
        reportDate: String(r.Report_Date),
        totalEntries: Number(r.Total_Entries || 0),
        totalExits: Number(r.Total_Exits || 0),
        currentlyParked: Number(r.Currently_Parked || 0),
        registeredVehicles: Number(r.Registered_Vehicles || 0),
        visitorVehicles: Number(r.Visitor_Vehicles || 0),
        unregisteredVehicles: Number(r.Unregistered_Vehicles || 0),
        blacklistedDetections: Number(r.Blacklisted_Detections || 0),
        averageStayDuration: String(r.Average_Stay_Duration || "0m"),
        maximumStayDuration: String(r.Maximum_Stay_Duration || "0m"),
        minimumStayDuration: String(r.Minimum_Stay_Duration || "0m"),
      });
      migratedRecords++;
    }
  });

  const oldWeekly = readExistingSheetObjects_(ss, "WEEKLY_REPORT");
  oldWeekly.forEach(function (r) {
    if (r.Week_Start_Date) {
      handleSyncWeeklyReport_({
        weekStartDate: String(r.Week_Start_Date),
        weekEndDate: String(r.Week_End_Date || ""),
        totalEntries: Number(r.Total_Entries || 0),
        totalExits: Number(r.Total_Exits || 0),
        averageDailyTraffic: Number(r.Average_Daily_Traffic || 0),
        totalUniqueVehicles: Number(r.Total_Unique_Vehicles || 0),
        averageStayDuration: String(r.Average_Stay_Duration || "0m"),
        maximumStayDuration: String(r.Maximum_Stay_Duration || "0m"),
        totalVisitorVehicles: Number(r.Total_Visitor_Vehicles || 0),
        totalBlacklistIncidents: Number(r.Total_Blacklist_Incidents || 0),
      });
      migratedRecords++;
    }
  });

  const oldSysLogs = readExistingSheetObjects_(ss, "SYSTEM_LOGS");
  if (oldSysLogs.length > 0) {
    const existingLogs = loadJsonStore_(SCRIPT_STORES.SYSTEM_LOGS);
    const mergedLogs = existingLogs.concat(oldSysLogs.slice(-60));
    saveJsonStore_(SCRIPT_STORES.SYSTEM_LOGS, mergedLogs, 80);
  }

  // 14. Delete all unwanted / legacy sheets & empty non-core sheets
  const allSheets = ss.getSheets();
  allSheets.forEach(function (sheet) {
    const name = sheet.getName();
    if (ORDERED_CORE_TABS.indexOf(name) !== -1) {
      return; // Keep the 5 core tabs
    }
    const isKnownUnwanted = LEGACY_UNWANTED_TABS.indexOf(name) !== -1;
    const isEmptyExtraSheet = sheet.getLastRow() === 0;
    if ((isKnownUnwanted || isEmptyExtraSheet) && ss.getSheets().length > ORDERED_CORE_TABS.length) {
      try {
        ss.deleteSheet(sheet);
        removedTabs.push(name);
      } catch (_delErr) {
        // Ignore if protected
      }
    }
  });

  return { migratedRecords: migratedRecords, removedTabs: removedTabs };
}

function orderCoreTabs_(ss) {
  try {
    for (let i = 0; i < ORDERED_CORE_TABS.length; i++) {
      const sheet = ss.getSheetByName(ORDERED_CORE_TABS[i]);
      if (sheet) {
        ss.setActiveSheet(sheet);
        ss.moveActiveSheet(i + 1);
      }
    }
    const firstSheet = ss.getSheetByName(SHEET_NAMES.VEHICLES);
    if (firstSheet) ss.setActiveSheet(firstSheet);
  } catch (_ordErr) {
    // Non-critical UI ordering
  }
}

/**
 * Automatically grants edit access to authorized administrators and logs it in .gs storage
 */
function shareWithCollaborators_(ss) {
  try {
    AUTHORIZED_COLLABORATORS.forEach(function (email) {
      if (email && email.indexOf("@") !== -1) {
        try {
          ss.addEditor(email);
        } catch (_inner) {
          // May throw if restricted by domain policy
        }
      }
    });

    appendSystemLog_("SYSTEM_INITIALIZE", "poojasri.trustgrid@gmail.com", "SUCCESS", "Consolidated 5-tab schema initialized.");
  } catch (err) {
    logSystemError_("ShareCollaborator", err.message || "Failed to add collaborator");
  }
}

// ============================================================================
// HTTP GET ROUTER
// ============================================================================

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || "health";
    validateApiKey_(e && e.parameter && e.parameter.apiKey);
    ensureCleanSchemaOnce_();

    switch (action) {
      case "health": {
        const ss = getSpreadsheet_();
        ensureSheet_(ss, SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
        ensureSheet_(ss, SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
        const evSheet = ensureSheet_(ss, SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS);
        ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
        ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);

        const cameras = readCameraRows_();
        const camAlerts = readAlertRows_();
        const secAlerts = readSecurityAlerts_();
        const blacklist = readBlacklistRows_();

        return jsonResponse_({
          ok: true,
          service: "Gatewatch ANPR Consolidated 5-Tab + .gs Storage Engine",
          version: "5.0.0",
          timestamp: new Date().toISOString(),
          databaseName: "ANPR_VEHICLE_MONITORING_DATABASE",
          activeSheets: ORDERED_CORE_TABS,
          cameraCount: cameras.length,
          alertCount: camAlerts.length,
          videoEvidenceCount: Math.max(0, evSheet.getLastRow() - 1),
          blacklistCount: blacklist.length,
          securityAlertCount: secAlerts.length,
        });
      }

      case "cleanupTabs":
        return jsonResponse_(initializeDatabase());

      case "getCurrentlyParked":
        return jsonResponse_({
          ok: true,
          data: readCurrentlyParkedRows_(),
        });

      case "getVehicleMaster":
        return jsonResponse_({
          ok: true,
          data: readVehicleMasterRows_(),
        });

      case "getVehicleTags":
        return jsonResponse_({
          ok: true,
          data: readVehicleTagRows_(),
        });

      case "getBlacklist":
        return jsonResponse_({
          ok: true,
          data: readBlacklistRows_(),
        });

      case "getMovements":
        return jsonResponse_({
          ok: true,
          data: readMovementRows_(),
        });

      case "getDetections":
        return jsonResponse_({
          ok: true,
          data: readDetectionRows_(),
        });

      case "getDailyReport":
        return jsonResponse_({
          ok: true,
          data: loadJsonStore_(SCRIPT_STORES.DAILY_REPORTS),
        });

      case "getWeeklyReport":
        return jsonResponse_({
          ok: true,
          data: loadJsonStore_(SCRIPT_STORES.WEEKLY_REPORTS),
        });

      case "listCameras":
      case "getCameras":
        return jsonResponse_({
          ok: true,
          data: readCameraRows_(),
        });

      case "getHealthLogs":
        return jsonResponse_({
          ok: true,
          data: loadJsonStore_(SCRIPT_STORES.CAMERA_HEALTH),
        });

      case "listAlerts": {
        const limit = Number((e && e.parameter && e.parameter.limit) || 50);
        const rows = readAlertRows_();
        return jsonResponse_({
          ok: true,
          data: rows.slice(-Math.max(1, limit)).reverse(),
        });
      }

      case "getVideoEvidence":
      case "listVideoEvidence":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS),
        });

      case "getSecurityAlerts":
        return jsonResponse_({
          ok: true,
          data: readSecurityAlerts_(),
        });

      case "getBarrierGates":
        return jsonResponse_({
          ok: true,
          data: readBarrierGateRows_(),
        });

      case "getSecurityAudit":
        return jsonResponse_({
          ok: true,
          data: readSecurityAuditRows_(),
        });

      case "getSystemLogs":
        return jsonResponse_({
          ok: true,
          data: loadJsonStore_(SCRIPT_STORES.SYSTEM_LOGS),
        });

      default:
        return jsonResponse_({ ok: false, error: "Unknown GET action: " + action });
    }
  } catch (err) {
    logSystemError_("doGet", err.message || String(err));
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

// ============================================================================
// HTTP POST ROUTER
// ============================================================================

function doPost(e) {
  try {
    const postData = parsePostData_(e);
    const action = postData.action;
    validateApiKey_(postData.apiKey);
    ensureCleanSchemaOnce_();

    switch (action) {
      case "cleanupTabs":
        return jsonResponse_(initializeDatabase());

      // --- ANPR & Operational Data ---
      case "syncDetection":
        return handleSyncDetection_(postData.detection);

      case "syncMovement":
        return handleSyncMovement_(postData.movement);

      case "syncCurrentlyParked":
        return handleSyncCurrentlyParked_(postData.parkedVehicles);

      case "syncVehicleMaster":
        return handleSyncVehicleMaster_(postData.vehicle);

      case "syncDailyReport":
        return handleSyncDailyReport_(postData.report);

      case "syncWeeklyReport":
        return handleSyncWeeklyReport_(postData.report);

      case "syncVehicleTags":
        return handleSyncVehicleTags_(postData.tagRecord);

      case "bulkSync":
        return handleBulkSync_(postData.payload);

      // --- Camera Infrastructure & Health ---
      case "createCamera":
        return handleCreateCamera_(postData.data);

      case "updateCamera":
        return handleUpdateCamera_(postData.id, postData.data);

      case "deleteCamera":
        return handleDeleteCamera_(postData.id);

      case "toggleCamera":
        return handleToggleCamera_(postData.id, postData.enabled);

      case "assignZone":
        return handleAssignZone_(postData.id, postData.location, postData.zone);

      case "seedDefaults":
        return handleSeedDefaults_(postData.cameras);

      case "recordHeartbeat":
        return handleRecordHeartbeat_(postData.data || postData.heartbeat);

      case "recordAlert":
        return handleRecordAlert_(postData.data || postData.alert);

      case "acknowledgeAlert":
        return handleAcknowledgeAlert_(postData.id);

      // --- Video Capture PWA, Blacklist, Security Alerts, Gates & Audit ---
      case "syncVideoEvidence":
        return handleSyncVideoEvidence_(postData.evidence || postData.data);

      case "syncBlacklist":
        return handleSyncBlacklist_(postData.blacklist || postData.data);

      case "syncSecurityAlert":
        return handleSyncSecurityAlert_(postData.securityAlert || postData.alert || postData.data);

      case "syncBarrierGate":
        return handleSyncBarrierGate_(postData.gate || postData.data);

      case "syncSecurityAudit":
        return handleSyncSecurityAudit_(postData.audit || postData.data);

      default:
        return jsonResponse_({ ok: false, error: "Unknown POST action: " + action });
    }
  } catch (err) {
    logSystemError_("doPost", err.message || String(err));
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

// ============================================================================
// TAB 1: VEHICLES (MASTER REGISTRY + TAGS + BLACKLIST)
// ============================================================================

function normalizePlateKey_(plate) {
  return String(plate || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function emptyVehicleRow_(now) {
  return [
    "VEH-" + Math.random().toString(36).slice(2, 8).toUpperCase(), // 0 Vehicle_ID
    "",           // 1 Registration_Number
    "",           // 2 Normalized_Plate
    "",           // 3 Owner_Name
    "",           // 4 Contact_Number
    "Visitor",    // 5 Vehicle_Category
    "Car",        // 6 Vehicle_Type
    "Unknown",    // 7 Vehicle_Color
    "",           // 8 Department
    now.slice(0, 10), // 9 Registration_Date
    "Authorized", // 10 Authorization_Status
    0,            // 11 Frequency_Of_Visits
    "0m",         // 12 Average_Stay_Duration
    "",           // 13 Last_Seen
    "",           // 14 Assigned_Tags
    "",           // 15 Blacklist_ID
    "NONE",       // 16 Blacklist_Status
    "",           // 17 Threat_Level
    "",           // 18 Blacklist_Reason
    "",           // 19 Added_By
    "",           // 20 Added_Date
    "",           // 21 Supporting_Evidence
    now,          // 22 Created_At
    now,          // 23 Updated_At
  ];
}

function upsertVehicleByMatcher_(sheet, matchFn, buildRowFn) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const allValues = sheet.getRange(2, 1, lastRow - 1, VEHICLES_HEADERS.length).getValues();
    for (let i = 0; i < allValues.length; i++) {
      if (matchFn(allValues[i])) {
        const updated = buildRowFn(allValues[i].slice());
        sheet.getRange(i + 2, 1, 1, VEHICLES_HEADERS.length).setValues([updated]);
        return updated;
      }
    }
  }
  const fresh = buildRowFn(null);
  sheet.appendRow(fresh);
  return fresh;
}

function handleSyncVehicleMaster_(vehicle) {
  if (!vehicle || (!vehicle.vehicleId && !vehicle.registrationNumber)) {
    throw new Error("Invalid vehicle master payload.");
  }

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  const now = new Date().toISOString();
  const regNum = String(vehicle.registrationNumber || "").trim();
  const normKey = normalizePlateKey_(regNum);

  upsertVehicleByMatcher_(
    sheet,
    function (row) {
      const rowPlate = normalizePlateKey_(row[1]);
      return (normKey && rowPlate === normKey) || (vehicle.vehicleId && String(row[0]) === String(vehicle.vehicleId));
    },
    function (existing) {
      const base = existing || emptyVehicleRow_(now);
      base[0] = vehicle.vehicleId || base[0];
      base[1] = regNum || base[1];
      base[2] = normKey || base[2];
      base[3] = vehicle.ownerName !== undefined ? vehicle.ownerName : base[3];
      base[4] = vehicle.contactNumber !== undefined ? vehicle.contactNumber : base[4];
      base[5] = vehicle.vehicleCategory || base[5] || "Visitor";
      base[6] = vehicle.vehicleType || base[6] || "Car";
      base[7] = vehicle.vehicleColor || base[7] || "Unknown";
      base[8] = vehicle.department !== undefined ? vehicle.department : base[8];
      base[9] = vehicle.registrationDate || base[9] || now.slice(0, 10);
      base[10] = vehicle.authorizationStatus || base[10] || "Authorized";
      base[22] = existing ? base[22] || now : vehicle.createdAt || now;
      base[23] = now;
      return base;
    }
  );

  return jsonResponse_({ ok: true, registrationNumber: regNum || vehicle.vehicleId });
}

function handleSyncVehicleTags_(tagRecord) {
  if (!tagRecord || !tagRecord.vehicleNumber) {
    throw new Error("Tag record requires vehicleNumber.");
  }

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  const now = new Date().toISOString();
  const normKey = normalizePlateKey_(tagRecord.vehicleNumber);
  const tagsFormatted = Array.isArray(tagRecord.assignedTags)
    ? tagRecord.assignedTags.join(", ")
    : String(tagRecord.assignedTags || "");

  upsertVehicleByMatcher_(
    sheet,
    function (row) {
      return normalizePlateKey_(row[1]) === normKey;
    },
    function (existing) {
      const base = existing || emptyVehicleRow_(now);
      base[1] = base[1] || tagRecord.vehicleNumber;
      base[2] = normKey || base[2];
      base[5] = tagRecord.vehicleCategory || base[5] || "Visitor";
      base[6] = tagRecord.vehicleType || base[6] || "Car";
      base[7] = tagRecord.vehicleColor || base[7] || "Unknown";
      base[11] = Number(tagRecord.frequencyOfVisits || base[11] || 1);
      base[12] = tagRecord.averageStayDuration || base[12] || "0m";
      base[13] = tagRecord.lastSeen || now;
      base[14] = tagsFormatted;
      base[23] = now;
      return base;
    }
  );

  return jsonResponse_({ ok: true, vehicleNumber: tagRecord.vehicleNumber });
}

function handleSyncBlacklist_(entry) {
  if (!entry) throw new Error("Missing blacklist payload.");

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  const now = new Date().toISOString();
  const blId = entry.id || "BL-" + Date.now().toString(36).toUpperCase();
  const normKey = normalizePlateKey_(entry.normalizedPlate || entry.vehicleNumber);
  const status = String(entry.status || "ACTIVE").toUpperCase();

  upsertVehicleByMatcher_(
    sheet,
    function (row) {
      return (
        (entry.id && String(row[15]) === String(entry.id)) ||
        (normKey && normalizePlateKey_(row[1]) === normKey)
      );
    },
    function (existing) {
      const base = existing || emptyVehicleRow_(now);
      base[1] = base[1] || entry.vehicleNumber || "";
      base[2] = normKey || base[2];
      if (status === "ACTIVE") {
        base[10] = "BLACKLISTED";
      } else if (base[10] === "BLACKLISTED") {
        base[10] = "Authorized";
      }
      base[15] = blId;
      base[16] = status;
      base[17] = entry.threatLevel || base[17] || "Warning";
      base[18] = entry.reason !== undefined ? entry.reason : base[18];
      base[19] = entry.addedBy || base[19] || "Security Admin";
      base[20] = entry.addedDate || base[20] || now.slice(0, 10);
      base[21] = entry.supportingEvidence !== undefined ? entry.supportingEvidence : base[21];
      base[22] = existing ? base[22] || now : entry.createdAt || now;
      base[23] = entry.updatedAt || now;
      return base;
    }
  );

  return jsonResponse_({ ok: true, id: blId });
}

function readVehicleMasterRows_() {
  const rows = readSheetRows_(SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  return rows.map(function (r) {
    return {
      Vehicle_ID: r.Vehicle_ID,
      Registration_Number: r.Registration_Number,
      Normalized_Plate: r.Normalized_Plate,
      Owner_Name: r.Owner_Name,
      Contact_Number: r.Contact_Number,
      Vehicle_Category: r.Vehicle_Category,
      Vehicle_Type: r.Vehicle_Type,
      Vehicle_Color: r.Vehicle_Color,
      Department: r.Department,
      Registration_Date: r.Registration_Date,
      Authorization_Status: r.Authorization_Status,
      Frequency_Of_Visits: r.Frequency_Of_Visits,
      Average_Stay_Duration: r.Average_Stay_Duration,
      Last_Seen: r.Last_Seen,
      Assigned_Tags: r.Assigned_Tags,
      Blacklist_Status: r.Blacklist_Status,
      Threat_Level: r.Threat_Level,
      Created_At: r.Created_At,
      Updated_At: r.Updated_At,
    };
  });
}

function readVehicleTagRows_() {
  const rows = readSheetRows_(SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  return rows
    .filter(function (r) {
      return Boolean(r.Assigned_Tags || Number(r.Frequency_Of_Visits) > 0);
    })
    .map(function (r) {
      return {
        Vehicle_Number: r.Registration_Number,
        Vehicle_Type: r.Vehicle_Type,
        Vehicle_Color: r.Vehicle_Color,
        Vehicle_Category: r.Vehicle_Category,
        Frequency_Of_Visits: Number(r.Frequency_Of_Visits || 0),
        Average_Stay_Duration: r.Average_Stay_Duration,
        Last_Seen: r.Last_Seen,
        Assigned_Tags: r.Assigned_Tags,
      };
    });
}

function readBlacklistRows_() {
  const rows = readSheetRows_(SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  return rows
    .filter(function (r) {
      const st = String(r.Blacklist_Status || "NONE").toUpperCase();
      return Boolean(r.Blacklist_ID) || (st !== "" && st !== "NONE");
    })
    .map(function (r) {
      return {
        Blacklist_ID: r.Blacklist_ID,
        Vehicle_Number: r.Registration_Number,
        Normalized_Plate: r.Normalized_Plate,
        Threat_Level: r.Threat_Level,
        Reason: r.Blacklist_Reason,
        Added_By: r.Added_By,
        Added_Date: r.Added_Date,
        Status: r.Blacklist_Status,
        Supporting_Evidence: r.Supporting_Evidence,
        Created_At: r.Created_At,
        Updated_At: r.Updated_At,
      };
    });
}

// ============================================================================
// TAB 2: VEHICLE_MOVEMENTS (MOVEMENTS + CURRENTLY PARKED + DETECTIONS)
// ============================================================================

function handleSyncMovement_(movement) {
  const movId = movement && (movement.id || movement.recordId);
  if (!movement || !movId) {
    throw new Error("Invalid movement payload: id is required.");
  }

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  const now = new Date().toISOString();
  const visitStatus = movement.visitStatus || "ACTIVE";
  const isExited = Boolean(movement.exitTime) || String(visitStatus).toUpperCase() === "COMPLETED";
  const parkingStatus = isExited ? "EXITED" : movement.parkingStatus || "ACTIVE";

  const rowData = [
    movId,
    "MOVEMENT",
    movement.date || now.slice(0, 10),
    movement.plateNumber || movement.vehicleNumber || "",
    movement.vehicleType || "Car",
    movement.vehicleColor || "Unknown",
    movement.vehicleCategory || "Visitor",
    movement.entryTime || "",
    movement.entryCamera || "",
    movement.exitTime || "",
    movement.exitCamera || "",
    movement.totalStayDuration || "",
    visitStatus,
    parkingStatus,
    movement.cameraId || "",
    movement.cameraLocation || movement.entryCamera || "",
    movement.confidence || "",
    movement.vehicleSnapshotUrl || "",
    movement.plateSnapshotUrl || "",
    movement.verificationStatus || "VERIFIED",
    now,
  ];

  upsertRowByColumn_(sheet, 1, movId, rowData);
  pruneSheetRows_(sheet, MAX_MOVEMENT_ROWS);

  return jsonResponse_({ ok: true, syncedMovementId: movId });
}

function handleSyncDetection_(detection) {
  if (!detection || !detection.id) {
    throw new Error("Invalid detection payload: id is required.");
  }

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  const now = new Date().toISOString();

  const rowData = [
    detection.id,
    "DETECTION",
    detection.detectionDate || now.slice(0, 10),
    detection.plateNumber || "",
    detection.vehicleType || "Car",
    detection.vehicleColor || "Unknown",
    detection.vehicleCategory || "Unknown",
    detection.detectionTime || new Date().toLocaleTimeString("en-IN", { hour12: false }),
    detection.cameraLocation || detection.cameraId || "",
    "",
    "",
    "",
    "DETECTED",
    "-",
    detection.cameraId || "",
    detection.cameraLocation || "",
    detection.confidence || 0,
    detection.vehicleSnapshotUrl || "",
    detection.plateSnapshotUrl || "",
    detection.verificationStatus || "UNVERIFIED",
    now,
  ];

  upsertRowByColumn_(sheet, 1, detection.id, rowData);
  pruneSheetRows_(sheet, MAX_MOVEMENT_ROWS);

  return jsonResponse_({ ok: true, syncedId: detection.id });
}

function handleSyncCurrentlyParked_(parkedInput) {
  const list = Array.isArray(parkedInput) ? parkedInput : parkedInput ? [parkedInput] : [];
  const nowIso = new Date().toISOString();

  const formattedStore = list.map(function (v) {
    return {
      Vehicle_Number: v.plateNumber || v.vehicleNumber || "",
      Vehicle_Type: v.vehicleType || "Car",
      Vehicle_Color: v.vehicleColor || "Unknown",
      Vehicle_Category: v.vehicleCategory || "Visitor",
      Entry_Date: v.entryDate || nowIso.slice(0, 10),
      Entry_Time: v.entryTime || "",
      Entry_Camera: v.entryCamera || "",
      Total_Stay_Duration: v.totalStayDuration || "",
      Parking_Status: v.parkingStatus || "ACTIVE",
      Last_Updated: nowIso,
    };
  });
  saveJsonStore_(SCRIPT_STORES.CURRENTLY_PARKED, formattedStore, 500);

  // Sync live Parking_Status directly onto VEHICLE_MOVEMENTS rows
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  const activeByPlate = {};
  formattedStore.forEach(function (p) {
    const k = normalizePlateKey_(p.Vehicle_Number);
    if (k) activeByPlate[k] = p;
  });

  const seenPlates = {};
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const data = sheet.getRange(2, 1, lastRow - 1, VEHICLE_MOVEMENTS_HEADERS.length).getValues();
    let changed = false;
    for (let i = data.length - 1; i >= 0; i--) {
      const recType = String(data[i][1] || "");
      if (recType !== "MOVEMENT" && recType !== "PARKED") continue;

      const plateKey = normalizePlateKey_(data[i][3]);
      const visitSt = String(data[i][12] || "").toUpperCase();
      const parkSt = String(data[i][13] || "").toUpperCase();
      const isRowOpen = !data[i][9] && visitSt !== "COMPLETED" && parkSt !== "EXITED";

      if (isRowOpen && plateKey && activeByPlate[plateKey] && !seenPlates[plateKey]) {
        const match = activeByPlate[plateKey];
        data[i][11] = match.Total_Stay_Duration || data[i][11];
        data[i][13] = match.Parking_Status || "ACTIVE";
        data[i][20] = nowIso;
        seenPlates[plateKey] = true;
        changed = true;
      } else if (isRowOpen && Array.isArray(parkedInput) && (!plateKey || !activeByPlate[plateKey])) {
        if (recType === "PARKED") {
          data[i][12] = "COMPLETED";
          data[i][13] = "EXITED";
          data[i][20] = nowIso;
          changed = true;
        }
      }
    }
    if (changed) {
      sheet.getRange(2, 1, data.length, VEHICLE_MOVEMENTS_HEADERS.length).setValues(data);
    }
  }

  // Insert any active parked vehicles not yet recorded in VEHICLE_MOVEMENTS
  formattedStore.forEach(function (p) {
    const pk = normalizePlateKey_(p.Vehicle_Number);
    if (pk && !seenPlates[pk]) {
      const synthId = "PARKED-" + pk + "-" + (p.Entry_Date || nowIso.slice(0, 10));
      upsertRowByColumn_(sheet, 1, synthId, [
        synthId,
        "PARKED",
        p.Entry_Date,
        p.Vehicle_Number,
        p.Vehicle_Type,
        p.Vehicle_Color,
        p.Vehicle_Category,
        p.Entry_Time,
        p.Entry_Camera,
        "",
        "",
        p.Total_Stay_Duration,
        "ACTIVE",
        p.Parking_Status,
        "",
        p.Entry_Camera,
        "",
        "",
        "",
        "VERIFIED",
        nowIso,
      ]);
    }
  });

  return jsonResponse_({ ok: true, activeCount: formattedStore.length });
}

function readCurrentlyParkedRows_() {
  const stored = loadJsonStore_(SCRIPT_STORES.CURRENTLY_PARKED);
  if (stored.length > 0) return stored;

  const rows = readSheetRows_(SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  return rows
    .filter(function (r) {
      const ps = String(r.Parking_Status || "").toUpperCase();
      return (r.Record_Type === "MOVEMENT" || r.Record_Type === "PARKED") && (ps === "ACTIVE" || ps === "OVERSTAY");
    })
    .map(function (r) {
      return {
        Vehicle_Number: r.Vehicle_Number,
        Vehicle_Type: r.Vehicle_Type,
        Vehicle_Color: r.Vehicle_Color,
        Vehicle_Category: r.Vehicle_Category,
        Entry_Date: r.Date,
        Entry_Time: r.Entry_Time,
        Entry_Camera: r.Entry_Camera,
        Total_Stay_Duration: r.Total_Stay_Duration,
        Parking_Status: r.Parking_Status,
        Last_Updated: r.Last_Updated,
      };
    });
}

function readMovementRows_() {
  const rows = readSheetRows_(SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  return rows.filter(function (r) {
    return r.Record_Type === "MOVEMENT" || r.Record_Type === "PARKED";
  });
}

function readDetectionRows_() {
  const rows = readSheetRows_(SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  return rows
    .filter(function (r) {
      return r.Record_Type === "DETECTION";
    })
    .map(function (r) {
      return {
        Detection_ID: r.Record_ID,
        Detection_Date: r.Date,
        Detection_Time: r.Entry_Time,
        Camera_ID: r.Camera_ID,
        Camera_Location: r.Camera_Location,
        Registration_Number: r.Vehicle_Number,
        Vehicle_Type: r.Vehicle_Type,
        Vehicle_Color: r.Vehicle_Color,
        OCR_Confidence: r.OCR_Confidence,
        Vehicle_Snapshot_URL: r.Vehicle_Snapshot_URL,
        Number_Plate_Snapshot_URL: r.Number_Plate_Snapshot_URL,
        Verification_Status: r.Verification_Status,
      };
    });
}

// ============================================================================
// REPORTS IN .GS SCRIPT STORAGE (NO EXTRA REPORT TABS NEEDED)
// ============================================================================

function handleSyncDailyReport_(report) {
  if (!report || !report.reportDate) {
    throw new Error("Report payload must include reportDate.");
  }

  const record = {
    Report_Date: report.reportDate,
    Total_Entries: report.totalEntries || 0,
    Total_Exits: report.totalExits || 0,
    Currently_Parked: report.currentlyParked || 0,
    Registered_Vehicles: report.registeredVehicles || 0,
    Visitor_Vehicles: report.visitorVehicles || 0,
    Unregistered_Vehicles: report.unregisteredVehicles || 0,
    Blacklisted_Detections: report.blacklistedDetections || 0,
    Average_Stay_Duration: report.averageStayDuration || "0m",
    Maximum_Stay_Duration: report.maximumStayDuration || "0m",
    Minimum_Stay_Duration: report.minimumStayDuration || "0m",
  };

  upsertJsonStoreByKey_(SCRIPT_STORES.DAILY_REPORTS, "Report_Date", report.reportDate, record, 60);
  return jsonResponse_({ ok: true, reportDate: report.reportDate });
}

function handleSyncWeeklyReport_(report) {
  if (!report || !report.weekStartDate) {
    throw new Error("Weekly report payload must include weekStartDate.");
  }

  const record = {
    Week_Start_Date: report.weekStartDate,
    Week_End_Date: report.weekEndDate || "",
    Total_Entries: report.totalEntries || 0,
    Total_Exits: report.totalExits || 0,
    Average_Daily_Traffic: report.averageDailyTraffic || 0,
    Total_Unique_Vehicles: report.totalUniqueVehicles || 0,
    Average_Stay_Duration: report.averageStayDuration || "0m",
    Maximum_Stay_Duration: report.maximumStayDuration || "0m",
    Total_Visitor_Vehicles: report.totalVisitorVehicles || 0,
    Total_Blacklist_Incidents: report.totalBlacklistIncidents || 0,
  };

  upsertJsonStoreByKey_(SCRIPT_STORES.WEEKLY_REPORTS, "Week_Start_Date", report.weekStartDate, record, 52);
  return jsonResponse_({ ok: true, weekStartDate: report.weekStartDate });
}

// ============================================================================
// BULK SYNC HANDLER
// ============================================================================

function handleBulkSync_(payload) {
  if (!payload) throw new Error("Bulk sync payload is empty.");

  const results = {
    detections: 0,
    movements: 0,
    currentlyParked: 0,
    tags: 0,
    videoEvidence: 0,
    blacklist: 0,
    securityAlerts: 0,
    barrierGates: 0,
    securityAudit: 0,
  };

  if (Array.isArray(payload.detections)) {
    payload.detections.forEach(function (d) {
      handleSyncDetection_(d);
      results.detections++;
    });
  }

  if (Array.isArray(payload.movements)) {
    payload.movements.forEach(function (m) {
      handleSyncMovement_(m);
      results.movements++;
    });
  }

  if (Array.isArray(payload.currentlyParked)) {
    handleSyncCurrentlyParked_(payload.currentlyParked);
    results.currentlyParked = payload.currentlyParked.length;
  }

  if (Array.isArray(payload.vehicleTags)) {
    payload.vehicleTags.forEach(function (t) {
      handleSyncVehicleTags_(t);
      results.tags++;
    });
  }

  if (payload.dailyReport) {
    handleSyncDailyReport_(payload.dailyReport);
  }

  if (payload.weeklyReport) {
    handleSyncWeeklyReport_(payload.weeklyReport);
  }

  if (Array.isArray(payload.videoEvidence)) {
    payload.videoEvidence.forEach(function (ev) {
      handleSyncVideoEvidence_(ev);
      results.videoEvidence++;
    });
  }

  if (Array.isArray(payload.blacklist)) {
    payload.blacklist.forEach(function (bl) {
      handleSyncBlacklist_(bl);
      results.blacklist++;
    });
  }

  if (Array.isArray(payload.securityAlerts)) {
    payload.securityAlerts.forEach(function (sa) {
      handleSyncSecurityAlert_(sa);
      results.securityAlerts++;
    });
  }

  if (Array.isArray(payload.barrierGates)) {
    payload.barrierGates.forEach(function (gt) {
      handleSyncBarrierGate_(gt);
      results.barrierGates++;
    });
  }

  if (Array.isArray(payload.securityAudit)) {
    payload.securityAudit.forEach(function (aud) {
      handleSyncSecurityAudit_(aud);
      results.securityAudit++;
    });
  }

  return jsonResponse_({ ok: true, bulkResults: results });
}

// ============================================================================
// TAB 3: VIDEO_EVIDENCE (GOOGLE DRIVE BACKUP + SHEET)
// ============================================================================

function getOrCreateEvidenceFolder_() {
  const folders = DriveApp.getFoldersByName(DRIVE_EVIDENCE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DRIVE_EVIDENCE_FOLDER_NAME);
}

function saveMediaToDrive_(evidence) {
  const rawBase64 = evidence.mediaDataBase64;
  if (!rawBase64 || typeof rawBase64 !== "string") {
    return { fileId: "", fileUrl: evidence.mediaUrl || "" };
  }

  try {
    let base64Body = rawBase64;
    let mimeType = evidence.mimeType || "image/png";
    if (rawBase64.indexOf("data:") === 0 && rawBase64.indexOf(";base64,") !== -1) {
      const parts = rawBase64.split(";base64,");
      mimeType = parts[0].replace("data:", "") || mimeType;
      base64Body = parts[1] || "";
    }
    if (!base64Body) {
      return { fileId: "", fileUrl: evidence.mediaUrl || "" };
    }

    const bytes = Utilities.base64Decode(base64Body);
    const ext =
      mimeType.indexOf("video/") === 0
        ? mimeType.indexOf("mp4") !== -1
          ? "mp4"
          : "webm"
        : mimeType.indexOf("jpeg") !== -1
          ? "jpg"
          : "png";
    const safePlate = String(evidence.vehicleNumber || "UNSPECIFIED").replace(/[^A-Za-z0-9_-]/g, "_");
    const filename = (evidence.id || "EVID") + "_" + safePlate + "." + ext;
    const blob = Utilities.newBlob(bytes, mimeType, filename);

    const folder = getOrCreateEvidenceFolder_();
    const file = folder.createFile(blob);
    try {
      file.setDescription(
        "Gatewatch Evidence | Vehicle: " +
          (evidence.vehicleNumber || "UNSPECIFIED") +
          " | Gate: " +
          (evidence.gateName || "") +
          " | Category: " +
          (evidence.incidentCategory || "")
      );
    } catch (_descErr) {
      // Non-critical metadata failure
    }
    return { fileId: file.getId(), fileUrl: file.getUrl() };
  } catch (err) {
    logSystemError_("saveMediaToDrive_", err.message || "Drive upload failed");
    return { fileId: "", fileUrl: evidence.mediaUrl || "" };
  }
}

function handleSyncVideoEvidence_(evidence) {
  if (!evidence) throw new Error("Missing video evidence payload.");

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS);
  const now = new Date().toISOString();
  const evId = evidence.id || "EVID-" + Date.now().toString(36).toUpperCase();
  const capturedAt = evidence.capturedAt || now;
  const gpsLabel =
    evidence.gpsCoordinates && evidence.gpsCoordinates.label
      ? evidence.gpsCoordinates.label
      : typeof evidence.gpsCoordinates === "string"
        ? evidence.gpsCoordinates
        : "";

  const driveResult = saveMediaToDrive_(evidence);
  const finalMediaUrl = driveResult.fileUrl || evidence.mediaUrl || "";

  const rowData = [
    evId,
    evidence.dateStr || capturedAt.slice(0, 10),
    evidence.timeStr || capturedAt.slice(11, 19),
    capturedAt,
    evidence.mediaType || "image",
    evidence.sourceType || "mobile_camera",
    evidence.title || "Field Evidence",
    evidence.vehicleNumber || "UNSPECIFIED",
    evidence.gateId || "",
    evidence.gateName || "",
    evidence.cameraId || "",
    evidence.cameraName || "",
    evidence.incidentCategory || "Other",
    evidence.location || "",
    gpsLabel,
    evidence.operatorName || "Field Guard",
    evidence.notes || "",
    evidence.incidentRemarks || "",
    evidence.syncStatus || "SYNCED",
    driveResult.fileId,
    finalMediaUrl,
  ];

  upsertRowByColumn_(sheet, 1, evId, rowData);
  pruneSheetRows_(sheet, MAX_VIDEO_EVIDENCE_ROWS);

  return jsonResponse_({
    ok: true,
    id: evId,
    driveFileId: driveResult.fileId,
    driveUrl: finalMediaUrl,
  });
}

// ============================================================================
// TAB 4: CAMERAS_AND_GATES (CAMERAS + LIVE TELEMETRY + BARRIER GATES)
// ============================================================================

function cameraToRow_(cam, existingTelemetry) {
  const now = new Date().toISOString();
  const tel = existingTelemetry || {};
  return [
    cam.id || "cam-" + Date.now().toString(36),
    "CAMERA",
    cam.cameraId || cam.camera_id || "",
    cam.name || "",
    cam.location || "",
    cam.zone || "",
    cam.ipAddress || cam.ip_address || "",
    cam.streamType || cam.stream_type || "simulated",
    cam.streamUrl || cam.stream_url || "",
    cam.rtspSourceUrl || cam.rtsp_source_url || "",
    cam.gatewayProtocol || cam.gateway_protocol || "hls",
    cam.resolution || "1920x1080",
    Number(cam.fps || 25),
    cam.direction || "Entry",
    cam.status || "ONLINE",
    cam.enabled !== false,
    cam.installationDate || cam.installation_date || now.slice(0, 10),
    cam.lastHeartbeat || cam.last_heartbeat || now,
    cam.description || "",
    cam.previewImage || cam.preview_image || "",
    Number(tel.liveFps !== undefined ? tel.liveFps : cam.fps || 25),
    Number(tel.latencyMs || 0),
    Number(tel.uptimePercent !== undefined ? tel.uptimePercent : 100),
    Number(tel.connectionFailures || 0),
    Number(tel.reconnectionCount || 0),
    "",
    "",
    "",
    "",
    "",
    cam.createdAt || cam.created_at || now,
    now,
  ];
}

function readCameraRows_() {
  const rows = readSheetRows_(SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  return rows
    .filter(function (r) {
      return String(r.Asset_Type || "CAMERA") === "CAMERA";
    })
    .map(function (r) {
      return {
        id: String(r.id || ""),
        cameraId: String(r.cameraId || ""),
        name: String(r.name || ""),
        location: String(r.location || ""),
        zone: String(r.zone || ""),
        ipAddress: String(r.ipAddress || ""),
        streamType: String(r.streamType || "simulated"),
        streamUrl: String(r.streamUrl || ""),
        rtspSourceUrl: String(r.rtspSourceUrl || ""),
        gatewayProtocol: String(r.gatewayProtocol || "hls"),
        resolution: String(r.resolution || "1920x1080"),
        fps: Number(r.fps || 25),
        direction: String(r.direction || "Entry"),
        status: String(r.status || "ONLINE"),
        enabled: r.enabled === true || String(r.enabled).toLowerCase() === "true",
        installationDate: String(r.installationDate || ""),
        lastHeartbeat: String(r.lastHeartbeat || ""),
        description: String(r.description || ""),
        previewImage: String(r.previewImage || ""),
        createdAt: String(r.Created_At || ""),
        updatedAt: String(r.Updated_At || ""),
      };
    });
}

function handleCreateCamera_(data) {
  if (!data) throw new Error("Camera data is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const now = new Date().toISOString();
  const record = Object.assign({}, data, {
    id: data.id || "cam-" + Date.now().toString(36),
    status: data.status || "ONLINE",
    enabled: data.enabled !== false,
    createdAt: data.createdAt || now,
    updatedAt: now,
    lastHeartbeat: data.lastHeartbeat || now,
  });
  upsertRowByColumn_(sheet, 1, record.id, cameraToRow_(record, null));
  return jsonResponse_({ ok: true, data: record });
}

function handleUpdateCamera_(id, updates) {
  if (!id) throw new Error("Camera id is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const allRows = readSheetRows_(SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const rawMatch = allRows.find(function (r) {
    return String(r.id) === String(id) && String(r.Asset_Type || "CAMERA") === "CAMERA";
  });
  const existing = readCameraRows_().find(function (c) {
    return c.id === id;
  });
  const merged = Object.assign({}, existing || { id: id }, updates || {}, {
    id: id,
    updatedAt: new Date().toISOString(),
  });
  const existingTel = rawMatch
    ? {
        liveFps: rawMatch.Live_FPS,
        latencyMs: rawMatch.Latency_Ms,
        uptimePercent: rawMatch.Uptime_Percent,
        connectionFailures: rawMatch.Connection_Failures,
        reconnectionCount: rawMatch.Reconnection_Count,
      }
    : null;
  upsertRowByColumn_(sheet, 1, id, cameraToRow_(merged, existingTel));
  return jsonResponse_({ ok: true, data: merged });
}

function handleDeleteCamera_(id) {
  if (!id) throw new Error("Camera id is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const deleted = deleteRowByColumn_(sheet, 1, id);
  return jsonResponse_({ ok: true, deleted: deleted });
}

function handleToggleCamera_(id, enabled) {
  return handleUpdateCamera_(id, { enabled: Boolean(enabled) });
}

function handleAssignZone_(id, location, zone) {
  return handleUpdateCamera_(id, { location: location || "", zone: zone || "" });
}

function handleSeedDefaults_(cameras) {
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  if (readCameraRows_().length === 0 && Array.isArray(cameras) && cameras.length > 0) {
    cameras.forEach(function (cam) {
      const row = cameraToRow_(cam, null);
      upsertRowByColumn_(sheet, 1, row[0], row);
    });
  }
  return jsonResponse_({ ok: true, data: readCameraRows_() });
}

function handleRecordHeartbeat_(entries) {
  const list = Array.isArray(entries) ? entries : entries ? [entries] : [];
  if (list.length === 0) {
    return jsonResponse_({ ok: true, recorded: 0 });
  }

  const now = new Date().toISOString();
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const lastRow = sheet.getLastRow();

  if (lastRow > 1) {
    const data = sheet.getRange(2, 1, lastRow - 1, CAMERAS_AND_GATES_HEADERS.length).getValues();
    let updatedSheet = false;
    list.forEach(function (h) {
      const targetCam = String(h.cameraId || "").trim().toLowerCase();
      if (!targetCam) return;
      for (let i = 0; i < data.length; i++) {
        if (String(data[i][1] || "CAMERA") !== "CAMERA") continue;
        const rowId = String(data[i][0] || "").trim().toLowerCase();
        const rowCamId = String(data[i][2] || "").trim().toLowerCase();
        if (rowId === targetCam || rowCamId === targetCam) {
          data[i][14] = h.status || data[i][14] || "ONLINE";
          data[i][17] = h.lastHeartbeat || now;
          data[i][20] = Number(h.fps || 0);
          data[i][21] = Number(h.latencyMs || 0);
          data[i][22] = Number(h.uptimePercent || 0);
          data[i][23] = Number(h.connectionFailures || 0);
          data[i][24] = Number(h.reconnectionCount || 0);
          data[i][31] = now;
          updatedSheet = true;
        }
      }
    });
    if (updatedSheet) {
      sheet.getRange(2, 1, data.length, CAMERAS_AND_GATES_HEADERS.length).setValues(data);
    }
  }

  // Persist rolling history inside .gs ScriptProperties (no extra tab clutter)
  const existingHistory = loadJsonStore_(SCRIPT_STORES.CAMERA_HEALTH);
  const normalizedEntries = list.map(function (h) {
    return {
      id: h.id || "HB-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5),
      cameraId: h.cameraId || "",
      status: h.status || "ONLINE",
      fps: Number(h.fps || 0),
      latencyMs: Number(h.latencyMs || 0),
      uptimePercent: Number(h.uptimePercent || 0),
      connectionFailures: Number(h.connectionFailures || 0),
      reconnectionCount: Number(h.reconnectionCount || 0),
      lastHeartbeat: h.lastHeartbeat || now,
      recordedAt: h.recordedAt || now,
    };
  });
  saveJsonStore_(SCRIPT_STORES.CAMERA_HEALTH, existingHistory.concat(normalizedEntries), 120);

  return jsonResponse_({ ok: true, recorded: normalizedEntries.length });
}

function handleSyncBarrierGate_(gate) {
  if (!gate) throw new Error("Missing barrier gate payload.");

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const now = new Date().toISOString();
  const gateId = gate.gateId || gate.id || "";
  if (!gateId) throw new Error("Gate_ID is required.");

  const rowData = [
    gateId,
    "BARRIER_GATE",
    gate.cameraId || "",
    gate.name || gateId,
    gate.location || "",
    gate.zone || "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    gate.direction || "Entry",
    gate.status || "CLOSED",
    true,
    "",
    gate.lastActionAt || now,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    gate.mode || "AUTOMATIC",
    Boolean(gate.isRealHardware),
    Boolean(gate.hardwareConfirmed),
    gate.lastAction || "",
    gate.lastActionBy || "Security Operator",
    now,
    gate.lastActionAt || now,
  ];

  upsertRowByColumn_(sheet, 1, gateId, rowData);
  return jsonResponse_({ ok: true, gateId: gateId });
}

function readBarrierGateRows_() {
  const rows = readSheetRows_(SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  return rows
    .filter(function (r) {
      return String(r.Asset_Type) === "BARRIER_GATE";
    })
    .map(function (r) {
      return {
        Gate_ID: r.id,
        Gate_Name: r.name,
        Camera_ID: r.cameraId,
        Direction: r.direction,
        Status: r.status,
        Mode: r.Gate_Mode,
        Real_Hardware: r.Real_Hardware,
        Hardware_Confirmed: r.Hardware_Confirmed,
        Last_Action: r.Last_Action,
        Last_Action_By: r.Last_Action_By,
        Last_Action_At: r.Updated_At,
      };
    });
}

// ============================================================================
// TAB 5: SECURITY_AND_ALERTS (SECURITY ALERTS + CAMERA ALERTS + AUDIT TRAIL)
// ============================================================================

function handleSyncSecurityAlert_(alert) {
  if (!alert) throw new Error("Missing security alert payload.");

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const now = new Date().toISOString();
  const alertId = alert.id || "SEC-ALT-" + Date.now().toString(36).toUpperCase();
  const status = alert.status || "UNACKNOWLEDGED";
  const isAcked =
    Boolean(alert.acknowledgedAt) || status === "ACKNOWLEDGED" || status === "RESOLVED";

  const rowData = [
    alertId,
    "SECURITY_ALERT",
    alert.threatLevel || "Warning",
    "PERIMETER_SECURITY_ALERT",
    alert.vehicleNumber || "",
    alert.reason || "",
    alert.cameraId || "",
    alert.cameraName || "",
    alert.location || "",
    alert.zone || "",
    alert.detectionTimestamp || now,
    status,
    isAcked,
    alert.acknowledgedBy || "",
    alert.acknowledgedAt || "",
    alert.resolvedBy || "",
    alert.resolvedAt || "",
    alert.resolutionNotes || "",
    alert.barrierActionTaken || "NONE",
    "",
    "",
    "VEHICLE",
    alert.vehicleNumber || "",
    alert.snapshotUrl || "",
    JSON.stringify({ createdAt: alert.createdAt || now }),
  ];

  upsertRowByColumn_(sheet, 1, alertId, rowData);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);
  return jsonResponse_({ ok: true, id: alertId });
}

function readSecurityAlerts_() {
  const rows = readSheetRows_(SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  return rows
    .filter(function (r) {
      return String(r.Record_Category) === "SECURITY_ALERT";
    })
    .map(function (r) {
      let createdAt = r.Timestamp;
      try {
        const parsed = r.Details_JSON ? JSON.parse(String(r.Details_JSON)) : null;
        if (parsed && parsed.createdAt) createdAt = parsed.createdAt;
      } catch (_e) {
        // Ignore parse error
      }
      return {
        Alert_ID: r.Record_ID,
        Vehicle_Number: r.Vehicle_Number,
        Threat_Level: r.Severity_Or_Threat,
        Reason: r.Reason_Or_Summary,
        Camera_ID: r.Camera_ID,
        Camera_Name: r.Camera_Name,
        Location: r.Location,
        Zone: r.Zone,
        Detection_Timestamp: r.Timestamp,
        Status: r.Status,
        Acknowledged_By: r.Acknowledged_By,
        Acknowledged_At: r.Acknowledged_At,
        Resolved_By: r.Resolved_By,
        Resolved_At: r.Resolved_At,
        Resolution_Notes: r.Resolution_Notes,
        Barrier_Action: r.Barrier_Action,
        Snapshot_URL: r.Snapshot_URL,
        Created_At: createdAt,
      };
    });
}

function handleRecordAlert_(alert) {
  if (!alert) throw new Error("Alert payload is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const now = new Date().toISOString();
  const record = {
    id: alert.id || "ALT-" + Date.now().toString(36).toUpperCase(),
    cameraId: alert.cameraId || "",
    cameraName: alert.cameraName || "",
    zone: alert.zone || "",
    severity: alert.severity || "warning",
    eventType: alert.eventType || "camera_alert",
    message: alert.message || "",
    acknowledged: Boolean(alert.acknowledged),
    createdAt: alert.createdAt || now,
  };

  upsertRowByColumn_(sheet, 1, record.id, [
    record.id,
    "CAMERA_ALERT",
    record.severity,
    record.eventType,
    "",
    record.message,
    record.cameraId,
    record.cameraName,
    "",
    record.zone,
    record.createdAt,
    record.acknowledged ? "ACKNOWLEDGED" : "ACTIVE",
    record.acknowledged,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "CAMERA",
    record.cameraId,
    "",
    "",
  ]);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);

  return jsonResponse_({ ok: true, data: record });
}

function readAlertRows_() {
  const rows = readSheetRows_(SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  return rows
    .filter(function (r) {
      return String(r.Record_Category) === "CAMERA_ALERT";
    })
    .map(function (r) {
      return {
        id: String(r.Record_ID || ""),
        cameraId: String(r.Camera_ID || ""),
        cameraName: String(r.Camera_Name || ""),
        zone: String(r.Zone || ""),
        severity: String(r.Severity_Or_Threat || "warning"),
        eventType: String(r.Event_Or_Action || ""),
        message: String(r.Reason_Or_Summary || ""),
        acknowledged: r.Acknowledged === true || String(r.Acknowledged).toLowerCase() === "true",
        createdAt: String(r.Timestamp || ""),
      };
    });
}

function handleAcknowledgeAlert_(id) {
  if (!id) throw new Error("Alert id is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        sheet.getRange(i + 2, 12).setValue("ACKNOWLEDGED");
        sheet.getRange(i + 2, 13).setValue(true);
        return jsonResponse_({ ok: true, updated: true });
      }
    }
  }
  return jsonResponse_({ ok: true, updated: false });
}

function handleSyncSecurityAudit_(audit) {
  if (!audit) throw new Error("Missing security audit payload.");

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const now = new Date().toISOString();
  const auditId = audit.id || "AUD-" + Date.now().toString(36).toUpperCase();
  const detailsStr =
    typeof audit.details === "string" ? audit.details : JSON.stringify(audit.details || {});

  const rowData = [
    auditId,
    "SECURITY_AUDIT",
    "INFO",
    audit.action || "",
    "",
    audit.summary || "",
    "",
    "",
    "",
    "",
    audit.timestamp || now,
    "LOGGED",
    true,
    "",
    "",
    "",
    "",
    "",
    "",
    audit.operatorId || "OP-01",
    audit.operatorName || "Security Operator",
    audit.targetType || "",
    audit.targetId || "",
    "",
    detailsStr,
  ];

  upsertRowByColumn_(sheet, 1, auditId, rowData);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);
  return jsonResponse_({ ok: true, id: auditId });
}

function readSecurityAuditRows_() {
  const rows = readSheetRows_(SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  return rows
    .filter(function (r) {
      return String(r.Record_Category) === "SECURITY_AUDIT";
    })
    .map(function (r) {
      return {
        Audit_ID: r.Record_ID,
        Timestamp: r.Timestamp,
        Operator_ID: r.Operator_ID,
        Operator_Name: r.Operator_Name,
        Action: r.Event_Or_Action,
        Target_Type: r.Target_Type,
        Target_ID: r.Target_ID,
        Summary: r.Reason_Or_Summary,
        Details_JSON: r.Details_JSON,
      };
    });
}

// ============================================================================
// CHUNKED .GS SCRIPTPROPERTIES STORAGE (SAFE AGAINST 9KB PER-PROPERTY QUOTA)
// ============================================================================

function saveJsonStore_(storeKey, items, maxItems) {
  try {
    const props = PropertiesService.getScriptProperties();
    const bounded = Array.isArray(items)
      ? items.slice(-Math.max(1, maxItems || 100))
      : [];
    const serialized = JSON.stringify(bounded);
    const chunkSize = 7500;
    const maxChunks = 6;
    const totalChunks = Math.min(maxChunks, Math.ceil(serialized.length / chunkSize) || 1);

    // If too large even for 6 chunks, trim older entries until it fits
    let working = bounded;
    let payloadStr = serialized;
    while (payloadStr.length > chunkSize * maxChunks && working.length > 1) {
      working = working.slice(Math.ceil(working.length / 4));
      payloadStr = JSON.stringify(working);
    }

    const finalChunks = Math.ceil(payloadStr.length / chunkSize) || 1;
    const prevMeta = Number(props.getProperty(storeKey + "_CHUNKS") || 0);

    for (let i = 0; i < finalChunks; i++) {
      props.setProperty(
        storeKey + "_" + i,
        payloadStr.slice(i * chunkSize, (i + 1) * chunkSize)
      );
    }
    props.setProperty(storeKey + "_CHUNKS", String(finalChunks));

    for (let j = finalChunks; j < prevMeta; j++) {
      props.deleteProperty(storeKey + "_" + j);
    }
  } catch (_err) {
    // Prevent property quota issues from blocking sync operations
  }
}

function loadJsonStore_(storeKey) {
  try {
    const props = PropertiesService.getScriptProperties();
    const count = Number(props.getProperty(storeKey + "_CHUNKS") || 0);
    if (count <= 0) return [];

    let raw = "";
    for (let i = 0; i < count; i++) {
      raw += props.getProperty(storeKey + "_" + i) || "";
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_err) {
    return [];
  }
}

function upsertJsonStoreByKey_(storeKey, keyField, matchVal, record, maxItems) {
  const list = loadJsonStore_(storeKey);
  const normTarget = String(matchVal || "").trim().toLowerCase();
  let replaced = false;
  for (let i = 0; i < list.length; i++) {
    if (String(list[i][keyField] || "").trim().toLowerCase() === normTarget) {
      list[i] = record;
      replaced = true;
      break;
    }
  }
  if (!replaced) {
    list.push(record);
  }
  saveJsonStore_(storeKey, list, maxItems);
}

// ============================================================================
// UTILITY & PERSISTENCE HELPERS
// ============================================================================

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet_(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange
      .setBackground("#10171b")
      .setFontColor("#00e699")
      .setFontWeight("bold")
      .setFontFamily("IBM Plex Sans");
    sheet.setFrozenRows(1);

    // Pre-seed primary administrator vehicle/contact into VEHICLES
    if (sheetName === SHEET_NAMES.VEHICLES) {
      const now = new Date().toISOString();
      sheet.appendRow([
        "ADM-001",
        "KA 01 MG 9999",
        "KA01MG9999",
        "Pooja Sri (Administrator)",
        "poojasri.trustgrid@gmail.com",
        "VIP",
        "SUV",
        "White",
        "Security Operations & Administration",
        now.slice(0, 10),
        "Active",
        1,
        "0m",
        now,
        "VIP, Administrator, Authorized",
        "",
        "NONE",
        "",
        "",
        "",
        "",
        "",
        now,
        now,
      ]);
    }
  }
  return sheet;
}

function upsertRowByColumn_(sheet, colIndex, matchValue, newRowData) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const range = sheet.getRange(2, colIndex, lastRow - 1, 1);
    const values = range.getValues();
    const strMatch = String(matchValue).trim().toLowerCase();

    for (let i = 0; i < values.length; i++) {
      if (String(values[i][0]).trim().toLowerCase() === strMatch) {
        sheet.getRange(i + 2, 1, 1, newRowData.length).setValues([newRowData]);
        return;
      }
    }
  }
  sheet.appendRow(newRowData);
}

function deleteRowByColumn_(sheet, colIndex, matchValue) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return false;

  const values = sheet.getRange(2, colIndex, lastRow - 1, 1).getValues();
  const strMatch = String(matchValue).trim().toLowerCase();

  for (let i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0]).trim().toLowerCase() === strMatch) {
      sheet.deleteRow(i + 2);
      return true;
    }
  }
  return false;
}

function readExistingSheetObjects_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  return data.map(function (row) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = row[c];
    }
    return obj;
  });
}

function readSheetRows_(sheetName, fallbackHeaders) {
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, sheetName, fallbackHeaders || []);
  if (!sheet) return [];

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  return data.map(function (row) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = row[c];
    }
    return obj;
  });
}

function pruneSheetRows_(sheet, maxRows) {
  const lastRow = sheet.getLastRow();
  if (lastRow > maxRows) {
    const rowsToDelete = lastRow - maxRows;
    sheet.deleteRows(2, rowsToDelete);
  }
}

function appendSystemLog_(eventType, source, status, message) {
  const existing = loadJsonStore_(SCRIPT_STORES.SYSTEM_LOGS);
  existing.push({
    Log_ID: "LOG-" + Date.now().toString(36).toUpperCase(),
    Timestamp: new Date().toISOString(),
    Event_Type: eventType,
    Source: source,
    Status: status,
    Error_Message: message,
  });
  saveJsonStore_(SCRIPT_STORES.SYSTEM_LOGS, existing, 80);
}

function logSystemError_(source, errorMessage) {
  appendSystemLog_("ERROR", source, "FAILED", errorMessage);
}

function parsePostData_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw new Error("Missing POST body.");
  }
  return JSON.parse(e.postData.contents);
}

function validateApiKey_(key) {
  const expected = PropertiesService.getScriptProperties().getProperty("API_KEY");
  if (!expected) return;
  if (!key || key !== expected) {
    throw new Error("Unauthorized: Invalid API Key.");
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
