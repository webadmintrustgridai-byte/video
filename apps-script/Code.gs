/**
 * Gatewatch database in Google Sheets (v7.0.0)
 *
 * Tabs:
 *   VEHICLES             Known vehicles, tags and the watchlist
 *   VEHICLE_MOVEMENTS    Entries, exits and number plate readings
 *   VIDEO_EVIDENCE       Saved photos and videos (the files go to Google Drive)
 *   CAMERAS_AND_GATES    Cameras, their health, and gate status
 *   SECURITY_AND_ALERTS  Alerts and the activity log
 *   LOCATIONS, CROWD_ZONES, CROWD_COUNTS, VISITORS   Need sign-in or API_KEY, see below
 *   STAFF                Who may sign in, and their role
 *
 * Set up: save this file, run initializeDatabase, deploy as a web app, then run
 * createAdminCode to switch staff sign-in on.
 *
 * To tidy up, run removeUnusedTabs. Nothing else in this script deletes a tab.
 */

const SHEET_NAMES = {
  VEHICLES: "VEHICLES",
  VEHICLE_MOVEMENTS: "VEHICLE_MOVEMENTS",
  VIDEO_EVIDENCE: "VIDEO_EVIDENCE",
  CAMERAS_AND_GATES: "CAMERAS_AND_GATES",
  SECURITY_AND_ALERTS: "SECURITY_AND_ALERTS",
};

const DRIVE_EVIDENCE_FOLDER_NAME = "Gatewatch_Video_Evidence";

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

/** Run once from the editor: adds the tabs that are missing. Existing rows are not touched. */
function initializeDatabase() {
  const ss = getSpreadsheet_();
  ensureSheet_(ss, SHEET_NAMES.VEHICLES, VEHICLES_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VEHICLE_MOVEMENTS, VEHICLE_MOVEMENTS_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.VIDEO_EVIDENCE, VIDEO_EVIDENCE_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.CAMERAS_AND_GATES, CAMERAS_AND_GATES_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.SECURITY_AND_ALERTS, SECURITY_AND_ALERTS_HEADERS);
  Object.keys(RECORD_TABLES).forEach(function (name) { recordSheet_(RECORD_TABLES[name]); });
  recordSheet_(STAFF_TABLE);
}

/** Tabs made by older versions of Gatewatch. The app no longer reads or writes them. */
const OLD_TABS = [
  "VEHICLE_MASTER", "VEHICLE_TAGS", "BLACKLIST", "DAILY_INGRESS_EGRESS", "CURRENTLY_PARKED",
  "VEHICLE_DETECTIONS", "Cameras", "CameraHealthLogs", "BARRIER_GATES", "SECURITY_ALERTS",
  "CameraAlerts", "SECURITY_AUDIT", "DAILY_REPORT", "WEEKLY_REPORT", "SYSTEM_LOGS",
];

/**
 * Run from the editor to delete old Gatewatch tabs that hold no records, and an empty Sheet1.
 * An old tab with records is kept and named in the log, and so is any tab this script did not make.
 */
function removeUnusedTabs() {
  initializeDatabase(); // A spreadsheet must always keep at least one tab
  const ss = getSpreadsheet_();
  const inUse = Object.keys(SHEET_NAMES).map(function (key) { return SHEET_NAMES[key]; })
    .concat(Object.keys(RECORD_TABLES).map(function (key) { return RECORD_TABLES[key].tab; }))
    .concat(STAFF_TABLE.tab);
  const removed = [], hasRecords = [], notOurs = [];
  ss.getSheets().forEach(function (sheet) {
    const name = sheet.getName();
    if (inUse.indexOf(name) !== -1) return;
    const rows = sheet.getLastRow();
    const old = OLD_TABS.indexOf(name) !== -1;
    // Row 1 of an old tab is its headings
    if ((old && rows <= 1) || (name === "Sheet1" && rows === 0)) {
      ss.deleteSheet(sheet);
      removed.push(name);
    } else if (old) {
      hasRecords.push(name + " (" + (rows - 1) + " rows)");
    } else {
      notOurs.push(name);
    }
  });
  const list = function (names) { return names.join(", ") || "none"; };
  console.log(
    "Removed: " + list(removed) +
    "\nOld, but kept because they have records: " + list(hasRecords) +
    "\nNot made by Gatewatch, so not touched: " + list(notOurs)
  );
}

