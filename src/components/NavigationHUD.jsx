import { CheckCircle2, Coffee, Flame, LocateFixed, Navigation, Pause, Play, Radio, X } from 'lucide-react'

function formatRemainingEta(seconds) {
  if (seconds <= 0) return 'Arrived'
  const mins = Math.max(1, Math.round(seconds / 60))
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60)
    const rem = mins % 60
    return `${hrs}h ${rem}m`
  }
  return `${mins} min`
}

function formatDistanceValue(meters) {
  if (meters <= 0) return '0 m'
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`
  }
  return `${Math.round(meters)} m`
}

function formatArrivalTime(remainingSeconds) {
  const arrival = new Date(Date.now() + Math.max(0, remainingSeconds) * 1000)
  return arrival.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function NavigationHUD({
  remainingDistance = 0,
  remainingEtaSeconds = 0,
  hasArrived = false,
  destinationName = 'Destination',
  totalWalkedMeters = 0,
  warmPercentAchieved = 0,
  warmStopsVisited = [],
  trackingSource = 'demo',
  isSimPlaying = true,
  isFollowingUser = true,
  gpsError = '',
  gpsStatus = 'idle',
  gpsAccuracy = null,
  gpsCoords = null,
  gpsSpeed = null,
  onToggleTrackingSource,
  onToggleSimPlaying,
  onRecenter,
  onExitNavigation,
}) {
  const isDemo = trackingSource === 'demo'

  if (hasArrived) {
    return (
      <div className="pointer-events-auto absolute right-3 bottom-3 left-3 z-[460] mx-auto max-w-xl">
        <div className="rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-4 text-white shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  You&apos;ve arrived at {destinationName}!
                </h3>
                <p className="text-xs text-slate-300">
                  Trip summary for your Bhopal walk
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onExitNavigation}
              className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
            >
              Done
            </button>
          </div>

          <div className="mt-3.5 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 py-2">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Walked
              </div>
              <div className="mt-0.5 text-sm font-bold text-white">
                {formatDistanceValue(totalWalkedMeters)}
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
                <Flame className="h-3 w-3" />
                Warmth
              </div>
              <div className="mt-0.5 text-sm font-bold text-amber-300">
                {Math.round(warmPercentAchieved)}% warm
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                <Coffee className="h-3 w-3" />
                Warm Stops
              </div>
              <div className="mt-0.5 text-sm font-bold text-white">
                {warmStopsVisited.length} visited
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="pointer-events-auto absolute right-3 bottom-3 left-3 z-[460] mx-auto max-w-2xl">
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/92 px-4 py-3 text-white shadow-2xl backdrop-blur-md">
        {!isDemo && (gpsError || gpsStatus === 'waiting') && (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-200">
            <span>{gpsError || 'Waiting for GPS signal...'}</span>
            {gpsAccuracy && <span className="shrink-0 text-amber-300">±{gpsAccuracy} m</span>}
          </div>
        )}

        {!isDemo && !gpsError && gpsStatus === 'active' && gpsCoords && (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-blue-500/30 bg-blue-500/15 px-3 py-1.5 text-[11px] text-blue-100">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-400" />
              Live GPS tracking: {gpsCoords.lat.toFixed(5)}, {gpsCoords.lng.toFixed(5)}
            </span>
            <span className="shrink-0 text-blue-200">
              {gpsSpeed != null ? `${(gpsSpeed * 3.6).toFixed(1)} km/h · ` : ''}
              {gpsAccuracy ? `±${gpsAccuracy} m` : ''}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Live Trip Stats: ETA, Remaining Distance, Expected Arrival */}
          <div className="flex items-center gap-4 sm:gap-6">
            <div>
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                ETA
              </div>
              <div className="text-base font-bold text-emerald-400 sm:text-lg">
                {formatRemainingEta(remainingEtaSeconds)}
              </div>
            </div>

            <div className="h-7 w-px bg-slate-700/80" aria-hidden="true" />

            <div>
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Remaining
              </div>
              <div className="text-sm font-semibold text-white sm:text-base">
                {formatDistanceValue(remainingDistance)}
              </div>
            </div>

            <div className="hidden h-7 w-px bg-slate-700/80 sm:block" aria-hidden="true" />

            <div className="hidden sm:block">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Arrival
              </div>
              <div className="text-sm font-semibold text-slate-200">
                {formatArrivalTime(remainingEtaSeconds)}
              </div>
            </div>
          </div>

          {/* Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Simulate Walk vs Live GPS Toggle */}
            <button
              type="button"
              onClick={onToggleTrackingSource}
              title={isDemo ? 'Switch to Live GPS tracking' : 'Switch to Demo Walk simulation'}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                isDemo
                  ? 'border-amber-400/40 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                  : 'border-blue-400/50 bg-blue-500/25 text-blue-200 hover:bg-blue-500/35'
              }`}
            >
              {isDemo ? (
                <>
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Simulate Walk</span>
                </>
              ) : (
                <>
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                  <span>Live GPS{gpsAccuracy ? ` (±${gpsAccuracy}m)` : ''}</span>
                </>
              )}
            </button>

            {/* Play/Pause button in Demo Simulation mode */}
            {isDemo && (
              <button
                type="button"
                onClick={onToggleSimPlaying}
                aria-label={isSimPlaying ? 'Pause simulated walk' : 'Resume simulated walk'}
                title={isSimPlaying ? 'Pause walk simulation' : 'Play walk simulation'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-100 transition-colors hover:bg-slate-700"
              >
                {isSimPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
            )}

            {/* Recenter Map */}
            <button
              type="button"
              onClick={onRecenter}
              title="Recenter map on your location"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                isFollowingUser
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-blue-400/50 bg-blue-500 text-white hover:bg-blue-600'
              }`}
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Recenter</span>
            </button>

            {/* Exit Navigation */}
            <button
              type="button"
              onClick={onExitNavigation}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
            >
              <X className="h-3.5 w-3.5" />
              <span>Exit</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default NavigationHUD
