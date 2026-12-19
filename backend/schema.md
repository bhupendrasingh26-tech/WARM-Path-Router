# Warm Route Planner — Amazon DynamoDB Schema

Single-table DynamoDB design for storing walkable network **Warm Route Segments** and crowdsourced **User-Submitted Warm Stops**.

## Table Overview

| Property | Value |
| --- | --- |
| **Table Name** | `WarmRoutePlanner` |
| **Billing Mode** | `PAY_PER_REQUEST` (On-Demand) |
| **Partition Key (`PK`)** | `S` (String) |
| **Sort Key (`SK`)** | `S` (String) |
| **Streams** | `NEW_AND_OLD_IMAGES` (optional for analytics / moderation) |
| **TTL Attribute** | `expires_at` (Epoch seconds, optional for temporary closures) |

---

## Key Structure & Entity Types

### 1. Warm Route Segment (`SEGMENT`)

Stores walkable graph edges enriched with shelter/exposure metadata and precomputed comfort multipliers.

| Attribute | Type | Description |
| --- | --- | --- |
| `PK` | `S` | `CITY#<city_slug>` (e.g. `CITY#minneapolis`) |
| `SK` | `S` | `SEGMENT#<edge_id>` (e.g. `SEGMENT#e6`) |
| `entity_type` | `S` | `"SEGMENT"` |
| `edge_id` | `S` | Unique edge identifier |
| `from_node_id` | `S` | Origin graph node ID |
| `to_node_id` | `S` | Destination graph node ID |
| `from_coords` | `L` | `[lat, lng]` (`N`, `N`) |
| `to_coords` | `L` | `[lat, lng]` (`N`, `N`) |
| `distance_m` | `N` | Physical segment length in meters |
| `segment_type` | `S` | `"indoor"` \| `"covered"` \| `"exposed"` |
| `weight_multiplier` | `N` | Comfort cost factor (`0.4` indoor, `0.65` covered, `1.5` exposed) |
| `label` | `S` | Human-readable corridor label (e.g. `"Nicollet Skyway Link"`) |
| `geohash_cell` | `S` | Precision-6 Geohash for spatial lookup (GSI1 PK) |
| `updated_at` | `S` | ISO-8601 UTC timestamp |

**Example Segment Item**
```json
{
  "PK": "CITY#minneapolis",
  "SK": "SEGMENT#e6",
  "entity_type": "SEGMENT",
  "edge_id": "e6",
  "from_node_id": "n7",
  "to_node_id": "n8",
  "from_coords": [44.9786, -93.2684],
  "to_coords": [44.9783, -93.2662],
  "distance_m": 200,
  "segment_type": "indoor",
  "weight_multiplier": 0.4,
  "label": "Nicollet Skyway Link",
  "geohash_cell": "9zvxv7",
  "GSI1PK": "GEO#9zvxv7",
  "GSI1SK": "SEGMENT#e6",
  "updated_at": "2026-12-19T10:00:00Z"
}
```

---

### 2. User-Submitted Warm Stop (`WARM_STOP`)

Stores crowdsourced warm stops (indoor shortcuts, covered walkways, tea stalls, cafes) contributed from the map UI.

| Attribute | Type | Description |
| --- | --- | --- |
| `PK` | `S` | `CITY#<city_slug>` (e.g. `CITY#minneapolis`) |
| `SK` | `S` | `SPOT#<spot_id>` (e.g. `SPOT#01JF...`) |
| `entity_type` | `S` | `"WARM_STOP"` |
| `spot_id` | `S` | ULID/UUID identifier |
| `name` | `S` | Spot name |
| `spot_type` | `S` | `"indoor_shortcut"` \| `"covered_walkway"` \| `"tea_stall"` \| `"cafe"` |
| `warmth_rating` | `N` | User rating `1`–`5` |
| `description` | `S` | Crowd-sourced notes |
| `lat` | `N` | Latitude |
| `lng` | `N` | Longitude |
| `geohash_cell` | `S` | Precision-6 Geohash (GSI1 PK) |
| `status` | `S` | `"ACTIVE"` \| `"PENDING_REVIEW"` \| `"ARCHIVED"` |
| `hours` | `S` | Optional opening hours |
| `created_at` | `S` | ISO-8601 UTC timestamp |

**Example User-Submitted Warm Stop Item**
```json
{
  "PK": "CITY#minneapolis",
  "SK": "SPOT#user-1766139700123",
  "entity_type": "WARM_STOP",
  "spot_id": "user-1766139700123",
  "name": "Baker Building Skyway Entrance",
  "spot_type": "indoor_shortcut",
  "warmth_rating": 5,
  "description": "Heated revolving door lobby connecting straight to 2nd floor skyway.",
  "lat": 44.97745,
  "lng": -93.26695,
  "geohash_cell": "9zvxv7",
  "status": "ACTIVE",
  "GSI1PK": "GEO#9zvxv7",
  "GSI1SK": "SPOT#user-1766139700123",
  "GSI2PK": "STATUS#ACTIVE",
  "GSI2SK": "2026-12-19T10:21:40Z#SPOT#user-1766139700123",
  "created_at": "2026-12-19T10:21:40Z"
}
```

---

## Global Secondary Indexes (GSIs)

| Index Name | Partition Key | Sort Key | Purpose |
| --- | --- | --- | --- |
| **`GSI1` (`ByGeohash`)** | `GSI1PK` (`GEO#<geohash_6>`) | `GSI1SK` (`SEGMENT#<id>` \| `SPOT#<id>`) | Fetch segments or warm stops within a bounding area / corridor |
| **`GSI2` (`ByStatusCreatedAt`)** | `GSI2PK` (`STATUS#<status>`) | `GSI2SK` (`<created_at>#SPOT#<id>`) | List recently submitted warm stops or moderate pending entries |

---

## Primary Access Patterns

| Access Pattern | Operation | Key Condition |
| --- | --- | --- |
| Load all segments for a city graph | `Query` (Base Table) | `PK = "CITY#minneapolis"` AND `begins_with(SK, "SEGMENT#")` |
| Load all warm stops in a city | `Query` (Base Table) | `PK = "CITY#minneapolis"` AND `begins_with(SK, "SPOT#")` |
| Query spots & segments in a spatial cell | `Query` (`GSI1`) | `GSI1PK = "GEO#<geohash_6>"` |
| List latest active user-submitted spots | `Query` (`GSI2`) | `GSI2PK = "STATUS#ACTIVE"`, `ScanIndexForward = false` |
| Submit a new user warm stop | `PutItem` | `PK = "CITY#<city>"`, `SK = "SPOT#<id>"` |
| Delete / archive a user spot | `UpdateItem` / `DeleteItem` | `PK = "CITY#<city>"`, `SK = "SPOT#<id>"` |