// ============================================================================
// REQUESTS FROM THE APP
// ============================================================================

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || "health";
    // Signed-in requests are sent as POST, so a session never appears in an address.
    if (signInIsOn_()) {
      if (action === "health") return jsonResponse_({ ok: true, version: "7.0.0" });
      throw new Error("Sign in again");
    }
    validateApiKey_(e && e.parameter && e.parameter.apiKey);
    return answerRead_(action, e && e.parameter);
  } catch (err) {
    console.error("doGet", err);
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function answerRead_(action, params) {
  switch (action) {
    case "health":
      return jsonResponse_({
        ok: true,
        version: "7.0.0",
        timestamp: new Date().toISOString(),
        cameraCount: readCameraRows_().length,
        alertCount: readAlertRows_().length,
      });
    case "listCameras": return jsonResponse_({ ok: true, data: readCameraRows_() });
    case "listAlerts": {
      const limit = Number((params && params.limit) || 50);
      return jsonResponse_({ ok: true, data: readAlertRows_().slice(-Math.max(1, limit)).reverse() });
    }
    default: return jsonResponse_({ ok: false, error: "Unknown GET action: " + action });
  }
}

function doPost(e) {
  try {
    const postData = parsePostData_(e);
    const action = postData.action;
    currentStaff = null;
    // The only things that work before signing in
    if (action === "signInStatus") return jsonResponse_({ ok: true, data: { on: signInIsOn_() } });
    if (action === "signIn") return handleSignIn_(postData);
    if (action === "askForAccess") return handleAskForAccess_(postData);
    authorize_(action, postData);

    switch (action) {
      case "health":
      case "listCameras":
      case "listAlerts": return answerRead_(action, postData);
      case "mySession": return jsonResponse_({ ok: true, data: { staff: publicStaff_(currentStaff) } });
      case "signOut": return handleSignOut_(postData.session);
      case "updateMyProfile":
        return changeStaff_(currentStaff.id, function (me) { setStaffDetails_(me, postData.changes || {}); });
      case "listStaff": return jsonResponse_({ ok: true, data: readRecords_(STAFF_TABLE).map(publicStaff_) });
      case "addStaff": return handleAddStaff_(postData.staff);
      case "updateStaff": return handleUpdateStaff_(postData.id, postData.changes || {});
      case "newStaffCode": return handleNewStaffCode_(postData.id);
      case "listRecords": return handleListRecords_(postData.tables);
      case "addRecords": return handleAddRecords_(postData.table, postData.rows);
      case "updateRecord": return handleUpdateRecord_(postData.table, postData.id, postData.changes, postData.version);
      case "deleteRecord": return handleDeleteRecord_(postData.table, postData.id);
      case "syncDetection": return handleSyncDetection_(postData.detection);
      case "syncMovement": return handleSyncMovement_(postData.movement);
      case "syncCurrentlyParked": return handleSyncCurrentlyParked_(postData.parkedVehicles);
      case "syncVehicleMaster": return handleSyncVehicleMaster_(postData.vehicle);
      // The app works out reports from the movements. Older versions of the app still send these.
      case "syncDailyReport":
      case "syncWeeklyReport": return jsonResponse_({ ok: true });
      case "syncVehicleTags": return handleSyncVehicleTags_(postData.tagRecord);
      case "createCamera": return handleCreateCamera_(postData.data);
      case "updateCamera": return handleUpdateCamera_(postData.id, postData.data);
      case "deleteCamera": return handleDeleteCamera_(postData.id);
      case "toggleCamera": return handleToggleCamera_(postData.id, postData.enabled);
      case "assignZone": return handleAssignZone_(postData.id, postData.location, postData.zone);
      case "seedDefaults": return handleSeedDefaults_(postData.cameras);
      case "recordHeartbeat": return handleRecordHeartbeat_(postData.data || postData.heartbeat);
      case "recordAlert": return handleRecordAlert_(postData.data || postData.alert);
      case "acknowledgeAlert": return handleAcknowledgeAlert_(postData.id);
      case "syncVideoEvidence": return handleSyncVideoEvidence_(postData.evidence || postData.data);
      case "syncBlacklist": return handleSyncBlacklist_(postData.blacklist || postData.data);
      case "syncSecurityAlert": return handleSyncSecurityAlert_(postData.securityAlert || postData.alert || postData.data);
      case "syncBarrierGate": return handleSyncBarrierGate_(postData.gate || postData.data);
      case "syncSecurityAudit": {
        const audit = postData.audit || postData.data;
        // The log names the person who is signed in, whatever the browser says.
        if (audit && currentStaff) {
          audit.operatorId = currentStaff.id;
          audit.operatorName = currentStaff.full_name;
        }
        return handleSyncSecurityAudit_(audit);
      }
      default: return jsonResponse_({ ok: false, error: "Unknown POST action: " + action });
    }
  } catch (err) {
    console.error("doPost", err);
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

// ============================================================================
// VEHICLES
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
// VEHICLE_MOVEMENTS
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

// ============================================================================
// VIDEO_EVIDENCE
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
    console.error("saveMediaToDrive_", err.message || "Drive upload failed");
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
// CAMERAS_AND_GATES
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

  return jsonResponse_({ ok: true, recorded: list.length });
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
    gate.lastActionBy || "Unknown", now, gate.lastActionAt || now,
  ]);
  return jsonResponse_({ ok: true, gateId: gateId });
}

