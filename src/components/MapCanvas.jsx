import { useEffect } from 'react'
import { MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'

const DEFAULT_CENTER = [44.9778, -93.265]
const DEFAULT_ZOOM = 15

// Placeholder corridors illustrating indoor (amber) vs. exposed outdoor (blue) segments.
const SAMPLE_INDOOR_SEGMENTS = [
  [
    [44.9794, -93.2688],
    [44.9786, -93.2672],
    [44.9779, -93.2654],
    [44.9771, -93.2636],
  ],
  [
    [44.9779, -93.2654],
    [44.9768, -93.2661],
    [44.9761, -93.2643],
  ],
]

const SAMPLE_OUTDOOR_SEGMENTS = [
  [
    [44.9794, -93.2688],
    [44.9769, -93.2679],
    [44.9761, -93.2643],
    [44.9771, -93.2636],
  ],
]

function MapResizeHandler() {
  const map = useMap()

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

  return null
}

export function MapCanvas({ showIndoorRoutes, showOutdoorRoutes }) {
  return (
    <main className="relative h-full min-w-0 flex-1 bg-slate-50">
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        scrollWheelZoom
        className="h-full w-full"
      >
        <MapResizeHandler />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
        />

        {showOutdoorRoutes &&
          SAMPLE_OUTDOOR_SEGMENTS.map((positions, index) => (
            <Polyline
              key={`outdoor-${index}`}
              positions={positions}
              pathOptions={{
                color: '#3b82f6',
                weight: 4,
                dashArray: '8 8',
                opacity: 0.85,
              }}
            >
              <Tooltip sticky>Exposed outdoor street (sample)</Tooltip>
            </Polyline>
          ))}

        {showIndoorRoutes &&
          SAMPLE_INDOOR_SEGMENTS.map((positions, index) => (
            <Polyline
              key={`indoor-${index}`}
              positions={positions}
              pathOptions={{
                color: '#f59e0b',
                weight: 5,
                opacity: 0.95,
              }}
            >
              <Tooltip sticky>Indoor heated corridor (sample)</Tooltip>
            </Polyline>
          ))}
      </MapContainer>

      {/* Subtle floating legend on small screens where header badges hide */}
      <div className="pointer-events-none absolute right-4 bottom-6 z-[400] flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-xs md:hidden">
        <span className="flex items-center gap-2">
          <span className="h-1 w-4 rounded-full bg-amber-500" aria-hidden="true" />
          Indoor / Heated
        </span>
        <span className="flex items-center gap-2">
          <span
            className="h-0 w-4 border-t-2 border-dashed border-blue-500"
            aria-hidden="true"
          />
          Outdoor Exposed
        </span>
      </div>
    </main>
  )
}
