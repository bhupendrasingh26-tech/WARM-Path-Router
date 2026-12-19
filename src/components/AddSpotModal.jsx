import { Flame, MapPin, X } from 'lucide-react'
import { useEffect, useState } from 'react'

const SPOT_TYPES = [
  { value: 'indoor_shortcut', label: 'Indoor Shortcut' },
  { value: 'covered_walkway', label: 'Covered Walkway' },
  { value: 'tea_stall', label: 'Tea Stall' },
  { value: 'cafe', label: 'Cafe' },
]

export function AddSpotModal({ isOpen, coordinates, onClose, onSubmit }) {
  const [name, setName] = useState('')
  const [type, setType] = useState('indoor_shortcut')
  const [warmthRating, setWarmthRating] = useState(4)
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || !coordinates) {
    return null
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Please enter a name for this warm spot or shortcut.')
      return
    }

    onSubmit({
      name: trimmedName,
      type,
      warmthRating,
      description: description.trim(),
      lat: coordinates.lat,
      lng: coordinates.lng,
    })
  }

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-spot-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="animate-modal-card w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-600">
              <Flame className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 id="add-spot-modal-title" className="text-base font-semibold text-slate-900">
                Add Warm Spot
              </h2>
              <p className="flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="h-3 w-3 text-amber-500" />
                {coordinates.lat.toFixed(5)}, {coordinates.lng.toFixed(5)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Name */}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-700">
              Name <span className="text-rose-500">*</span>
            </span>
            <input
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (error) setError('')
              }}
              placeholder="e.g. Baker Building Skyway Entrance"
              autoFocus
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
            />
            {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
          </label>

          {/* Type */}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-700">Type</span>
            <select
              value={type}
              onChange={(event) => setType(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
            >
              {SPOT_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {/* Warmth Rating (1-5) */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">
              Warmth Rating (1–5)
            </span>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((rating) => {
                const isSelected = warmthRating === rating
                return (
                  <button
                    key={rating}
                    type="button"
                    onClick={() => setWarmthRating(rating)}
                    aria-pressed={isSelected}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-amber-500 bg-amber-50 text-amber-800 ring-1 ring-amber-500/30'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Flame
                      className={`h-3.5 w-3.5 ${
                        rating <= warmthRating ? 'fill-amber-500 text-amber-500' : 'text-slate-300'
                      }`}
                    />
                    {rating}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Description */}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-700">Description</span>
            <textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Share details like heated seating, automatic doors, or shortcut access..."
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
            />
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-amber-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              Save Warm Spot
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AddSpotModal
