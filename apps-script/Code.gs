/**
 * Gatewatch ANPR & Video Intelligence Platform
 * Enterprise Google Apps Script Web App + Google Sheets Database
 *
 * SPREADSHEET NAME: ANPR_VEHICLE_MONITORING_DATABASE
 *
 * Manages 8 Core Operational Sheets + 3 Camera Infrastructure Sheets:
 *   1. VEHICLE_MASTER         - Master vehicle registry, category, department, authorization
 *   2. VEHICLE_DETECTIONS     - Real-time ANPR OCR detections, camera ID, confidence & snapshots
 *   3. DAILY_INGRESS_EGRESS   - Vehicle movements (Entry/Exit), stay durations, parking charges
 *   4. CURRENTLY_PARKED       - Currently active vehicles inside premises with live stay duration
 *   5. DAILY_REPORT           - Daily KPI aggregates, volume, dwell times & blacklist counts
 *   6. WEEKLY_REPORT          - Weekly traffic trends, peak day/hour, unique vehicles & averages
 *   7. VEHICLE_TAGS           - AI & activity tags (Type, Color, Activity, Security status)
 *   8. SYSTEM_LOGS            - Audit and synchronization telemetry error logs
 *
 * Plus Camera Infrastructure (Preserved from Phase 2):
 *   9. Cameras               - Camera inventory & stream gateway URLs
 *  10. CameraHealthLogs       - Telemetry logs (FPS, latency, uptime, drops)
 *  11. CameraAlerts           - Camera offline & recovery alert audit trail
 */

const SHEET_NAMES = {
  // Phase 7 Modules 2-8 Sheets
  VEHICLE_MASTER: "VEHICLE_MASTER",
  VEHICLE_DETECTIONS: "VEHICLE_DETECTIONS",
  DAILY_INGRESS_EGRESS: "DAILY_INGRESS_EGRESS",
  CURRENTLY_PARKED: "CURRENTLY_PARKED",
  DAILY_REPORT: "DAILY_REPORT",
  WEEKLY_REPORT: "WEEKLY_REPORT",
  VEHICLE_TAGS: "VEHICLE_TAGS",
  SYSTEM_LOGS: "SYSTEM_LOGS",

  // Phase 2 Preserved Sheets
  CAMERAS: "Cameras",
  HEALTH_LOGS: "CameraHealthLogs",
  ALERTS: "CameraAlerts",
};

/**
 * Authorized Collaborators & Security Notification Recipients
 */
const AUTHORIZED_COLLABORATORS = [
  "poojasri.trustgrid@gmail.com",
];

// 1. VEHICLE_MASTER Headers
const VEHICLE_MASTER_HEADERS = [
  "Vehicle_ID",
  "Registration_Number",
  "Owner_Name",
  "Contact_Number",
  "Vehicle_Category",
  "Vehicle_Type",
  "Vehicle_Color",
  "Department",
  "Registration_Date",
  "Authorization_Status",
  "Created_At",
  "Updated_At",
];

// 2. VEHICLE_DETECTIONS Headers
const VEHICLE_DETECTIONS_HEADERS = [
  "Detection_ID",
  "Detection_Date",
  "Detection_Time",
  "Camera_ID",
  "Camera_Location",
  "Registration_Number",
  "Vehicle_Type",
  "Vehicle_Color",
  "OCR_Confidence",
  "Vehicle_Snapshot_URL",
  "Number_Plate_Snapshot_URL",
  "Verification_Status",
];

// 3. DAILY_INGRESS_EGRESS Headers
const DAILY_INGRESS_EGRESS_HEADERS = [
  "Record_ID",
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
  "Verification_Status",
];

// 4. CURRENTLY_PARKED Headers
const CURRENTLY_PARKED_HEADERS = [
  "Vehicle_Number",
  "Vehicle_Type",
  "Vehicle_Color",
  "Vehicle_Category",
  "Entry_Date",
  "Entry_Time",
  "Entry_Camera",
  "Total_Stay_Duration",
  "Parking_Status",
  "Last_Updated",
];

// 5. DAILY_REPORT Headers
const DAILY_REPORT_HEADERS = [
  "Report_Date",
  "Total_Entries",
  "Total_Exits",
  "Currently_Parked",
  "Registered_Vehicles",
  "Visitor_Vehicles",
  "Unregistered_Vehicles",
  "Blacklisted_Detections",
  "Average_Stay_Duration",
  "Maximum_Stay_Duration",
  "Minimum_Stay_Duration",
];

