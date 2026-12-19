import { Flame, MapPinPlus, PanelLeftClose, PanelLeftOpen, Snowflake, X } from 'lucide-react'

export function Header({
  isSidebarOpen,
  onToggleSidebar,
  isAddingSpot = false,
  isNavigating = false,
  onToggleAddSpot,
}) {
  return (
    <header className="relative z-50 flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 shadow-xs sm:px-6">
      <div className="flex items-center gap-3">
        {!isNavigating && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={isSidebarOpen ? 'Collapse controls sidebar' : 'Expand controls sidebar'}
            aria-expanded={isSidebarOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            {isSidebarOpen ? (
              <PanelLeftClose className="h-4.5 w-4.5" />
            ) : (
              <PanelLeftOpen className="h-4.5 w-4.5" />
            )}
          </button>
        )}

        <div className="flex items-center gap-2.5">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-50 to-blue-50 ring-1 ring-slate-200">
            <Flame className="h-5 w-5 -translate-x-1 text-amber-500" aria-hidden="true" />
            <Snowflake className="absolute right-1 bottom-1 h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <h1 className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
              Warm Route Planner
            </h1>
            <p className="hidden text-xs text-slate-500 sm:block">
              Indoor skyways &amp; heated corridors for winter walks
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isNavigating ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" aria-hidden="true" />
            Live Navigation
          </span>
        ) : (
          <button
            type="button"
            onClick={onToggleAddSpot}
            aria-pressed={isAddingSpot}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
              isAddingSpot
                ? 'border-amber-500 bg-amber-500 text-white shadow-xs hover:bg-amber-600'
                : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
            }`}
          >
            {isAddingSpot ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancel Pin</span>
              </>
            ) : (
              <>
                <MapPinPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Warm Spot</span>
              </>
            )}
          </button>
        )}

        <span className="hidden items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 md:inline-flex">
          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
          Indoor / Heated
        </span>
        <span className="hidden items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 md:inline-flex">
          <span className="h-2 w-2 rounded-full bg-blue-500" aria-hidden="true" />
          Outdoor Exposed
        </span>
      </div>
    </header>
  )
}