// ============================================================================
// SECURITY_AND_ALERTS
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
    audit.operatorId || "OP-01", audit.operatorName || "Unknown",
    audit.targetType || "", audit.targetId || "", "",
    typeof audit.details === "string" ? audit.details : JSON.stringify(audit.details || {}),
  ]);
  pruneSheetRows_(sheet, MAX_SECURITY_ROWS);
  return jsonResponse_({ ok: true, id: auditId });
}

// ============================================================================
// SHARED RECORDS: LOCATIONS, CROWD ZONES, CROWD COUNTS, VISITORS (+ ID CHECKS)
// These hold personal details, so they work only with staff sign-in on, or with API_KEY set in
// Project Settings > Script Properties. Each tab is created when first used.
// ============================================================================

const RECORD_TABLES = {
  manufacturing_facilities: {
    tab: "LOCATIONS",
    columns: [
      "id", "facility_id", "name", "company_name", "category", "description", "status",
      "contact_name", "contact_email", "contact_phone", "country", "state", "city", "address",
      "latitude", "longitude", "location_type", "locations", "video_sources", "created_at", "updated_at",
    ],
    json: ["locations", "video_sources"],
    numbers: ["latitude", "longitude"],
  },
  crowd_zones: {
    tab: "CROWD_ZONES",
    columns: ["id", "facility_id", "name", "camera_id", "capacity"],
    json: [],
    numbers: ["capacity"],
  },
  crowd_readings: {
    tab: "CROWD_COUNTS",
    columns: ["id", "zone_id", "people", "counted_at", "source"],
    json: [],
    numbers: ["people"],
  },
  visitors: {
    tab: "VISITORS",
    columns: [
      "id", "facility_id", "name", "phone", "company", "purpose", "host", "vehicle_number", "status",
      "expected_at", "check_in_at", "check_out_at", "denied_reason", "kyc_status", "kyc_id_type",
      "kyc_id_last4", "kyc_consent_at", "kyc_reviewed_by", "kyc_reviewed_at", "kyc_note", "created_at",
      "version",
    ],
    json: [],
    numbers: ["version"],
  },
};
const MAX_CROWD_COUNT_ROWS = 20000;

function requireRecordsKey_() {
  if (currentStaff) return;
  const key = PropertiesService.getScriptProperties().getProperty("API_KEY");
  if (!key || key.length < 16) {
    throw new Error("Switch staff sign-in on, or set API_KEY (16 characters or more) in Script Properties first");
  }
}

function recordTable_(name) {
  if (!Object.prototype.hasOwnProperty.call(RECORD_TABLES, name)) throw new Error("Unknown table");
  return RECORD_TABLES[name];
}

/** One person at a time, so two computers cannot save the same visit twice. */
function withRecordsLock_(run) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error("The sheet is busy. Try again");
  try {
    return run();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function recordSheet_(table) {
  return ensureSheet_(getSpreadsheet_(), table.tab, table.columns);
}

function readRecords_(table) {
  const sheet = recordSheet_(table);
  if (sheet.getLastRow() <= 1) return [];
  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, table.columns.length)
    .getValues()
    .map(function (cells) {
      const row = {};
      table.columns.forEach(function (column, i) {
        const cell = cells[i];
        if (cell === "" || cell === null || cell === undefined) row[column] = null;
        else if (table.json.indexOf(column) !== -1) row[column] = JSON.parse(cell);
        else if (table.numbers.indexOf(column) !== -1) row[column] = Number(cell);
        else row[column] = cell instanceof Date
          ? cell.toISOString()
          : String(cell).replace(/^'(?=[=+\-@'])/, "");
      });
      return row;
    });
}

