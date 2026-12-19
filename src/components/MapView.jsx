import L from 'leaflet'
import { Clock, Flame, Loader2, MapPin, Navigation, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import {
  BHOPAL_CENTER,
  BHOPAL_DEFAULT_ZOOM,
  bhopalWarmStops as defaultWarmStops,
} from '../data/bhopalWarmStops.js'

const SEGMENT_STYLES = {
  indoor: {
    color: '#f59e0b',
    weight: 6,
    opacity: 0.95,
  },
  covered: {
    color: '#f59e0b',
    weight: 6,
    opacity: 0.95,
  },
  exposed: {
    color: '#3b82f6',
    weight: 5,
    dashArray: '8 8',
    opacity: 0.9,
  },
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

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function createEndpointIcon(kind, label) {
  const isStart = kind === 'start'
  const bg = isStart ? '#10b981' : '#ef4444'
  const ring = isStart ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)'
  const badgeText = isStart ? 'S' : 'D'
  const safeLabel = escapeHtml(label || (isStart ? 'Start' : 'Destination'))

  return L.divIcon({
    className: 'custom-endpoint-marker',
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-92%);pointer-events:auto;" title="${safeLabel}">
        <div style="width:32px;height:32px;border-radius:9999px;background:${bg};color:#ffffff;border:3px solid #ffffff;box-shadow:0 4px 10px rgba(15,23,42,0.28),0 0 0 4px ${ring};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;line-height:1;">
          ${badgeText}
        </div>
        <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid ${bg};margin-top:-2px;filter:drop-shadow(0 2px 2px rgba(15,23,42,0.2));"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -34],
  })
}

function createWarmStopIcon(stop, isWaypoint) {
  const safeName = escapeHtml(stop.name)
  const normalizedType = String(stop.type || '').toLowerCase()
  const isStructure =
    normalizedType.includes('lobby') ||
    normalizedType.includes('shortcut') ||
    normalizedType.includes('walkway') ||
    normalizedType.includes('market')

  const svgIcon = isStructure
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/></svg>`

  const bg = isWaypoint || stop.isUserAdded ? '#f59e0b' : '#fffbeb'
  const fg = isWaypoint || stop.isUserAdded ? '#ffffff' : '#d97706'
  const border = isWaypoint ? '#78350f' : stop.isUserAdded ? '#ffffff' : '#f59e0b'
  const ring = isWaypoint ? '0 0 0 4px rgba(245, 158, 11, 0.35),' : ''

  return L.divIcon({
    className: 'custom-warm-stop-marker',
    html: `
      <div style="transform:translate(-50%,-50%);width:30px;height:30px;border-radius:9999px;background:${bg};color:${fg};border:2px solid ${border};box-shadow:${ring}0 3px 8px rgba(217,119,6,0.32);display:flex;align-items:center;justify-content:center;" title="${safeName}">
        ${svgIcon}
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -16],
  })
}

