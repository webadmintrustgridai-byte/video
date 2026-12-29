# Gatewatch ANPR & Video Intelligence Platform

## Phase 6 Enterprise Production Deployment Guide

This document provides complete, production-grade instructions for provisioning, configuring, hardening, deploying, and maintaining the Gatewatch ANPR & Video Intelligence Platform across on-premise CCTV environments, hybrid cloud edge clusters, and enterprise infrastructure.

---

## 1. System Architecture Overview

```
                      +---------------------------------------+
                      |       IP CCTV Cameras (RTSP)         |
                      |  (Hikvision, Dahua, Axis, CP Plus)    |
                      +-------------------+-------------------+
                                          |
                                          v  RTSP (Port 554)
                      +---------------------------------------+
                      |       MediaMTX Video Gateway          |
                      |     RTSP -> HLS (.m3u8) / WebRTC     |
                      +---------+-------------------+---------+
                                |                   |
               WebRTC (WHEP)    |                   | HLS (.m3u8)
              Sub-second Latency|                   | High Compatibility
                                v                   v
+-----------------------------------------------------------------------------+
|               Gatewatch Client / PWA (Browser / Mobile / Tablet)           |
|  - Multi-Camera Monitoring Wall (1x1, 2x2, 3x3, 4x4)                         |
|  - ANPR Real-time Telemetry & Live Detection Feed                           |
|  - Role-Based Access Control (Admin, Supervisor, Operator)                  |
|  - CCTV Historical Playback (Timeline Scrubbing, ±10s Seek)                 |
|  - Automated Entry/Exit Tracking & Overstay Alerts                          |
|  - Blacklist & Perimeter Threat Modal Takeover                              |
|  - Offline-first Service Worker Shell                                       |
+----------------------+------------------------------+-----------------------+
                       |                              |
      Frame Sampling   |                              | Realtime Subscriptions
       (2-5s / Motion) |                              | & REST API Queries
                       v                              v
+-------------------------------+   +-----------------------------------------+
|   AI ANPR Inference Service   |   |        Supabase Managed Backend         |
|  - YOLOv8 Vehicle Detector    |   |  - PostgreSQL Database + RLS            |
|  - Plate Preprocessing Crop   |   |  - GoTrue Auth & RBAC Sessions          |
|  - EasyOCR Engine (Indian)    |   |  - Storage: vehicle-snapshots / cctv    |
|  - Confidence Tiering (90/75%)|   |  - Immutable Security Audit Log         |
+-------------------------------+   +-----------------------------------------+
```

---

## 2. Environment Variables & Production Secrets

### Frontend Client Configuration (`.env.production`)

Create `.env.production` in the project root:

```ini
# Supabase Connectivity
VITE_SUPABASE_URL=https://your-supabase-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...public-anon-key-only

# Video Gateway Endpoints (MediaMTX)
VITE_MEDIAMTX_HLS_BASE=https://streams.gatewatch.internal:8888
VITE_MEDIAMTX_WHEP_BASE=https://streams.gatewatch.internal:8889

# AI Inference Microservice
VITE_AI_INFERENCE_URL=https://ai.gatewatch.internal/api/v1/detect

# Enterprise Metadata
VITE_FACILITY_NAME="TRUSTGRID.AI Head Office - Sector 4"
VITE_ENVIRONMENT="production"
```

> **SECURITY HARDENING RULE**: Never put `SUPABASE_SERVICE_ROLE_KEY` in frontend environment variables. Frontend clients must only ever receive `VITE_SUPABASE_ANON_KEY`. All administrative authority is strictly validated through Row Level Security (RLS) policies and database functions.

### Backend Inference & Worker Configuration (`docker.env`)

```ini
DATABASE_URL=postgresql://postgres.xxx:password@aws-0-ap-south-1.pooler.supabase.com:6543/postgres
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...service-role-key
MEDIAMTX_API_URL=http://mediamtx:9997
REDIS_URL=redis://redis:6379/0
OCR_CONFIDENCE_THRESHOLD=75
FRAME_SAMPLE_INTERVAL_SECONDS=3
SMTP_HOST=smtp.sendgrid.net
SMTP_PORT=587
SMTP_USER=apikey
SMTP_PASSWORD=your_sendgrid_api_key
```

---

## 3. Supabase Setup & Migration Pipeline

### 3.1 Link and Push Migrations

```bash
# Authenticate CLI
supabase login

# Link remote project
supabase link --project-ref your-project-id

# Push all migrations in strict order:
# 1. 20261130_phase3_anpr_detections.sql
# 2. 20261130_phase4_vehicle_registry_and_security.sql
# 3. 20261130_phase5_analytics_recordings_notifications.sql
# 4. 20261130_phase6_security_hardening_rbac_audit.sql
supabase db push
```

### 3.2 Verify Table Integrity & Immutability Trigger

Run in Supabase SQL Editor:

```sql
-- Verify table presence
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

-- Verify Audit Log Immutability: Attempting update must FAIL
UPDATE public.security_audit_logs
SET summary = 'Tampered'
WHERE id = (SELECT id FROM public.security_audit_logs LIMIT 1);
-- Expected result: ERROR: SECURITY ERROR: Audit log records are cryptographically immutable...
```

---

## 4. Storage Bucket Configuration

Gatewatch requires two storage buckets with automated public CDN caching and role-restricted upload policies:

```sql
-- 1. Vehicle Snapshots Bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'vehicle-snapshots',
  'vehicle-snapshots',
  true,
  10485760, -- 10MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp']
) ON CONFLICT (id) DO UPDATE SET public = true;

-- 2. CCTV Continuous Recordings Bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cctv-recordings',
  'cctv-recordings',
  true,
  104857600, -- 100MB limit
  ARRAY['video/mp4', 'video/webm']
) ON CONFLICT (id) DO UPDATE SET public = true;
```