// 6. WEEKLY_REPORT Headers
const WEEKLY_REPORT_HEADERS = [
  "Week_Start_Date",
  "Week_End_Date",
  "Total_Entries",
  "Total_Exits",
  "Average_Daily_Traffic",
  "Total_Unique_Vehicles",
  "Average_Stay_Duration",
  "Maximum_Stay_Duration",
  "Total_Visitor_Vehicles",
  "Total_Blacklist_Incidents",
];

// 7. VEHICLE_TAGS Headers
const VEHICLE_TAGS_HEADERS = [
  "Vehicle_Number",
  "Vehicle_Type",
  "Vehicle_Color",
  "Vehicle_Category",
  "Frequency_Of_Visits",
  "Average_Stay_Duration",
  "Last_Seen",
  "Assigned_Tags",
];

// 8. SYSTEM_LOGS Headers
const SYSTEM_LOGS_HEADERS = [
  "Log_ID",
  "Timestamp",
  "Event_Type",
  "Source",
  "Status",
  "Error_Message",
];

// Phase 2 Preserved Headers
const CAMERA_HEADERS = [
  "id",
  "camera_id",
  "name",
  "location",
  "zone",
  "ip_address",
  "stream_type",
  "stream_url",
  "rtsp_source_url",
  "gateway_protocol",
  "resolution",
  "fps",
  "direction",
  "status",
  "enabled",
  "installation_date",
  "last_heartbeat",
  "description",
  "preview_image",
  "created_at",
  "updated_at",
];

const HEALTH_LOG_HEADERS = [
  "log_id",
  "camera_id",
  "status",
  "fps",
  "latency_ms",
  "uptime_percent",
  "connection_failures",
  "reconnection_count",
  "recorded_at",
];

const ALERT_HEADERS = [
  "alert_id",
  "camera_id",
  "camera_name",
  "zone",
  "severity",
  "event_type",
  "message",
  "acknowledged",
  "created_at",
];

const MAX_DETECTION_ROWS = 5000;
const MAX_MOVEMENT_ROWS = 5000;
const MAX_SYSTEM_LOG_ROWS = 2000;

/**
 * Idempotent Database Initializer for ANPR_VEHICLE_MONITORING_DATABASE
 */
function initializeDatabase() {
  const ss = getSpreadsheet_();
  
  // Create / verify all 8 Phase 7 Sheets
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_MASTER, VEHICLE_MASTER_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_DETECTIONS, VEHICLE_DETECTIONS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.DAILY_INGRESS_EGRESS, DAILY_INGRESS_EGRESS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.CURRENTLY_PARKED, CURRENTLY_PARKED_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.DAILY_REPORT, DAILY_REPORT_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.WEEKLY_REPORT, WEEKLY_REPORT_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_TAGS, VEHICLE_TAGS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.SYSTEM_LOGS, SYSTEM_LOGS_HEADERS);

  // Preserve Phase 2 Camera Sheets
  ensureSheet_(ss, SHEET_NAMES.CAMERAS, CAMERA_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.HEALTH_LOGS, HEALTH_LOG_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.ALERTS, ALERT_HEADERS);

  // Auto-share with designated administrators and collaborators
  shareWithCollaborators_(ss);

  return {
    ok: true,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    collaborators: AUTHORIZED_COLLABORATORS,
    sheets: Object.values(SHEET_NAMES),
  };
}

/**
 * Automatically grants edit access to authorized administrators and log it
 */
function shareWithCollaborators_(ss) {
  try {
    AUTHORIZED_COLLABORATORS.forEach(function(email) {
      if (email && email.indexOf("@") !== -1) {
        try {
          ss.addEditor(email);
        } catch (_inner) {
          // May throw if permissions are restricted by workspace domain policy
        }
      }
    });

    // Record initialization event in SYSTEM_LOGS
    const logSheet = ss.getSheetByName(SHEET_NAMES.SYSTEM_LOGS);
    if (logSheet && logSheet.getLastRow() === 1) {
      logSheet.appendRow([
        "INIT-" + Date.now().toString(36).toUpperCase(),
        new Date().toISOString(),
        "SYSTEM_INITIALIZE",
        "poojasri.trustgrid@gmail.com",
        "SUCCESS",
        "ANPR_VEHICLE_MONITORING_DATABASE initialized. Administrator access granted to poojasri.trustgrid@gmail.com.",
      ]);
    }
  } catch (err) {
    logSystemError_("ShareCollaborator", err.message || "Failed to add collaborator");
  }
}

