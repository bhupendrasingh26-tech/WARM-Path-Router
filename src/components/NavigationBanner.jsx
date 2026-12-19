import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Coffee,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Loader2,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react'

function formatTurnDistance(meters) {
  if (meters <= 15) {
    return 'Now'
  }
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`
  }
  return `${Math.round(meters / 10) * 10} m`
}

function ManeuverIcon({ step, hasArrived, className }) {
  if (hasArrived || step?.maneuverType === 'arrive') {
    return <Flag className={className} />
  }
  const mod = String(step?.maneuverModifier || '').toLowerCase()
  if (mod.includes('uturn')) return <RotateCcw className={className} />
  if (mod.includes('slight left')) return <ArrowUpLeft className={className} />
  if (mod.includes('slight right')) return <ArrowUpRight className={className} />
  if (mod.includes('left')) return <CornerUpLeft className={className} />
  if (mod.includes('right')) return <CornerUpRight className={className} />
  return <ArrowUp className={className} />
}

export function NavigationBanner({
  currentStep,
  nextStep,
  distanceToNextTurn = 0,
  upcomingWarmStop = null,
  hasArrived = false,
  isRerouting = false,
  destinationName = 'Destination',
  isMuted = false,
  onToggleMute,
}) {
  const displayStep = nextStep || currentStep
  const isWarmSegment =
    currentStep?.type === 'indoor' || currentStep?.type === 'covered'

  const primaryInstruction = hasArrived
    ? `Arrived at ${destinationName}`
    : nextStep
      ? `In ${formatTurnDistance(distanceToNextTurn).toLowerCase()}, ${nextStep.label}`
      : currentStep?.label || 'Follow the highlighted path'

  return (
    <div className="pointer-events-auto absolute top-3 right-3 left-3 z-[460] mx-auto max-w-xl">
      <div className="overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/92 text-white shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-3.5 px-4 py-3.5">
          {/* Large Directional Icon */}
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl shadow-inner ${
              hasArrived
                ? 'bg-emerald-500 text-white'
                : isWarmSegment
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-blue-500 text-white'
            }`}
          >
            <ManeuverIcon step={displayStep} hasArrived={hasArrived} className="h-7 w-7 stroke-[2.5]" />
          </div>

          {/* Maneuver Instruction & Distance */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-white">
                {hasArrived ? 'Arrived' : formatTurnDistance(distanceToNextTurn)}
              </span>

              {!hasArrived && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    isWarmSegment
                      ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40'
                      : 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/40'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isWarmSegment ? 'bg-amber-400' : 'bg-blue-400'
                    }`}
                  />
                  {currentStep?.type === 'indoor'
                    ? 'Indoor Corridor'
                    : isWarmSegment
                      ? 'Warm / Covered'
                      : 'Exposed Road'}
                </span>
              )}
            </div>

            <p className="mt-0.5 truncate text-sm font-medium text-slate-100">
              {primaryInstruction}
            </p>
          </div>

          {/* Voice Guidance Mute / Unmute Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute voice guidance' : 'Mute voice guidance'}
            title={isMuted ? 'Unmute voice guidance' : 'Mute voice guidance'}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              isMuted
                ? 'border-slate-700 bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
                : 'border-amber-400/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
            }`}
          >
            {isMuted ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
          </button>
        </div>

        {/* Off-route Rerouting Toast */}
        {isRerouting && !hasArrived && (
          <div className="flex items-center gap-2 border-t border-slate-800 bg-blue-500/20 px-4 py-2 text-xs font-semibold text-blue-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-300" />
            <span>Off route — Rerouting from your live location...</span>
          </div>
        )}

        {/* Upcoming Warm Stop Callout */}
        {!isRerouting && upcomingWarmStop && !hasArrived && (
          <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-amber-500/15 px-4 py-2 text-xs text-amber-200">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <Coffee className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate">
                Warm Spot ahead: <strong className="text-white">{upcomingWarmStop.stop.name}</strong>
              </span>
            </span>
            <span className="shrink-0 font-semibold text-amber-300">
              {upcomingWarmStop.distance} m
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

export default NavigationBanner
