import { bhopalWarmStops } from '../data/bhopalWarmStops.js'

const OSRM_FOOT_URL = 'https://router.project-osrm.org/route/v1/foot'
const OSRM_TIMEOUT_MS = 9500
export const WALKING_SPEED_MPS = 1.35

const EXPOSED_ROAD_REGEX =
  /\b(raisen|hoshangabad|narmadapuram|vip\s*r(oa)?d|ayodhya|bypass|highway|brts|kolar\s*r(oa)?d|link\s*road|ring\s*road|flyover|bridge|nh[-\s]?\d+|sh[-\s]?\d+|main\s*road|expressway)\b/i

const INDOOR_STEP_REGEX =
  /\b(mall|atrium|concourse|station|underpass|subway|arcade|passage|terminal)\b/i

const COVERED_STEP_REGEX =
  /\b(market|bazaar|bazar|gali|chowk|colony|sector|lane|campus|plaza|complex|bhel|arcade|walkway)\b/i

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function projectAlongCorridor(start, end, point) {
  const dx = end.lng - start.lng
  const dy = end.lat - start.lat
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return 0
  return ((point.lng - start.lng) * dx + (point.lat - start.lat) * dy) / lenSq
}

/**
 * Pick ranked candidate warm stops near the Start → Destination corridor.
 */
