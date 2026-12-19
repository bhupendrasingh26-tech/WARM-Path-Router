import { Flame, MapPin, Navigation, Snowflake, ThermometerSun, X } from 'lucide-react'

const ROUTE_MODES = [
  {
    id: 'warmest',
    label: 'Max Warmth',
    description: 'Prioritize heated indoor paths',
    icon: Flame,
    activeClass: 'border-amber-500 bg-amber-50 text-amber-800 ring-1 ring-amber-500/30',
    iconClass: 'text-amber-500',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Mix shelter and walking time',
    icon: ThermometerSun,
    activeClass: 'border-slate-400 bg-slate-100 text-slate-900 ring-1 ring-slate-400/30',
    iconClass: 'text-slate-700',
  },
  {
    id: 'fastest',
    label: 'Fastest',
    description: 'Shortest path, mostly outdoor',
    icon: Snowflake,
    activeClass: 'border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-500/30',
    iconClass: 'text-blue-500',
  },
]

export function Sidebar({
  isOpen,
  onClose,
  origin,
  onOriginChange,
  destination,
  onDestinationChange,
  routeMode,
  onRouteModeChange,
  showIndoorRoutes,
  onToggleIndoorRoutes,
  showOutdoorRoutes,
  onToggleOutdoorRoutes,
}) {
  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/20 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Route planning controls"
        className={`fixed top-16 bottom-0 left-0 z-40 flex w-80 max-w-[85vw] shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-300 ease-in-out lg:static lg:top-auto lg:bottom-auto lg:z-20 ${
          isOpen
            ? 'translate-x-0 lg:w-80 lg:opacity-100'
            : '-translate-x-full lg:w-0 lg:overflow-hidden lg:border-r-0 lg:opacity-0'
        }`}
      >
        <div className="flex h-full w-80 max-w-[85vw] flex-col overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 lg:hidden">
            <span className="text-sm font-semibold text-slate-800">Route Controls</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sidebar"
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-1 flex-col gap-5 p-5">
            {/* Endpoints section */}
            <section className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Trip Endpoints
              </h2>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="block">
                  <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <MapPin className="h-3.5 w-3.5 text-amber-500" />
                    Start
                  </span>
                  <input
                    type="text"
                    value={origin}
                    onChange={(e) => onOriginChange(e.target.value)}
                    placeholder="Choose starting point"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <Navigation className="h-3.5 w-3.5 text-blue-500" />
                    Destination
                  </span>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => onDestinationChange(e.target.value)}
                    placeholder="Choose destination"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                  />
                </label>
              </div>
            </section>

            {/* Warmth preference */}
            <section className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Route Preference
              </h2>
              <div className="space-y-2">
                {ROUTE_MODES.map((mode) => {
                  const Icon = mode.icon
                  const isActive = routeMode === mode.id
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onRouteModeChange(mode.id)}
                      aria-pressed={isActive}
                      className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        isActive
                          ? mode.activeClass
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isActive ? mode.iconClass : 'text-slate-400'
                        }`}
                      />
                      <span className="leading-snug">
                        <span className="block text-sm font-medium">{mode.label}</span>
                        <span className="block text-xs text-slate-500">{mode.description}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Layer toggles */}
            <section className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Map Layers
              </h2>
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-white px-3 py-2.5 ring-1 ring-slate-200/80 transition-colors hover:bg-amber-50/40">
                  <span className="flex items-center gap-2.5">
                    <span className="h-1 w-5 rounded-full bg-amber-500" aria-hidden="true" />
                    <span className="text-sm font-medium text-slate-700">Indoor / Heated</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={showIndoorRoutes}
                    onChange={onToggleIndoorRoutes}
                    className="h-4 w-4 rounded accent-amber-500"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-white px-3 py-2.5 ring-1 ring-slate-200/80 transition-colors hover:bg-blue-50/40">
                  <span className="flex items-center gap-2.5">
                    <span
                      className="h-0 w-5 border-t-[3px] border-dashed border-blue-500"
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium text-slate-700">Outdoor Streets</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={showOutdoorRoutes}
                    onChange={onToggleOutdoorRoutes}
                    className="h-4 w-4 rounded accent-blue-500"
                  />
                </label>
              </div>
            </section>

            <div className="mt-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
              Preview shell active. Map displays sample winter corridors until live routing data is
              connected.
            </div>
          </div>
        </div>
      </aside>
    </>
  )
}