/**
 * HTTP GET Router
 */
function doGet(e) {
  try {
    const action = e?.parameter?.action || "health";
    validateApiKey_(e?.parameter?.apiKey);

    switch (action) {
      case "health":
        return jsonResponse_({
          ok: true,
          service: "Gatewatch ANPR Google Sheets Synchronization Engine",
          version: "2.5.0",
          timestamp: new Date().toISOString(),
          databaseName: "ANPR_VEHICLE_MONITORING_DATABASE",
        });

      case "getCurrentlyParked":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.CURRENTLY_PARKED),
        });

      case "getVehicleMaster":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.VEHICLE_MASTER),
        });

      case "getDailyReport":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.DAILY_REPORT),
        });

      case "getWeeklyReport":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.WEEKLY_REPORT),
        });

      case "getCameras":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.CAMERAS),
        });

      default:
        return jsonResponse_({ ok: false, error: "Unknown GET action: " + action });
    }
  } catch (err) {
    logSystemError_("doGet", err.message);
    return jsonResponse_({ ok: false, error: err.message });
  }
}

/**
 * HTTP POST Router for Real-time Synchronization
 */
function doPost(e) {
  try {
    const postData = parsePostData_(e);
    const action = postData.action;
    validateApiKey_(postData.apiKey);

    switch (action) {
      // 1. Synchronize Vehicle Detection Record
      case "syncDetection":
        return handleSyncDetection_(postData.detection);

      // 2. Synchronize Ingress / Egress Movement Record
      case "syncMovement":
        return handleSyncMovement_(postData.movement);

      // 3. Batch Update Currently Parked Vehicles
      case "syncCurrentlyParked":
        return handleSyncCurrentlyParked_(postData.parkedVehicles);

      // 4. Upsert Vehicle Master Record
      case "syncVehicleMaster":
        return handleSyncVehicleMaster_(postData.vehicle);

      // 5. Upsert Daily Report Aggregate
      case "syncDailyReport":
        return handleSyncDailyReport_(postData.report);

      // 6. Upsert Weekly Report Aggregate
      case "syncWeeklyReport":
        return handleSyncWeeklyReport_(postData.report);

      // 7. Upsert Vehicle Tagging Metadata
      case "syncVehicleTags":
        return handleSyncVehicleTags_(postData.tagRecord);

      // 8. Bulk Sync All Modules (for "Sync Now" button)
      case "bulkSync":
        return handleBulkSync_(postData.payload);

      // 9. Camera Telemetry (Preserved Phase 2)
      case "recordHeartbeat":
        return handleRecordHeartbeat_(postData.heartbeat);

      case "recordAlert":
        return handleRecordAlert_(postData.alert);

      default:
        return jsonResponse_({ ok: false, error: "Unknown POST action: " + action });
    }
  } catch (err) {
    logSystemError_("doPost", err.message);
    return jsonResponse_({ ok: false, error: err.message });
  }
}

// ----------------------------------------------------------------------------
// HANDLER IMPLEMENTATIONS
// ----------------------------------------------------------------------------

function handleSyncDetection_(detection) {
  if (!detection || !detection.id) {
    throw new Error("Invalid detection payload: id is required.");
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.VEHICLE_DETECTIONS);
  if (!sheet) throw new Error("VEHICLE_DETECTIONS sheet missing.");

  const rowData = [
    detection.id,
    detection.detectionDate || new Date().toISOString().slice(0, 10),
    detection.detectionTime || new Date().toLocaleTimeString("en-IN", { hour12: false }),
    detection.cameraId || "",
    detection.cameraLocation || "",
    detection.plateNumber || "",
    detection.vehicleType || "Car",
    detection.vehicleColor || "Unknown",
    detection.confidence || 0,
    detection.vehicleSnapshotUrl || "",
    detection.plateSnapshotUrl || "",
    detection.verificationStatus || "UNVERIFIED",
  ];

  sheet.appendRow(rowData);
  pruneSheetRows_(sheet, MAX_DETECTION_ROWS);

  return jsonResponse_({ ok: true, syncedId: detection.id });
}

