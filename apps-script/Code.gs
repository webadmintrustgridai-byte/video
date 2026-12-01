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
 *   9. Cameras                - Camera inventory & stream gateway URLs
 *  10. CameraHealthLogs       - Telemetry logs (FPS, latency, uptime, drops)
 *  11. CameraAlerts           - Camera offline & recovery alert audit trail
 */

const SHEET_NAMES = {
  VEHICLE_MASTER: "VEHICLE_MASTER",
  VEHICLE_DETECTIONS: "VEHICLE_DETECTIONS",
  DAILY_INGRESS_EGRESS: "DAILY_INGRESS_EGRESS",
  CURRENTLY_PARKED: "CURRENTLY_PARKED",
  DAILY_REPORT: "DAILY_REPORT",
  WEEKLY_REPORT: "WEEKLY_REPORT",
  VEHICLE_TAGS: "VEHICLE_TAGS",
  SYSTEM_LOGS: "SYSTEM_LOGS",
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

// 9. Cameras Headers
const CAMERA_HEADERS = [
  "id",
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
  "createdAt",
  "updatedAt",
];

// 10. CameraHealthLogs Headers
const HEALTH_LOG_HEADERS = [
  "id",
  "cameraId",
  "status",
  "fps",
  "latencyMs",
  "uptimePercent",
  "connectionFailures",
  "reconnectionCount",
  "lastHeartbeat",
  "recordedAt",
];

// 11. CameraAlerts Headers
const ALERT_HEADERS = [
  "id",
  "cameraId",
  "cameraName",
  "zone",
  "severity",
  "eventType",
  "message",
  "acknowledged",
  "createdAt",
];

const MAX_DETECTION_ROWS = 5000;
const MAX_MOVEMENT_ROWS = 5000;
const MAX_HEALTH_LOG_ROWS = 3000;
const MAX_ALERT_ROWS = 2000;
const MAX_SYSTEM_LOG_ROWS = 2000;

/**
 * Idempotent Database Initializer for ANPR_VEHICLE_MONITORING_DATABASE
 * Run this once from the Apps Script Editor to create all 11 tabs and share access.
 */
function initializeDatabase() {
  const ss = getSpreadsheet_();

  ensureSheet_(ss, SHEET_NAMES.VEHICLE_MASTER, VEHICLE_MASTER_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_DETECTIONS, VEHICLE_DETECTIONS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.DAILY_INGRESS_EGRESS, DAILY_INGRESS_EGRESS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.CURRENTLY_PARKED, CURRENTLY_PARKED_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.DAILY_REPORT, DAILY_REPORT_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.WEEKLY_REPORT, WEEKLY_REPORT_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_TAGS, VEHICLE_TAGS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.SYSTEM_LOGS, SYSTEM_LOGS_HEADERS);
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
 * Automatically grants edit access to authorized administrators and logs it
 */
function shareWithCollaborators_(ss) {
  try {
    AUTHORIZED_COLLABORATORS.forEach(function (email) {
      if (email && email.indexOf("@") !== -1) {
        try {
          ss.addEditor(email);
        } catch (_inner) {
          // May throw if permissions are restricted by workspace domain policy
        }
      }
    });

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
    const action = (e && e.parameter && e.parameter.action) || "health";
    validateApiKey_(e && e.parameter && e.parameter.apiKey);

    switch (action) {
      case "health": {
        const ss = getSpreadsheet_();
        const camSheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS, CAMERA_HEADERS);
        const alertSheet = ensureSheet_(ss, SHEET_NAMES.ALERTS, ALERT_HEADERS);
        return jsonResponse_({
          ok: true,
          service: "Gatewatch ANPR Google Sheets Synchronization Engine",
          version: "3.0.0",
          timestamp: new Date().toISOString(),
          databaseName: "ANPR_VEHICLE_MONITORING_DATABASE",
          cameraCount: Math.max(0, camSheet.getLastRow() - 1),
          alertCount: Math.max(0, alertSheet.getLastRow() - 1),
        });
      }

      case "getCurrentlyParked":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.CURRENTLY_PARKED, CURRENTLY_PARKED_HEADERS),
        });

      case "getVehicleMaster":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.VEHICLE_MASTER, VEHICLE_MASTER_HEADERS),
        });

      case "getDailyReport":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.DAILY_REPORT, DAILY_REPORT_HEADERS),
        });

      case "getWeeklyReport":
        return jsonResponse_({
          ok: true,
          data: readSheetRows_(SHEET_NAMES.WEEKLY_REPORT, WEEKLY_REPORT_HEADERS),
        });

      case "listCameras":
      case "getCameras":
        return jsonResponse_({
          ok: true,
          data: readCameraRows_(),
        });

      case "listAlerts": {
        const limit = Number((e && e.parameter && e.parameter.limit) || 50);
        const rows = readAlertRows_();
        return jsonResponse_({
          ok: true,
          data: rows.slice(-Math.max(1, limit)).reverse(),
        });
      }

      default:
        return jsonResponse_({ ok: false, error: "Unknown GET action: " + action });
    }
  } catch (err) {
    logSystemError_("doGet", err.message || String(err));
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/**
 * HTTP POST Router for Real-time Synchronization & Camera Management
 */
function doPost(e) {
  try {
    const postData = parsePostData_(e);
    const action = postData.action;
    validateApiKey_(postData.apiKey);

    switch (action) {
      // --- ANPR & Operational Sheets ---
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

      default:
        return jsonResponse_({ ok: false, error: "Unknown POST action: " + action });
    }
  } catch (err) {
    logSystemError_("doPost", err.message || String(err));
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

// ----------------------------------------------------------------------------
// ANPR & OPERATIONAL HANDLERS
// ----------------------------------------------------------------------------

function handleSyncDetection_(detection) {
  if (!detection || !detection.id) {
    throw new Error("Invalid detection payload: id is required.");
  }

  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLE_DETECTIONS, VEHICLE_DETECTIONS_HEADERS);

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
  const sheet = ensureSheet_(ss, SHEET_NAMES.DAILY_INGRESS_EGRESS, DAILY_INGRESS_EGRESS_HEADERS);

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

  upsertRowByColumn_(sheet, 1, movement.id, rowData);
  pruneSheetRows_(sheet, MAX_MOVEMENT_ROWS);

  return jsonResponse_({ ok: true, syncedMovementId: movement.id });
}

function handleSyncCurrentlyParked_(parkedVehicles) {
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CURRENTLY_PARKED, CURRENTLY_PARKED_HEADERS);

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, CURRENTLY_PARKED_HEADERS.length).clearContent();
  }

  if (Array.isArray(parkedVehicles) && parkedVehicles.length > 0) {
    const nowIso = new Date().toISOString();
    const rows = parkedVehicles.map(function (v) {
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
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLE_MASTER, VEHICLE_MASTER_HEADERS);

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
  const sheet = ensureSheet_(ss, SHEET_NAMES.DAILY_REPORT, DAILY_REPORT_HEADERS);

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
  const sheet = ensureSheet_(ss, SHEET_NAMES.WEEKLY_REPORT, WEEKLY_REPORT_HEADERS);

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
  const sheet = ensureSheet_(ss, SHEET_NAMES.VEHICLE_TAGS, VEHICLE_TAGS_HEADERS);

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

  return jsonResponse_({ ok: true, bulkResults: results });
}

// ----------------------------------------------------------------------------
// CAMERA INFRASTRUCTURE, HEARTBEAT & ALERT HANDLERS
// ----------------------------------------------------------------------------

function cameraToRow_(cam) {
  const now = new Date().toISOString();
  return [
    cam.id || "cam-" + Date.now().toString(36),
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
    cam.createdAt || cam.created_at || now,
    now,
  ];
}

function readCameraRows_() {
  const rows = readSheetRows_(SHEET_NAMES.CAMERAS, CAMERA_HEADERS);
  return rows.map(function (r) {
    return {
      id: String(r.id || ""),
      cameraId: String(r.cameraId || r.camera_id || ""),
      name: String(r.name || ""),
      location: String(r.location || ""),
      zone: String(r.zone || ""),
      ipAddress: String(r.ipAddress || r.ip_address || ""),
      streamType: String(r.streamType || r.stream_type || "simulated"),
      streamUrl: String(r.streamUrl || r.stream_url || ""),
      rtspSourceUrl: String(r.rtspSourceUrl || r.rtsp_source_url || ""),
      gatewayProtocol: String(r.gatewayProtocol || r.gateway_protocol || "hls"),
      resolution: String(r.resolution || "1920x1080"),
      fps: Number(r.fps || 25),
      direction: String(r.direction || "Entry"),
      status: String(r.status || "ONLINE"),
      enabled: r.enabled === true || String(r.enabled).toLowerCase() === "true",
      installationDate: String(r.installationDate || r.installation_date || ""),
      lastHeartbeat: String(r.lastHeartbeat || r.last_heartbeat || ""),
      description: String(r.description || ""),
      previewImage: String(r.previewImage || r.preview_image || ""),
      createdAt: String(r.createdAt || r.created_at || ""),
      updatedAt: String(r.updatedAt || r.updated_at || ""),
    };
  });
}

function handleCreateCamera_(data) {
  if (!data) throw new Error("Camera data is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS, CAMERA_HEADERS);
  const now = new Date().toISOString();
  const record = Object.assign({}, data, {
    id: data.id || "cam-" + Date.now().toString(36),
    status: data.status || "ONLINE",
    enabled: data.enabled !== false,
    createdAt: data.createdAt || now,
    updatedAt: now,
    lastHeartbeat: data.lastHeartbeat || now,
  });
  upsertRowByColumn_(sheet, 1, record.id, cameraToRow_(record));
  return jsonResponse_({ ok: true, data: record });
}

function handleUpdateCamera_(id, updates) {
  if (!id) throw new Error("Camera id is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS, CAMERA_HEADERS);
  const existing = readCameraRows_().find(function (c) {
    return c.id === id;
  });
  const merged = Object.assign({}, existing || { id: id }, updates || {}, {
    id: id,
    updatedAt: new Date().toISOString(),
  });
  upsertRowByColumn_(sheet, 1, id, cameraToRow_(merged));
  return jsonResponse_({ ok: true, data: merged });
}

function handleDeleteCamera_(id) {
  if (!id) throw new Error("Camera id is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS, CAMERA_HEADERS);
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
  const sheet = ensureSheet_(ss, SHEET_NAMES.CAMERAS, CAMERA_HEADERS);
  if (sheet.getLastRow() <= 1 && Array.isArray(cameras) && cameras.length > 0) {
    const rows = cameras.map(cameraToRow_);
    sheet.getRange(2, 1, rows.length, CAMERA_HEADERS.length).setValues(rows);
  }
  return jsonResponse_({ ok: true, data: readCameraRows_() });
}

function handleRecordHeartbeat_(entries) {
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.HEALTH_LOGS, HEALTH_LOG_HEADERS);
  const list = Array.isArray(entries) ? entries : entries ? [entries] : [];
  if (list.length === 0) {
    return jsonResponse_({ ok: true, recorded: 0 });
  }

  const now = new Date().toISOString();
  const rows = list.map(function (h) {
    return [
      h.id || "HB-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5),
      h.cameraId || "",
      h.status || "ONLINE",
      Number(h.fps || 0),
      Number(h.latencyMs || 0),
      Number(h.uptimePercent || 0),
      Number(h.connectionFailures || 0),
      Number(h.reconnectionCount || 0),
      h.lastHeartbeat || now,
      h.recordedAt || now,
    ];
  });

  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, HEALTH_LOG_HEADERS.length).setValues(rows);
  pruneSheetRows_(sheet, MAX_HEALTH_LOG_ROWS);

  return jsonResponse_({ ok: true, recorded: rows.length });
}

function readAlertRows_() {
  const rows = readSheetRows_(SHEET_NAMES.ALERTS, ALERT_HEADERS);
  return rows.map(function (r) {
    return {
      id: String(r.id || r.alert_id || ""),
      cameraId: String(r.cameraId || r.camera_id || ""),
      cameraName: String(r.cameraName || r.camera_name || ""),
      zone: String(r.zone || ""),
      severity: String(r.severity || "warning"),
      eventType: String(r.eventType || r.event_type || ""),
      message: String(r.message || ""),
      acknowledged: r.acknowledged === true || String(r.acknowledged).toLowerCase() === "true",
      createdAt: String(r.createdAt || r.created_at || ""),
    };
  });
}

function handleRecordAlert_(alert) {
  if (!alert) throw new Error("Alert payload is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.ALERTS, ALERT_HEADERS);
  const record = {
    id: alert.id || "ALT-" + Date.now().toString(36).toUpperCase(),
    cameraId: alert.cameraId || "",
    cameraName: alert.cameraName || "",
    zone: alert.zone || "",
    severity: alert.severity || "warning",
    eventType: alert.eventType || "camera_alert",
    message: alert.message || "",
    acknowledged: Boolean(alert.acknowledged),
    createdAt: alert.createdAt || new Date().toISOString(),
  };

  upsertRowByColumn_(sheet, 1, record.id, [
    record.id,
    record.cameraId,
    record.cameraName,
    record.zone,
    record.severity,
    record.eventType,
    record.message,
    record.acknowledged,
    record.createdAt,
  ]);
  pruneSheetRows_(sheet, MAX_ALERT_ROWS);

  return jsonResponse_({ ok: true, data: record });
}

function handleAcknowledgeAlert_(id) {
  if (!id) throw new Error("Alert id is required.");
  const ss = getSpreadsheet_();
  const sheet = ensureSheet_(ss, SHEET_NAMES.ALERTS, ALERT_HEADERS);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        sheet.getRange(i + 2, 8).setValue(true);
        return jsonResponse_({ ok: true, updated: true });
      }
    }
  }
  return jsonResponse_({ ok: true, updated: false });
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

  if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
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

function logSystemError_(source, errorMessage) {
  try {
    const ss = getSpreadsheet_();
    const sheet = ensureSheet_(ss, SHEET_NAMES.SYSTEM_LOGS, SYSTEM_LOGS_HEADERS);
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