function createRouteBadgeIcon(routeItem, isActive) {
  const mins = Math.max(1, Math.round((routeItem.durationSec || 0) / 60))
  const labelText =
    routeItem.label === 'Fastest' && !isActive
      ? `${mins} min · Fastest`
      : `${mins} min · ${Math.round(routeItem.warmPercent || 0)}% warm`

  const isWarmRoute = routeItem.label === 'Warmest' || routeItem.mode === 'warm'
  const activeBg = isWarmRoute ? '#f59e0b' : routeItem.label === 'Fastest' ? '#2563eb' : '#0f172a'
  const bg = isActive ? activeBg : '#ffffff'
  const color = isActive ? '#ffffff' : '#334155'
  const border = isActive ? '#ffffff' : '#cbd5e1'
  const shadow = isActive
    ? '0 6px 14px rgba(15,23,42,0.28)'
    : '0 3px 8px rgba(15,23,42,0.16)'

  return L.divIcon({
    className: 'custom-route-eta-badge',
    html: `
      <div style="transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:5px;white-space:nowrap;padding:4px 9px;border-radius:9999px;background:${bg};color:${color};border:1.5px solid ${border};box-shadow:${shadow};font-size:11px;font-weight:700;cursor:pointer;">
        <span>${escapeHtml(routeItem.label)}</span>
        <span style="opacity:${isActive ? '0.9' : '0.75'};font-weight:600;">· ${escapeHtml(labelText)}</span>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function getRouteBadgePosition(routeItem) {
  const coords = routeItem?.coordinates || []
  if (coords.length === 0) return null
  if (coords.length === 1) return coords[0]
  const ratio = routeItem.badgeAnchorRatio ?? 0.5
  const idx = Math.max(1, Math.min(coords.length - 2, Math.floor(coords.length * ratio)))
  return coords[idx]
}

function createUserNavIcon(heading = 0, isWarmSegment = true) {
  const dotColor = isWarmSegment ? '#f59e0b' : '#2563eb'
  const haloColor = isWarmSegment ? 'rgba(245, 158, 11, 0.32)' : 'rgba(59, 130, 246, 0.32)'
  const coneColor = isWarmSegment ? 'rgba(245, 158, 11, 0.45)' : 'rgba(59, 130, 246, 0.45)'

  return L.divIcon({
    className: 'custom-user-nav-marker',
    html: `
      <div style="position:relative;width:44px;height:44px;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;pointer-events:none;">
        <div style="position:absolute;inset:0;transform:rotate(${Math.round(heading)}deg);display:flex;justify-content:center;">
          <div style="width:0;height:0;border-left:11px solid transparent;border-right:11px solid transparent;border-bottom:18px solid ${coneColor};filter:blur(0.4px);margin-top:-2px;"></div>
        </div>
        <div style="position:absolute;width:30px;height:30px;border-radius:9999px;background:${haloColor};animation:nav-pulse 1.8s cubic-bezier(0,0,0.2,1) infinite;"></div>
        <div style="position:relative;width:16px;height:16px;border-radius:9999px;background:${dotColor};border:3px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.45);"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function getPointCoords(point) {
  if (!point) return null
  if (Array.isArray(point)) return point
  if (Array.isArray(point.coords)) return point.coords
  if (typeof point.lat === 'number' && typeof point.lng === 'number') {
    return [point.lat, point.lng]
  }
  return null
}

function MapInteractionHandler({ isInteractivePick, isNavigating, onMapClick, onUserDrag }) {
  useMapEvents({
    click(event) {
      if (isInteractivePick && onMapClick) {
        onMapClick({ lat: event.latlng.lat, lng: event.latlng.lng })
      }
    },
    dragstart() {
      if (isNavigating && onUserDrag) {
        onUserDrag()
      }
    },
  })

  return null
}

function MapController({
  routes,
  activeRoute,
  startPoint,
  endPoint,
  isNavigating,
  navUserPosition,
  isFollowingUser,
  recenterToken,
}) {
  const map = useMap()
  const lastZoomRecenterKeyRef = useRef(null)
  const lastFitSignatureRef = useRef(null)

  useEffect(() => {
    const container = map.getContainer()
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false })
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
    }
  }, [map])

  // Normal route overview fitBounds when NOT navigating (only when routes list changes or exiting nav)
  useEffect(() => {
    if (isNavigating) {
      lastFitSignatureRef.current = null
      return
    }

    const allRoutePoints = (routes && routes.length > 0 ? routes : activeRoute ? [activeRoute] : []).flatMap(
      (r) =>
        r?.coordinates?.length > 0
          ? r.coordinates
          : r?.segments?.flatMap((segment) => segment.coordinates || []) || [],
    )

    const points =
      allRoutePoints.length > 0
        ? allRoutePoints
        : [getPointCoords(startPoint), getPointCoords(endPoint)].filter(Boolean)

    if (points.length === 0) {
      return
    }

    const sig = `${routes.map((r) => `${r.id}:${r.distanceMeters}`).join('|')}-${startPoint?.id}-${endPoint?.id}`
    if (lastFitSignatureRef.current === sig) {
      return
    }
    lastFitSignatureRef.current = sig

    if (points.length === 1) {
      map.setView(points[0], 15, { animate: true })
      return
    }

    const bounds = L.latLngBounds(points)
    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        padding: [56, 56],
        maxZoom: 16,
        animate: true,
      })
    }
  }, [map, routes, activeRoute, startPoint, endPoint, isNavigating])

  // Live navigation follow camera (zoom 17 on start/recenter, smooth pan on ticks)
  useEffect(() => {
    if (!isNavigating || !navUserPosition) {
      lastZoomRecenterKeyRef.current = null
      return
    }

    const recenterKey = `${isNavigating}-${recenterToken}`
    if (lastZoomRecenterKeyRef.current !== recenterKey) {
      lastZoomRecenterKeyRef.current = recenterKey
      map.setView([navUserPosition.lat, navUserPosition.lng], 17, { animate: true })
      return
    }

    if (isFollowingUser) {
      map.panTo([navUserPosition.lat, navUserPosition.lng], {
        animate: true,
        duration: 0.75,
      })
    }
  }, [map, isNavigating, navUserPosition, isFollowingUser, recenterToken])

  return null
}