function handleSyncMovement_(movement) {
  if (!movement || !movement.id) {
    throw new Error("Invalid movement payload: id is required.");
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.DAILY_INGRESS_EGRESS);
  if (!sheet) throw new Error("DAILY_INGRESS_EGRESS sheet missing.");

  const rowData = [
    movement.id,
    movement.date || new Date().toISOString().slice(0, 10),
    movement.plateNumber || movement.vehicleNumber || "",
    movement.vehicleType || "Car",
    movement.vehicleColor || "Unknown",
    movement.vehicleCategory || "Visitor",
    movement.entryTime || "",
    movement.entryCamera || "",
    movement.exitTime || "",
    movement.exitCamera || "",
    movement.totalStayDuration || "",
    movement.visitStatus || "ACTIVE",
    movement.verificationStatus || "VERIFIED",
  ];

  // Idempotent upsert by Record_ID (column 1)
  upsertRowByColumn_(sheet, 1, movement.id, rowData);
  pruneSheetRows_(sheet, MAX_MOVEMENT_ROWS);

  return jsonResponse_({ ok: true, syncedMovementId: movement.id });
}

function handleSyncCurrentlyParked_(parkedVehicles) {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.CURRENTLY_PARKED);
  if (!sheet) throw new Error("CURRENTLY_PARKED sheet missing.");

  // Clear existing active rows (preserving header row 1)
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, CURRENTLY_PARKED_HEADERS.length).clearContent();
  }

  if (Array.isArray(parkedVehicles) && parkedVehicles.length > 0) {
    const nowIso = new Date().toISOString();
    const rows = parkedVehicles.map(function(v) {
      return [
        v.plateNumber || v.vehicleNumber || "",
        v.vehicleType || "Car",
        v.vehicleColor || "Unknown",
        v.vehicleCategory || "Visitor",
        v.entryDate || "",
        v.entryTime || "",
        v.entryCamera || "",
        v.totalStayDuration || "",
        v.parkingStatus || "ACTIVE",
        nowIso,
      ];
    });

    sheet.getRange(2, 1, rows.length, CURRENTLY_PARKED_HEADERS.length).setValues(rows);
  }

  return jsonResponse_({ ok: true, activeCount: (parkedVehicles || []).length });
}

function handleSyncVehicleMaster_(vehicle) {
  if (!vehicle || (!vehicle.vehicleId && !vehicle.registrationNumber)) {
    throw new Error("Invalid vehicle master payload.");
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.VEHICLE_MASTER);
  if (!sheet) throw new Error("VEHICLE_MASTER sheet missing.");

  const uniqueKey = vehicle.registrationNumber || vehicle.vehicleId;
  const now = new Date().toISOString();

  const rowData = [
    vehicle.vehicleId || "VEH-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
    vehicle.registrationNumber || "",
    vehicle.ownerName || "",
    vehicle.contactNumber || "",
    vehicle.vehicleCategory || "Visitor",
    vehicle.vehicleType || "Car",
    vehicle.vehicleColor || "Unknown",
    vehicle.department || "",
    vehicle.registrationDate || now.slice(0, 10),
    vehicle.authorizationStatus || "Authorized",
    vehicle.createdAt || now,
    now,
  ];

  upsertRowByColumn_(sheet, 2, uniqueKey, rowData);

  return jsonResponse_({ ok: true, registrationNumber: uniqueKey });
}

function handleSyncDailyReport_(report) {
  if (!report || !report.reportDate) {
    throw new Error("Report payload must include reportDate.");
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.DAILY_REPORT);
  if (!sheet) throw new Error("DAILY_REPORT sheet missing.");

  const rowData = [
    report.reportDate,
    report.totalEntries || 0,
    report.totalExits || 0,
    report.currentlyParked || 0,
    report.registeredVehicles || 0,
    report.visitorVehicles || 0,
    report.unregisteredVehicles || 0,
    report.blacklistedDetections || 0,
    report.averageStayDuration || "0m",
    report.maximumStayDuration || "0m",
    report.minimumStayDuration || "0m",
  ];

  upsertRowByColumn_(sheet, 1, report.reportDate, rowData);

  return jsonResponse_({ ok: true, reportDate: report.reportDate });
}

