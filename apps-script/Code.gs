/**
 * Gatewatch ANPR & Video Intelligence Platform (v5.5.0)
 * Consolidated 5-Tab Google Sheets + Apps Script (.gs) Storage Engine
 *
 * 5 Clean Sheet Tabs:
 *   1. VEHICLES            - Master registry + Visit/AI tags + Blacklist BOLO
 *   2. VEHICLE_MOVEMENTS   - Entry/Exit visits + Live Currently Inside + ANPR Detections
 *   3. VIDEO_EVIDENCE      - Mobile PWA videos/photos, GPS, notes & Google Drive links
 *   4. CAMERAS_AND_GATES   - CCTV streams + Live health telemetry + Barrier gates
 *   5. SECURITY_AND_ALERTS - Security alerts + Camera alerts + Operator audit trail
 *
 * Internal .gs Storage (PropertiesService — No Extra Tabs):
 *   - Daily & Weekly KPI Reports, Rolling Camera Heartbeat History, Parked Snapshot & System Logs
 *
 * v5.5.0 is a single-operator backend. There is no Admin / Supervisor / Operator split.
 * Chief Commander Davis has full access to every sheet action.
 *   GET  getOperationsSnapshot  — KPI cards: inside, cameras, alerts, incidents, gates
 *   GET  getKpiCards            — last analytics card snapshot stored in script properties
 *   POST syncKpiCards           — save the live card strip (inside, waiting, incidents, compliance)
 *   POST syncIncident           — incident row in SECURITY_AND_ALERTS
 *   POST acknowledgeAllAlerts   — mark every open camera alert acknowledged
 */

const SINGLE_OPERATOR = "Chief Commander Davis";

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

const DRIVE_EVIDENCE_FOLDER_NAME = "Gatewatch_Video_Evidence";
const SCHEMA_CLEANUP_PROP = "GATEWATCH_SCHEMA_V5_2_ANPR_ONLY";

const SCRIPT_STORES = {
  DAILY_REPORTS: "GW_DAILY_REPORTS",
  WEEKLY_REPORTS: "GW_WEEKLY_REPORTS",
  CURRENTLY_PARKED: "GW_CURRENTLY_PARKED",
  CAMERA_HEALTH: "GW_CAMERA_HEALTH",
  SYSTEM_LOGS: "GW_SYSTEM_LOGS",
  KPI_CARDS: "GW_KPI_CARDS",
};

const VEHICLES_HEADERS = [
  "Vehicle_ID", "Registration_Number", "Normalized_Plate", "Owner_Name", "Contact_Number",
  "Vehicle_Category", "Vehicle_Type", "Vehicle_Color", "Department", "Registration_Date",
  "Authorization_Status", "Frequency_Of_Visits", "Average_Stay_Duration", "Last_Seen",
  "Assigned_Tags", "Blacklist_ID", "Blacklist_Status", "Threat_Level", "Blacklist_Reason",
  "Added_By", "Added_Date", "Supporting_Evidence", "Created_At", "Updated_At",
];

const VEHICLE_MOVEMENTS_HEADERS = [
  "Record_ID", "Record_Type", "Date", "Vehicle_Number", "Vehicle_Type", "Vehicle_Color",
  "Vehicle_Category", "Entry_Time", "Entry_Camera", "Exit_Time", "Exit_Camera",
  "Total_Stay_Duration", "Visit_Status", "Parking_Status", "Camera_ID", "Camera_Location",
  "OCR_Confidence", "Vehicle_Snapshot_URL", "Number_Plate_Snapshot_URL",
  "Verification_Status", "Last_Updated",
];

const VIDEO_EVIDENCE_HEADERS = [
  "Evidence_ID", "Captured_Date", "Captured_Time", "Captured_At", "Media_Type",
  "Source_Type", "Title", "Vehicle_Number", "Gate_ID", "Gate_Name", "Camera_ID",
  "Camera_Name", "Incident_Category", "Location", "GPS_Coordinates", "Operator_Name",
  "Notes", "Incident_Remarks", "Sync_Status", "Drive_File_ID", "Media_URL",
];

const CAMERAS_AND_GATES_HEADERS = [
  "id", "Asset_Type", "cameraId", "name", "location", "zone", "ipAddress", "streamType",
  "streamUrl", "rtspSourceUrl", "gatewayProtocol", "resolution", "fps", "direction",
  "status", "enabled", "installationDate", "lastHeartbeat", "description", "previewImage",
  "Live_FPS", "Latency_Ms", "Uptime_Percent", "Connection_Failures", "Reconnection_Count",
  "Gate_Mode", "Real_Hardware", "Hardware_Confirmed", "Last_Action", "Last_Action_By",
  "Created_At", "Updated_At",
];

const SECURITY_AND_ALERTS_HEADERS = [
  "Record_ID", "Record_Category", "Severity_Or_Threat", "Event_Or_Action", "Vehicle_Number",
  "Reason_Or_Summary", "Camera_ID", "Camera_Name", "Location", "Zone", "Timestamp",
  "Status", "Acknowledged", "Acknowledged_By", "Acknowledged_At", "Resolved_By",
  "Resolved_At", "Resolution_Notes", "Barrier_Action", "Operator_ID", "Operator_Name",
  "Target_Type", "Target_ID", "Snapshot_URL", "Details_JSON",
];

const MAX_MOVEMENT_ROWS = 8000;
const MAX_VIDEO_EVIDENCE_ROWS = 3000;
const MAX_SECURITY_ROWS = 6000;

/**
 * Run once in Apps Script Editor: creates the 5 clean tabs, migrates legacy rows,
 * deletes unwanted tabs (including Sheet1), and orders tabs 1..5.
 */
function initializeDatabase() {
  const ss = getSpreadsheet_();
  ensureSheet_(ss, SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);

  const cleanup = migrateAndRemoveUnwantedTabs_(ss);
  orderCoreTabs_(ss);

  try {
    PropertiesService.getScriptProperties().setProperty(SCHEMA_CLEANUP_PROP, "true");
  } catch (_e) {}

  return {
    ok: true,
    version: "5.5.0",
    operator: SINGLE_OPERATOR,
    access: "full",
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    activeSheets: ORDERED_CORE_TABS,
    migratedRecords: cleanup.migratedRecords,
    removedUnwantedTabs: cleanup.removedTabs,
  };
}

function removeAssessmentTabs() {
  return initializeDatabase();
}

function cleanupUnwantedTabs() {
  return initializeDatabase();
}

function ensureCleanSchemaOnce_() {
  try {
    if (PropertiesService.getScriptProperties().getProperty(SCHEMA_CLEANUP_PROP) !== "true") {
      initializeDatabase();
    }
  } catch (_e) {}
}

