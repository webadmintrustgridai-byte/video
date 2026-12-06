# Gatewatch Google Apps Script Backend

`Code.gs` v5.5.0 is a single-operator backend for the Gatewatch vehicle-intelligence dashboard. It stores records in Google Sheets, with rolling health and report snapshots in Script Properties. It does not create application accounts or role tiers.

## Data kept by the script

The script provisions five tabs and migrates recognized legacy records:

1. `VEHICLES` — vehicle master data, tags, and blacklist status.
2. `VEHICLE_MOVEMENTS` — visits, detections, and movement history.
3. `VIDEO_EVIDENCE` — captured media metadata and Drive references.
4. `CAMERAS_AND_GATES` — camera configuration, health, and gate status.
5. `SECURITY_AND_ALERTS` — incidents, alerts, and operator audit events.

Daily/weekly reports, currently parked snapshots, camera health history, KPI cards, and system logs are stored in Script Properties. Data retention limits and supported actions are implemented in `Code.gs`.

## Deploy

1. Create a Google Sheet for the Gatewatch database.
2. Open **Extensions → Apps Script**, replace the editor contents with [`Code.gs`](./Code.gs), and save.
3. Run `initializeDatabase()` once from the Apps Script editor and authorize the requested Google Sheets permissions.
4. Deploy as a **Web app**, executing as the sheet owner. For a single-operator installation, restrict access to the operator's Google account (or the operator's Workspace organization); avoid public access.
5. Copy the deployed `/exec` URL into the dashboard's **Gateway & Google Sheets** settings, or set `VITE_APPS_SCRIPT_URL` in the local environment.
6. Confirm the connection from the dashboard and check the returned health status.

The browser client sends POST requests as `text/plain;charset=utf-8` to avoid Apps Script's unsupported JSON preflight behavior.

## Access and credentials

If `API_KEY` is configured in Apps Script Script Properties, requests must include the same key. A key placed in a `VITE_*` setting is shipped to the browser and is therefore visible to users; it is not a secure boundary. Keep the web app restricted to the intended Google account, and use a server-side proxy if the API must be exposed beyond that account.

The script does not add spreadsheet collaborators. Review the sheet's existing sharing settings and the web-app deployment access separately; Apps Script does not automatically revoke existing editors.