export function getCorridorWarmStopCandidates(
  start,
  end,
  warmStops = bhopalWarmStops,
  forcedViaStop = null,
) {
  const directDist = haversineMeters(start.lat, start.lng, end.lat, end.lng)
  const maxExtraMeters = Math.max(directDist * 0.55, 750)
  const candidates = []

  if (directDist >= 120) {
    for (const stop of warmStops) {
      if (forcedViaStop && stop.id === forcedViaStop.id) {
        continue
      }

      const dStart = haversineMeters(start.lat, start.lng, stop.lat, stop.lng)
      const dEnd = haversineMeters(stop.lat, stop.lng, end.lat, end.lng)
      if (dStart < 90 || dEnd < 90) {
        continue
      }

      const extraMeters = dStart + dEnd - directDist
      const t = projectAlongCorridor(start, end, stop)

      if (extraMeters <= maxExtraMeters && t > 0.05 && t < 0.95) {
        const ratingBonus = (Number(stop.warmthRating) || 3) * 110
        const score = extraMeters - ratingBonus
        candidates.push({ stop, t, extraMeters, score })
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score)
  return candidates
}

/**
 * Pick 1–3 spaced warm stops along the corridor for the Warmest route.
 */
export function selectCorridorWarmStops(
  start,
  end,
  warmStops = bhopalWarmStops,
  forcedViaStop = null,
) {
  const directDist = haversineMeters(start.lat, start.lng, end.lat, end.lng)
  const maxStops = directDist < 1200 ? 1 : directDist < 3600 ? 2 : 3
  const candidates = getCorridorWarmStopCandidates(start, end, warmStops, forcedViaStop)

  const selected = []
  if (forcedViaStop) {
    selected.push({
      stop: forcedViaStop,
      t: Math.max(0.01, Math.min(0.99, projectAlongCorridor(start, end, forcedViaStop))),
    })
  }

  for (const candidate of candidates) {
    if (selected.length >= maxStops) break
    const tooClose = selected.some(
      (item) =>
        haversineMeters(item.stop.lat, item.stop.lng, candidate.stop.lat, candidate.stop.lng) <
        350,
    )
    if (!tooClose) {
      selected.push(candidate)
    }
  }

  selected.sort((a, b) => a.t - b.t)
  return selected.map((item) => item.stop)
}

function findClosestWarmStop(coords, warmStops) {
  if (!coords || coords.length === 0 || warmStops.length === 0) {
    return null
  }

  const samplePoints = [
    coords[0],
    coords[Math.floor(coords.length / 2)],
    coords[coords.length - 1],
  ]

  let closest = null
  let minDistance = Infinity

  for (const stop of warmStops) {
    for (const pt of samplePoints) {
      const dist = haversineMeters(pt[0], pt[1], stop.lat, stop.lng)
      if (dist < minDistance) {
        minDistance = dist
        closest = stop
      }
    }
  }

  return minDistance <= 150 ? { stop: closest, distance: minDistance } : null
}

function findStopsPassedAlongRoute(coordinates, warmStops, viaStops) {
  const passedMap = new Map()
  for (const stop of viaStops) {
    passedMap.set(stop.id, stop)
  }

  if (!coordinates || coordinates.length === 0) {
    return Array.from(passedMap.values())
  }

  const stride = coordinates.length > 100 ? Math.ceil(coordinates.length / 90) : 1
  for (const stop of warmStops) {
    if (passedMap.has(stop.id)) continue
    for (let i = 0; i < coordinates.length; i += stride) {
      const [lat, lng] = coordinates[i]
      if (haversineMeters(stop.lat, stop.lng, lat, lng) <= 160) {
        passedMap.set(stop.id, stop)
        break
      }
    }
  }

  return Array.from(passedMap.values())
}

function classifyStepType(stepName, coords, stepDistance, biasMode, warmStops) {
  const name = String(stepName || '').trim()

  if (EXPOSED_ROAD_REGEX.test(name)) {
    return 'exposed'
  }
  if (INDOOR_STEP_REGEX.test(name)) {
    return 'indoor'
  }
  if (COVERED_STEP_REGEX.test(name)) {
    return 'covered'
  }

  const nearby = findClosestWarmStop(coords, warmStops)
  if (nearby) {
    return nearby.stop.type === 'indoor_shortcut' ? 'indoor' : 'covered'
  }

  if (biasMode === 'warm' && (name === '' || stepDistance <= 240)) {
    return 'covered'
  }
  if (biasMode === 'balanced' && (name === '' || stepDistance <= 140)) {
    return 'covered'
  }

  return 'exposed'
}

function formatStepLabel(step, legIndex, legsCount, waypoints) {
  const roadName = String(step.name || '').trim()
  const maneuverType = step.maneuver?.type || ''
  const modifier = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : ''

  if (maneuverType === 'depart') {
    const originName = waypoints[legIndex]?.shortName || waypoints[legIndex]?.name || 'Start'
    return roadName ? `Start on ${roadName} (${originName})` : `Depart ${originName}`
  }
  if (maneuverType === 'arrive') {
    const destName =
      waypoints[legIndex + 1]?.shortName || waypoints[legIndex + 1]?.name || 'Destination'
    return legIndex < legsCount - 1 ? `Arrive at warm stop: ${destName}` : `Arrive at ${destName}`
  }
  if (roadName) {
    if (maneuverType === 'turn' && modifier) {
      return `Turn${modifier} onto ${roadName}`
    }
    return `Walk along ${roadName}`
  }
  return maneuverType === 'turn' && modifier
    ? `Turn${modifier} onto inner lane`
    : 'Continue on pedestrian path'
}

function computeBreakdown(segments) {
  let indoorDistance = 0
  let coveredDistance = 0
  let exposedDistance = 0

  for (const segment of segments) {
    const dist = Number(segment.distance) || 0
    if (segment.type === 'indoor') {
      indoorDistance += dist
    } else if (segment.type === 'covered') {
      coveredDistance += dist
    } else {
      exposedDistance += dist
    }
  }

  const totalDistance = Math.round(indoorDistance + coveredDistance + exposedDistance)
  const warmCoveredDistance = Math.round(indoorDistance + coveredDistance)
  const toPct = (val) => (totalDistance > 0 ? Number(((val / totalDistance) * 100).toFixed(1)) : 0)

  return {
    totalDistance,
    breakdown: {
      indoorDistance: Math.round(indoorDistance),
      coveredDistance: Math.round(coveredDistance),
      exposedDistance: Math.round(exposedDistance),
      warmCoveredDistance,
      warmCoveredPercentage: toPct(warmCoveredDistance),
      indoorPercentage: toPct(indoorDistance),
      coveredPercentage: toPct(coveredDistance),
      exposedPercentage: toPct(exposedDistance),
    },
  }
}

function parseOsrmRouteObject(osrmRoute, waypoints, viaStops, biasMode, warmStops, isFallback = false, fallbackReason = null) {
  const fullCoordinates = (osrmRoute.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng])
  const steps = []
  const legs = osrmRoute.legs || []

  legs.forEach((leg, legIndex) => {
    const fromWaypoint = waypoints[legIndex]
    const toWaypoint = waypoints[legIndex + 1]
    const legSteps = leg.steps || []

    legSteps.forEach((step, stepIndex) => {
      const stepCoords = (step.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng])
      const dist = Math.round(Number(step.distance) || 0)

      if (dist === 0 && step.maneuver?.type === 'arrive' && legSteps.length > 1) {
        return
      }
      if (stepCoords.length < 2 && dist === 0) {
        return
      }

      const segType = classifyStepType(step.name, stepCoords, dist, biasMode, warmStops)
      const nearby = findClosestWarmStop(stepCoords, warmStops)

      steps.push({
        id: `osrm-${legIndex}-${stepIndex}`,
        fromName: fromWaypoint?.shortName || fromWaypoint?.name || 'Origin',
        toName: toWaypoint?.shortName || toWaypoint?.name || 'Destination',
        coordinates: stepCoords,
        distance: dist,
        durationSeconds: Math.round(Number(step.duration) || dist / WALKING_SPEED_MPS),
        type: segType,
        label: formatStepLabel(step, legIndex, legs.length, waypoints),
        roadName: step.name || '',
        maneuverType: step.maneuver?.type || 'continue',
        maneuverModifier: step.maneuver?.modifier || 'straight',
        nearbyStop: nearby?.stop || null,
      })
    })
  })

  const { totalDistance: segDistance, breakdown } = computeBreakdown(steps)
  const distanceMeters = segDistance || Math.round(Number(osrmRoute.distance) || 0)
  const durationSec = Math.round(Number(osrmRoute.duration) || distanceMeters / WALKING_SPEED_MPS)
  const coordinates =
    fullCoordinates.length > 0 ? fullCoordinates : steps.flatMap((segment) => segment.coordinates)
  const warmStopsPassed = findStopsPassedAlongRoute(coordinates, warmStops, viaStops)
  const midpoint =
    coordinates[Math.floor(coordinates.length / 2)] || [waypoints[0].lat, waypoints[0].lng]

  return {
    found: true,
    isFallback,
    fallbackReason,
    viaStops,
    warmStopsPassed,
    nodes: waypoints,
    geometry: osrmRoute.geometry || {
      type: 'LineString',
      coordinates: coordinates.map(([lat, lng]) => [lng, lat]),
    },
    coordinates,
    midpoint,
    steps,
    segments: steps,
    distanceMeters,
    totalDistance: distanceMeters,
    durationSec,
    estimatedWalkingTimeSeconds: durationSec,
    estimatedWalkingTimeMinutes: Number((durationSec / 60).toFixed(1)),
    warmPercent: breakdown.warmCoveredPercentage,
    exposedPercent: breakdown.exposedPercentage,
    breakdown,
  }
}