---

## 5. MediaMTX RTSP Video Gateway Deployment

MediaMTX bridges camera RTSP streams to browser-compatible HLS and low-latency WebRTC (WHEP).

### `docker-compose.yml`

```yaml
version: "3.8"

services:
  mediamtx:
    image: bluenviron/mediamtx:latest
    container_name: gatewatch-mediamtx
    restart: unless-stopped
    ports:
      - "8554:8554" # RTSP ingress
      - "8888:8888" # HLS HTTP
      - "8889:8889" # WebRTC WHEP HTTP
      - "9997:9997" # Control API
    volumes:
      - ./mediamtx.yml:/mediamtx.yml:ro
    environment:
      - MTX_WEBRTCADDITIONALHOSTS=streams.gatewatch.internal
    networks:
      - gatewatch-net

networks:
  gatewatch-net:
    driver: bridge
```

### `mediamtx.yml`

```yaml
api: yes
apiAddress: :9997

hls: yes
hlsAddress: :8888
hlsSegmentDuration: 2s
hlsPartDuration: 500ms
hlsSegmentCount: 7

webrtc: yes
webrtcAddress: :8889
webrtcAllowStreamCreation: no

paths:
  cam-01:
    source: rtsp://admin:SecurityPass2026@192.168.1.101:554/Streaming/Channels/101
    sourceOnDemand: yes
  cam-02:
    source: rtsp://admin:SecurityPass2026@192.168.1.102:554/Streaming/Channels/101
    sourceOnDemand: yes
  cam-03:
    source: rtsp://admin:SecurityPass2026@192.168.1.103:554/Streaming/Channels/101
    sourceOnDemand: yes
  cam-04:
    source: rtsp://admin:SecurityPass2026@192.168.1.104:554/Streaming/Channels/101
    sourceOnDemand: yes
```

---

## 6. AI Inference Microservice Deployment

### `Dockerfile`

```dockerfile
FROM nvidia/cuda:12.2.0-runtime-ubuntu22.04

RUN apt-get update && apt-get install -y \
    python3 python3-pip libgl1-mesa-glx libglib2.0-0 tesseract-ocr \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip3 install --no-cache-dir -r requirements.txt

COPY app/ ./app/
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]
```

### `requirements.txt`

```text
fastapi>=0.110.0
uvicorn>=0.28.0
ultralytics>=8.1.0
easyocr>=1.7.1
opencv-python-headless>=4.9.0
pydantic>=2.6.0
supabase>=2.3.0
```

---

## 7. Background Processing Workers & Queue

The background worker consumes frame capture jobs, suppresses duplicates within a 60-second window, evaluates blacklist hits, and records entries/exits:

```bash
# Start background worker pool
docker run -d --name gatewatch-worker \
  --env-file ./docker.env \
  --network gatewatch-net \
  gatewatch-ai-engine:latest \
  python3 -m app.worker
```

### Key Queue Parameters:

- **Concurrency**: 8 concurrent video frame tasks per GPU.
- **Duplicate Cooldown**: 60 seconds per normalized plate number.
- **Plate Normalization**: Removes spaces, punctuation, standardizes state codes (`MH12QX6077`).
- **Emergency Gate Hook**: Triggers barrier lock if `threatLevel == "Critical"`.

---

## 8. Backup, Disaster Recovery & High Availability

### 8.1 Automated Nightly Database Backups

```bash
#!/bin/bash
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/backups/supabase"
mkdir -p "$BACKUP_DIR"

# Dump PostgreSQL database schema and data
pg_dump "$DATABASE_URL" \
  --format=custom \
  --file="$BACKUP_DIR/gatewatch_db_$TIMESTAMP.dump"

# Prune dumps older than 30 days
find "$BACKUP_DIR" -type f -name "*.dump" -mtime +30 -delete
```

### 8.2 Failover Checklist

1. **Camera Loss**: Automatic heartbeat engine alerts operator within 15 seconds if any camera stops responding; multi-camera wall shows status tag `OFFLINE` with exponential reconnect retry.
2. **MediaMTX Gateway Restart**: System automatically reconnects via WHEP/HLS exponential backoff without requiring browser reload.
3. **Database Network Disruption**: Frontend queues plate movements in local indexed storage; synchronizes on reconnect.

---

## 9. Monitoring, Metrics & Alerting

### Prometheus Metrics Configuration

Expose the following telemetry endpoints:

- `gatewatch_camera_online_count`: Number of active CCTV camera feeds.
- `gatewatch_camera_fps_average`: Real-time streaming FPS across all active decoders.
- `gatewatch_anpr_detections_total`: Cumulative plate recognition events.
- `gatewatch_anpr_inference_duration_ms`: Latency of YOLO + EasyOCR pipeline.
- `gatewatch_active_parked_vehicles`: Count of currently active visits inside premises.
- `gatewatch_blacklist_alerts_unresolved`: Count of pending BOLO security incidents.

---

## 10. Production Web Server & SSL Configuration (Nginx)

```nginx
server {
    listen 443 ssl http2;
    server_name gatewatch.internal;

    ssl_certificate /etc/ssl/certs/gatewatch.crt;
    ssl_certificate_key /etc/ssl/private/gatewatch.key;

    root /var/www/gatewatch/dist;
    index index.html;

    # Service worker MUST never be cached aggressively
    location = /sw.js {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        add_header Service-Worker-Allowed "/";
    }

    # Static assets with long-term immutable caching
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # React router SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```
