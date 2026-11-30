# Gatewatch Google Apps Script Backend

This directory replaces Supabase with a zero-infrastructure **Google Apps Script + Google Sheets** backend for Gatewatch Phase 2 camera inventory, health telemetry logs, and offline alert history.

## Tables (Google Sheet Tabs)

Running `initializeDatabase()` automatically provisions three structured tabs without duplicating existing ones:

1. **`Cameras`** — All 14 camera management fields (`camera_id`, `name`, `location`, `zone`, `ip_address`, `stream_type`, `stream_url`, `resolution`, `fps`, `direction`, `status`, `installation_date`, `last_heartbeat`, `description`) plus `enabled`, `rtsp_source_url`, `gateway_protocol`, `created_at`, and `updated_at`, with sheet data-validation rules and unique `camera_id` enforcement.
2. **`CameraHealthLogs`** — Rolling telemetry snapshots (`fps`, `latency_ms`, `uptime_percent`, `connection_failures`, `reconnection_count`, `recorded_at`), automatically pruned at 2,000 rows.
3. **`CameraAlerts`** — Offline, recovery, lag, and error notifications (`severity`, `event_type`, `message`, `acknowledged`, `created_at`), automatically pruned at 500 rows.

## Deployment Steps (2 Minutes)

1. Create a new Google Sheet (e.g. `Gatewatch ANPR Database`).
2. Open **Extensions → Apps Script**.
3. Replace the contents of `Code.gs` with [`Code.gs`](./Code.gs) and save.
4. Select `initializeDatabase` from the toolbar function dropdown and click **Run** (approve permissions once).
5. *(Optional Security)* Go to **Project Settings → Script Properties** and add:
   - `API_KEY` — any shared secret token you want the frontend to send.
6. Click **Deploy → New deployment → Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
7. Copy the deployed **Web app URL** (`https://script.google.com/macros/s/.../exec`).
8. Connect Gatewatch using either:
   - The in-app **Gateway & Backend** tab (paste the Web App URL and click **Test & Sync**), or
   - Environment variables in `.env.local`:
     ```env
     VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
     VITE_APPS_SCRIPT_API_KEY=optional-secret-key
     ```

## CORS Note

Google Apps Script Web Apps reject `OPTIONS` preflight requests when `Content-Type: application/json` is used. Gatewatch's client (`src/lib/anpr/apps-script-client.ts`) sends `POST` JSON payloads with `Content-Type: text/plain;charset=utf-8` so requests succeed cleanly from browsers without proxy workarounds.