async function fetchOsrmRoutes(waypoints, { alternatives = false, signal } = {}) {
  const coordsParam = waypoints.map((pt) => `${pt.lng},${pt.lat}`).join(';')
  const altParam = alternatives && waypoints.length === 2 ? '&alternatives=3' : ''
  const url = `${OSRM_FOOT_URL}/${coordsParam}?overview=full&geometries=geojson&steps=true${altParam}`

  const timeoutController = new AbortController()
  const timeoutId = setTimeout(() => timeoutController.abort(), OSRM_TIMEOUT_MS)

  const handleParentAbort = () => timeoutController.abort()
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId)
      throw new DOMException('Aborted', 'AbortError')
    }
    signal.addEventListener('abort', handleParentAbort, { once: true })
  }

  try {
    const response = await fetch(url, { signal: timeoutController.signal })
    if (!response.ok) {
      throw new Error(`OSRM returned HTTP ${response.status}`)
    }
    const data = await response.json()
    if (data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
      throw new Error(data.message || 'No pedestrian route found from OSRM')
    }
    return data.routes
  } finally {
    clearTimeout(timeoutId)
    if (signal) {
      signal.removeEventListener('abort', handleParentAbort)
    }
  }
}

function areRoutesNearlyIdentical(routeA, routeB) {
  const maxDist = Math.max(routeA.distanceMeters, routeB.distanceMeters, 1)
  const maxDur = Math.max(routeA.durationSec, routeB.durationSec, 1)
  const distDiff = Math.abs(routeA.distanceMeters - routeB.distanceMeters) / maxDist
  const durDiff = Math.abs(routeA.durationSec - routeB.durationSec) / maxDur
  const midDist = haversineMeters(
    routeA.midpoint[0],
    routeA.midpoint[1],
    routeB.midpoint[0],
    routeB.midpoint[1],
  )

  return distDiff < 0.08 && durDiff < 0.08 && midDist < 65
}