function recordCells_(table, row) {
  return table.columns.map(function (column) {
    const value = row[column];
    if (value === null || value === undefined) return "";
    if (table.json.indexOf(column) !== -1) return JSON.stringify(value);
    const text = String(value);
    // Typed text must never run as a formula.
    return /^[=+\-@']/.test(text) && table.numbers.indexOf(column) === -1 ? "'" + text : text;
  });
}

function writeRecords_(sheet, table, firstRow, rows) {
  if (rows.length === 0) return;
  const missing = firstRow + rows.length - 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  // Plain text keeps leading zeros in phone numbers and ID endings.
  const range = sheet.getRange(firstRow, 1, rows.length, table.columns.length);
  range.setNumberFormat("@");
  range.setValues(rows.map(function (row) { return recordCells_(table, row); }));
}

function sameText_(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

function checkFacility_(row, all) {
  if (!String(row.name || "").trim()) throw new Error("Enter a location name");
  all.forEach(function (other) {
    if (other.id !== row.id && (sameText_(other.facility_id, row.facility_id) || sameText_(other.name, row.name))) {
      throw new Error("A location with this ID or name already exists");
    }
  });
}

function checkZone_(row, all) {
  if (!String(row.name || "").trim() || !(Number(row.capacity) > 0)) throw new Error("Enter a zone name and limit");
  all.forEach(function (other) {
    if (other.id !== row.id && other.facility_id === row.facility_id && sameText_(other.name, row.name)) {
      throw new Error("This location already has a zone with this name");
    }
  });
}

function checkReading_(row) {
  if (!(Number(row.people) >= 0) || row.source !== "manual") throw new Error("Enter a people count");
}

function checkVisitorDetails_(row, all) {
  if (String(row.name || "").trim().length < 2) throw new Error("Enter the visitor name");
  if (!/^[6-9]\d{9}$/.test(String(row.phone || ""))) throw new Error("Enter a 10-digit mobile number");
  if (["expected", "inside", "left", "denied"].indexOf(row.status) === -1) throw new Error("Unknown visit status");
  if (row.kyc_status === "verified") throw new Error("Only a KYC provider can mark a visitor as verified");
  if (["not_started", "pending", "id_seen", "rejected"].indexOf(row.kyc_status) === -1) throw new Error("Unknown ID status");
  // Four characters at most, so a full ID number can never be stored.
  if (row.kyc_id_last4 && !/^[A-Z0-9]{4}$/.test(row.kyc_id_last4)) throw new Error("Enter only the last 4 characters of the ID");
  if (row.kyc_status !== "not_started" && (!row.kyc_consent_at || !row.kyc_id_last4)) throw new Error("Record the visitor's consent first");
  if (row.status !== "expected" && row.status !== "inside") return;
  all.forEach(function (other) {
    if (other.id !== row.id && other.phone === row.phone && (other.status === "expected" || other.status === "inside")) {
      throw new Error("This mobile number already has an open visit, possibly at another location");
    }
  });
}

function checkVisitorChange_(before, after, all) {
  if (after.facility_id !== before.facility_id || after.phone !== before.phone) {
    throw new Error("A visit cannot be moved to another person or location");
  }
  const now = new Date().toISOString();
  after.created_at = before.created_at;
  after.check_in_at = before.check_in_at;
  after.check_out_at = before.check_out_at;

  if (after.status !== before.status) {
    const step = before.status + ">" + after.status;
    if (step === "expected>inside") {
      if (after.kyc_status === "rejected") throw new Error("The ID was rejected. Check it again before check-in");
      const plate = normalizePlateKey_(after.vehicle_number);
      const listed = plate && readBlacklistRows_().some(function (b) {
        return normalizePlateKey_(b.Normalized_Plate || b.Vehicle_Number) === plate &&
          String(b.Status || "").toUpperCase() === "ACTIVE";
      });
      if (listed) throw new Error("This vehicle is on the watchlist");
      after.check_in_at = now;
    } else if (step === "inside>left") {
      after.check_out_at = now;
    } else if (step === "expected>denied") {
      if (!String(after.denied_reason || "").trim()) throw new Error("Enter a reason");
    } else {
      throw new Error("A visit cannot go from " + before.status + " to " + after.status);
    }
  }

  if (after.kyc_status !== before.kyc_status) {
    const check = before.kyc_status + ">" + after.kyc_status;
    if (["not_started>pending", "rejected>pending"].indexOf(check) !== -1) {
      after.kyc_consent_at = now;
      after.kyc_reviewed_by = null;
      after.kyc_reviewed_at = null;
    } else if (["pending>id_seen", "pending>rejected", "id_seen>rejected"].indexOf(check) !== -1) {
      if (after.kyc_status === "rejected" && !String(after.kyc_note || "").trim()) throw new Error("Enter a reason");
      after.kyc_reviewed_at = now;
    } else {
      throw new Error("An ID check cannot go from " + before.kyc_status + " to " + after.kyc_status);
    }
  } else {
    after.kyc_consent_at = before.kyc_consent_at;
    after.kyc_reviewed_by = before.kyc_reviewed_by;
    after.kyc_reviewed_at = before.kyc_reviewed_at;
  }
  checkVisitorDetails_(after, all);
}

function handleListRecords_(names) {
  requireRecordsKey_();
  const data = {};
  const mine = myLocations_();
  const myZones = {};
  if (mine) {
    readRecords_(RECORD_TABLES.crowd_zones).forEach(function (z) {
      if (mine.indexOf(z.facility_id) !== -1) myZones[z.id] = true;
    });
  }
  const isMine = function (name, row) {
    if (!mine) return true;
    if (name === "crowd_readings") return Boolean(myZones[row.zone_id]);
    return mine.indexOf(name === "manufacturing_facilities" ? row.id : row.facility_id) !== -1;
  };
  const oldest = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  (names || []).forEach(function (name) {
    const rows = readRecords_(recordTable_(name)).filter(function (r) { return isMine(name, r); });
    data[name] = name === "crowd_readings"
      ? rows.filter(function (r) { return r.counted_at >= oldest; }).reverse()
      : rows.reverse();
  });
  return jsonResponse_({ ok: true, data: data });
}

/** Adding the same record again changes nothing, so a repeated request is safe. */
function handleAddRecords_(name, rows) {
  requireRecordsKey_();
  const table = recordTable_(name);
  return withRecordsLock_(function () {
    const all = readRecords_(table);
    const known = {};
    all.forEach(function (r) { known[r.id] = true; });
    const fresh = [];
    [].concat(rows || []).forEach(function (row) {
      if (!row.id) throw new Error("The record has no ID");
      if (known[row.id]) return;
      checkMyLocation_(name, row);
      if (name === "manufacturing_facilities") checkFacility_(row, all);
      if (name === "crowd_zones") checkZone_(row, all);
      if (name === "crowd_readings") checkReading_(row);
      if (name === "visitors") {
        checkVisitorDetails_(row, all);
        row.version = 1;
      }
      known[row.id] = true;
      all.push(row);
      fresh.push(row);
    });
    const sheet = recordSheet_(table);
    writeRecords_(sheet, table, sheet.getLastRow() + 1, fresh);
    if (name === "crowd_readings") pruneSheetRows_(sheet, MAX_CROWD_COUNT_ROWS);
    return jsonResponse_({ ok: true, recorded: fresh.length });
  });
}

function handleUpdateRecord_(name, id, changes, version) {
  requireRecordsKey_();
  const table = recordTable_(name);
  return withRecordsLock_(function () {
    const all = readRecords_(table);
    const index = all.findIndex(function (r) { return r.id === id; });
    if (index === -1) throw new Error("This record no longer exists");
    const before = all[index];
    checkMyLocation_(name, before);
    if (currentStaff && changes.kyc_reviewed_by) changes.kyc_reviewed_by = currentStaff.full_name;
    const after = Object.assign({}, before, changes, { id: before.id });
    checkMyLocation_(name, after);
    if (name === "manufacturing_facilities") checkFacility_(after, all);
    else if (name === "crowd_zones") checkZone_(after, all);
    else if (name === "visitors") {
      if (Number(version) !== before.version) {
        throw new Error("Someone else just changed this visitor. Check it and try again");
      }
      checkVisitorChange_(before, after, all);
      after.version = before.version + 1;
    } else throw new Error("Counts cannot be changed");
    writeRecords_(recordSheet_(table), table, index + 2, [after]);
    return jsonResponse_({ ok: true, data: after });
  });
}

function handleDeleteRecord_(name, id) {
  requireRecordsKey_();
  const table = recordTable_(name);
  return withRecordsLock_(function () {
    if (name === "crowd_readings") throw new Error("Counts cannot be deleted");
    if (name === "manufacturing_facilities") {
      const used = ["crowd_zones", "visitors"].some(function (child) {
        return readRecords_(recordTable_(child)).some(function (r) { return r.facility_id === id; });
      });
      if (used) throw new Error("This location still has records and cannot be deleted");
    }
    if (!deleteRowByColumn_(recordSheet_(table), 1, id)) throw new Error("This record no longer exists");
    return jsonResponse_({ ok: true, deleted: true });
  });
}

// ============================================================================
// STAFF SIGN-IN
// Off until createAdminCode() is run once from this editor. After that every request needs
// someone signed in, and their role is checked here, not only in the app.
// Passwords are never stored, only a one-way code of them. Keep this spreadsheet private:
// anyone who can edit it can change the STAFF tab.
// ============================================================================

const FIRST_ADMIN_EMAIL = "poojasri@trustgrid.ai";
const SESSION_HOURS = 12;
const CODE_DAYS = 7;
const MAX_WRONG_TRIES = 5;
const LOCK_MINUTES = 15;
const MIN_PASSWORD = 12;

const STAFF_TABLE = {
  tab: "STAFF",
  columns: [
    "id", "email", "full_name", "role", "status", "badge_number", "department", "location_ids",
    "password_salt", "password_hash", "code_hash", "code_expires_at", "wrong_tries", "locked_until",
    "last_sign_in_at", "created_at", "updated_at",
  ],
  json: ["location_ids"],
  numbers: ["wrong_tries"],
};

const ROLES = ["security_operator", "security_supervisor", "admin"];

/** The lowest role that may do each thing. An action that is not listed is for admins only. */
const ACTION_ROLE = {
  health: "security_operator",
  mySession: "security_operator",
  signOut: "security_operator",
  updateMyProfile: "security_operator",
  listCameras: "security_operator",
  listAlerts: "security_operator",
  listRecords: "security_operator",
  recordHeartbeat: "security_operator",
  recordAlert: "security_operator",
  acknowledgeAlert: "security_operator",
  syncDetection: "security_operator",
  syncMovement: "security_operator",
  syncCurrentlyParked: "security_operator",
  syncVehicleTags: "security_operator",
  syncVideoEvidence: "security_operator",
  syncSecurityAlert: "security_operator",
  syncSecurityAudit: "security_operator",
  syncDailyReport: "security_operator",
  syncWeeklyReport: "security_operator",
  syncVehicleMaster: "security_supervisor",
  syncBlacklist: "security_supervisor",
  syncBarrierGate: "security_supervisor",
};

const STAFF_ACTIONS = [
  "mySession", "signOut", "updateMyProfile", "listStaff", "addStaff", "updateStaff", "newStaffCode",
];

/** Records everyone at the gate may add or change. Locations and zones are for admins. */
const EVERYONE_ADDS = ["visitors", "crowd_readings"];

/** Who is asking. Each request to a web app starts fresh, so this never carries over. */
let currentStaff = null;

/**
 * Run from the editor to switch sign-in on, or if the admin forgets the password.
 * Read the one-time code in the Execution log and use it in the app under "I have a code".
 */
function createAdminCode() {
  const code = withRecordsLock_(function () {
    const all = readRecords_(STAFF_TABLE);
    let index = all.findIndex(function (p) { return sameText_(p.email, FIRST_ADMIN_EMAIL); });
    if (index === -1) index = all.push(newStaff_({ email: FIRST_ADMIN_EMAIL, full_name: "Administrator" })) - 1;
    const admin = all[index];
    admin.role = "admin";
    admin.status = "active";
    const fresh = giveCode_(admin);
    writeRecords_(recordSheet_(STAFF_TABLE), STAFF_TABLE, index + 2, [admin]);
    endSessions_(admin.id);
    return fresh;
  });
  PropertiesService.getScriptProperties().setProperty("SIGN_IN", "on");
  console.log("Sign-in is on. Email: " + FIRST_ADMIN_EMAIL + "   One-time code: " + code);
}

function signInIsOn_() {
  return PropertiesService.getScriptProperties().getProperty("SIGN_IN") === "on";
}

function digest_(text) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text));
}

