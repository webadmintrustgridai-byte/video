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


## Phone cameras

The `/capture` page publishes to `http(s)://<gateway>:8889/mobile/<location code>/<phone id>/whip`.
Live Monitoring asks the control API (`:9997`) which phones are streaming.

- **HTTPS is required on phones.** Browsers allow the camera only on secure pages, and a secure page
  cannot call an `http://` gateway. Put the gateway behind a certificate.
- **Control API access.** MediaMTX normally answers its control API only on the same computer. If
  the app says the gateway is not reachable while video works, allow the control room's address
  under `authInternalUsers`. Do not open the API to the internet.
- **Before public use, require a sign-in for publishing and viewing.** The sample configuration lets
  anyone who can reach the gateway do both.

This has not been tested with a running gateway yet.
