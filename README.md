# WARM-Path-Router

City-wide winter pedestrian routing web app for **Bhopal, Madhya Pradesh** — comparing **Warmest**, **Balanced**, and **Fastest** walking corridors via OpenStreetMap Nominatim + OSRM with real-time GPS tracking, off-route rerouting, voice guidance, and crowdsourced warm stops.

## Features
- **City-Wide Bhopal Search**: Live debounced OpenStreetMap Nominatim autocomplete, **Pick on Map**, **My Location (Live GPS)**, and quick-pick Bhopal corridor presets.
- **Multi-Route Comparison**: Displays up to 3 alternative pedestrian routes (`Warmest`, `Balanced`, `Fastest`) simultaneously on Leaflet with clickable polylines, ETA/warmth badges, and route comparison cards.
- **Live Turn-by-Turn Navigation**: Top maneuver banner, `window.speechSynthesis` voice prompts, **Simulate Walk** & **Live GPS** (`watchPosition` + accuracy circle + off-route rerouting + arrival summary).
- **Crowdsourced Warm Stops**: Click anywhere on the map to add indoor shortcuts, covered walkways, tea stalls, or cafes persisted in `localStorage`.
- **AWS Serverless Blueprint (`backend/`)**: Amazon DynamoDB single-table schema ([schema.md](backend/schema.md)) and Python Lambda + Amazon Location Service stub ([lambda_handler.py](backend/lambda_handler.py)).

## Run Locally
```bash
npm install
npm run dev
```

## Lint & Build
```bash
npm run lint
npm run build
```