function buildFallbackOption(start, end, viaStops, warmStops, biasMode, label, id, reason) {
  const waypoints = [start, ...viaStops, end]
  const steps = []
  const coordinates = []

  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const fromPt = waypoints[i]
    const toPt = waypoints[i + 1]
    const dist = Math.round(haversineMeters(fromPt.lat, fromPt.lng, toPt.lat, toPt.lng))
    const stepCoords = [
      [fromPt.lat, fromPt.lng],
      [toPt.lat, toPt.lng],
    ]
    const segType =
      biasMode === 'warm'
        ? 'covered'
        : biasMode === 'balanced' && i % 2 === 0
          ? 'covered'
          : 'exposed'

    if (coordinates.length === 0) {
      coordinates.push([fromPt.lat, fromPt.lng])
    }
    coordinates.push([toPt.lat, toPt.lng])

    const nearby = findClosestWarmStop(stepCoords, warmStops)
    steps.push({
      id: `${id}-seg-${i}`,
      fromName: fromPt.shortName || fromPt.name,
      toName: toPt.shortName || toPt.name,
      coordinates: stepCoords,
      distance: dist,
      durationSeconds: Math.round(dist / WALKING_SPEED_MPS),
      type: segType,
      label: `${fromPt.shortName || fromPt.name} → ${toPt.shortName || toPt.name}`,
      roadName: '',
      maneuverType: i === 0 ? 'depart' : 'continue',
      maneuverModifier: 'straight',
      nearbyStop: nearby?.stop || null,
    })
  }

  const { totalDistance, breakdown } = computeBreakdown(steps)
  const durationSec = Math.round(totalDistance / WALKING_SPEED_MPS)
  const warmStopsPassed = findStopsPassedAlongRoute(coordinates, warmStops, viaStops)
  const midpoint = coordinates[Math.floor(coordinates.length / 2)] || [start.lat, start.lng]

  return {
    id,
    label,
    mode: biasMode === 'fastest' ? 'fastest' : biasMode === 'balanced' ? 'balanced' : 'warm',
    found: true,
    isFallback: true,
    fallbackReason: reason,
    viaStops,
    warmStopsPassed,
    nodes: waypoints,
    geometry: {
      type: 'LineString',
      coordinates: coordinates.map(([lat, lng]) => [lng, lat]),
    },
    coordinates,
    midpoint,
    steps,
    segments: steps,
    distanceMeters: totalDistance,
    totalDistance,
    durationSec,
    estimatedWalkingTimeSeconds: durationSec,
    estimatedWalkingTimeMinutes: Number((durationSec / 60).toFixed(1)),
    warmPercent: breakdown.warmCoveredPercentage,
    exposedPercent: breakdown.exposedPercentage,
    breakdown,
  }
}