/** Slow on purpose, and needs a secret kept outside the sheet, so a copied sheet is not enough. */
function passwordHash_(password, salt) {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty("PASSWORD_SECRET");
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty("PASSWORD_SECRET", secret);
  }
  let hash = salt + ":" + password;
  for (let i = 0; i < 300; i++) {
    hash = Utilities.base64Encode(
      Utilities.computeHmacSha256Signature(hash, secret, Utilities.Charset.UTF_8),
    );
  }
  return hash;
}

function newStaff_(input) {
  const now = new Date().toISOString();
  const email = String(input.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new Error("Enter a valid email address");
  const person = {
    id: Utilities.getUuid(), email: email, role: "security_operator", status: "waiting",
    location_ids: [], wrong_tries: 0, created_at: now, updated_at: now,
  };
  setStaffDetails_(person, input);
  return person;
}

function setStaffDetails_(person, input) {
  ["full_name", "badge_number", "department"].forEach(function (key) {
    if (input[key] !== undefined) person[key] = String(input[key] || "").trim().slice(0, 100);
  });
  if (String(person.full_name || "").length < 2) throw new Error("Enter the person's name");
  person.updated_at = new Date().toISOString();
}

/** A code works once, for a week. Giving a new one cancels the old password. */
function giveCode_(person) {
  const code = Utilities.getUuid().replace(/-/g, "").slice(0, 12).toUpperCase();
  person.code_hash = digest_(person.id + code);
  person.code_expires_at = new Date(Date.now() + CODE_DAYS * 86400000).toISOString();
  person.password_hash = null;
  person.password_salt = null;
  person.wrong_tries = 0;
  person.locked_until = null;
  return code.replace(/(.{4})(?=.)/g, "$1-");
}

function publicStaff_(p) {
  return {
    id: p.id, email: p.email, full_name: p.full_name, role: p.role, status: p.status,
    badge_number: p.badge_number || "", department: p.department || "", location_ids: p.location_ids || [],
    has_password: Boolean(p.password_hash), last_sign_in_at: p.last_sign_in_at, created_at: p.created_at,
  };
}

function eachSession_(run) {
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  Object.keys(all).forEach(function (key) {
    if (key.indexOf("SESSION_") === 0) run(key, JSON.parse(all[key]), props);
  });
}

function endSessions_(staffId) {
  eachSession_(function (key, session, props) {
    if (session.id === staffId) props.deleteProperty(key);
  });
}

function startSession_(person) {
  eachSession_(function (key, session, props) {
    if (session.until < Date.now()) props.deleteProperty(key);
  });
  const token = Utilities.getUuid() + Utilities.getUuid();
  const until = Date.now() + SESSION_HOURS * 3600000;
  PropertiesService.getScriptProperties().setProperty(
    "SESSION_" + digest_(token),
    JSON.stringify({ id: person.id, until: until }),
  );
  return { session: token, until: until, staff: publicStaff_(person) };
}

function sessionStaff_(token) {
  if (!token) return null;
  const saved = PropertiesService.getScriptProperties().getProperty("SESSION_" + digest_(String(token)));
  const session = saved ? JSON.parse(saved) : null;
  if (!session || session.until < Date.now()) return null;
  return readRecords_(STAFF_TABLE).find(function (p) {
    return p.id === session.id && p.status === "active";
  }) || null;
}

/** Stops the request unless this person may do it. Before sign-in is on, API_KEY is used. */
function authorize_(action, postData) {
  if (!signInIsOn_()) {
    // Otherwise someone could add themselves before the admin switches sign-in on.
    if (STAFF_ACTIONS.indexOf(action) !== -1) throw new Error("Sign-in is not switched on");
    validateApiKey_(postData.apiKey);
    return;
  }
  currentStaff = sessionStaff_(postData.session);
  if (!currentStaff) throw new Error("Sign in again");
  const openRecord =
    (action === "addRecords" && EVERYONE_ADDS.indexOf(postData.table) !== -1) ||
    (action === "updateRecord" && postData.table === "visitors");
  const alert = action === "syncSecurityAlert" ? postData.securityAlert || postData.alert || postData.data : null;
  const closesAlert = Boolean(alert) && alert.status === "RESOLVED";
  const needed = closesAlert ? "security_supervisor" : openRecord ? "security_operator" : ACTION_ROLE[action] || "admin";
  if (ROLES.indexOf(currentStaff.role) < ROLES.indexOf(needed)) {
    throw new Error("Your role does not allow this");
  }
}

/** Null means every location. */
function myLocations_() {
  return !currentStaff || currentStaff.role === "admin" ? null : currentStaff.location_ids || [];
}

function checkMyLocation_(name, row) {
  const mine = myLocations_();
  if (!mine) return;
  let place = name === "manufacturing_facilities" ? row.id : row.facility_id;
  if (name === "crowd_readings") {
    const zone = readRecords_(RECORD_TABLES.crowd_zones).find(function (z) { return z.id === row.zone_id; });
    place = zone && zone.facility_id;
  }
  if (mine.indexOf(place) === -1) throw new Error("This location is not assigned to you");
}

/** Signing in with a password, or with a one-time code and a new password. */
function handleSignIn_(postData) {
  if (!signInIsOn_()) throw new Error("Sign-in is not switched on");
  const usesCode = Boolean(postData.code);
  const wrong = usesCode ? "The email or code is wrong, or the code has expired" : "The email or password is wrong";
  const password = String(postData.password || "");
  if (password.length > 200) throw new Error(wrong);
  if (usesCode && password.length < MIN_PASSWORD) throw new Error("Use at least " + MIN_PASSWORD + " characters");

  return withRecordsLock_(function () {
    const all = readRecords_(STAFF_TABLE);
    const index = all.findIndex(function (p) { return sameText_(p.email, postData.email); });
    const person = all[index];
    const now = new Date().toISOString();
    if (!person || person.status !== "active") {
      passwordHash_(password, "nobody"); // takes as long as a real check
      throw new Error(wrong);
    }
    if (person.locked_until && person.locked_until > now) {
      throw new Error("Too many wrong tries. Wait " + LOCK_MINUTES + " minutes");
    }
    const save = function () { writeRecords_(recordSheet_(STAFF_TABLE), STAFF_TABLE, index + 2, [person]); };
    const typed = String(postData.code || "").replace(/[^0-9a-z]/gi, "").toUpperCase();
    const right = usesCode
      ? person.code_hash === digest_(person.id + typed) && person.code_expires_at > now
      : Boolean(person.password_hash) && person.password_hash === passwordHash_(password, person.password_salt);
    if (!right) {
      person.wrong_tries = (person.wrong_tries || 0) + 1;
      if (person.wrong_tries >= MAX_WRONG_TRIES) {
        person.wrong_tries = 0;
        person.locked_until = new Date(Date.now() + LOCK_MINUTES * 60000).toISOString();
      }
      save();
      throw new Error(wrong);
    }
    if (usesCode) {
      person.password_salt = Utilities.getUuid();
      person.password_hash = passwordHash_(password, person.password_salt);
      person.code_hash = null;
      person.code_expires_at = null;
      endSessions_(person.id);
    }
    person.wrong_tries = 0;
    person.locked_until = null;
    person.last_sign_in_at = now;
    save();
    return jsonResponse_({ ok: true, data: startSession_(person) });
  });
}

function handleSignOut_(token) {
  PropertiesService.getScriptProperties().deleteProperty("SESSION_" + digest_(String(token)));
  return jsonResponse_({ ok: true });
}

/** Someone asks for an account. It does nothing until an admin approves it. */
function handleAskForAccess_(input) {
  if (!signInIsOn_()) throw new Error("Sign-in is not switched on");
  return withRecordsLock_(function () {
    const all = readRecords_(STAFF_TABLE);
    const person = newStaff_({ email: input.email, full_name: input.full_name });
    const waiting = all.filter(function (p) { return p.status === "waiting"; }).length;
    if (waiting >= 30) throw new Error("Too many people are waiting. Ask your administrator");
    // The answer is the same either way, so it does not reveal who has an account.
    if (!all.some(function (p) { return sameText_(p.email, person.email); })) {
      writeRecords_(recordSheet_(STAFF_TABLE), STAFF_TABLE, all.length + 2, [person]);
    }
    return jsonResponse_({ ok: true });
  });
}

function handleAddStaff_(input) {
  return withRecordsLock_(function () {
    const all = readRecords_(STAFF_TABLE);
    const person = newStaff_(input || {});
    if (all.some(function (p) { return sameText_(p.email, person.email); })) {
      throw new Error("This person is already in the list");
    }
    setStaffAccess_(person, input);
    person.status = "active";
    const code = giveCode_(person);
    writeRecords_(recordSheet_(STAFF_TABLE), STAFF_TABLE, all.length + 2, [person]);
    return jsonResponse_({ ok: true, data: { staff: publicStaff_(person), code: code } });
  });
}

function setStaffAccess_(person, changes) {
  if (changes.role !== undefined) {
    if (ROLES.indexOf(changes.role) === -1) throw new Error("Unknown role");
    person.role = changes.role;
  }
  if (changes.location_ids !== undefined) person.location_ids = [].concat(changes.location_ids).map(String);
  if (changes.status !== undefined) {
    if (["active", "off"].indexOf(changes.status) === -1) throw new Error("Unknown status");
    person.status = changes.status;
  }
}

function changeStaff_(id, change) {
  return withRecordsLock_(function () {
    const all = readRecords_(STAFF_TABLE);
    const index = all.findIndex(function (p) { return p.id === id; });
    if (index === -1) throw new Error("This person is no longer in the list");
    const code = change(all[index]) || null;
    writeRecords_(recordSheet_(STAFF_TABLE), STAFF_TABLE, index + 2, [all[index]]);
    return jsonResponse_({ ok: true, data: { staff: publicStaff_(all[index]), code: code } });
  });
}

function handleUpdateStaff_(id, changes) {
  return changeStaff_(id, function (person) {
    // Keeps at least one admin who can still get in.
    if (person.id === currentStaff.id && (changes.role !== undefined || changes.status !== undefined)) {
      throw new Error("You cannot change your own role or switch yourself off");
    }
    setStaffAccess_(person, changes);
    setStaffDetails_(person, changes);
    if (person.status !== "active") endSessions_(person.id);
    else if (!person.password_hash && !person.code_hash) return giveCode_(person);
  });
}

function handleNewStaffCode_(id) {
  return changeStaff_(id, function (person) {
    if (person.status !== "active") throw new Error("Switch this person on first");
    endSessions_(person.id);
    return giveCode_(person);
  });
}

// ============================================================================
// SHEET HELPERS
// ============================================================================

function getSpreadsheet_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function ensureSheet_(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) sheet = ss.insertSheet(sheetName);
  if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground("#00008b").setFontColor("#ffffff").setFontWeight("bold").setFontFamily("IBM Plex Sans");
    sheet.setFrozenRows(1);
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
