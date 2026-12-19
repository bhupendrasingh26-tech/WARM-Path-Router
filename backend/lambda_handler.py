"""
Warm Route Planner — AWS Lambda Stub Handler

Demonstrates how the frontend (`src/utils/routing.js` and crowdsourced warm-spot
persistence in `src/App.jsx`) can be swapped from local mock data to an AWS
serverless backend powered by:
  - Amazon API Gateway (HTTP API v2)
  - AWS Lambda (Python 3.11)
  - Amazon Location Service (Route Calculator for pedestrian walking baselines)
  - Amazon DynamoDB (`WarmRoutePlanner` table defined in `backend/schema.md`)

Frontend swap example (`src/utils/routing.js`):
  export async function findRouteRemote(startCoords, endCoords, mode = 'warm') {
    const res = await fetch(`${import.meta.env.VITE_API_BASE}/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: startCoords, end: endCoords, mode }),
    })
    if (!res.ok) throw new Error('Route request failed')
    return res.json()
  }
"""

from __future__ import annotations

import json
import math
import os
import time
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

AWS_REGION = os.environ.get("AWS_REGION", "ap-south-1")
DYNAMODB_TABLE = os.environ.get("DYNAMODB_TABLE", "WarmRoutePlanner")
ROUTE_CALCULATOR_NAME = os.environ.get("ROUTE_CALCULATOR_NAME", "WarmRouteWalkerCalculator")
DEFAULT_CITY_PK = os.environ.get("DEFAULT_CITY_PK", "CITY#minneapolis")

WALKING_SPEED_MPS = 1.4
MODE_MULTIPLIERS = {
    "fastest": {"indoor": 1.0, "covered": 1.0, "exposed": 1.0},
    "warm": {"indoor": 0.4, "covered": 0.65, "exposed": 1.5},
}

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
}


class DecimalEncoder(json.JSONEncoder):
    def default(self, obj: Any) -> Any:
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super().default(obj)


def _response(status_code: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": CORS_HEADERS,
        "body": json.dumps(body, cls=DecimalEncoder),
    }


def _haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * radius * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _calculate_amazon_location_baseline(
    start_lat: float,
    start_lng: float,
    end_lat: float,
    end_lng: float,
) -> dict[str, Any]:
    """
    Query Amazon Location Service (`calculate_route`) with TravelMode='Walking'
    to obtain an authoritative street-network baseline. Falls back to a
    geometric stub when running locally without AWS credentials/resources.
    """
    try:
        location_client = boto3.client("location", region_name=AWS_REGION)
        result = location_client.calculate_route(
            CalculatorName=ROUTE_CALCULATOR_NAME,
            DeparturePosition=[start_lng, start_lat],
            DestinationPosition=[end_lng, end_lat],
            TravelMode="Walking",
            DistanceUnit="Meters",
            IncludeLegGeometry=True,
        )
        summary = result.get("Summary", {})
        legs = result.get("Legs", [])
        geometry = legs[0].get("Geometry", {}).get("LineString", []) if legs else []
        # Amazon Location returns [lng, lat]; Leaflet expects [lat, lng]
        coords = [[pt[1], pt[0]] for pt in geometry] or [[start_lat, start_lng], [end_lat, end_lng]]

        return {
            "source": "amazon-location-service",
            "distance_m": round(float(summary.get("Distance", 0))),
            "duration_s": round(float(summary.get("DurationSeconds", 0))),
            "coordinates": coords,
        }
    except (BotoCoreError, ClientError):
        straight_m = _haversine_meters(start_lat, start_lng, end_lat, end_lng)
        mid_lat = (start_lat + end_lat) / 2
        mid_lng = (start_lng + end_lng) / 2
        return {
            "source": "stub-fallback",
            "distance_m": round(straight_m),
            "duration_s": round(straight_m / WALKING_SPEED_MPS),
            "coordinates": [
                [start_lat, start_lng],
                [mid_lat, mid_lng],
                [end_lat, end_lng],
            ],
        }


