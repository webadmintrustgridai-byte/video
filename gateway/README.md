# Gatewatch Video Gateway (MediaMTX)

Browsers cannot play raw `rtsp://` CCTV feeds natively. Gatewatch routes RTSP cameras through **MediaMTX**, which ingests RTSP over TCP/UDP and republishes browser-compatible **Low-Latency HLS (`.m3u8`)** and **WebRTC (WHEP)** streams.

## Architecture

```
IP / CCTV Camera (RTSP :554)
        │
        ▼
  MediaMTX Gateway (:8554 ingest)
        ├──► LL-HLS (.m3u8) on :8888/<streamPath>/index.m3u8  ──► Hls.js in Browser
        └──► WebRTC (WHEP)  on :8889/<streamPath>/whep        ──► RTCPeerConnection in Browser
```

## Quick Start

```bash
cd gateway
docker compose up -d
```

To also spin up a synthetic RTSP camera publishing to `cam-01`:

```bash
docker compose --profile test-stream up -d
```

Then in Gatewatch **Camera Management** → **Add Camera**:
- Select **RTSP via MediaMTX Gateway**
- Enter stream path `cam-01` (or paste `rtsp://...`)
- Choose output protocol **HLS** (`http://localhost:8888/cam-01/index.m3u8`) or **WebRTC** (`http://localhost:8889/cam-01/whep`).