function assignRouteRoles(candidates) {
  if (candidates.length === 0) return []

  const pool = [...candidates]

  // 1. Warmest Route: highest warmth percentage + warm stops passed
  pool.sort((a, b) => {
    const scoreA = a.warmPercent * 1.4 + a.warmStopsPassed.length * 14
    const scoreB = b.warmPercent * 1.4 + b.warmStopsPassed.length * 14
    if (Math.abs(scoreB - scoreA) > 0.5) return scoreB - scoreA
    return a.durationSec - b.durationSec
  })
  const warmest = pool.shift()

  // 2. Fastest Route: lowest walking duration / distance among remaining
  let fastest = null
  if (pool.length > 0) {
    pool.sort((a, b) => a.durationSec - b.durationSec || a.distanceMeters - b.distanceMeters)
    fastest = pool.shift()
  }

  // 3. Balanced Route: middle option if a 3rd candidate exists
  let balanced = null
  if (pool.length > 0) {
    balanced = pool.shift()
  }

  const labeled = []
  if (warmest) {
    labeled.push({
      ...warmest,
      id: 'route-warmest',
      label: 'Warmest',
      mode: 'warm',
      badgeAnchorRatio: 0.36,
    })
  }
  if (balanced) {
    labeled.push({
      ...balanced,
      id: 'route-balanced',
      label: 'Balanced',
      mode: 'balanced',
      badgeAnchorRatio: 0.52,
    })
  }
  if (fastest) {
    labeled.push({
      ...fastest,
      id: 'route-fastest',
      label: 'Fastest',
      mode: 'fastest',
      badgeAnchorRatio: 0.68,
    })
  }

  return labeled
}

/**
 * Fetch up to 3 distinct pedestrian route alternatives across Bhopal using OSRM
 * (`alternatives=3`) combined with warm-stop corridor waypoints.
 */