function WarmthRating({ rating }) {
  const clamped = Math.max(1, Math.min(5, Number(rating) || 0))
  return (
    <div className="flex items-center gap-1" aria-label={`Warmth rating ${clamped} out of 5`}>
      {[1, 2, 3, 4, 5].map((level) => (
        <Flame
          key={level}
          className={`h-3.5 w-3.5 ${
            level <= clamped ? 'fill-amber-500 text-amber-500' : 'text-slate-300'
          }`}
        />
      ))}
      <span className="ml-1 text-xs font-semibold text-amber-700">{clamped}/5</span>
    </div>
  )
}

export function MapView({
  routes = [],
  selectedRouteId = null,
  route: legacyRoute = null,
  startPoint = null,
  destinationPoint = null,
  warmStops = defaultWarmStops,
  showIndoorRoutes = true,
  showOutdoorRoutes = true,
  showWarmStops = true,
  isAddingSpot = false,
  pickTarget = null,
  isLoading = false,
  forcedViaStopId = null,
  isNavigating = false,
  navUserPosition = null,
  liveGpsCoords = null,
  liveGpsAccuracy = null,
  liveGpsHeading = 0,
  showLiveAccuracyCircle = false,
  activeSegmentIndex = 0,
  isFollowingUser = true,
  recenterToken = 0,
  onSelectRoute,
  onMapClick,
  onUserDrag,
  onCancelInteractiveMode,
  onDeleteUserSpot,
  onRouteViaStop,
  children,
}) {
  const activeRoute = useMemo(() => {
    if (routes.length > 0) {
      return routes.find((r) => r.id === selectedRouteId) || routes[0]
    }
    return legacyRoute
  }, [routes, selectedRouteId, legacyRoute])

  const alternativeRoutes = useMemo(() => {
    if (routes.length <= 1 || !activeRoute) return []
    return routes.filter((r) => r.id !== activeRoute.id)
  }, [routes, activeRoute])

  const resolvedStart = startPoint || activeRoute?.nodes?.[0] || null
  const resolvedEnd =
    destinationPoint ||
    (activeRoute?.nodes && activeRoute.nodes.length > 1
      ? activeRoute.nodes[activeRoute.nodes.length - 1]
      : null)

  const startCoords = getPointCoords(resolvedStart)
  const endCoords = getPointCoords(resolvedEnd)

  const startIcon = useMemo(
    () => createEndpointIcon('start', resolvedStart?.shortName || resolvedStart?.name),
    [resolvedStart?.shortName, resolvedStart?.name],
  )
  const endIcon = useMemo(
    () => createEndpointIcon('end', resolvedEnd?.shortName || resolvedEnd?.name),
    [resolvedEnd?.shortName, resolvedEnd?.name],
  )

  const activeViaIds = useMemo(() => {
    const ids = new Set((activeRoute?.viaStops || []).map((stop) => stop.id))
    if (forcedViaStopId) {
      ids.add(forcedViaStopId)
    }
    return ids
  }, [activeRoute?.viaStops, forcedViaStopId])

  const warmStopMarkers = useMemo(
    () =>
      warmStops.map((stop) => ({
        stop,
        coords: getPointCoords(stop),
        isWaypoint: activeViaIds.has(stop.id),
        icon: createWarmStopIcon(stop, activeViaIds.has(stop.id)),
      })),
    [warmStops, activeViaIds],
  )

  const visibleSegments = useMemo(() => {
    const segments = activeRoute?.segments ?? []
    return segments.filter((segment) => {
      const isWarmSegment = segment.type === 'indoor' || segment.type === 'covered'
      return isWarmSegment ? showIndoorRoutes : showOutdoorRoutes
    })
  }, [activeRoute, showIndoorRoutes, showOutdoorRoutes])

  const routeBadges = useMemo(() => {
    if (isNavigating || isLoading || routes.length === 0) return []
    return routes
      .map((routeItem) => {
        const position = getRouteBadgePosition(routeItem)
        if (!position || (routeItem.coordinates?.length || 0) < 2) return null
        const isActive = routeItem.id === activeRoute?.id
        return {
          routeItem,
          position,
          isActive,
          icon: createRouteBadgeIcon(routeItem, isActive),
        }
      })
      .filter(Boolean)
  }, [routes, activeRoute?.id, isNavigating, isLoading])

  const activeSegmentType = activeRoute?.segments?.[activeSegmentIndex]?.type
  const isUserOnWarmSegment =
    activeSegmentType === 'indoor' || activeSegmentType === 'covered'
  const roundedHeading = navUserPosition ? Math.round(navUserPosition.heading / 5) * 5 : 0
  const roundedLiveHeading = Math.round((liveGpsHeading || 0) / 5) * 5

  const userNavIcon = useMemo(
    () => (isNavigating ? createUserNavIcon(roundedHeading, isUserOnWarmSegment) : null),
    [isNavigating, roundedHeading, isUserOnWarmSegment],
  )

  const passiveGpsIcon = useMemo(
    () => (!isNavigating && liveGpsCoords ? createUserNavIcon(roundedLiveHeading, false) : null),
    [isNavigating, liveGpsCoords, roundedLiveHeading],
  )

  const isInteractivePick = isAddingSpot || Boolean(pickTarget)
  const bannerText = isAddingSpot
    ? 'Click anywhere on the Bhopal map to place a new Warm Spot'
    : pickTarget === 'start'
      ? 'Click anywhere on the Bhopal map to set Start'
      : 'Click anywhere on the Bhopal map to set Destination'

  return (
    <main
      className={`relative h-full min-w-0 flex-1 bg-slate-50 ${
        isInteractivePick ? '[&_.leaflet-container]:!cursor-crosshair' : ''
      }`}
    >
      {!isNavigating && isInteractivePick && (
        <div className="pointer-events-auto absolute top-4 left-1/2 z-[450] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-full border border-amber-300 bg-amber-50/95 px-4 py-2 text-xs font-medium text-amber-950 shadow-md backdrop-blur-xs">
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-500" aria-hidden="true" />
          <span className="truncate">{bannerText}</span>
          {onCancelInteractiveMode && (
            <button
              type="button"
              onClick={onCancelInteractiveMode}
              className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-300 transition-colors hover:bg-amber-100"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      {!isNavigating && !isInteractivePick && isLoading && (
        <div className="pointer-events-none absolute top-4 left-1/2 z-[450] flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-md backdrop-blur-xs">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
          <span>Calculating Bhopal street route...</span>
        </div>
      )}

      <MapContainer
        center={BHOPAL_CENTER}
        zoom={BHOPAL_DEFAULT_ZOOM}
        scrollWheelZoom
        className="h-full w-full"
      >
        <MapInteractionHandler
          isInteractivePick={isInteractivePick}
          isNavigating={isNavigating}
          onMapClick={onMapClick}
          onUserDrag={onUserDrag}
        />
        <MapController
          routes={routes}
          activeRoute={activeRoute}
          startPoint={resolvedStart}
          endPoint={resolvedEnd}
          isNavigating={isNavigating}
          navUserPosition={navUserPosition}
          isFollowingUser={isFollowingUser}
          recenterToken={recenterToken}
        />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Unselected alternative routes rendered behind the active route */}
        {!isNavigating &&
          alternativeRoutes.map((altRoute) => {
            if (!altRoute.coordinates || altRoute.coordinates.length < 2) return null
            const altMins = Math.max(1, Math.round((altRoute.durationSec || 0) / 60))
            return (
              <Polyline
                key={`alt-${altRoute.id}-${altRoute.distanceMeters}`}
                positions={altRoute.coordinates}
                pathOptions={{
                  color: '#94a3b8',
                  weight: 4,
                  opacity: isLoading ? 0.25 : 0.55,
                }}
                eventHandlers={{
                  click: () => onSelectRoute?.(altRoute.id),
                }}
              >
                <Tooltip sticky>
                  <div className="text-xs">
                    <div className="font-semibold text-slate-900">
                      {altRoute.label} Route ({altMins} min)
                    </div>
                    <div className="text-slate-600">
                      {Math.round(altRoute.warmPercent || 0)}% warm · Click to select
                    </div>
                  </div>
                </Tooltip>
              </Polyline>
            )
          })}

        {/* Selected active route segments color-coded by warmth */}
        {visibleSegments.map((segment, index) => {
          const isWarmSegment = segment.type === 'indoor' || segment.type === 'covered'
          const baseStyle = isWarmSegment ? SEGMENT_STYLES.indoor : SEGMENT_STYLES.exposed

          let pathOptions = baseStyle
          if (isLoading) {
            pathOptions = { ...baseStyle, opacity: 0.4 }
          } else if (isNavigating) {
            if (index < activeSegmentIndex) {
              pathOptions = { ...baseStyle, weight: 4, opacity: 0.3 }
            } else if (index === activeSegmentIndex) {
              pathOptions = { ...baseStyle, weight: 8, opacity: 1 }
            } else {
              pathOptions = { ...baseStyle, weight: 5, opacity: 0.85 }
            }
          }

          return (
            <Polyline
              key={`${activeRoute?.id ?? 'route'}-${segment.id ?? index}-${segment.type}-${isNavigating ? (index < activeSegmentIndex ? 'done' : index === activeSegmentIndex ? 'active' : 'next') : 'view'}`}
              positions={segment.coordinates}
              pathOptions={pathOptions}
            >
              <Tooltip sticky>
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">{segment.label}</div>
                  <div className="text-slate-600">
                    {segment.distance} m ·{' '}
                    <span className="capitalize">{segment.type}</span>
                  </div>
                </div>
              </Tooltip>
            </Polyline>
          )
        })}

        {/* Floating ETA & Warmth badges anchored on each route */}
        {routeBadges.map(({ routeItem, position, isActive, icon }) => (
          <Marker
            key={`badge-${routeItem.id}-${isActive ? 'active' : 'alt'}`}
            position={position}
            icon={icon}
            zIndexOffset={isActive ? 750 : 600}
            eventHandlers={{
              click: () => onSelectRoute?.(routeItem.id),
            }}
          />
        ))}

        {/* Warm Stop POIs (seeded Bhopal spots + user-contributed spots) */}
        {showWarmStops &&
          warmStopMarkers.map(({ stop, coords, isWaypoint, icon }) => {
            if (!coords) return null
            return (
              <Marker key={stop.id} position={coords} icon={icon}>
                <Popup>
                  <div className="min-w-[225px] space-y-2 py-0.5 text-slate-800">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm leading-snug font-semibold text-slate-900">
                          {stop.name}
                        </h3>
                        <p className="text-[11px] font-medium text-slate-500">
                          {stop.area || (stop.isUserAdded ? 'Community Spot, Bhopal' : 'Bhopal')}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        {formatSpotType(stop.type)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-1.5">
                      <span className="text-xs font-medium text-slate-500">Warmth</span>
                      <WarmthRating rating={stop.warmthRating} />
                    </div>

                    {stop.description && (
                      <p className="text-xs leading-relaxed text-slate-600">
                        {stop.description}
                      </p>
                    )}

                    {stop.hours && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-600">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>{stop.hours}</span>
                      </div>
                    )}

                    <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2">
                      {onRouteViaStop && (
                        <button
                          type="button"
                          onClick={() => onRouteViaStop(stop)}
                          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            isWaypoint
                              ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200'
                              : 'bg-amber-500 text-white hover:bg-amber-600'
                          }`}
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          {isWaypoint ? 'Routing via this warm spot' : 'Route via this warm spot'}
                        </button>
                      )}

                      {stop.isUserAdded && onDeleteUserSpot && (
                        <button
                          type="button"
                          onClick={() => onDeleteUserSpot(stop.id)}
                          className="inline-flex items-center justify-center gap-1 py-0.5 text-[11px] font-medium text-rose-600 transition-colors hover:text-rose-700"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove community spot
                        </button>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            )
          })}

        {/* Start Point Marker */}
        {startCoords && (
          <Marker position={startCoords} icon={startIcon}>
            <Popup>
              <div className="flex items-center gap-2 text-xs text-slate-800">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <div>
                  <div className="font-semibold text-emerald-700">Start Point</div>
                  <div>{resolvedStart?.shortName || resolvedStart?.name || 'Origin'}</div>
                </div>
              </div>
            </Popup>
          </Marker>
        )}

        {/* Destination Point Marker */}
        {endCoords && (
          <Marker position={endCoords} icon={endIcon}>
            <Popup>
              <div className="flex items-center gap-2 text-xs text-slate-800">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-red-600" />
                <div>
                  <div className="font-semibold text-red-700">Destination</div>
                  <div>{resolvedEnd?.shortName || resolvedEnd?.name || 'Destination'}</div>
                </div>
              </div>
            </Popup>
          </Marker>
        )}
        {/* Translucent GPS accuracy circle around live device location */}
        {liveGpsCoords &&
          liveGpsAccuracy > 0 &&
          (!isNavigating || showLiveAccuracyCircle) && (
            <Circle
              center={[liveGpsCoords.lat, liveGpsCoords.lng]}
              radius={Math.min(liveGpsAccuracy, 300)}
              pathOptions={{
                color: '#3b82f6',
                fillColor: '#3b82f6',
                fillOpacity: 0.14,
                weight: 1.5,
              }}
            />
          )}

        {/* Passive pulsing blue GPS dot visible before navigation when permission is granted */}
        {!isNavigating && liveGpsCoords && passiveGpsIcon && (
          <Marker
            position={[liveGpsCoords.lat, liveGpsCoords.lng]}
            icon={passiveGpsIcon}
            zIndexOffset={900}
          >
            <Popup>
              <div className="text-xs text-slate-800">
                <div className="font-semibold text-blue-700">Your Live GPS Location</div>
                {liveGpsAccuracy && (
                  <div className="text-slate-500">Accuracy: ±{liveGpsAccuracy} m</div>
                )}
              </div>
            </Popup>
          </Marker>
        )}

        {/* Animated User Live Location Marker during Navigation */}
        {isNavigating && navUserPosition && userNavIcon && (
          <Marker
            position={[navUserPosition.lat, navUserPosition.lng]}
            icon={userNavIcon}
            zIndexOffset={1000}
          />
        )}
      </MapContainer>

      {/* Navigation overlays (Banner & HUD) */}
      {children}

      {/* Floating route legend (hidden during active navigation to keep HUD clear) */}
      {!isNavigating && (
        <div className="pointer-events-none absolute right-4 bottom-24 z-[400] flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-xs transition-all duration-300 lg:bottom-6">
        <span className="flex items-center gap-2">
          <span className="h-1 w-4 rounded-full bg-amber-500" aria-hidden="true" />
          Warm / Covered
        </span>
        <span className="flex items-center gap-2">
          <span
            className="h-0 w-4 border-t-2 border-dashed border-blue-500"
            aria-hidden="true"
          />
          Exposed Road
        </span>
        <span className="flex items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full border border-amber-500 bg-amber-50"
            aria-hidden="true"
          />
          Warm Stops ({warmStops.length})
        </span>
      </div>
      )}
    </main>
  )
}

export default MapView