function handleSyncWeeklyReport_(report) {
  if (!report || !report.weekStartDate) {
    throw new Error("Weekly report payload must include weekStartDate.");
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.WEEKLY_REPORT);
  if (!sheet) throw new Error("WEEKLY_REPORT sheet missing.");

  const rowData = [
    report.weekStartDate,
    report.weekEndDate || "",
    report.totalEntries || 0,
    report.totalExits || 0,
    report.averageDailyTraffic || 0,
    report.totalUniqueVehicles || 0,
    report.averageStayDuration || "0m",
    report.maximumStayDuration || "0m",
    report.totalVisitorVehicles || 0,
    report.totalBlacklistIncidents || 0,
  ];

  upsertRowByColumn_(sheet, 1, report.weekStartDate, rowData);

  return jsonResponse_({ ok: true, weekStartDate: report.weekStartDate });
}

function handleSyncVehicleTags_(tagRecord) {
  if (!tagRecord || !tagRecord.vehicleNumber) {
    throw new Error("Tag record requires vehicleNumber.");
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.VEHICLE_TAGS);
  if (!sheet) throw new Error("VEHICLE_TAGS sheet missing.");

  const tagsFormatted = Array.isArray(tagRecord.assignedTags)
    ? tagRecord.assignedTags.join(", ")
    : tagRecord.assignedTags || "";

  const rowData = [
    tagRecord.vehicleNumber,
    tagRecord.vehicleType || "Car",
    tagRecord.vehicleColor || "Unknown",
    tagRecord.vehicleCategory || "Visitor",
    tagRecord.frequencyOfVisits || 1,
    tagRecord.averageStayDuration || "0m",
    tagRecord.lastSeen || new Date().toISOString(),
    tagsFormatted,
  ];

  upsertRowByColumn_(sheet, 1, tagRecord.vehicleNumber, rowData);

  return jsonResponse_({ ok: true, vehicleNumber: tagRecord.vehicleNumber });
}

function handleBulkSync_(payload) {
  if (!payload) throw new Error("Bulk sync payload is empty.");

  const results = {
    detections: 0,
    movements: 0,
    currentlyParked: 0,
    tags: 0,
  };

  if (Array.isArray(payload.detections)) {
    payload.detections.forEach(function(d) {
      handleSyncDetection_(d);
      results.detections++;
    });
  }

  if (Array.isArray(payload.movements)) {
    payload.movements.forEach(function(m) {
      handleSyncMovement_(m);
      results.movements++;
    });
  }

  if (Array.isArray(payload.currentlyParked)) {
    handleSyncCurrentlyParked_(payload.currentlyParked);
    results.currentlyParked = payload.currentlyParked.length;
  }

  if (Array.isArray(payload.vehicleTags)) {
    payload.vehicleTags.forEach(function(t) {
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

  return jsonResponse_({ ok: true, bulkResults: results });
}

// ----------------------------------------------------------------------------
// UTILITY & PERSISTENCE HELPERS
// ----------------------------------------------------------------------------

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet_(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange
      .setBackground("#10171b")
      .setFontColor("#00e699")
      .setFontWeight("bold")
      .setFontFamily("IBM Plex Sans");
    sheet.setFrozenRows(1);

    // Pre-seed primary administrator vehicle/contact into VEHICLE_MASTER
    if (sheetName === SHEET_NAMES.VEHICLE_MASTER) {
      sheet.appendRow([
        "ADM-001",
        "KA 01 MG 9999",
        "Pooja Sri (Administrator)",
        "poojasri.trustgrid@gmail.com",
        "VIP",
        "SUV",
        "White",
        "Security Operations & Administration",
        new Date().toISOString().slice(0, 10),
        "Active",
        new Date().toISOString(),
        new Date().toISOString(),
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
  // Not found: append
  sheet.appendRow(newRowData);
}

function readSheetRows_(sheetName) {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  return data.map(function(row) {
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

function logSystemError_(source, errorMessage) {
  try {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(SHEET_NAMES.SYSTEM_LOGS);
    if (!sheet) return;

    sheet.appendRow([
      "LOG-" + Date.now().toString(36).toUpperCase(),
      new Date().toISOString(),
      "ERROR",
      source,
      "FAILED",
      errorMessage,
    ]);
    pruneSheetRows_(sheet, MAX_SYSTEM_LOG_ROWS);
  } catch (_e) {
    // Ignore logging failure
  }
}

function parsePostData_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw new Error("Missing POST body.");
  }
  return JSON.parse(e.postData.contents);
}

function validateApiKey_(key) {
  const expected = PropertiesService.getScriptProperties().getProperty("API_KEY");
  if (!expected) return; // Open if no API key is enforced
  if (!key || key !== expected) {
    throw new Error("Unauthorized: Invalid API Key.");
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
