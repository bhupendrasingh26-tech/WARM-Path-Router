import {
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Coffee,
  Compass,
  Crosshair,
  Flame,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Quote,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DEMO_ROUTE_PRESETS } from '../data/bhopalWarmStops.js'
import { fetchExplanation } from '../services/awsApi.js'
import { searchBhopalPlaces } from '../services/geocoding.js'
import { RouteTimeline } from './RouteTimeline.jsx'

function PlaceSearchField({
  label,
  iconType,
  placeholder,
  selectedPlace,
  onSelectPlace,
  isPickActive,
  onTogglePickOnMap,
  onUseMyLocation,
  isLocating = false,
  locationError = '',
  gpsStatus = 'idle',
  gpsAccuracy = null,
}) {
  const initialText = selectedPlace?.shortName || selectedPlace?.name || ''
  const [query, setQuery] = useState(initialText)
  const [prevPlaceKey, setPrevPlaceKey] = useState(`${selectedPlace?.id}-${initialText}`)
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [results, setResults] = useState([])
  const [searchWarning, setSearchWarning] = useState(null)
  const [isDirty, setIsDirty] = useState(false)
  const containerRef = useRef(null)

  const currentPlaceKey = `${selectedPlace?.id}-${initialText}`
  if (currentPlaceKey !== prevPlaceKey) {
    setPrevPlaceKey(currentPlaceKey)
    setQuery(initialText)
    setIsDirty(false)
  }

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  // Debounced (350ms) Nominatim search bounded to Bhopal
  useEffect(() => {
    if (!isDirty) {
      return undefined
    }

    const trimmed = query.trim()
    if (trimmed.length < 2) {
      return undefined
    }

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setIsSearching(true)
      try {
        const { results: found, warning } = await searchBhopalPlaces(trimmed, {
          signal: controller.signal,
        })
        setResults(found)
        setSearchWarning(warning)
        setIsDropdownOpen(true)
      } catch (error) {
        if (error?.name !== 'AbortError') {
          setResults([])
          setSearchWarning('Could not search places right now.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false)
        }
      }
    }, 350)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, isDirty])

  const handleInputChange = (event) => {
    const nextValue = event.target.value
    setIsDirty(true)
    setQuery(nextValue)
    setSearchWarning(null)
    if (nextValue.trim().length < 2) {
      setResults([])
      setIsDropdownOpen(false)
    } else {
      setIsDropdownOpen(true)
    }
  }

  const handlePickResult = (place) => {
    setIsDirty(false)
    setQuery(place.shortName || place.name)
    setIsDropdownOpen(false)
    setSearchWarning(null)
    onSelectPlace(place)
  }

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          {iconType === 'start' ? (
            <MapPin className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Navigation className="h-3.5 w-3.5 text-red-500" />
          )}
          {label}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onTogglePickOnMap}
            aria-pressed={isPickActive}
            title={`Pick ${label.toLowerCase()} on map`}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              isPickActive
                ? 'border-amber-500 bg-amber-500 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Crosshair className="h-3 w-3" />
            <span>{isPickActive ? 'Cancel' : 'Pick on Map'}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 transition-colors focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20">
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            if (results.length > 0) setIsDropdownOpen(true)
          }}
          placeholder={onUseMyLocation ? 'Search Bhopal...' : placeholder}
          aria-label={label}
          className="min-w-0 flex-1 bg-transparent py-0.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />

        {isSearching && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-500" />}
        {!isSearching && query && (
          <button
            type="button"
            onClick={() => {
              setIsDirty(true)
              setQuery('')
              setResults([])
              setIsDropdownOpen(false)
            }}
            aria-label={`Clear ${label}`}
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {onUseMyLocation && (
          <button
            type="button"
            onClick={onUseMyLocation}
            disabled={isLocating}
            title="Lock onto your live GPS location"
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-semibold whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-60"
          >
            {isLocating ? (
              <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
            ) : (
              <LocateFixed className="h-3 w-3 text-blue-600" />
            )}
            <span>My Location (Live GPS)</span>
          </button>
        )}
      </div>

      {onUseMyLocation && (locationError || gpsStatus === 'waiting' || gpsStatus === 'active') && (
        <div className="flex flex-wrap items-center gap-1.5">
          {locationError ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                gpsStatus === 'denied'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {locationError}
            </span>
          ) : gpsStatus === 'waiting' ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
              <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
              Waiting for GPS signal...
            </span>
          ) : gpsStatus === 'active' ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700">
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-blue-600" />
              Live GPS active{gpsAccuracy ? ` (±${gpsAccuracy} m)` : ''}
            </span>
          ) : null}
        </div>
      )}

      {isDropdownOpen && (results.length > 0 || searchWarning || (!isSearching && query.trim().length >= 2)) && (
        <div className="absolute right-0 left-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {searchWarning && (
            <div className="border-b border-amber-100 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
              {searchWarning}
            </div>
          )}

          {results.length > 0 ? (
            <ul role="listbox" className="divide-y divide-slate-100 py-1">
              {results.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => handlePickResult(place)}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left transition-colors hover:bg-amber-50/70"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {place.shortName || place.name}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {place.displayName}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            !isSearching &&
            !searchWarning && (
              <div className="px-3 py-2.5 text-xs text-slate-500">
                No Bhopal places found for &ldquo;{query.trim()}&rdquo;. Try &ldquo;Pick on Map&rdquo;.
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
}

function formatRouteCardDistance(meters) {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`
  }
  return `${Math.round(meters)} m`
}

const EXPLAIN_FALLBACK_TEXT =
  "It's cold out there tonight — the warm route adds just a few minutes but keeps you off the open stretches and passes a hot chai stop on the way. Worth it when the wind bites."

const DEFAULT_WEATHER = {
  temp_c: 9,
  feels_like_c: 6,
  condition: 'clear and windy',
}

function getRouteBadgeMeta(label) {
  if (label === 'Warmest') {
    return {
      Icon: Flame,
      badgeClass: 'bg-amber-100 text-amber-800',
      activeCardClass: 'border-amber-500 bg-amber-50/75 ring-1 ring-amber-500/35',
    }
  }
  if (label === 'Fastest') {
    return {
      Icon: Zap,
      badgeClass: 'bg-blue-100 text-blue-800',
      activeCardClass: 'border-blue-500 bg-blue-50/75 ring-1 ring-blue-500/35',
    }
  }
  return {
    Icon: Compass,
    badgeClass: 'bg-slate-200 text-slate-800',
    activeCardClass: 'border-slate-500 bg-slate-100/80 ring-1 ring-slate-400/35',
  }
}

export function RouteSidebar({
  isOpen,
  onOpen,
  onClose,
  warmStops = [],
  startPoint,
  endPoint,
  onStartChange,
  onEndChange,
  onSelectDemoRoute,
  onSwapEndpoints,
  pickTarget,
  onTogglePickTarget,
  onUseMyLocation,
  isLocating = false,
  locationError = '',
  gpsStatus = 'idle',
  gpsAccuracy = null,
  forcedViaStop,
  onClearForcedViaStop,
  routes = [],
  selectedRouteId = null,
  onSelectRoute,
  isCalculating = false,
  onStartNavigation,
}) {
  const activeRoute =
    routes.find((item) => item.id === selectedRouteId) || routes[0] || null
  const isWarm = activeRoute?.label === 'Warmest' || activeRoute?.mode === 'warm'

  const [explanation, setExplanation] = useState('')
  const [isExplaining, setIsExplaining] = useState(false)
  const [explainError, setExplainError] = useState(false)
  const [prevExplainRouteKey, setPrevExplainRouteKey] = useState(
    `${activeRoute?.id || ''}-${activeRoute?.distanceMeters || 0}`,
  )

  const currentExplainRouteKey = `${activeRoute?.id || ''}-${activeRoute?.distanceMeters || 0}`
  if (currentExplainRouteKey !== prevExplainRouteKey) {
    setPrevExplainRouteKey(currentExplainRouteKey)
    setExplanation('')
    setExplainError(false)
    setIsExplaining(false)
  }

  const handleExplainRoute = async () => {
    if (!activeRoute || isExplaining) return

    const warmRouteOption =
      routes.find((r) => r.label === 'Warmest') ||
      (activeRoute.label !== 'Fastest' ? activeRoute : routes[0]) ||
      activeRoute
    const fastestRouteOption =
      routes.find((r) => r.label === 'Fastest') ||
      routes[routes.length - 1] ||
      activeRoute

    const warmPayload = {
      distance_m: Math.round(warmRouteOption.distanceMeters || warmRouteOption.totalDistance || 0),
      duration_s: Math.round(
        warmRouteOption.durationSec || warmRouteOption.estimatedWalkingTimeSeconds || 0,
      ),
      warm_covered_percentage: Number(warmRouteOption.warmPercent ?? 0),
      hot_stops: (warmRouteOption.warmStopsPassed || []).map((stop) => stop.name).slice(0, 5),
    }

    const fastestPayload = {
      distance_m: Math.round(
        fastestRouteOption.distanceMeters || fastestRouteOption.totalDistance || 0,
      ),
      duration_s: Math.round(
        fastestRouteOption.durationSec || fastestRouteOption.estimatedWalkingTimeSeconds || 0,
      ),
    }

    setIsExplaining(true)
    setExplainError(false)

    try {
      const text = await fetchExplanation(warmPayload, fastestPayload, DEFAULT_WEATHER)
      setExplanation(text)
    } catch {
      setExplainError(true)
      setExplanation(EXPLAIN_FALLBACK_TEXT)
    } finally {
      setIsExplaining(false)
    }
  }

  const peekTime = activeRoute?.found
    ? `${Math.max(1, Math.round((activeRoute.durationSec || 0) / 60))} min`
    : '—'
  const peekWarmPct = activeRoute?.found ? `${Math.round(activeRoute.warmPercent || 0)}% warm` : ''

  return (
    <>
      {/* Mobile backdrop when bottom sheet is expanded */}
      <div
        className={`fixed inset-0 z-30 bg-slate-900/25 backdrop-blur-[1px] transition-opacity duration-300 lg:hidden ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Mobile collapsed bottom-sheet peek bar */}
      {!isOpen && onOpen && (
        <button
          type="button"
          onClick={onOpen}
          aria-label="Expand route planner bottom sheet"
          className="fixed inset-x-3 bottom-3 z-30 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 text-left shadow-lg backdrop-blur-xs transition-all duration-200 active:scale-[0.99] lg:hidden"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                isWarm ? 'bg-amber-100 text-amber-600' : 'bg-blue-100 text-blue-600'
              }`}
            >
              {isCalculating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isWarm ? (
                <Flame className="h-4 w-4" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900">
                {activeRoute?.label ? `${activeRoute.label} Route` : 'Route Planner'} · {peekTime}
              </div>
              <div className="truncate text-[11px] text-slate-500">
                {activeRoute?.distanceMeters
                  ? formatRouteCardDistance(activeRoute.distanceMeters)
                  : 'Select Bhopal endpoints'}
                {peekWarmPct ? ` · ${peekWarmPct}` : ''}
              </div>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
            Details
            <ChevronUp className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {/* Bottom sheet on mobile (< lg), collapsible left drawer on desktop (lg+) */}
      <aside
        aria-label="Route planning controls"
        className={`fixed inset-x-0 bottom-0 z-40 flex max-h-[80dvh] w-full flex-col rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl transition-all duration-300 ease-out lg:static lg:inset-auto lg:z-20 lg:h-full lg:max-h-none lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-r lg:shadow-none ${
          isOpen
            ? 'translate-y-0 opacity-100 lg:w-96 lg:translate-y-0'
            : 'pointer-events-none translate-y-full opacity-0 lg:pointer-events-auto lg:w-0 lg:translate-y-0 lg:overflow-hidden lg:border-r-0 lg:opacity-0'
        }`}
      >
        <div className="flex h-full w-full flex-col overflow-hidden lg:w-96">
          {/* Mobile bottom-sheet drag handle & collapse bar */}
          <div className="shrink-0 border-b border-slate-100 px-4 pt-2.5 pb-3 lg:hidden">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-800">Bhopal Route Planner</span>
                {isCalculating && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Collapse bottom sheet"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900"
              >
                <span>Map</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
            {/* Start & Destination Search Inputs */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Bhopal Locations
                </h2>
                <button
                  type="button"
                  onClick={onSwapEndpoints}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  title="Swap start and destination"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                  Swap
                </button>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <PlaceSearchField
                  label="Start"
                  iconType="start"
                  placeholder="Search street, colony, mall in Bhopal..."
                  selectedPlace={startPoint}
                  onSelectPlace={onStartChange}
                  isPickActive={pickTarget === 'start'}
                  onTogglePickOnMap={() => onTogglePickTarget('start')}
                  onUseMyLocation={onUseMyLocation}
                  isLocating={isLocating}
                  locationError={locationError}
                  gpsStatus={gpsStatus}
                  gpsAccuracy={gpsAccuracy}
                />

                <PlaceSearchField
                  label="Destination"
                  iconType="end"
                  placeholder="Search college, market, station in Bhopal..."
                  selectedPlace={endPoint}
                  onSelectPlace={onEndChange}
                  isPickActive={pickTarget === 'end'}
                  onTogglePickOnMap={() => onTogglePickTarget('end')}
                />
              </div>
            </section>

            {/* Quick-pick Demo Routes */}
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Quick-Pick Bhopal Routes
              </h2>

              <div className="grid grid-cols-1 gap-1.5">
                {DEMO_ROUTE_PRESETS.map((preset) => {
                  const isActive =
                    startPoint?.id === preset.start.id && endPoint?.id === preset.end.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectDemoRoute(preset)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all duration-150 ${
                        isActive
                          ? 'border-amber-400 bg-amber-50 text-amber-900 ring-1 ring-amber-400/40'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Selectable Route Comparison Cards */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Route Options ({isCalculating ? '…' : routes.length})
                </h2>
                {isCalculating && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Finding paths
                  </span>
                )}
              </div>

              {forcedViaStop && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                  <span className="truncate">
                    Via: <span className="font-semibold">{forcedViaStop.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={onClearForcedViaStop}
                    aria-label="Remove forced warm stop waypoint"
                    className="rounded p-0.5 text-amber-700 hover:bg-amber-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {isCalculating ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-20 animate-pulse rounded-xl border border-slate-200 bg-slate-100/80"
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {routes.map((option) => {
                    const isSelected = option.id === activeRoute?.id
                    const meta = getRouteBadgeMeta(option.label)
                    const BadgeIcon = meta.Icon
                    const mins = Math.max(1, Math.round((option.durationSec || 0) / 60))
                    const stopsCount = option.warmStopsPassed?.length ?? 0

                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => onSelectRoute?.(option.id)}
                        aria-pressed={isSelected}
                        className={`w-full rounded-xl border p-3 text-left transition-all duration-150 ${
                          isSelected
                            ? `${meta.activeCardClass} shadow-xs`
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            <BadgeIcon className="h-3 w-3" />
                            {option.label}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {mins} min · {formatRouteCardDistance(option.distanceMeters)}
                          </span>
                        </div>

                        {/* Mini horizontal Warm vs Exposed progress bar */}
                        <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full bg-amber-500 transition-all duration-300"
                            style={{ width: `${option.warmPercent}%` }}
                          />
                          <div
                            className="h-full bg-blue-500 transition-all duration-300"
                            style={{ width: `${option.exposedPercent}%` }}
                          />
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-slate-600">
                            <span className="text-amber-700">{Math.round(option.warmPercent)}% warm</span>
                            {' · '}
                            <span className="text-blue-700">{Math.round(option.exposedPercent)}% exposed</span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                            <Coffee className="h-3 w-3 text-amber-600" />
                            {stopsCount} {stopsCount === 1 ? 'warm stop' : 'warm stops'}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {!isCalculating && activeRoute?.found && (activeRoute.segments?.length || 0) > 0 && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExplainRoute}
                    disabled={isExplaining}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60"
                  >
                    {isExplaining ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
                        <span>Asking companion...</span>
                      </>
                    ) : (
                      <>
                        <Quote className="h-3.5 w-3.5 text-amber-600" />
                        <span>Why this route?</span>
                      </>
                    )}
                  </button>

                  {explanation && (
                    <div
                      className={`rounded-xl border p-3 text-xs leading-relaxed ${
                        explainError
                          ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                          : 'border-amber-300/80 bg-amber-50 text-amber-950'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <p>{explanation}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Route Summary & Vertical Timeline */}
            <RouteTimeline
              route={activeRoute}
              warmStops={warmStops}
              isLoading={isCalculating}
              onStartNavigation={onStartNavigation}
            />
          </div>
        </div>
      </aside>
    </>
  )
}

export default RouteSidebar