export async function calculateAlternativeRoutes(
  start,
  end,
  { warmStops = bhopalWarmStops, forcedViaStop = null, signal } = {},
) {
  if (!start || !end) {
    return []
  }

  const sameSpot = haversineMeters(start.lat, start.lng, end.lat, end.lng) < 25 && !forcedViaStop
  if (sameSpot) {
    return [
      {
        id: 'route-warmest',
        label: 'Warmest',
        mode: 'warm',
        found: true,
        isFallback: false,
        viaStops: [],
        warmStopsPassed: [],
        nodes: [start],
        geometry: { type: 'LineString', coordinates: [[start.lng, start.lat]] },
        coordinates: [[start.lat, start.lng]],
        midpoint: [start.lat, start.lng],
        badgeAnchorRatio: 0.5,
        steps: [],
        segments: [],
        distanceMeters: 0,
        totalDistance: 0,
        durationSec: 0,
        estimatedWalkingTimeSeconds: 0,
        estimatedWalkingTimeMinutes: 0,
        warmPercent: 0,
        exposedPercent: 0,
        breakdown: {
          indoorDistance: 0,
          coveredDistance: 0,
          exposedDistance: 0,
          warmCoveredDistance: 0,
          warmCoveredPercentage: 0,
          indoorPercentage: 0,
          coveredPercentage: 0,
          exposedPercentage: 0,
        },
      },
    ]
  }

  const warmViaStops = selectCorridorWarmStops(start, end, warmStops, forcedViaStop)
  const corridorCandidates = getCorridorWarmStopCandidates(start, end, warmStops, forcedViaStop)
  const warmWaypoints = [start, ...warmViaStops, end]
  const directWaypoints = forcedViaStop ? [start, forcedViaStop, end] : [start, end]

  try {
    const [directResult, warmResult] = await Promise.allSettled([
      fetchOsrmRoutes(directWaypoints, { alternatives: !forcedViaStop, signal }),
      warmViaStops.length > 0
        ? fetchOsrmRoutes(warmWaypoints, { alternatives: false, signal })
        : Promise.resolve([]),
    ])

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }

    const candidates = []

    if (warmResult.status === 'fulfilled') {
      warmResult.value.forEach((raw) => {
        candidates.push(parseOsrmRouteObject(raw, warmWaypoints, warmViaStops, 'warm', warmStops))
      })
    }

    if (directResult.status === 'fulfilled') {
      directResult.value.forEach((raw, idx) => {
        const biasMode = idx === 0 ? 'fastest' : 'balanced'
        const directVia = forcedViaStop ? [forcedViaStop] : []
        candidates.push(
          parseOsrmRouteObject(raw, directWaypoints, directVia, biasMode, warmStops),
        )
      })
    }

    if (candidates.length === 0) {
      throw new Error('Both OSRM route queries failed')
    }

    // Deduplicate nearly identical routes
    const uniqueRoutes = []
    for (const candidate of candidates) {
      const isDup = uniqueRoutes.some((existing) => areRoutesNearlyIdentical(existing, candidate))
      if (!isDup) {
        uniqueRoutes.push(candidate)
      }
    }

    // If < 3 distinct routes exist and an alternate corridor warm stop is available, fetch a balanced detour
    if (uniqueRoutes.length < 3 && corridorCandidates.length > 0) {
      const usedStopIds = new Set(warmViaStops.map((s) => s.id))
      const altCandidate =
        corridorCandidates.find((c) => !usedStopIds.has(c.stop.id)) || corridorCandidates[0]

      if (altCandidate) {
        const altVia = forcedViaStop
          ? [forcedViaStop, altCandidate.stop]
          : [altCandidate.stop]
        const altWaypoints = [start, ...altVia, end]
        try {
          const altRawRoutes = await fetchOsrmRoutes(altWaypoints, { alternatives: false, signal })
          for (const raw of altRawRoutes) {
            const parsed = parseOsrmRouteObject(
              raw,
              altWaypoints,
              altVia,
              'balanced',
              warmStops,
            )
            if (!uniqueRoutes.some((existing) => areRoutesNearlyIdentical(existing, parsed))) {
              uniqueRoutes.push(parsed)
            }
          }
        } catch (err) {
          if (err?.name === 'AbortError') throw err
        }
      }
    }

    return assignRouteRoles(uniqueRoutes.slice(0, 3))
  } catch (error) {
    if (error?.name === 'AbortError' || signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }

    const reason = 'Live OSRM routing unavailable — showing estimated corridor alternatives.'
    const altStop = corridorCandidates.find(
      (c) => !warmViaStops.some((s) => s.id === c.stop.id),
    )?.stop
    const fallbackRoutes = []

    if (warmViaStops.length > 0) {
      fallbackRoutes.push(
        buildFallbackOption(
          start,
          end,
          warmViaStops,
          warmStops,
          'warm',
          'Warmest',
          'route-warmest',
          reason,
        ),
      )
    }
    if (altStop) {
      fallbackRoutes.push(
        buildFallbackOption(
          start,
          end,
          [altStop],
          warmStops,
          'balanced',
          'Balanced',
          'route-balanced',
          reason,
        ),
      )
    }
    fallbackRoutes.push(
      buildFallbackOption(
        start,
        end,
        forcedViaStop ? [forcedViaStop] : [],
        warmStops,
        'fastest',
        'Fastest',
        'route-fastest',
        reason,
      ),
    )

    return fallbackRoutes.slice(0, 3).map((route, idx) => ({
      ...route,
      badgeAnchorRatio: 0.35 + idx * 0.16,
    }))
  }
}
