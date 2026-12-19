import { WALKING_SPEED_MPS, haversineMeters } from '../services/osrmRouting.js'

export { haversineMeters }

/**
 * Compute compass bearing (0..360 deg, 0 = North) from point A to point B.
 */
export function computeBearingDegrees(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const toDeg = (rad) => (rad * 180) / Math.PI
  const dLng = toRad(lng2 - lng1)
  const phi1 = toRad(lat1)
  const phi2 = toRad(lat2)

  const y = Math.sin(dLng) * Math.cos(phi2)
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng)

  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

/**
 * Shortest distance in meters from point P(lat, lng) to line segment [A, B].
 */
export function pointToSegmentDistanceMeters(lat, lng, lat1, lng1, lat2, lng2) {
  const cosLat = Math.cos((lat * Math.PI) / 180)
  const metersPerLat = 111132
  const metersPerLng = 111320 * cosLat

  const px = (lng - lng1) * metersPerLng
  const py = (lat - lat1) * metersPerLat
  const bx = (lng2 - lng1) * metersPerLng
  const by = (lat2 - lat1) * metersPerLat

  const lenSq = bx * bx + by * by
  if (lenSq === 0) {
    return Math.hypot(px, py)
  }

  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq))
  const projX = bx * t
  const projY = by * t
  return Math.hypot(px - projX, py - projY)
}

/**
 * Minimum distance in meters from a coordinate to any segment on a route polyline.
 */
export function distanceToRoutePolylineMeters(lat, lng, route) {
  const segments = route?.segments ?? []
  let minDistance = Infinity
  let closestSegmentIndex = 0

  segments.forEach((segment, segIdx) => {
    const coords = segment.coordinates || []
    for (let i = 0; i < coords.length - 1; i += 1) {
      const [lat1, lng1] = coords[i]
      const [lat2, lng2] = coords[i + 1]
      const dist = pointToSegmentDistanceMeters(lat, lng, lat1, lng1, lat2, lng2)
      if (dist < minDistance) {
        minDistance = dist
        closestSegmentIndex = segIdx
      }
    }
  })

  if (minDistance === Infinity && route?.coordinates?.length > 0) {
    const coords = route.coordinates
    for (let i = 0; i < coords.length - 1; i += 1) {
      const dist = pointToSegmentDistanceMeters(
        lat,
        lng,
        coords[i][0],
        coords[i][1],
        coords[i + 1][0],
        coords[i + 1][1],
      )
      if (dist < minDistance) {
        minDistance = dist
      }
    }
  }

  return {
    distanceFromRouteMeters: Number.isFinite(minDistance) ? Math.round(minDistance) : 0,
    closestSegmentIndex,
  }
}

/**
 * Flatten route segments into an interpolated track (~25m–75m steps) so
 * Demo Simulation moves smoothly along the road polyline at 1-second ticks
 * and real GPS can compute remaining distance along the route.
 */
export function buildNavigationTrack(route) {
  const segments = route?.segments ?? []
  if (segments.length === 0) {
    return []
  }

  const totalDist = route.totalDistance || segments.reduce((sum, s) => sum + (s.distance || 0), 0)
  const stepSpacingMeters = Math.max(25, Math.min(75, Math.round(totalDist / 80) || 40))

  const rawPoints = []

  segments.forEach((segment, segmentIndex) => {
    const coords = segment.coordinates || []
    if (coords.length === 0) return

    for (let i = 0; i < coords.length - 1; i += 1) {
      const [lat1, lng1] = coords[i]
      const [lat2, lng2] = coords[i + 1]
      const subDist = haversineMeters(lat1, lng1, lat2, lng2)
      const subSteps = Math.max(1, Math.floor(subDist / stepSpacingMeters))

      for (let s = 0; s < subSteps; s += 1) {
        const t = s / subSteps
        rawPoints.push({
          lat: lat1 + (lat2 - lat1) * t,
          lng: lng1 + (lng2 - lng1) * t,
          segmentIndex,
        })
      }
    }

    if (segmentIndex === segments.length - 1) {
      const [endLat, endLng] = coords[coords.length - 1]
      rawPoints.push({
        lat: endLat,
        lng: endLng,
        segmentIndex,
      })
    }
  })

  if (rawPoints.length === 0) {
    return []
  }

  let cumulativeDistance = 0
  const track = rawPoints.map((pt, index) => {
    if (index > 0) {
      const prev = rawPoints[index - 1]
      cumulativeDistance += haversineMeters(prev.lat, prev.lng, pt.lat, pt.lng)
    }

    const next = rawPoints[Math.min(index + 1, rawPoints.length - 1)]
    const prev = rawPoints[Math.max(index - 1, 0)]
    const heading =
      index < rawPoints.length - 1
        ? computeBearingDegrees(pt.lat, pt.lng, next.lat, next.lng)
        : computeBearingDegrees(prev.lat, prev.lng, pt.lat, pt.lng)

    return {
      ...pt,
      index,
      heading: Number(heading.toFixed(1)),
      distanceFromStart: Math.round(cumulativeDistance),
    }
  })

  const trackTotalDistance = track[track.length - 1].distanceFromStart

  const segmentEndDistances = new Map()
  for (const pt of track) {
    segmentEndDistances.set(pt.segmentIndex, pt.distanceFromStart)
  }

  return track.map((pt) => {
    const segEnd = segmentEndDistances.get(pt.segmentIndex) ?? trackTotalDistance
    return {
      ...pt,
      totalTrackDistance: trackTotalDistance,
      remainingDistance: Math.max(0, trackTotalDistance - pt.distanceFromStart),
      distanceToNextTurn: Math.max(0, segEnd - pt.distanceFromStart),
    }
  })
}

