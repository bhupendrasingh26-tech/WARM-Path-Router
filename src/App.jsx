import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AddSpotModal } from './components/AddSpotModal.jsx'
import { Header } from './components/Header.jsx'
import { MapView } from './components/MapView.jsx'
import { NavigationBanner } from './components/NavigationBanner.jsx'
import { NavigationHUD } from './components/NavigationHUD.jsx'
import { RouteSidebar } from './components/RouteSidebar.jsx'
import { DEMO_ROUTE_PRESETS, bhopalWarmStops } from './data/bhopalWarmStops.js'
import { useLiveLocation } from './hooks/useLiveLocation.js'
import { fetchServerSpots, submitSpotToServer } from './services/awsApi.js'
import { isWithinBhopalBounds, reverseGeocodeBhopal } from './services/geocoding.js'
import { calculateAlternativeRoutes } from './services/osrmRouting.js'
import {
  analyzeLiveNavigationProgress,
  buildNavigationTrack,
  computeRemainingEtaSeconds,
  findUpcomingWarmStop,
} from './utils/navigationTrack.js'

const USER_SPOTS_STORAGE_KEY = 'warm-route-planner:user-spots:v1'

function loadStoredUserSpots() {
  if (typeof window === 'undefined') {
    return []
  }

  try {
    const raw = window.localStorage.getItem(USER_SPOTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function speakText(text) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
    return
  }
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-IN'
    utterance.rate = 1.0
    window.speechSynthesis.speak(utterance)
  } catch {
    // Ignore browser speech synthesis restriction errors
  }
}

function cancelSpeech() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return
  }
  try {
    window.speechSynthesis.cancel()
  } catch {
    // Ignore cleanup errors
  }
}