def _handle_post_route(payload: dict[str, Any]) -> dict[str, Any]:
    """
    POST /route
    Body: { "start": { "lat": 44.9796, "lng": -93.2702 },
            "end":   { "lat": 44.9768, "lng": -93.2632 },
            "mode":  "warm" | "fastest" }
    """
    start = payload.get("start") or {}
    end = payload.get("end") or {}
    mode = payload.get("mode", "warm")

    if mode not in MODE_MULTIPLIERS:
        return _response(400, {"error": "Invalid mode. Expected 'warm' or 'fastest'."})

    try:
        start_lat = float(start["lat"])
        start_lng = float(start["lng"])
        end_lat = float(end["lat"])
        end_lng = float(end["lng"])
    except (KeyError, TypeError, ValueError):
        return _response(400, {"error": "Both start and end must include numeric lat and lng."})

    baseline = _calculate_amazon_location_baseline(start_lat, start_lng, end_lat, end_lng)
    coords = baseline["coordinates"]
    total_distance = baseline["distance_m"]

    # In production, load DynamoDB `SEGMENT` items for the corridor bounding box
    # and run Dijkstra with `MODE_MULTIPLIERS[mode]` over the indoor/covered overlay.
    segment_type = "covered" if mode == "warm" else "exposed"
    multiplier = MODE_MULTIPLIERS[mode][segment_type]
    warm_dist = total_distance if segment_type in ("indoor", "covered") else 0
    exposed_dist = total_distance - warm_dist

    segments = [
        {
            "id": "stub-seg-1",
            "from": "start",
            "to": "end",
            "fromName": "Origin",
            "toName": "Destination",
            "coordinates": coords,
            "distance": total_distance,
            "weightedCost": round(total_distance * multiplier, 2),
            "type": segment_type,
            "label": (
                "Amazon Location + DynamoDB Warm Corridor (stub)"
                if mode == "warm"
                else "Amazon Location Direct Walk (stub)"
            ),
        }
    ]

    duration_s = baseline["duration_s"]
    return _response(
        200,
        {
            "found": True,
            "mode": mode,
            "source": baseline["source"],
            "coordinates": coords,
            "segments": segments,
            "totalDistance": total_distance,
            "weightedDistance": round(total_distance * multiplier, 2),
            "estimatedWalkingTimeSeconds": duration_s,
            "estimatedWalkingTimeMinutes": round(duration_s / 60, 1),
            "breakdown": {
                "indoorDistance": 0,
                "coveredDistance": warm_dist,
                "exposedDistance": exposed_dist,
                "warmCoveredDistance": warm_dist,
                "warmCoveredPercentage": 100.0 if warm_dist else 0.0,
                "indoorPercentage": 0.0,
                "coveredPercentage": 100.0 if warm_dist else 0.0,
                "exposedPercentage": 100.0 if exposed_dist else 0.0,
            },
        },
    )


def _handle_get_spots() -> dict[str, Any]:
    """GET /spots — Query active user-submitted warm stops from DynamoDB."""
    try:
        table = boto3.resource("dynamodb", region_name=AWS_REGION).Table(DYNAMODB_TABLE)
        result = table.query(
            KeyConditionExpression="PK = :pk AND begins_with(SK, :sk_prefix)",
            ExpressionAttributeValues={
                ":pk": DEFAULT_CITY_PK,
                ":sk_prefix": "SPOT#",
            },
        )
        return _response(200, {"spots": result.get("Items", [])})
    except (BotoCoreError, ClientError):
        return _response(200, {"spots": [], "source": "stub-fallback"})


def _handle_post_spot(payload: dict[str, Any]) -> dict[str, Any]:
    """POST /spots — Persist a crowdsourced warm stop to DynamoDB."""
    name = str(payload.get("name", "")).strip()
    spot_type = str(payload.get("type", "indoor_shortcut")).strip()
    description = str(payload.get("description", "")).strip()

    if not name:
        return _response(400, {"error": "Field 'name' is required."})

    try:
        lat = float(payload["lat"])
        lng = float(payload["lng"])
        warmth_rating = max(1, min(5, int(payload.get("warmthRating", 4))))
    except (KeyError, TypeError, ValueError):
        return _response(400, {"error": "Valid numeric lat, lng, and warmthRating are required."})

    spot_id = f"user-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    item = {
        "PK": DEFAULT_CITY_PK,
        "SK": f"SPOT#{spot_id}",
        "entity_type": "WARM_STOP",
        "spot_id": spot_id,
        "name": name,
        "spot_type": spot_type,
        "warmth_rating": warmth_rating,
        "description": description,
        "lat": Decimal(str(round(lat, 6))),
        "lng": Decimal(str(round(lng, 6))),
        "status": "ACTIVE",
        "created_at": now_iso,
    }

    persisted = True
    try:
        table = boto3.resource("dynamodb", region_name=AWS_REGION).Table(DYNAMODB_TABLE)
        table.put_item(Item=item)
    except (BotoCoreError, ClientError):
        persisted = False

    return _response(201, {"spot": item, "persistedToDynamoDB": persisted})


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """AWS API Gateway HTTP API v2 Lambda entrypoint."""
    http = event.get("requestContext", {}).get("http", {})
    method = (http.get("method") or event.get("httpMethod") or "GET").upper()
    path = http.get("path") or event.get("path") or "/route"

    if method == "OPTIONS":
        return _response(204, {})

    try:
        raw_body = event.get("body") or "{}"
        payload = json.loads(raw_body) if isinstance(raw_body, str) else raw_body
    except json.JSONDecodeError:
        return _response(400, {"error": "Invalid JSON body."})

    if method == "POST" and path.endswith("/route"):
        return _handle_post_route(payload)
    if method == "GET" and path.endswith("/spots"):
        return _handle_get_spots()
    if method == "POST" and path.endswith("/spots"):
        return _handle_post_spot(payload)

    return _response(404, {"error": f"Route not found: {method} {path}"})
