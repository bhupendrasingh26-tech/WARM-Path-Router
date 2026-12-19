import {
  AlertCircle,
  Building2,
  Clock,
  Coffee,
  Compass,
  Flame,
  Footprints,
  Loader2,
  Navigation,
  Snowflake,
  Umbrella,
  Wind,
} from 'lucide-react'
import { useMemo } from 'react'
import { haversineMeters } from '../services/osrmRouting.js'

function formatDistance(meters) {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`
  }
  return `${Math.round(meters)} m`
}

function formatWalkingTime(minutes) {
  if (minutes < 1) {
    return '< 1 min'
  }
  if (minutes >= 60) {
    const hrs = Math.floor(minutes / 60)
    const mins = Math.round(minutes % 60)
    return `${hrs}h ${mins}m`
  }
  return `${minutes.toFixed(1)} min`
}

const SPOT_TYPE_LABELS = {
  indoor_shortcut: 'Indoor Shortcut',
  covered_walkway: 'Covered Walkway',
  covered_market: 'Covered Market',
  tea_stall: 'Tea Stall',
  cafe: 'Cafe',
}

function formatSpotType(type) {
  return SPOT_TYPE_LABELS[type] || type
}

function getSegmentMeta(type) {
  if (type === 'indoor') {
    return {
      label: 'Indoor',
      Icon: Building2,
      dotClass: 'border-amber-500 bg-amber-50 text-amber-600',
      badgeClass: 'bg-amber-100 text-amber-800',
      lineClass: 'bg-amber-300',
    }
  }
  if (type === 'covered') {
    return {
      label: 'Covered',
      Icon: Umbrella,
      dotClass: 'border-amber-400 bg-amber-50 text-amber-600',
      badgeClass: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
      lineClass: 'bg-amber-200',
    }
  }
  return {
    label: 'Exposed',
    Icon: Wind,
    dotClass: 'border-blue-500 bg-blue-50 text-blue-600',
    badgeClass: 'bg-blue-100 text-blue-800',
    lineClass: 'bg-blue-200',
  }
}

function minDistanceToPolyline(stop, coordinates) {
  if (!coordinates || coordinates.length === 0) return Infinity
  let minDist = Infinity
  // Sample every vertex (or step through dense polylines cleanly)
  const stride = coordinates.length > 30 ? Math.ceil(coordinates.length / 25) : 1
  for (let i = 0; i < coordinates.length; i += stride) {
    const [lat, lng] = coordinates[i]
    const dist = haversineMeters(stop.lat, stop.lng, lat, lng)
    if (dist < minDist) {
      minDist = dist
    }
  }
  const [lastLat, lastLng] = coordinates[coordinates.length - 1]
  const lastDist = haversineMeters(stop.lat, stop.lng, lastLat, lastLng)
  return Math.min(minDist, lastDist)
}

export function RouteTimeline({ route, warmStops = [], isLoading = false, onStartNavigation }) {
  // Attach each nearby Warm Stop (within 150m of an OSRM step) to its closest step once
  const stopsBySegmentIndex = useMemo(() => {
    const map = new Map()
    const segments = route?.segments ?? []
    if (segments.length === 0 || warmStops.length === 0) {
      return map
    }

    for (const stop of warmStops) {
      let bestIndex = -1
      let bestDist = Infinity

      segments.forEach((segment, index) => {
        const dist = minDistanceToPolyline(stop, segment.coordinates)
        if (dist < bestDist) {
          bestDist = dist
          bestIndex = index
        }
      })

      if (bestIndex !== -1 && bestDist <= 150) {
        const existing = map.get(bestIndex) ?? []
        existing.push({ ...stop, distanceAway: Math.round(bestDist) })
        map.set(bestIndex, existing)
      }
    }

    return map
  }, [route, warmStops])

  if (isLoading) {
    return (
      <section aria-label="Calculating route" aria-busy="true" className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
              Fetching Bhopal pedestrian route...
            </span>
            <span className="h-3 w-14 animate-pulse rounded-full bg-slate-200" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="h-14 animate-pulse rounded-lg bg-slate-200/70" />
            <div className="h-14 animate-pulse rounded-lg bg-slate-200/70" />
          </div>
          <div className="mt-3.5 h-2.5 w-full animate-pulse rounded-full bg-slate-200" />
        </div>

        <div className="space-y-3">
          {[1, 2, 3].map((item) => (
            <div key={item} className="flex items-start gap-3">
              <div className="h-7 w-7 shrink-0 animate-pulse rounded-full bg-slate-200" />
              <div className="flex-1 space-y-1.5 pt-1">
                <div className="h-3 w-3/4 animate-pulse rounded bg-slate-200" />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-slate-200/80" />
              </div>
            </div>
          ))}
        </div>
      </section>
    )
  }

  if (!route) {
    return null
  }

  if (!route.found) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
        No walkable route found between these two Bhopal locations.
      </div>
    )
  }

  if (route.segments.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        Start and destination are at the same spot. Pick two different Bhopal locations to compare{' '}
        <span className="font-semibold text-amber-700">Stay Warm</span> vs{' '}
        <span className="font-semibold text-blue-700">Fastest</span> routes.
      </div>
    )
  }

  const isWarmMode = route.mode === 'warm' || route.label === 'Warmest'
  const isBalancedMode = route.mode === 'balanced' || route.label === 'Balanced'
  const { warmCoveredPercentage, exposedPercentage, warmCoveredDistance, exposedDistance } =
    route.breakdown

  return (
    <section aria-label="Route summary and timeline" className="space-y-4">
      {route.isFallback && route.fallbackReason && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>{route.fallbackReason}</span>
        </div>
      )}

      {/* Summary Card */}
      <div
        className={`rounded-xl border p-3.5 shadow-2xs transition-all duration-300 ${
          isWarmMode
            ? 'border-amber-200 bg-gradient-to-br from-amber-50/80 to-white'
            : isBalancedMode
              ? 'border-slate-300 bg-gradient-to-br from-slate-100/80 to-white'
              : 'border-blue-200 bg-gradient-to-br from-blue-50/80 to-white'
        }`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              isWarmMode
                ? 'bg-amber-100 text-amber-800'
                : isBalancedMode
                  ? 'bg-slate-200 text-slate-800'
                  : 'bg-blue-100 text-blue-800'
            }`}
          >
            {isWarmMode ? (
              <Flame className="h-3.5 w-3.5 text-amber-600" />
            ) : isBalancedMode ? (
              <Compass className="h-3.5 w-3.5 text-slate-700" />
            ) : (
              <Snowflake className="h-3.5 w-3.5 text-blue-600" />
            )}
            {route.label ? `${route.label} Route` : isWarmMode ? 'Stay Warm Route' : 'Fastest Route'}
          </span>
          <span className="text-[11px] font-medium text-slate-500">
            {route.segments.length} {route.segments.length === 1 ? 'step' : 'steps'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Clock className="h-3 w-3" />
              Est. Walk
            </div>
            <div className="mt-0.5 text-lg font-bold tracking-tight text-slate-900">
              {formatWalkingTime(route.estimatedWalkingTimeMinutes)}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Footprints className="h-3 w-3" />
              Distance
            </div>
            <div className="mt-0.5 text-lg font-bold tracking-tight text-slate-900">
              {formatDistance(route.totalDistance)}
            </div>
          </div>
        </div>

        {/* Horizontal Progress Bar: Warm/Covered vs Exposed */}
        <div className="mt-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-medium">
            <span className="text-amber-700">
              Warm / Covered {warmCoveredPercentage}% ({formatDistance(warmCoveredDistance)})
            </span>
            <span className="text-blue-700">
              Exposed {exposedPercentage}% ({formatDistance(exposedDistance)})
            </span>
          </div>

          <div
            className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
            role="progressbar"
            aria-valuenow={Math.round(warmCoveredPercentage)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${warmCoveredPercentage}% warm or covered, ${exposedPercentage}% exposed`}
          >
            <div
              className="h-full bg-amber-500 transition-all duration-500"
              style={{ width: `${warmCoveredPercentage}%` }}
            />
            <div
              className="h-full bg-blue-500 transition-all duration-500"
              style={{ width: `${exposedPercentage}%` }}
            />
          </div>
        </div>

        {onStartNavigation && (
          <button
            type="button"
            onClick={onStartNavigation}
            className="mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            <Navigation className="h-4 w-4" />
            <span>Start Navigation</span>
          </button>
        )}

        {route.viaStops?.length > 0 && (
          <div className="mt-3 border-t border-amber-200/70 pt-2.5">
            <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-amber-800 uppercase">
              Warm Waypoints Along Corridor
            </div>
            <div className="flex flex-wrap gap-1.5">
              {route.viaStops.map((stop) => (
                <span
                  key={stop.id}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900"
                >
                  <Coffee className="h-3 w-3 text-amber-600" />
                  {stop.name}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Step-by-step Vertical Timeline */}
      <div className="space-y-2">
        <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
          Turn-by-Turn Timeline
        </h2>

        <ol className="space-y-0">
          {route.segments.map((segment, index) => {
            const meta = getSegmentMeta(segment.type)
            const Icon = meta.Icon
            const isLast = index === route.segments.length - 1
            const nearbyStops = stopsBySegmentIndex.get(index) ?? []

            return (
              <li key={`${segment.id}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
                {!isLast && (
                  <span
                    className={`absolute top-7 bottom-0 left-[13px] w-0.5 ${meta.lineClass}`}
                    aria-hidden="true"
                  />
                )}

                <div
                  className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${meta.dotClass}`}
                  title={meta.label}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>

                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold leading-snug text-slate-900">
                      {segment.label}
                    </p>
                    <span className="shrink-0 text-xs font-semibold text-slate-700">
                      {formatDistance(segment.distance)}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span className={`rounded-full px-2 py-0.5 font-medium ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    {segment.roadName && (
                      <span className="truncate">{segment.roadName}</span>
                    )}
                  </div>

                  {nearbyStops.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {nearbyStops.map((stop) => (
                        <div
                          key={stop.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Coffee className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-amber-950">
                                {stop.name}
                              </div>
                              <div className="truncate text-[10px] text-amber-700">
                                {formatSpotType(stop.type)}
                                {stop.hours
                                  ? ` · ${stop.hours}`
                                  : stop.description
                                    ? ` · ${stop.description}`
                                    : ''}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
                            {stop.warmthRating}/5 🔥
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}

export default RouteTimeline