export function findNearestTrackIndex(lat, lng, track) {
  if (!track || track.length === 0) return 0
  let bestIndex = 0
  let bestDist = Infinity

  for (let i = 0; i < track.length; i += 1) {
    const dist = haversineMeters(lat, lng, track[i].lat, track[i].lng)
    if (dist < bestDist) {
      bestDist = dist
      bestIndex = i
    }
  }

  return bestIndex
}

/**
 * Evaluate live GPS progress against the active route:
 *  - distance from route polyline (for >60m off-route detection)
 *  - distance to current step's maneuver point (auto-advances within 25m)
 *  - arrival detection (within 30m of destination)
 */
export function analyzeLiveNavigationProgress(lat, lng, route, track, currentStepIndex = 0) {
  const segments = route?.segments ?? []
  if (segments.length === 0) {
    return {
      stepIndex: 0,
      distanceToNextTurn: 0,
      remainingDistance: 0,
      distanceFromRouteMeters: 0,
      hasArrived: false,
    }
  }

  const { distanceFromRouteMeters, closestSegmentIndex } = distanceToRoutePolylineMeters(
    lat,
    lng,
    route,
  )
  const trackIdx = findNearestTrackIndex(lat, lng, track)
  const trackPt = track[trackIdx]

  const lastSegment = segments[segments.length - 1]
  const finalCoord = lastSegment?.coordinates?.[lastSegment.coordinates.length - 1]
  const distToDest = finalCoord ? haversineMeters(lat, lng, finalCoord[0], finalCoord[1]) : Infinity
  const hasArrived = distToDest <= 30

  let resolvedStepIndex = Math.max(currentStepIndex, closestSegmentIndex)
  resolvedStepIndex = Math.min(resolvedStepIndex, segments.length - 1)

  const currentSeg = segments[resolvedStepIndex]
  const currentEnd = currentSeg?.coordinates?.[currentSeg.coordinates.length - 1]
  let distToTurn = currentEnd
    ? Math.round(haversineMeters(lat, lng, currentEnd[0], currentEnd[1]))
    : trackPt?.distanceToNextTurn ?? 0

  // Auto-advance to the next step once within 25m of the current maneuver point
  if (!hasArrived && distToTurn <= 25 && resolvedStepIndex < segments.length - 1) {
    resolvedStepIndex += 1
    const nextSeg = segments[resolvedStepIndex]
    const nextEnd = nextSeg?.coordinates?.[nextSeg.coordinates.length - 1]
    distToTurn = nextEnd
      ? Math.round(haversineMeters(lat, lng, nextEnd[0], nextEnd[1]))
      : 0
  }

  return {
    stepIndex: resolvedStepIndex,
    distanceToNextTurn: hasArrived ? 0 : distToTurn,
    remainingDistance: hasArrived ? 0 : (trackPt?.remainingDistance ?? Math.round(distToDest)),
    distanceFromRouteMeters,
    hasArrived,
  }
}

export function findUpcomingWarmStop(position, warmStops = [], maxDistanceMeters = 60) {
  if (!position || warmStops.length === 0) return null

  let nearest = null
  let minDistance = Infinity

  for (const stop of warmStops) {
    const dist = haversineMeters(position.lat, position.lng, stop.lat, stop.lng)
    if (dist < minDistance) {
      minDistance = dist
      nearest = stop
    }
  }

  if (nearest && minDistance <= maxDistanceMeters) {
    return { stop: nearest, distance: Math.round(minDistance) }
  }
  return null
}

export function computeRemainingEtaSeconds(remainingMeters, route) {
  if (remainingMeters <= 0) return 0
  if (route?.totalDistance > 0 && route?.estimatedWalkingTimeSeconds > 0) {
    return Math.round((remainingMeters / route.totalDistance) * route.estimatedWalkingTimeSeconds)
  }
  return Math.round(remainingMeters / WALKING_SPEED_MPS)
}