function migrateAndRemoveUnwantedTabs_(ss) {
  let migrated = 0;
  const removedTabs = [];

  readExistingSheetObjects_(ss, "VEHICLE_MASTER").forEach(function (r) {
    if (r.Registration_Number || r.Vehicle_ID) {
      handleSyncVehicleMaster_({
        vehicleId: r.Vehicle_ID, registrationNumber: r.Registration_Number,
        ownerName: r.Owner_Name, contactNumber: r.Contact_Number,
        vehicleCategory: r.Vehicle_Category, vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color, department: r.Department,
        registrationDate: r.Registration_Date, authorizationStatus: r.Authorization_Status,
        createdAt: r.Created_At,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "VEHICLE_TAGS").forEach(function (r) {
    if (r.Vehicle_Number) {
      handleSyncVehicleTags_({
        vehicleNumber: r.Vehicle_Number, vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color, vehicleCategory: r.Vehicle_Category,
        frequencyOfVisits: Number(r.Frequency_Of_Visits || 1),
        averageStayDuration: r.Average_Stay_Duration, lastSeen: r.Last_Seen,
        assignedTags: r.Assigned_Tags,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "BLACKLIST").forEach(function (r) {
    if (r.Vehicle_Number || r.Blacklist_ID) {
      handleSyncBlacklist_({
        id: r.Blacklist_ID, vehicleNumber: r.Vehicle_Number,
        normalizedPlate: r.Normalized_Plate, threatLevel: r.Threat_Level,
        reason: r.Reason, addedBy: r.Added_By, addedDate: r.Added_Date,
        status: r.Status, supportingEvidence: r.Supporting_Evidence,
        createdAt: r.Created_At, updatedAt: r.Updated_At,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "DAILY_INGRESS_EGRESS").forEach(function (r) {
    if (r.Record_ID || r.Vehicle_Number) {
      handleSyncMovement_({
        id: r.Record_ID || "MOV-MIG-" + Date.now().toString(36) + "-" + migrated,
        date: r.Date, vehicleNumber: r.Vehicle_Number, vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color, vehicleCategory: r.Vehicle_Category,
        entryTime: r.Entry_Time, entryCamera: r.Entry_Camera,
        exitTime: r.Exit_Time, exitCamera: r.Exit_Camera,
        totalStayDuration: r.Total_Stay_Duration, visitStatus: r.Visit_Status,
        verificationStatus: r.Verification_Status,
      });
      migrated++;
    }
  });

  const oldParked = readExistingSheetObjects_(ss, "CURRENTLY_PARKED")
    .filter(function (r) { return Boolean(r.Vehicle_Number); })
    .map(function (r) {
      return {
        vehicleNumber: r.Vehicle_Number, vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color, vehicleCategory: r.Vehicle_Category,
        entryDate: r.Entry_Date, entryTime: r.Entry_Time, entryCamera: r.Entry_Camera,
        totalStayDuration: r.Total_Stay_Duration, parkingStatus: r.Parking_Status || "ACTIVE",
      };
    });
  if (oldParked.length > 0) {
    handleSyncCurrentlyParked_(oldParked);
    migrated += oldParked.length;
  }

  readExistingSheetObjects_(ss, "VEHICLE_DETECTIONS").forEach(function (r) {
    if (r.Detection_ID || r.Registration_Number) {
      handleSyncDetection_({
        id: r.Detection_ID || "DET-MIG-" + Date.now().toString(36) + "-" + migrated,
        detectionDate: r.Detection_Date, detectionTime: r.Detection_Time,
        cameraId: r.Camera_ID, cameraLocation: r.Camera_Location,
        plateNumber: r.Registration_Number, vehicleType: r.Vehicle_Type,
        vehicleColor: r.Vehicle_Color, confidence: r.OCR_Confidence,
        vehicleSnapshotUrl: r.Vehicle_Snapshot_URL,
        plateSnapshotUrl: r.Number_Plate_Snapshot_URL,
        verificationStatus: r.Verification_Status,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "Cameras").forEach(function (r) {
    if (r.id || r.cameraId || r.name) { handleCreateCamera_(r); migrated++; }
  });

  const oldHealth = readExistingSheetObjects_(ss, "CameraHealthLogs");
  if (oldHealth.length > 0) {
    handleRecordHeartbeat_(oldHealth.slice(-100));
    migrated += Math.min(oldHealth.length, 100);
  }

  readExistingSheetObjects_(ss, "BARRIER_GATES").forEach(function (r) {
    if (r.Gate_ID) {
      handleSyncBarrierGate_({
        gateId: r.Gate_ID, name: r.Gate_Name, cameraId: r.Camera_ID,
        direction: r.Direction, status: r.Status, mode: r.Mode,
        isRealHardware: r.Real_Hardware === true || String(r.Real_Hardware).toLowerCase() === "true",
        hardwareConfirmed: r.Hardware_Confirmed === true || String(r.Hardware_Confirmed).toLowerCase() === "true",
        lastAction: r.Last_Action, lastActionBy: r.Last_Action_By, lastActionAt: r.Last_Action_At,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "SECURITY_ALERTS").forEach(function (r) {
    if (r.Alert_ID || r.Vehicle_Number) {
      handleSyncSecurityAlert_({
        id: r.Alert_ID, vehicleNumber: r.Vehicle_Number, threatLevel: r.Threat_Level,
        reason: r.Reason, cameraId: r.Camera_ID, cameraName: r.Camera_Name,
        location: r.Location, zone: r.Zone, detectionTimestamp: r.Detection_Timestamp,
        status: r.Status, acknowledgedBy: r.Acknowledged_By, acknowledgedAt: r.Acknowledged_At,
        resolvedBy: r.Resolved_By, resolvedAt: r.Resolved_At,
        resolutionNotes: r.Resolution_Notes, barrierActionTaken: r.Barrier_Action,
        snapshotUrl: r.Snapshot_URL, createdAt: r.Created_At,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "CameraAlerts").forEach(function (r) {
    if (r.id || r.cameraId) {
      handleRecordAlert_({
        id: r.id, cameraId: r.cameraId, cameraName: r.cameraName, zone: r.zone,
        severity: r.severity, eventType: r.eventType, message: r.message,
        acknowledged: r.acknowledged === true || String(r.acknowledged).toLowerCase() === "true",
        createdAt: r.createdAt,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "SECURITY_AUDIT").forEach(function (r) {
    if (r.Audit_ID || r.Action) {
      handleSyncSecurityAudit_({
        id: r.Audit_ID, timestamp: r.Timestamp, operatorId: r.Operator_ID,
        operatorName: r.Operator_Name, action: r.Action, targetType: r.Target_Type,
        targetId: r.Target_ID, summary: r.Summary, details: r.Details_JSON,
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "DAILY_REPORT").forEach(function (r) {
    if (r.Report_Date) {
      handleSyncDailyReport_({
        reportDate: String(r.Report_Date), totalEntries: Number(r.Total_Entries || 0),
        totalExits: Number(r.Total_Exits || 0), currentlyParked: Number(r.Currently_Parked || 0),
        registeredVehicles: Number(r.Registered_Vehicles || 0),
        visitorVehicles: Number(r.Visitor_Vehicles || 0),
        unregisteredVehicles: Number(r.Unregistered_Vehicles || 0),
        blacklistedDetections: Number(r.Blacklisted_Detections || 0),
        averageStayDuration: String(r.Average_Stay_Duration || "0m"),
        maximumStayDuration: String(r.Maximum_Stay_Duration || "0m"),
        minimumStayDuration: String(r.Minimum_Stay_Duration || "0m"),
      });
      migrated++;
    }
  });

  readExistingSheetObjects_(ss, "WEEKLY_REPORT").forEach(function (r) {
    if (r.Week_Start_Date) {
      handleSyncWeeklyReport_({
        weekStartDate: String(r.Week_Start_Date), weekEndDate: String(r.Week_End_Date || ""),
        totalEntries: Number(r.Total_Entries || 0), totalExits: Number(r.Total_Exits || 0),
        averageDailyTraffic: Number(r.Average_Daily_Traffic || 0),
        totalUniqueVehicles: Number(r.Total_Unique_Vehicles || 0),
        averageStayDuration: String(r.Average_Stay_Duration || "0m"),
        maximumStayDuration: String(r.Maximum_Stay_Duration || "0m"),
        totalVisitorVehicles: Number(r.Total_Visitor_Vehicles || 0),
        totalBlacklistIncidents: Number(r.Total_Blacklist_Incidents || 0),
      });
      migrated++;
    }
  });

  const oldLogs = readExistingSheetObjects_(ss, "SYSTEM_LOGS");
  if (oldLogs.length > 0) {
    saveJsonStore_(SCRIPT_STORES.SYSTEM_LOGS, loadJsonStore_(SCRIPT_STORES.SYSTEM_LOGS).concat(oldLogs.slice(-60)), 80);
  }

  // Activate VEHICLES first, then strictly delete EVERY non-ANPR tab
  // (including DB_1_Candidates, DB_2_Academic_Profile, DB_3_Candidate_Activities,
  // DB_4_Entrance_Exams, DB_5_Assessment_Master, Sheet1, and any other unrelated tabs)
  const anchorSheet = ss.getSheetByName(SHEET_NAMES.VEHICLES);
  if (anchorSheet) {
    try { ss.setActiveSheet(anchorSheet); } catch (_e) {}
  }

  ss.getSheets().slice().forEach(function (sheet) {
    const name = sheet.getName();
    if (ORDERED_CORE_TABS.indexOf(name) !== -1) return;
    if (ss.getSheets().length <= ORDERED_CORE_TABS.length) return;

    try {
      if (sheet.isSheetHidden && sheet.isSheetHidden()) sheet.showSheet();
    } catch (_hErr) {}

    try {
      if (sheet.getProtections && SpreadsheetApp.ProtectionType) {
        sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) {
          if (p.canEdit()) p.remove();
        });
      }
    } catch (_pErr) {}

    try {
      ss.deleteSheet(sheet);
      removedTabs.push(name);
    } catch (_delErr) {}
  });

  return { migratedRecords: migrated, removedTabs: removedTabs };
}

function orderCoreTabs_(ss) {
  try {
    for (let i = 0; i < ORDERED_CORE_TABS.length; i++) {
      const sheet = ss.getSheetByName(ORDERED_CORE_TABS[i]);
      if (sheet) { ss.setActiveSheet(sheet); ss.moveActiveSheet(i + 1); }
    }
    const first = ss.getSheetByName(SHEET_NAMES.VEHICLES);
    if (first) ss.setActiveSheet(first);
  } catch (_e) {}
}

// ============================================================================
// HTTP ROUTERS (doGet & doPost)
// ============================================================================

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || "health";
    validateApiKey_(e && e.parameter && e.parameter.apiKey);
    ensureCleanSchemaOnce_();

    switch (action) {
      case "health": {
        const ss = getSpreadsheet_();
        const evSheet = ensureSheet_(ss, SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS);
        return jsonResponse_({
          ok: true,
          service: "Gatewatch ANPR Consolidated 5-Tab + .gs Storage Engine",
          version: "5.5.0",
          operator: SINGLE_OPERATOR,
          access: "full",
          roles: "single-operator",
          timestamp: new Date().toISOString(),
          databaseName: "ANPR_VEHICLE_MONITORING_DATABASE",
          activeSheets: ORDERED_CORE_TABS,
          cameraCount: readCameraRows_().length,
          alertCount: readAlertRows_().length,
          videoEvidenceCount: Math.max(0, evSheet.getLastRow() - 1),
          blacklistCount: readBlacklistRows_().length,
          securityAlertCount: readSecurityAlerts_().length,
        });
      }
      case "cleanupTabs": return jsonResponse_(initializeDatabase());
      case "getCurrentlyParked": return jsonResponse_({ ok: true, data: readCurrentlyParkedRows_() });
      case "getVehicleMaster": return jsonResponse_({ ok: true, data: readVehicleMasterRows_() });
      case "getVehicleTags": return jsonResponse_({ ok: true, data: readVehicleTagRows_() });
      case "getBlacklist": return jsonResponse_({ ok: true, data: readBlacklistRows_() });
      case "getMovements": return jsonResponse_({ ok: true, data: readMovementRows_() });
      case "getDetections": return jsonResponse_({ ok: true, data: readDetectionRows_() });
      case "getDailyReport": return jsonResponse_({ ok: true, data: loadJsonStore_(SCRIPT_STORES.DAILY_REPORTS) });
      case "getWeeklyReport": return jsonResponse_({ ok: true, data: loadJsonStore_(SCRIPT_STORES.WEEKLY_REPORTS) });
      case "listCameras":
      case "getCameras": return jsonResponse_({ ok: true, data: readCameraRows_() });
      case "getHealthLogs": return jsonResponse_({ ok: true, data: loadJsonStore_(SCRIPT_STORES.CAMERA_HEALTH) });
      case "listAlerts": {
        const limit = Number((e && e.parameter && e.parameter.limit) || 50);
        return jsonResponse_({ ok: true, data: readAlertRows_().slice(-Math.max(1, limit)).reverse() });
      }
      case "getVideoEvidence":
      case "listVideoEvidence": return jsonResponse_({ ok: true, data: readSheetRows_(SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS) });
      case "getSecurityAlerts": return jsonResponse_({ ok: true, data: readSecurityAlerts_() });
      case "getBarrierGates": return jsonResponse_({ ok: true, data: readBarrierGateRows_() });
      case "getSecurityAudit": return jsonResponse_({ ok: true, data: readSecurityAuditRows_() });
      case "getSystemLogs": return jsonResponse_({ ok: true, data: loadJsonStore_(SCRIPT_STORES.SYSTEM_LOGS) });
      case "getOperationsSnapshot": return jsonResponse_({ ok: true, data: buildOperationsSnapshot_() });
      case "getKpiCards": return jsonResponse_({ ok: true, operator: SINGLE_OPERATOR, data: loadJsonStore_(SCRIPT_STORES.KPI_CARDS) });
      default: return jsonResponse_({ ok: false, error: "Unknown GET action: " + action });
    }
  } catch (err) {
    logSystemError_("doGet", err.message || String(err));
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const postData = parsePostData_(e);
    const action = postData.action;
    validateApiKey_(postData.apiKey);
    ensureCleanSchemaOnce_();

    switch (action) {
      case "cleanupTabs": return jsonResponse_(initializeDatabase());
      case "syncDetection": return handleSyncDetection_(postData.detection);
      case "syncMovement": return handleSyncMovement_(postData.movement);
      case "syncCurrentlyParked": return handleSyncCurrentlyParked_(postData.parkedVehicles);
      case "syncVehicleMaster": return handleSyncVehicleMaster_(postData.vehicle);
      case "syncDailyReport": return handleSyncDailyReport_(postData.report);
      case "syncWeeklyReport": return handleSyncWeeklyReport_(postData.report);
      case "syncVehicleTags": return handleSyncVehicleTags_(postData.tagRecord);
      case "bulkSync": return handleBulkSync_(postData.payload);
      case "createCamera": return handleCreateCamera_(postData.data);
      case "updateCamera": return handleUpdateCamera_(postData.id, postData.data);
      case "deleteCamera": return handleDeleteCamera_(postData.id);
      case "toggleCamera": return handleToggleCamera_(postData.id, postData.enabled);
      case "assignZone": return handleAssignZone_(postData.id, postData.location, postData.zone);
      case "seedDefaults": return handleSeedDefaults_(postData.cameras);
      case "recordHeartbeat": return handleRecordHeartbeat_(postData.data || postData.heartbeat);
      case "recordAlert": return handleRecordAlert_(postData.data || postData.alert);
      case "acknowledgeAlert": return handleAcknowledgeAlert_(postData.id);
      case "acknowledgeAllAlerts": return handleAcknowledgeAllAlerts_(postData.operatorName || SINGLE_OPERATOR);
      case "syncKpiCards": return handleSyncKpiCards_(postData.cards || postData.data);
      case "syncIncident": return handleSyncIncident_(postData.incident || postData.data);
      case "syncVideoEvidence": return handleSyncVideoEvidence_(postData.evidence || postData.data);
      case "syncBlacklist": return handleSyncBlacklist_(postData.blacklist || postData.data);
      case "syncSecurityAlert": return handleSyncSecurityAlert_(postData.securityAlert || postData.alert || postData.data);
      case "syncBarrierGate": return handleSyncBarrierGate_(postData.gate || postData.data);
      case "syncSecurityAudit": return handleSyncSecurityAudit_(postData.audit || postData.data);
      default: return jsonResponse_({ ok: false, error: "Unknown POST action: " + action });
    }
  } catch (err) {
    logSystemError_("doPost", err.message || String(err));
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

// ============================================================================
// TAB 1: VEHICLES (MASTER + TAGS + BLACKLIST)
// ============================================================================

function normalizePlateKey_(plate) {
  return String(plate || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function emptyVehicleRow_(now) {
  return [
    "VEH-" + Math.random().toString(36).slice(2, 8).toUpperCase(), "", "", "", "",
    "Visitor", "Car", "Unknown", "", now.slice(0, 10), "Authorized",
    0, "0m", "", "", "", "NONE", "", "", "", "", "", now, now,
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
  if (!vehicle || (!vehicle.vehicleId && !vehicle.registrationNumber)) throw new Error("Invalid vehicle master payload.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  const now = new Date().toISOString();
  const regNum = String(vehicle.registrationNumber || "").trim();
  const normKey = normalizePlateKey_(regNum);

  upsertVehicleByMatcher_(sheet, function (row) {
    return (normKey && normalizePlateKey_(row[1]) === normKey) || (vehicle.vehicleId && String(row[0]) === String(vehicle.vehicleId));
  }, function (existing) {
    const b = existing || emptyVehicleRow_(now);
    b[0] = vehicle.vehicleId || b[0];
    b[1] = regNum || b[1];
    b[2] = normKey || b[2];
    b[3] = vehicle.ownerName !== undefined ? vehicle.ownerName : b[3];
    b[4] = vehicle.contactNumber !== undefined ? vehicle.contactNumber : b[4];
    b[5] = vehicle.vehicleCategory || b[5] || "Visitor";
    b[6] = vehicle.vehicleType || b[6] || "Car";
    b[7] = vehicle.vehicleColor || b[7] || "Unknown";
    b[8] = vehicle.department !== undefined ? vehicle.department : b[8];
    b[9] = vehicle.registrationDate || b[9] || now.slice(0, 10);
    b[10] = vehicle.authorizationStatus || b[10] || "Authorized";
    b[22] = existing ? b[22] || now : vehicle.createdAt || now;
    b[23] = now;
    return b;
  });
  return jsonResponse_({ ok: true, registrationNumber: regNum || vehicle.vehicleId });
}

function handleSyncVehicleTags_(tagRecord) {
  if (!tagRecord || !tagRecord.vehicleNumber) throw new Error("Tag record requires vehicleNumber.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  const now = new Date().toISOString();
  const normKey = normalizePlateKey_(tagRecord.vehicleNumber);
  const tags = Array.isArray(tagRecord.assignedTags) ? tagRecord.assignedTags.join(", ") : String(tagRecord.assignedTags || "");

  upsertVehicleByMatcher_(sheet, function (row) {
    return normalizePlateKey_(row[1]) === normKey;
  }, function (existing) {
    const b = existing || emptyVehicleRow_(now);
    b[1] = b[1] || tagRecord.vehicleNumber;
    b[2] = normKey || b[2];
    b[5] = tagRecord.vehicleCategory || b[5] || "Visitor";
    b[6] = tagRecord.vehicleType || b[6] || "Car";
    b[7] = tagRecord.vehicleColor || b[7] || "Unknown";
    b[11] = Number(tagRecord.frequencyOfVisits || b[11] || 1);
    b[12] = tagRecord.averageStayDuration || b[12] || "0m";
    b[13] = tagRecord.lastSeen || now;
    b[14] = tags;
    b[23] = now;
    return b;
  });
  return jsonResponse_({ ok: true, vehicleNumber: tagRecord.vehicleNumber });
}

function handleSyncBlacklist_(entry) {
  if (!entry) throw new Error("Missing blacklist payload.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  const now = new Date().toISOString();
  const blId = entry.id || "BL-" + Date.now().toString(36).toUpperCase();
  const normKey = normalizePlateKey_(entry.normalizedPlate || entry.vehicleNumber);
  const status = String(entry.status || "ACTIVE").toUpperCase();

  upsertVehicleByMatcher_(sheet, function (row) {
    return (entry.id && String(row[15]) === String(entry.id)) || (normKey && normalizePlateKey_(row[1]) === normKey);
  }, function (existing) {
    const b = existing || emptyVehicleRow_(now);
    b[1] = b[1] || entry.vehicleNumber || "";
    b[2] = normKey || b[2];
    if (status === "ACTIVE") b[10] = "BLACKLISTED";
    else if (b[10] === "BLACKLISTED") b[10] = "Authorized";
    b[15] = blId;
    b[16] = status;
    b[17] = entry.threatLevel || b[17] || "Warning";
    b[18] = entry.reason !== undefined ? entry.reason : b[18];
    b[19] = entry.addedBy || b[19] || "Security Admin";
    b[20] = entry.addedDate || b[20] || now.slice(0, 10);
    b[21] = entry.supportingEvidence !== undefined ? entry.supportingEvidence : b[21];
    b[22] = existing ? b[22] || now : entry.createdAt || now;
    b[23] = entry.updatedAt || now;
    return b;
  });
  return jsonResponse_({ ok: true, id: blId });
}

function readVehicleMasterRows_() {
  return readSheetRows_(SHEET_NAMES.VEHICLES, VEHICLES_HEADERS).map(function (r) {
    return {
      Vehicle_ID: r.Vehicle_ID, Registration_Number: r.Registration_Number,
      Normalized_Plate: r.Normalized_Plate, Owner_Name: r.Owner_Name,
      Contact_Number: r.Contact_Number, Vehicle_Category: r.Vehicle_Category,
      Vehicle_Type: r.Vehicle_Type, Vehicle_Color: r.Vehicle_Color,
      Department: r.Department, Registration_Date: r.Registration_Date,
      Authorization_Status: r.Authorization_Status, Frequency_Of_Visits: r.Frequency_Of_Visits,
      Average_Stay_Duration: r.Average_Stay_Duration, Last_Seen: r.Last_Seen,
      Assigned_Tags: r.Assigned_Tags, Blacklist_Status: r.Blacklist_Status,
      Threat_Level: r.Threat_Level, Created_At: r.Created_At, Updated_At: r.Updated_At,
    };
  });
}

function readVehicleTagRows_() {
  return readSheetRows_(SHEET_NAMES.VEHICLES, VEHICLES_HEADERS)
    .filter(function (r) { return Boolean(r.Assigned_Tags || Number(r.Frequency_Of_Visits) > 0); })
    .map(function (r) {
      return {
        Vehicle_Number: r.Registration_Number, Vehicle_Type: r.Vehicle_Type,
        Vehicle_Color: r.Vehicle_Color, Vehicle_Category: r.Vehicle_Category,
        Frequency_Of_Visits: Number(r.Frequency_Of_Visits || 0),
        Average_Stay_Duration: r.Average_Stay_Duration, Last_Seen: r.Last_Seen,
        Assigned_Tags: r.Assigned_Tags,
      };
    });
}

function readBlacklistRows_() {
  return readSheetRows_(SHEET_NAMES.VEHICLES, VEHICLES_HEADERS)
    .filter(function (r) {
      const st = String(r.Blacklist_Status || "NONE").toUpperCase();
      return Boolean(r.Blacklist_ID) || (st !== "" && st !== "NONE");
    })
    .map(function (r) {
      return {
        Blacklist_ID: r.Blacklist_ID, Vehicle_Number: r.Registration_Number,
        Normalized_Plate: r.Normalized_Plate, Threat_Level: r.Threat_Level,
        Reason: r.Blacklist_Reason, Added_By: r.Added_By, Added_Date: r.Added_Date,
        Status: r.Blacklist_Status, Supporting_Evidence: r.Supporting_Evidence,
        Created_At: r.Created_At, Updated_At: r.Updated_At,
      };
    });
}

// ============================================================================
// TAB 2: VEHICLE_MOVEMENTS (MOVEMENTS + CURRENTLY PARKED + DETECTIONS)
// ============================================================================

function handleSyncMovement_(movement) {
  const movId = movement && (movement.id || movement.recordId);
  if (!movement || !movId) throw new Error("Invalid movement payload: id is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  const now = new Date().toISOString();
  const visitStatus = movement.visitStatus || "ACTIVE";
  const isExited = Boolean(movement.exitTime) || String(visitStatus).toUpperCase() === "COMPLETED";

  upsertRowByColumn_(sheet, 1, movId, [
    movId, "MOVEMENT", movement.date || now.slice(0, 10),
    movement.plateNumber || movement.vehicleNumber || "",
    movement.vehicleType || "Car", movement.vehicleColor || "Unknown",
    movement.vehicleCategory || "Visitor", movement.entryTime || "",
    movement.entryCamera || "", movement.exitTime || "", movement.exitCamera || "",
    movement.totalStayDuration || "", visitStatus,
    isExited ? "EXITED" : (movement.parkingStatus || "ACTIVE"),
    movement.cameraId || "", movement.cameraLocation || movement.entryCamera || "",
    movement.confidence || "", movement.vehicleSnapshotUrl || "",
    movement.plateSnapshotUrl || "", movement.verificationStatus || "VERIFIED", now,
  ]);
  pruneSheetRows_(sheet, MAX_MOVEMENT_ROWS);
  return jsonResponse_({ ok: true, syncedMovementId: movId });
}

function handleSyncDetection_(detection) {
  if (!detection || !detection.id) throw new Error("Invalid detection payload: id is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  const now = new Date().toISOString();

  upsertRowByColumn_(sheet, 1, detection.id, [
    detection.id, "DETECTION", detection.detectionDate || now.slice(0, 10),
    detection.plateNumber || "", detection.vehicleType || "Car",
    detection.vehicleColor || "Unknown", detection.vehicleCategory || "Unknown",
    detection.detectionTime || new Date().toLocaleTimeString("en-IN", { hour12: false }),
    detection.cameraLocation || detection.cameraId || "", "", "", "",
    "DETECTED", "-", detection.cameraId || "", detection.cameraLocation || "",
    detection.confidence || 0, detection.vehicleSnapshotUrl || "",
    detection.plateSnapshotUrl || "", detection.verificationStatus || "UNVERIFIED", now,
  ]);
  pruneSheetRows_(sheet, MAX_MOVEMENT_ROWS);
  return jsonResponse_({ ok: true, syncedId: detection.id });
}

function handleSyncCurrentlyParked_(parkedInput) {
  const list = Array.isArray(parkedInput) ? parkedInput : parkedInput ? [parkedInput] : [];
  const nowIso = new Date().toISOString();
  const formattedStore = list.map(function (v) {
    return {
      Vehicle_Number: v.plateNumber || v.vehicleNumber || "",
      Vehicle_Type: v.vehicleType || "Car", Vehicle_Color: v.vehicleColor || "Unknown",
      Vehicle_Category: v.vehicleCategory || "Visitor",
      Entry_Date: v.entryDate || nowIso.slice(0, 10), Entry_Time: v.entryTime || "",
      Entry_Camera: v.entryCamera || "", Total_Stay_Duration: v.totalStayDuration || "",
      Parking_Status: v.parkingStatus || "ACTIVE", Last_Updated: nowIso,
    };
  });
  saveJsonStore_(SCRIPT_STORES.CURRENTLY_PARKED, formattedStore, 500);

  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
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
      const pk = normalizePlateKey_(data[i][3]);
      const isRowOpen = !data[i][9] && String(data[i][12] || "").toUpperCase() !== "COMPLETED" && String(data[i][13] || "").toUpperCase() !== "EXITED";
      if (isRowOpen && pk && activeByPlate[pk] && !seenPlates[pk]) {
        data[i][11] = activeByPlate[pk].Total_Stay_Duration || data[i][11];
        data[i][13] = activeByPlate[pk].Parking_Status || "ACTIVE";
        data[i][20] = nowIso;
        seenPlates[pk] = true;
        changed = true;
      } else if (isRowOpen && Array.isArray(parkedInput) && (!pk || !activeByPlate[pk]) && recType === "PARKED") {
        data[i][12] = "COMPLETED";
        data[i][13] = "EXITED";
        data[i][20] = nowIso;
        changed = true;
      }
    }
    if (changed) sheet.getRange(2, 1, data.length, VEHICLE_MOVEMENTS_HEADERS.length).setValues(data);
  }

  formattedStore.forEach(function (p) {
    const pk = normalizePlateKey_(p.Vehicle_Number);
    if (pk && !seenPlates[pk]) {
      const synthId = "PARKED-" + pk + "-" + (p.Entry_Date || nowIso.slice(0, 10));
      upsertRowByColumn_(sheet, 1, synthId, [
        synthId, "PARKED", p.Entry_Date, p.Vehicle_Number, p.Vehicle_Type,
        p.Vehicle_Color, p.Vehicle_Category, p.Entry_Time, p.Entry_Camera,
        "", "", p.Total_Stay_Duration, "ACTIVE", p.Parking_Status,
        "", p.Entry_Camera, "", "", "", "VERIFIED", nowIso,
      ]);
    }
  });
  return jsonResponse_({ ok: true, activeCount: formattedStore.length });
}

function readCurrentlyParkedRows_() {
  const stored = loadJsonStore_(SCRIPT_STORES.CURRENTLY_PARKED);
  if (stored.length > 0) return stored;
  return readSheetRows_(SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS)
    .filter(function (r) {
      const ps = String(r.Parking_Status || "").toUpperCase();
      return (r.Record_Type === "MOVEMENT" || r.Record_Type === "PARKED") && (ps === "ACTIVE" || ps === "OVERSTAY");
    })
    .map(function (r) {
      return {
        Vehicle_Number: r.Vehicle_Number, Vehicle_Type: r.Vehicle_Type,
        Vehicle_Color: r.Vehicle_Color, Vehicle_Category: r.Vehicle_Category,
        Entry_Date: r.Date, Entry_Time: r.Entry_Time, Entry_Camera: r.Entry_Camera,
        Total_Stay_Duration: r.Total_Stay_Duration, Parking_Status: r.Parking_Status,
        Last_Updated: r.Last_Updated,
      };
    });
}

function readMovementRows_() {
  return readSheetRows_(SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS).filter(function (r) {
    return r.Record_Type === "MOVEMENT" || r.Record_Type === "PARKED";
  });
}

function readDetectionRows_() {
  return readSheetRows_(SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS)
    .filter(function (r) { return r.Record_Type === "DETECTION"; })
    .map(function (r) {
      return {
        Detection_ID: r.Record_ID, Detection_Date: r.Date, Detection_Time: r.Entry_Time,
        Camera_ID: r.Camera_ID, Camera_Location: r.Camera_Location,
        Registration_Number: r.Vehicle_Number, Vehicle_Type: r.Vehicle_Type,
        Vehicle_Color: r.Vehicle_Color, OCR_Confidence: r.OCR_Confidence,
        Vehicle_Snapshot_URL: r.Vehicle_Snapshot_URL,
        Number_Plate_Snapshot_URL: r.Number_Plate_Snapshot_URL,
        Verification_Status: r.Verification_Status,
      };
    });
}

function handleSyncDailyReport_(report) {
  if (!report || !report.reportDate) throw new Error("Report payload must include reportDate.");
  upsertJsonStoreByKey_(SCRIPT_STORES.DAILY_REPORTS, "Report_Date", report.reportDate, {
    Report_Date: report.reportDate, Total_Entries: report.totalEntries || 0,
    Total_Exits: report.totalExits || 0, Currently_Parked: report.currentlyParked || 0,
    Registered_Vehicles: report.registeredVehicles || 0, Visitor_Vehicles: report.visitorVehicles || 0,
    Unregistered_Vehicles: report.unregisteredVehicles || 0,
    Blacklisted_Detections: report.blacklistedDetections || 0,
    Average_Stay_Duration: report.averageStayDuration || "0m",
    Maximum_Stay_Duration: report.maximumStayDuration || "0m",
    Minimum_Stay_Duration: report.minimumStayDuration || "0m",
  }, 60);
  return jsonResponse_({ ok: true, reportDate: report.reportDate });
}

function handleSyncWeeklyReport_(report) {
  if (!report || !report.weekStartDate) throw new Error("Weekly report payload must include weekStartDate.");
  upsertJsonStoreByKey_(SCRIPT_STORES.WEEKLY_REPORTS, "Week_Start_Date", report.weekStartDate, {
    Week_Start_Date: report.weekStartDate, Week_End_Date: report.weekEndDate || "",
    Total_Entries: report.totalEntries || 0, Total_Exits: report.totalExits || 0,
    Average_Daily_Traffic: report.averageDailyTraffic || 0,
    Total_Unique_Vehicles: report.totalUniqueVehicles || 0,
    Average_Stay_Duration: report.averageStayDuration || "0m",
    Maximum_Stay_Duration: report.maximumStayDuration || "0m",
    Total_Visitor_Vehicles: report.totalVisitorVehicles || 0,
    Total_Blacklist_Incidents: report.totalBlacklistIncidents || 0,
  }, 52);
  return jsonResponse_({ ok: true, weekStartDate: report.weekStartDate });
}

function handleBulkSync_(payload) {
  if (!payload) throw new Error("Bulk sync payload is empty.");
  const res = { detections: 0, movements: 0, currentlyParked: 0, tags: 0, videoEvidence: 0, blacklist: 0, securityAlerts: 0, barrierGates: 0, securityAudit: 0 };
  if (Array.isArray(payload.detections)) payload.detections.forEach(function (d) { handleSyncDetection_(d); res.detections++; });
  if (Array.isArray(payload.movements)) payload.movements.forEach(function (m) { handleSyncMovement_(m); res.movements++; });
  if (Array.isArray(payload.currentlyParked)) { handleSyncCurrentlyParked_(payload.currentlyParked); res.currentlyParked = payload.currentlyParked.length; }
  if (Array.isArray(payload.vehicleTags)) payload.vehicleTags.forEach(function (t) { handleSyncVehicleTags_(t); res.tags++; });
  if (payload.dailyReport) handleSyncDailyReport_(payload.dailyReport);
  if (payload.weeklyReport) handleSyncWeeklyReport_(payload.weeklyReport);
  if (Array.isArray(payload.videoEvidence)) payload.videoEvidence.forEach(function (ev) { handleSyncVideoEvidence_(ev); res.videoEvidence++; });
  if (Array.isArray(payload.blacklist)) payload.blacklist.forEach(function (bl) { handleSyncBlacklist_(bl); res.blacklist++; });
  if (Array.isArray(payload.securityAlerts)) payload.securityAlerts.forEach(function (sa) { handleSyncSecurityAlert_(sa); res.securityAlerts++; });
  if (Array.isArray(payload.barrierGates)) payload.barrierGates.forEach(function (gt) { handleSyncBarrierGate_(gt); res.barrierGates++; });
  if (Array.isArray(payload.securityAudit)) payload.securityAudit.forEach(function (aud) { handleSyncSecurityAudit_(aud); res.securityAudit++; });
  return jsonResponse_({ ok: true, bulkResults: res });
}

// ============================================================================
// TAB 3: VIDEO_EVIDENCE (GOOGLE DRIVE BACKUP + SHEET)
// ============================================================================

function getOrCreateEvidenceFolder_() {
  const folders = DriveApp.getFoldersByName(DRIVE_EVIDENCE_FOLDER_NAME);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(DRIVE_EVIDENCE_FOLDER_NAME);
}

function saveMediaToDrive_(evidence) {
  const raw = evidence.mediaDataBase64;
  if (!raw || typeof raw !== "string") return { fileId: "", fileUrl: evidence.mediaUrl || "" };
  try {
    let body = raw;
    let mime = evidence.mimeType || "image/png";
    if (raw.indexOf("data:") === 0 && raw.indexOf(";base64,") !== -1) {
      const parts = raw.split(";base64,");
      mime = parts[0].replace("data:", "") || mime;
      body = parts[1] || "";
    }
    if (!body) return { fileId: "", fileUrl: evidence.mediaUrl || "" };
    const ext = mime.indexOf("video/") === 0 ? (mime.indexOf("mp4") !== -1 ? "mp4" : "webm") : (mime.indexOf("jpeg") !== -1 ? "jpg" : "png");
    const safePlate = String(evidence.vehicleNumber || "UNSPECIFIED").replace(/[^A-Za-z0-9_-]/g, "_");
    const blob = Utilities.newBlob(Utilities.base64Decode(body), mime, (evidence.id || "EVID") + "_" + safePlate + "." + ext);
    const file = getOrCreateEvidenceFolder_().createFile(blob);
    try { file.setDescription("Gatewatch Evidence | Vehicle: " + (evidence.vehicleNumber || "UNSPECIFIED") + " | Gate: " + (evidence.gateName || "")); } catch (_e) {}
    return { fileId: file.getId(), fileUrl: file.getUrl() };
  } catch (err) {
    logSystemError_("saveMediaToDrive_", err.message || "Drive upload failed");
    return { fileId: "", fileUrl: evidence.mediaUrl || "" };
  }
}

function handleSyncVideoEvidence_(evidence) {
  if (!evidence) throw new Error("Missing video evidence payload.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS);
  const now = new Date().toISOString();
  const evId = evidence.id || "EVID-" + Date.now().toString(36).toUpperCase();
  const capturedAt = evidence.capturedAt || now;
  const gps = evidence.gpsCoordinates && evidence.gpsCoordinates.label ? evidence.gpsCoordinates.label : (typeof evidence.gpsCoordinates === "string" ? evidence.gpsCoordinates : "");
  const drive = saveMediaToDrive_(evidence);
  const finalUrl = drive.fileUrl || evidence.mediaUrl || "";

  upsertRowByColumn_(sheet, 1, evId, [
    evId, evidence.dateStr || capturedAt.slice(0, 10), evidence.timeStr || capturedAt.slice(11, 19),
    capturedAt, evidence.mediaType || "image", evidence.sourceType || "mobile_camera",
    evidence.title || "Field Evidence", evidence.vehicleNumber || "UNSPECIFIED",
    evidence.gateId || "", evidence.gateName || "", evidence.cameraId || "",
    evidence.cameraName || "", evidence.incidentCategory || "Other", evidence.location || "",
    gps, evidence.operatorName || "Field Guard", evidence.notes || "",
    evidence.incidentRemarks || "", evidence.syncStatus || "SYNCED", drive.fileId, finalUrl,
  ]);
  pruneSheetRows_(sheet, MAX_VIDEO_EVIDENCE_ROWS);
  return jsonResponse_({ ok: true, id: evId, driveFileId: drive.fileId, driveUrl: finalUrl });
}

// ============================================================================
// TAB 4: CAMERAS_AND_GATES (CAMERAS + LIVE TELEMETRY + BARRIER GATES)
// ============================================================================

function cameraToRow_(cam, tel) {
  const now = new Date().toISOString();
  const t = tel || {};
  return [
    cam.id || "cam-" + Date.now().toString(36), "CAMERA", cam.cameraId || cam.camera_id || "",
    cam.name || "", cam.location || "", cam.zone || "", cam.ipAddress || cam.ip_address || "",
    cam.streamType || cam.stream_type || "simulated", cam.streamUrl || cam.stream_url || "",
    cam.rtspSourceUrl || cam.rtsp_source_url || "", cam.gatewayProtocol || cam.gateway_protocol || "hls",
    cam.resolution || "1920x1080", Number(cam.fps || 25), cam.direction || "Entry",
    cam.status || "ONLINE", cam.enabled !== false, cam.installationDate || cam.installation_date || now.slice(0, 10),
    cam.lastHeartbeat || cam.last_heartbeat || now, cam.description || "", cam.previewImage || cam.preview_image || "",
    Number(t.liveFps !== undefined ? t.liveFps : cam.fps || 25), Number(t.latencyMs || 0),
    Number(t.uptimePercent !== undefined ? t.uptimePercent : 100), Number(t.connectionFailures || 0),
    Number(t.reconnectionCount || 0), "", "", "", "", "", cam.createdAt || cam.created_at || now, now,
  ];
}

function readCameraRows_() {
  return readSheetRows_(SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS)
    .filter(function (r) { return String(r.Asset_Type || "CAMERA") === "CAMERA"; })
    .map(function (r) {
      return {
        id: String(r.id || ""), cameraId: String(r.cameraId || ""), name: String(r.name || ""),
        location: String(r.location || ""), zone: String(r.zone || ""), ipAddress: String(r.ipAddress || ""),
        streamType: String(r.streamType || "simulated"), streamUrl: String(r.streamUrl || ""),
        rtspSourceUrl: String(r.rtspSourceUrl || ""), gatewayProtocol: String(r.gatewayProtocol || "hls"),
        resolution: String(r.resolution || "1920x1080"), fps: Number(r.fps || 25),
        direction: String(r.direction || "Entry"), status: String(r.status || "ONLINE"),
        enabled: r.enabled === true || String(r.enabled).toLowerCase() === "true",
        installationDate: String(r.installationDate || ""), lastHeartbeat: String(r.lastHeartbeat || ""),
        description: String(r.description || ""), previewImage: String(r.previewImage || ""),
        createdAt: String(r.Created_At || ""), updatedAt: String(r.Updated_At || ""),
      };
    });
}

function handleCreateCamera_(data) {
  if (!data) throw new Error("Camera data is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const now = new Date().toISOString();
  const record = Object.assign({}, data, {
    id: data.id || "cam-" + Date.now().toString(36), status: data.status || "ONLINE",
    enabled: data.enabled !== false, createdAt: data.createdAt || now, updatedAt: now,
    lastHeartbeat: data.lastHeartbeat || now,
  });
  upsertRowByColumn_(sheet, 1, record.id, cameraToRow_(record, null));
  return jsonResponse_({ ok: true, data: record });
}

function handleUpdateCamera_(id, updates) {
  if (!id) throw new Error("Camera id is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const rawMatch = readSheetRows_(SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS).find(function (r) {
    return String(r.id) === String(id) && String(r.Asset_Type || "CAMERA") === "CAMERA";
  });
  const existing = readCameraRows_().find(function (c) { return c.id === id; });
  const merged = Object.assign({}, existing || { id: id }, updates || {}, { id: id, updatedAt: new Date().toISOString() });
  const tel = rawMatch ? { liveFps: rawMatch.Live_FPS, latencyMs: rawMatch.Latency_Ms, uptimePercent: rawMatch.Uptime_Percent, connectionFailures: rawMatch.Connection_Failures, reconnectionCount: rawMatch.Reconnection_Count } : null;
  upsertRowByColumn_(sheet, 1, id, cameraToRow_(merged, tel));
  return jsonResponse_({ ok: true, data: merged });
}

function handleDeleteCamera_(id) {
  if (!id) throw new Error("Camera id is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  return jsonResponse_({ ok: true, deleted: deleteRowByColumn_(sheet, 1, id) });
}

function handleToggleCamera_(id, enabled) { return handleUpdateCamera_(id, { enabled: Boolean(enabled) }); }
function handleAssignZone_(id, location, zone) { return handleUpdateCamera_(id, { location: location || "", zone: zone || "" }); }

function handleSeedDefaults_(cameras) {
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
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
  if (list.length === 0) return jsonResponse_({ ok: true, recorded: 0 });
  const now = new Date().toISOString();
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const lastRow = sheet.getLastRow();

  if (lastRow > 1) {
    const data = sheet.getRange(2, 1, lastRow - 1, CAMERAS_AND_GATES_HEADERS.length).getValues();
    let dirty = false;
    list.forEach(function (h) {
      const target = String(h.cameraId || "").trim().toLowerCase();
      if (!target) return;
      for (let i = 0; i < data.length; i++) {
        if (String(data[i][1] || "CAMERA") !== "CAMERA") continue;
        if (String(data[i][0] || "").trim().toLowerCase() === target || String(data[i][2] || "").trim().toLowerCase() === target) {
          data[i][14] = h.status || data[i][14] || "ONLINE";
          data[i][17] = h.lastHeartbeat || now;
          data[i][20] = Number(h.fps || 0);
          data[i][21] = Number(h.latencyMs || 0);
          data[i][22] = Number(h.uptimePercent || 0);
          data[i][23] = Number(h.connectionFailures || 0);
          data[i][24] = Number(h.reconnectionCount || 0);
          data[i][31] = now;
          dirty = true;
        }
      }
    });
    if (dirty) sheet.getRange(2, 1, data.length, CAMERAS_AND_GATES_HEADERS.length).setValues(data);
  }

  const normalized = list.map(function (h) {
    return {
      id: h.id || "HB-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5),
      cameraId: h.cameraId || "", status: h.status || "ONLINE", fps: Number(h.fps || 0),
      latencyMs: Number(h.latencyMs || 0), uptimePercent: Number(h.uptimePercent || 0),
      connectionFailures: Number(h.connectionFailures || 0), reconnectionCount: Number(h.reconnectionCount || 0),
      lastHeartbeat: h.lastHeartbeat || now, recordedAt: h.recordedAt || now,
    };
  });
  saveJsonStore_(SCRIPT_STORES.CAMERA_HEALTH, loadJsonStore_(SCRIPT_STORES.CAMERA_HEALTH).concat(normalized), 120);
  return jsonResponse_({ ok: true, recorded: normalized.length });
}

function handleSyncBarrierGate_(gate) {
  if (!gate) throw new Error("Missing barrier gate payload.");
  const gateId = gate.gateId || gate.id || "";
  if (!gateId) throw new Error("Gate_ID is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  const now = new Date().toISOString();

  upsertRowByColumn_(sheet, 1, gateId, [
    gateId, "BARRIER_GATE", gate.cameraId || "", gate.name || gateId, gate.location || "", gate.zone || "",
    "", "", "", "", "", "", "", gate.direction || "Entry", gate.status || "CLOSED", true, "",
    gate.lastActionAt || now, "", "", "", "", "", "", "", gate.mode || "AUTOMATIC",
    Boolean(gate.isRealHardware), Boolean(gate.hardwareConfirmed), gate.lastAction || "",
    gate.lastActionBy || SINGLE_OPERATOR, now, gate.lastActionAt || now,
  ]);
  return jsonResponse_({ ok: true, gateId: gateId });
}

function readBarrierGateRows_() {
  return readSheetRows_(SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS)
    .filter(function (r) { return String(r.Asset_Type) === "BARRIER_GATE"; })
    .map(function (r) {
      return {
        Gate_ID: r.id, Gate_Name: r.name, Camera_ID: r.cameraId, Direction: r.direction,
        Status: r.status, Mode: r.Gate_Mode, Real_Hardware: r.Real_Hardware,
        Hardware_Confirmed: r.Hardware_Confirmed, Last_Action: r.Last_Action,
        Last_Action_By: r.Last_Action_By, Last_Action_At: r.Updated_At,
      };
    });
}

// ============================================================================
// TAB 5: SECURITY_AND_ALERTS (SECURITY ALERTS + CAMERA ALERTS + AUDIT TRAIL)
// ============================================================================

function handleSyncSecurityAlert_(alert) {
  if (!alert) throw new Error("Missing security alert payload.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const now = new Date().toISOString();
  const alertId = alert.id || "SEC-ALT-" + Date.now().toString(36).toUpperCase();
  const status = alert.status || "UNACKNOWLEDGED";

  upsertRowByColumn_(sheet, 1, alertId, [
    alertId, "SECURITY_ALERT", alert.threatLevel || "Warning", "PERIMETER_SECURITY_ALERT",
    alert.vehicleNumber || "", alert.reason || "", alert.cameraId || "", alert.cameraName || "",
    alert.location || "", alert.zone || "", alert.detectionTimestamp || now, status,
    Boolean(alert.acknowledgedAt) || status === "ACKNOWLEDGED" || status === "RESOLVED",
    alert.acknowledgedBy || "", alert.acknowledgedAt || "", alert.resolvedBy || "",
    alert.resolvedAt || "", alert.resolutionNotes || "", alert.barrierActionTaken || "NONE",
    "", "", "VEHICLE", alert.vehicleNumber || "", alert.snapshotUrl || "",
    JSON.stringify({ createdAt: alert.createdAt || now }),
  ]);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);
  return jsonResponse_({ ok: true, id: alertId });
}

function readSecurityAlerts_() {
  return readSheetRows_(SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS)
    .filter(function (r) { return String(r.Record_Category) === "SECURITY_ALERT"; })
    .map(function (r) {
      let createdAt = r.Timestamp;
      try {
        const parsed = r.Details_JSON ? JSON.parse(String(r.Details_JSON)) : null;
        if (parsed && parsed.createdAt) createdAt = parsed.createdAt;
      } catch (_e) {}
      return {
        Alert_ID: r.Record_ID, Vehicle_Number: r.Vehicle_Number, Threat_Level: r.Severity_Or_Threat,
        Reason: r.Reason_Or_Summary, Camera_ID: r.Camera_ID, Camera_Name: r.Camera_Name,
        Location: r.Location, Zone: r.Zone, Detection_Timestamp: r.Timestamp, Status: r.Status,
        Acknowledged_By: r.Acknowledged_By, Acknowledged_At: r.Acknowledged_At,
        Resolved_By: r.Resolved_By, Resolved_At: r.Resolved_At, Resolution_Notes: r.Resolution_Notes,
        Barrier_Action: r.Barrier_Action, Snapshot_URL: r.Snapshot_URL, Created_At: createdAt,
      };
    });
}

function handleRecordAlert_(alert) {
  if (!alert) throw new Error("Alert payload is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const now = new Date().toISOString();
  const record = {
    id: alert.id || "ALT-" + Date.now().toString(36).toUpperCase(),
    cameraId: alert.cameraId || "", cameraName: alert.cameraName || "", zone: alert.zone || "",
    severity: alert.severity || "warning", eventType: alert.eventType || "camera_alert",
    message: alert.message || "", acknowledged: Boolean(alert.acknowledged), createdAt: alert.createdAt || now,
  };

  upsertRowByColumn_(sheet, 1, record.id, [
    record.id, "CAMERA_ALERT", record.severity, record.eventType, "", record.message,
    record.cameraId, record.cameraName, "", record.zone, record.createdAt,
    record.acknowledged ? "ACKNOWLEDGED" : "ACTIVE", record.acknowledged,
    "", "", "", "", "", "", "", "", "CAMERA", record.cameraId, "", "",
  ]);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);
  return jsonResponse_({ ok: true, data: record });
}

function readAlertRows_() {
  return readSheetRows_(SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS)
    .filter(function (r) { return String(r.Record_Category) === "CAMERA_ALERT"; })
    .map(function (r) {
      return {
        id: String(r.Record_ID || ""), cameraId: String(r.Camera_ID || ""),
        cameraName: String(r.Camera_Name || ""), zone: String(r.Zone || ""),
        severity: String(r.Severity_Or_Threat || "warning"), eventType: String(r.Event_Or_Action || ""),
        message: String(r.Reason_Or_Summary || ""),
        acknowledged: r.Acknowledged === true || String(r.Acknowledged).toLowerCase() === "true",
        createdAt: String(r.Timestamp || ""),
      };
    });
}

function buildOperationsSnapshot_() {
  const parked = readCurrentlyParkedRows_();
  const cameras = readCameraRows_();
  const alerts = readAlertRows_();
  const movements = readMovementRows_();
  const online = cameras.filter(function (c) {
    return String(c.status || "").toUpperCase() === "ONLINE" && c.enabled !== false;
  }).length;
  const openAlerts = alerts.filter(function (a) { return !a.acknowledged; }).length;
  const incidentRows = readSheetRows_(SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const openIncidents = incidentRows.filter(function (row) {
    if (String(row.Record_Category) !== "INCIDENT") return false;
    const status = String(row.Status || "").toLowerCase();
    return status !== "resolved" && status !== "closed";
  }).length;
  const gates = readBarrierGateRows_();
  return {
    operator: SINGLE_OPERATOR,
    access: "full",
    roles: "single-operator",
    vehiclesInside: parked.length,
    movementCount: movements.length,
    camerasOnline: online,
    camerasTotal: cameras.length,
    openCameraAlerts: openAlerts,
    openIncidents: openIncidents,
    gateCount: gates.length,
    generatedAt: new Date().toISOString(),
  };
}

function handleSyncKpiCards_(cards) {
  if (!cards) throw new Error("KPI card payload is required.");
  const snapshot = {
    operator: SINGLE_OPERATOR,
    access: "full",
    savedAt: new Date().toISOString(),
    cards: cards,
  };
  saveJsonStore_(SCRIPT_STORES.KPI_CARDS, [snapshot], 8);
  appendSystemLog_("SYNC_KPI_CARDS", SINGLE_OPERATOR, "SUCCESS", "Saved operations KPI cards");
  return jsonResponse_({ ok: true, data: snapshot });
}

function handleSyncIncident_(incident) {
  if (!incident) throw new Error("Incident payload is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const now = new Date().toISOString();
  const id = incident.id || "INC-" + Date.now().toString(36).toUpperCase();
  upsertRowByColumn_(sheet, 1, id, [
    id, "INCIDENT", incident.severity || "Medium", incident.category || incident.title || "Incident",
    incident.vehicleNumber || "", incident.description || incident.title || "",
    incident.cameraId || "", incident.cameraName || incident.gateName || "",
    incident.location || "", incident.zone || "", incident.timestamp || now,
    incident.status || "Open", false, "", "", "", "", "", "",
    "", incident.assignedUser || SINGLE_OPERATOR,
    "INCIDENT", id, "", JSON.stringify({
      classification: incident.classification || "",
      gateId: incident.gateId || "",
    }),
  ]);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);
  appendSystemLog_("SYNC_INCIDENT", SINGLE_OPERATOR, "SUCCESS", id);
  return jsonResponse_({ ok: true, id: id });
}

function handleAcknowledgeAllAlerts_(operatorName) {
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const lastRow = sheet.getLastRow();
  let cleared = 0;
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, SECURITY_AND_ALERTS_HEADERS.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][1]) !== "CAMERA_ALERT") continue;
      const acknowledged = rows[i][12] === true || String(rows[i][12]).toLowerCase() === "true";
      if (acknowledged) continue;
      sheet.getRange(i + 2, 12).setValue("ACKNOWLEDGED");
      sheet.getRange(i + 2, 13).setValue(true);
      sheet.getRange(i + 2, 14).setValue(operatorName || SINGLE_OPERATOR);
      sheet.getRange(i + 2, 15).setValue(new Date().toISOString());
      cleared++;
    }
  }
  return jsonResponse_({ ok: true, cleared: cleared });
}

function handleAcknowledgeAlert_(id) {
  if (!id) throw new Error("Alert id is required.");
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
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
  const sheet = ensureSheet_(getSpreadsheet_(), SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  const now = new Date().toISOString();
  const auditId = audit.id || "AUD-" + Date.now().toString(36).toUpperCase();

  upsertRowByColumn_(sheet, 1, auditId, [
    auditId, "SECURITY_AUDIT", "INFO", audit.action || "", "", audit.summary || "",
    "", "", "", "", audit.timestamp || now, "LOGGED", true, "", "", "", "", "", "",
    audit.operatorId || "OP-01", audit.operatorName || SINGLE_OPERATOR,
    audit.targetType || "", audit.targetId || "", "",
    typeof audit.details === "string" ? audit.details : JSON.stringify(audit.details || {}),
  ]);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);
  return jsonResponse_({ ok: true, id: auditId });
}

function readSecurityAuditRows_() {
  return readSheetRows_(SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS)
    .filter(function (r) { return String(r.Record_Category) === "SECURITY_AUDIT"; })
    .map(function (r) {
      return {
        Audit_ID: r.Record_ID, Timestamp: r.Timestamp, Operator_ID: r.Operator_ID,
        Operator_Name: r.Operator_Name, Action: r.Event_Or_Action, Target_Type: r.Target_Type,
        Target_ID: r.Target_ID, Summary: r.Reason_Or_Summary, Details_JSON: r.Details_JSON,
      };
    });
}

// ============================================================================
// CHUNKED .GS SCRIPTPROPERTIES STORAGE & SHEET HELPERS
// ============================================================================

function saveJsonStore_(storeKey, items, maxItems) {
  try {
    const props = PropertiesService.getScriptProperties();
    let working = Array.isArray(items) ? items.slice(-Math.max(1, maxItems || 100)) : [];
    let payloadStr = JSON.stringify(working);
    const chunkSize = 7500;
    while (payloadStr.length > chunkSize * 6 && working.length > 1) {
      working = working.slice(Math.ceil(working.length / 4));
      payloadStr = JSON.stringify(working);
    }
    const finalChunks = Math.ceil(payloadStr.length / chunkSize) || 1;
    const prevMeta = Number(props.getProperty(storeKey + "_CHUNKS") || 0);
    for (let i = 0; i < finalChunks; i++) {
      props.setProperty(storeKey + "_" + i, payloadStr.slice(i * chunkSize, (i + 1) * chunkSize));
    }
    props.setProperty(storeKey + "_CHUNKS", String(finalChunks));
    for (let j = finalChunks; j < prevMeta; j++) props.deleteProperty(storeKey + "_" + j);
  } catch (_e) {}
}

function loadJsonStore_(storeKey) {
  try {
    const props = PropertiesService.getScriptProperties();
    const count = Number(props.getProperty(storeKey + "_CHUNKS") || 0);
    if (count <= 0) return [];
    let raw = "";
    for (let i = 0; i < count; i++) raw += props.getProperty(storeKey + "_" + i) || "";
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_e) { return []; }
}

function upsertJsonStoreByKey_(storeKey, keyField, matchVal, record, maxItems) {
  const list = loadJsonStore_(storeKey);
  const norm = String(matchVal || "").trim().toLowerCase();
  let replaced = false;
  for (let i = 0; i < list.length; i++) {
    if (String(list[i][keyField] || "").trim().toLowerCase() === norm) {
      list[i] = record;
      replaced = true;
      break;
    }
  }
  if (!replaced) list.push(record);
  saveJsonStore_(storeKey, list, maxItems);
}

function getSpreadsheet_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function ensureSheet_(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) sheet = ss.insertSheet(sheetName);
  if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground("#10171b").setFontColor("#00e699").setFontWeight("bold").setFontFamily("IBM Plex Sans");
    sheet.setFrozenRows(1);
    if (sheetName === SHEET_NAMES.VEHICLES) {
      const now = new Date().toISOString();
      sheet.appendRow([
        "ADM-001", "KA 01 MG 9999", "KA01MG9999", "Pooja Sri (Administrator)",
        "poojasri.trustgrid@gmail.com", "VIP", "SUV", "White",
        "Security Operations & Administration", now.slice(0, 10), "Active",
        1, "0m", now, "VIP, Administrator, Authorized", "", "NONE", "", "", "", "", "", now, now,
      ]);
    }
  }
  return sheet;
}

function upsertRowByColumn_(sheet, colIndex, matchValue, newRowData) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const values = sheet.getRange(2, colIndex, lastRow - 1, 1).getValues();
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
  if (!sheet || sheet.getLastRow() <= 1 || sheet.getLastColumn() === 0) return [];
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol).getValues().map(function (row) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) obj[headers[c]] = row[c];
    return obj;
  });
}

function readSheetRows_(sheetName, fallbackHeaders) {
  const ss = getSpreadsheet_();
  ensureSheet_(ss, sheetName, fallbackHeaders || []);
  return readExistingSheetObjects_(ss, sheetName);
}

function pruneSheetRows_(sheet, maxRows) {
  const lastRow = sheet.getLastRow();
  if (lastRow > maxRows) sheet.deleteRows(2, lastRow - maxRows);
}

function appendSystemLog_(eventType, source, status, message) {
  const existing = loadJsonStore_(SCRIPT_STORES.SYSTEM_LOGS);
  existing.push({
    Log_ID: "LOG-" + Date.now().toString(36).toUpperCase(),
    Timestamp: new Date().toISOString(), Event_Type: eventType,
    Source: source, Status: status, Error_Message: message,
  });
  saveJsonStore_(SCRIPT_STORES.SYSTEM_LOGS, existing, 80);
}

function logSystemError_(source, errorMessage) { appendSystemLog_("ERROR", source, "FAILED", errorMessage); }

function parsePostData_(e) {
  if (!e || !e.postData || !e.postData.contents) throw new Error("Missing POST body.");
  return JSON.parse(e.postData.contents);
}

function validateApiKey_(key) {
  const expected = PropertiesService.getScriptProperties().getProperty("API_KEY");
  if (expected && (!key || key !== expected)) throw new Error("Unauthorized: Invalid API Key.");
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