function App() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true),
  )
  const [startPoint, setStartPoint] = useState(DEMO_ROUTE_PRESETS[0].start)
  const [endPoint, setEndPoint] = useState(DEMO_ROUTE_PRESETS[0].end)
  const [forcedViaStop, setForcedViaStop] = useState(null)

  const [userSpots, setUserSpots] = useState(loadStoredUserSpots)
  const [isAddingSpot, setIsAddingSpot] = useState(false)
  const [pickTarget, setPickTarget] = useState(null)
  const [pendingSpotCoords, setPendingSpotCoords] = useState(null)

  const [isLocating, setIsLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [isStartLiveGps, setIsStartLiveGps] = useState(false)
  const [pausePassiveWatch, setPausePassiveWatch] = useState(false)

  const [routeState, setRouteState] = useState({
    routes: [],
    isCalculating: true,
  })
  const [selectedRouteId, setSelectedRouteId] = useState('route-warmest')

  // Live Navigation state
  const [isNavigating, setIsNavigating] = useState(false)
  const [trackingSource, setTrackingSource] = useState('demo')
  const [simTickIndex, setSimTickIndex] = useState(0)
  const [isSimPlaying, setIsSimPlaying] = useState(true)
  const [gpsProgress, setGpsProgress] = useState({
    stepIndex: 0,
    distanceToNextTurn: 0,
    remainingDistance: 0,
    hasArrived: false,
  })
  const [isRerouting, setIsRerouting] = useState(false)
  const [isFollowingUser, setIsFollowingUser] = useState(true)
  const [recenterToken, setRecenterToken] = useState(0)
  const [isMuted, setIsMuted] = useState(false)

  const lastSpokenStepRef = useRef(-1)
  const lastSpokenStopIdRef = useRef(null)
  const gpsStepIndexRef = useRef(0)
  const offRouteCountRef = useRef(0)
  const isReroutingRef = useRef(false)
  const lastRerouteAtRef = useRef(0)
  const skipNextRouteFetchRef = useRef(false)

  const liveLocation = useLiveLocation({
    enabled: (isNavigating && trackingSource === 'gps') || isStartLiveGps,
    pausePassiveWatch,
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(USER_SPOTS_STORAGE_KEY, JSON.stringify(userSpots))
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [userSpots])

  useEffect(() => {
    let active = true

    const syncServerSpots = async () => {
      try {
        const serverSpots = await fetchServerSpots()
        if (!active || serverSpots.length === 0) return

        setUserSpots((prev) => {
          const merged = [...prev]
          const seenIds = new Set(merged.map((s) => String(s.id)))
          const seenFingerprints = new Set(
            merged.map(
              (s) => `${String(s.name || '').trim().toLowerCase()}:${Number(s.lat).toFixed(5)}:${Number(s.lng).toFixed(5)}`,
            ),
          )

          for (const spot of serverSpots) {
            const fingerprint = `${spot.name.trim().toLowerCase()}:${spot.lat.toFixed(5)}:${spot.lng.toFixed(5)}`
            if (seenIds.has(spot.id) || seenFingerprints.has(fingerprint)) {
              continue
            }
            seenIds.add(spot.id)
            seenFingerprints.add(fingerprint)
            merged.push(spot)
          }

          return merged
        })
      } catch (err) {
        console.warn('Skipping server warm stops sync:', err?.message || err)
      }
    }

    syncServerSpots()

    return () => {
      active = false
    }
  }, [])

  const allWarmStops = useMemo(
    () => [...bhopalWarmStops, ...userSpots],
    [userSpots],
  )

  useEffect(() => {
    if (skipNextRouteFetchRef.current) {
      skipNextRouteFetchRef.current = false
      return undefined
    }

    const controller = new AbortController()
    let active = true

    const runRoutes = async () => {
      await Promise.resolve()
      if (!active) return
      setRouteState((prev) => ({ ...prev, isCalculating: true }))

      try {
        const alternatives = await calculateAlternativeRoutes(startPoint, endPoint, {
          warmStops: allWarmStops,
          forcedViaStop,
          signal: controller.signal,
        })
        if (active) {
          setRouteState({ routes: alternatives, isCalculating: false })
          setSelectedRouteId((prevId) =>
            alternatives.some((item) => item.id === prevId)
              ? prevId
              : alternatives[0]?.id || null,
          )
        }
      } catch (error) {
        if (error?.name !== 'AbortError' && active) {
          setRouteState((prev) => ({ ...prev, isCalculating: false }))
        }
      }
    }

    runRoutes()

    return () => {
      active = false
      controller.abort()
    }
  }, [startPoint, endPoint, allWarmStops, forcedViaStop])

  const selectedRoute = useMemo(
    () =>
      routeState.routes.find((item) => item.id === selectedRouteId) ||
      routeState.routes[0] ||
      null,
    [routeState.routes, selectedRouteId],
  )

  const navTrack = useMemo(
    () => buildNavigationTrack(selectedRoute),
    [selectedRoute],
  )

  // Demo Simulation: advance smoothly along the OSRM polyline every 1 second
  useEffect(() => {
    if (!isNavigating || trackingSource !== 'demo' || !isSimPlaying || navTrack.length <= 1) {
      return undefined
    }

    const intervalId = setInterval(() => {
      setSimTickIndex((prev) => {
        if (prev >= navTrack.length - 1) {
          return prev
        }
        return prev + 1
      })
    }, 1000)

    return () => clearInterval(intervalId)
  }, [isNavigating, trackingSource, isSimPlaying, navTrack.length])

  // Live GPS navigation sync: maneuver progress, auto-advance (<=25m), and off-route rerouting (>60m x2)
  useEffect(() => {
    if (!isNavigating || trackingSource !== 'gps' || !liveLocation.coords || !selectedRoute) {
      return undefined
    }

    let cancelled = false

    const syncLiveProgress = async () => {
      await Promise.resolve()
      if (cancelled) return

      const progress = analyzeLiveNavigationProgress(
        liveLocation.coords.lat,
        liveLocation.coords.lng,
        selectedRoute,
        navTrack,
        gpsStepIndexRef.current,
      )

      gpsStepIndexRef.current = progress.stepIndex
      setGpsProgress({
        stepIndex: progress.stepIndex,
        distanceToNextTurn: progress.distanceToNextTurn,
        remainingDistance: progress.remainingDistance,
        hasArrived: progress.hasArrived,
      })

      if (progress.distanceFromRouteMeters > 60 && !progress.hasArrived) {
        offRouteCountRef.current += 1
        const canRerouteNow =
          offRouteCountRef.current >= 2 &&
          !isReroutingRef.current &&
          Date.now() - lastRerouteAtRef.current > 8000

        if (canRerouteNow) {
          isReroutingRef.current = true
          lastRerouteAtRef.current = Date.now()
          offRouteCountRef.current = 0
          setIsRerouting(true)

          if (!isMuted) {
            speakText('Off route. Recalculating warm path.')
          }

          const liveStart = {
            id: `reroute-${Date.now()}`,
            name: 'Current GPS Location',
            shortName: 'Current Location',
            displayName: `Live GPS (${liveLocation.coords.lat.toFixed(4)}, ${liveLocation.coords.lng.toFixed(4)})`,
            lat: liveLocation.coords.lat,
            lng: liveLocation.coords.lng,
            coords: [liveLocation.coords.lat, liveLocation.coords.lng],
            isLiveGps: true,
          }

          try {
            const nextRoutes = await calculateAlternativeRoutes(liveStart, endPoint, {
              warmStops: allWarmStops,
              forcedViaStop,
            })
            if (!cancelled && nextRoutes.length > 0) {
              const preferredLabel = selectedRoute.label
              const matchingRoute =
                nextRoutes.find((r) => r.label === preferredLabel) || nextRoutes[0]
              skipNextRouteFetchRef.current = true
              gpsStepIndexRef.current = 0
              lastSpokenStepRef.current = -1
              setStartPoint(liveStart)
              setRouteState({ routes: nextRoutes, isCalculating: false })
              setSelectedRouteId(matchingRoute.id)
            }
          } catch {
            // Keep existing route if reroute request fails
          } finally {
            isReroutingRef.current = false
            if (!cancelled) {
              setIsRerouting(false)
            }
          }
        }
      } else {
        offRouteCountRef.current = 0
      }
    }

    syncLiveProgress()

    return () => {
      cancelled = true
    }
  }, [
    isNavigating,
    trackingSource,
    liveLocation.coords,
    selectedRoute,
    navTrack,
    endPoint,
    allWarmStops,
    forcedViaStop,
    isMuted,
  ])

  // Cancel speech synthesis cleanly on unmount
  useEffect(() => {
    return () => cancelSpeech()
  }, [])

  // Derive current live navigation state from either Demo Walk or Live GPS
  const activeDemoIndex = useMemo(() => {
    if (!isNavigating || navTrack.length === 0) return 0
    return Math.min(simTickIndex, navTrack.length - 1)
  }, [isNavigating, navTrack.length, simTickIndex])

  const activeTrackPoint = navTrack[activeDemoIndex] || null

  const navUserPosition = useMemo(() => {
    if (!isNavigating) return null
    if (trackingSource === 'gps' && liveLocation.coords) {
      return {
        lat: liveLocation.coords.lat,
        lng: liveLocation.coords.lng,
        heading: liveLocation.heading || activeTrackPoint?.heading || 0,
      }
    }
    if (!activeTrackPoint) return null
    return {
      lat: activeTrackPoint.lat,
      lng: activeTrackPoint.lng,
      heading: activeTrackPoint.heading,
    }
  }, [isNavigating, trackingSource, liveLocation.coords, liveLocation.heading, activeTrackPoint])

  const activeSegmentIndex =
    trackingSource === 'gps' && liveLocation.coords
      ? gpsProgress.stepIndex
      : (activeTrackPoint?.segmentIndex ?? 0)

  const segments = selectedRoute?.segments ?? []
  const currentStep = segments[activeSegmentIndex] || null
  const nextStep = segments[activeSegmentIndex + 1] || null

  const hasArrived =
    isNavigating &&
    (trackingSource === 'gps' && liveLocation.coords
      ? gpsProgress.hasArrived
      : navTrack.length > 0 &&
        (activeDemoIndex >= navTrack.length - 1 ||
          (activeTrackPoint?.remainingDistance ?? 0) <= 15))

  const distanceToNextTurn =
    trackingSource === 'gps' && liveLocation.coords
      ? gpsProgress.distanceToNextTurn
      : (activeTrackPoint?.distanceToNextTurn ?? 0)

  const remainingDistance = hasArrived
    ? 0
    : trackingSource === 'gps' && liveLocation.coords
      ? gpsProgress.remainingDistance
      : (activeTrackPoint?.remainingDistance ?? 0)

  const remainingEtaSeconds = hasArrived
    ? 0
    : computeRemainingEtaSeconds(remainingDistance, selectedRoute)

  const upcomingWarmStop = useMemo(() => {
    if (!isNavigating || !navUserPosition || hasArrived) return null
    return findUpcomingWarmStop(navUserPosition, allWarmStops, 60)
  }, [isNavigating, navUserPosition, hasArrived, allWarmStops])

  // Voice Guidance announcements via browser window.speechSynthesis
  useEffect(() => {
    if (!isNavigating || isMuted || !currentStep) {
      return
    }

    if (hasArrived && lastSpokenStepRef.current !== 99999) {
      lastSpokenStepRef.current = 99999
      speakText(`You have arrived at ${endPoint?.shortName || endPoint?.name || 'your destination'}.`)
      return
    }

    if (lastSpokenStepRef.current !== activeSegmentIndex) {
      lastSpokenStepRef.current = activeSegmentIndex
      const isWarm = currentStep.type === 'indoor' || currentStep.type === 'covered'
      const corridorPrefix = isWarm
        ? 'Entering covered warm corridor. '
        : 'Walking on open road. '
      const turnText = nextStep
        ? `In ${Math.round((distanceToNextTurn || currentStep.distance) / 10) * 10} meters, ${nextStep.label}`
        : currentStep.label
      speakText(`${corridorPrefix}${turnText}`)
    }
  }, [
    isNavigating,
    isMuted,
    activeSegmentIndex,
    currentStep,
    nextStep,
    distanceToNextTurn,
    hasArrived,
    endPoint?.shortName,
    endPoint?.name,
  ])

  useEffect(() => {
    if (!isNavigating || isMuted || !upcomingWarmStop || hasArrived) {
      return
    }
    if (lastSpokenStopIdRef.current !== upcomingWarmStop.stop.id) {
      lastSpokenStopIdRef.current = upcomingWarmStop.stop.id
      speakText(
        `Warm stop ahead: ${upcomingWarmStop.stop.name}, ${upcomingWarmStop.distance} meters away.`,
      )
    }
  }, [isNavigating, isMuted, upcomingWarmStop, hasArrived])

  const handleStartNavigation = useCallback(() => {
    if (!selectedRoute?.found || navTrack.length === 0) {
      return
    }
    lastSpokenStepRef.current = -1
    lastSpokenStopIdRef.current = null
    gpsStepIndexRef.current = 0
    offRouteCountRef.current = 0
    isReroutingRef.current = false

    const useLiveGpsDefault = Boolean(startPoint?.isLiveGps && liveLocation.coords)
    setPausePassiveWatch(false)
    setIsAddingSpot(false)
    setPickTarget(null)
    setIsSidebarOpen(false)
    setTrackingSource(useLiveGpsDefault ? 'gps' : 'demo')
    setSimTickIndex(0)
    setIsSimPlaying(true)
    setGpsProgress({
      stepIndex: 0,
      distanceToNextTurn: selectedRoute.segments?.[0]?.distance || 0,
      remainingDistance: selectedRoute.distanceMeters || 0,
      hasArrived: false,
    })
    setIsRerouting(false)
    setIsFollowingUser(true)
    setRecenterToken((token) => token + 1)
    setIsNavigating(true)
  }, [selectedRoute, navTrack.length, startPoint?.isLiveGps, liveLocation.coords])

  const handleExitNavigation = useCallback(() => {
    cancelSpeech()
    lastSpokenStepRef.current = -1
    lastSpokenStopIdRef.current = null
    gpsStepIndexRef.current = 0
    offRouteCountRef.current = 0
    isReroutingRef.current = false
    setIsNavigating(false)
    setIsStartLiveGps(false)
    setPausePassiveWatch(true)
    setIsSimPlaying(false)
    setIsRerouting(false)
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setIsSidebarOpen(true)
    }
  }, [])

  const handleToggleTrackingSource = () => {
    setIsFollowingUser(true)
    setRecenterToken((t) => t + 1)
    setTrackingSource((prev) => {
      const next = prev === 'demo' ? 'gps' : 'demo'
      if (next === 'gps') {
        setPausePassiveWatch(false)
        liveLocation.requestCurrentLocation().catch(() => {})
      } else {
        setIsSimPlaying(true)
      }
      return next
    })
  }

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      if (!prev) {
        cancelSpeech()
      }
      return !prev
    })
  }

  const handleSelectDemoRoute = (preset) => {
    setForcedViaStop(null)
    setIsStartLiveGps(false)
    setLocationError('')
    setStartPoint(preset.start)
    setEndPoint(preset.end)
  }

  const handleSwapEndpoints = () => {
    setIsStartLiveGps(false)
    setLocationError('')
    setStartPoint(endPoint)
    setEndPoint(startPoint)
  }

  const handleToggleAddSpot = () => {
    setPickTarget(null)
    setIsAddingSpot((prev) => !prev)
  }

  const handleTogglePickTarget = (target) => {
    setIsAddingSpot(false)
    setPickTarget((prev) => (prev === target ? null : target))
  }

  const handleMapClick = async (coords) => {
    if (isAddingSpot) {
      setIsAddingSpot(false)
      setPendingSpotCoords(coords)
      return
    }

    if (pickTarget) {
      const target = pickTarget
      setPickTarget(null)

      const placeholderPlace = {
        id: `pin-${coords.lat.toFixed(5)}-${coords.lng.toFixed(5)}`,
        name: `Pinned (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
        shortName: `Pinned (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
        displayName: `Bhopal (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`,
        lat: coords.lat,
        lng: coords.lng,
        coords: [coords.lat, coords.lng],
      }

      if (target === 'start') {
        setIsStartLiveGps(false)
        setStartPoint(placeholderPlace)
      } else {
        setEndPoint(placeholderPlace)
      }

      try {
        const resolved = await reverseGeocodeBhopal(coords.lat, coords.lng)
        if (target === 'start') {
          setStartPoint(resolved)
        } else {
          setEndPoint(resolved)
        }
      } catch {
        // Keep placeholder coordinates label if reverse geocoding fails
      }
    }
  }

  const handleUseMyLocation = async () => {
    setIsLocating(true)
    setLocationError('')
    setPausePassiveWatch(false)

    try {
      const coords = await liveLocation.requestCurrentLocation()
      const resolved = await reverseGeocodeBhopal(coords.lat, coords.lng)
      setIsStartLiveGps(true)
      setStartPoint({ ...resolved, isLiveGps: true })
      if (!isWithinBhopalBounds(coords.lat, coords.lng)) {
        setLocationError('Note: GPS location is outside Bhopal bounds.')
      }
    } catch (error) {
      setLocationError(
        error?.message || 'Location access denied — enable GPS or use Simulate Mode.',
      )
    } finally {
      setIsLocating(false)
    }
  }

  const handleRouteViaStop = (stop) => {
    setSelectedRouteId('route-warmest')
    setForcedViaStop(stop)
  }

  const handleSaveUserSpot = ({ name, type, warmthRating, description, lat, lng }) => {
    const newSpot = {
      id: `user-${Date.now()}`,
      name,
      area: 'Community Spot, Bhopal',
      type,
      warmthRating,
      description,
      lat,
      lng,
      coords: [lat, lng],
      isUserAdded: true,
    }
    setUserSpots((prev) => [...prev, newSpot])
    setPendingSpotCoords(null)
    submitSpotToServer(newSpot).catch((err) => {
      console.warn('Failed to sync warm spot to server:', err?.message || err)
    })
  }

  const handleDeleteUserSpot = (spotId) => {
    setUserSpots((prev) => prev.filter((spot) => spot.id !== spotId))
    if (forcedViaStop?.id === spotId) {
      setForcedViaStop(null)
    }
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-slate-50 text-slate-900">
      <Header
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen((open) => !open)}
        isAddingSpot={isAddingSpot}
        isNavigating={isNavigating}
        onToggleAddSpot={handleToggleAddSpot}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!isNavigating && (
          <RouteSidebar
            isOpen={isSidebarOpen}
            onOpen={() => setIsSidebarOpen(true)}
            onClose={() => setIsSidebarOpen(false)}
            warmStops={allWarmStops}
            startPoint={startPoint}
            endPoint={endPoint}
            onStartChange={(place) => {
              setIsStartLiveGps(false)
              setLocationError('')
              setStartPoint(place)
            }}
            onEndChange={setEndPoint}
            onSelectDemoRoute={handleSelectDemoRoute}
            onSwapEndpoints={handleSwapEndpoints}
            pickTarget={pickTarget}
            onTogglePickTarget={handleTogglePickTarget}
            onUseMyLocation={handleUseMyLocation}
            isLocating={isLocating}
            locationError={locationError || (liveLocation.status === 'denied' ? liveLocation.error : '')}
            gpsStatus={liveLocation.status}
            gpsAccuracy={liveLocation.accuracy}
            forcedViaStop={forcedViaStop}
            onClearForcedViaStop={() => setForcedViaStop(null)}
            routes={routeState.routes}
            selectedRouteId={selectedRoute?.id || selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            isCalculating={routeState.isCalculating}
            onStartNavigation={handleStartNavigation}
          />
        )}

        <MapView
          routes={routeState.routes}
          selectedRouteId={selectedRoute?.id || selectedRouteId}
          startPoint={startPoint}
          destinationPoint={endPoint}
          warmStops={allWarmStops}
          isAddingSpot={isAddingSpot}
          pickTarget={pickTarget}
          isLoading={routeState.isCalculating}
          forcedViaStopId={forcedViaStop?.id || null}
          isNavigating={isNavigating}
          navUserPosition={navUserPosition}
          liveGpsCoords={liveLocation.coords}
          liveGpsAccuracy={liveLocation.accuracy}
          liveGpsHeading={liveLocation.heading}
          showLiveAccuracyCircle={trackingSource === 'gps'}
          activeSegmentIndex={activeSegmentIndex}
          isFollowingUser={isFollowingUser}
          recenterToken={recenterToken}
          onSelectRoute={setSelectedRouteId}
          onMapClick={handleMapClick}
          onUserDrag={() => setIsFollowingUser(false)}
          onCancelInteractiveMode={() => {
            setIsAddingSpot(false)
            setPickTarget(null)
          }}
          onDeleteUserSpot={handleDeleteUserSpot}
          onRouteViaStop={handleRouteViaStop}
        >
          {isNavigating && (
            <>
              <NavigationBanner
                currentStep={currentStep}
                nextStep={nextStep}
                distanceToNextTurn={distanceToNextTurn}
                upcomingWarmStop={upcomingWarmStop}
                hasArrived={hasArrived}
                isRerouting={isRerouting}
                destinationName={endPoint?.shortName || endPoint?.name || 'Destination'}
                isMuted={isMuted}
                onToggleMute={handleToggleMute}
              />

              <NavigationHUD
                remainingDistance={remainingDistance}
                remainingEtaSeconds={remainingEtaSeconds}
                hasArrived={hasArrived}
                destinationName={endPoint?.shortName || endPoint?.name || 'Destination'}
                totalWalkedMeters={selectedRoute?.distanceMeters || 0}
                warmPercentAchieved={selectedRoute?.warmPercent || 0}
                warmStopsVisited={selectedRoute?.warmStopsPassed || []}
                trackingSource={trackingSource}
                isSimPlaying={isSimPlaying}
                isFollowingUser={isFollowingUser}
                gpsError={liveLocation.error}
                gpsStatus={liveLocation.status}
                gpsAccuracy={liveLocation.accuracy}
                gpsCoords={liveLocation.coords}
                gpsSpeed={liveLocation.speed}
                onToggleTrackingSource={handleToggleTrackingSource}
                onToggleSimPlaying={() => setIsSimPlaying((playing) => !playing)}
                onRecenter={() => {
                  setIsFollowingUser(true)
                  setRecenterToken((t) => t + 1)
                }}
                onExitNavigation={handleExitNavigation}
              />
            </>
          )}
        </MapView>
      </div>

      {pendingSpotCoords && (
        <AddSpotModal
          key={`${pendingSpotCoords.lat}-${pendingSpotCoords.lng}`}
          isOpen
          coordinates={pendingSpotCoords}
          onClose={() => setPendingSpotCoords(null)}
          onSubmit={handleSaveUserSpot}
        />
      )}
    </div>
  )
}

export default App
