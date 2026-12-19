import {
  BHOPAL_VIEWBOX,
  DEMO_ROUTE_PRESETS,
  bhopalWarmStops,
} from '../data/bhopalWarmStops.js'

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse'

// Local fallback index so autocomplete still helps even if Nominatim rate-limits
const LOCAL_BHOPAL_PLACES = [
  ...DEMO_ROUTE_PRESETS.flatMap((preset) => [preset.start, preset.end]),
  ...bhopalWarmStops.map((stop) => ({
    id: `local-${stop.id}`,
    name: stop.name,
    shortName: stop.name,
    displayName: `${stop.name}, ${stop.area}, Bhopal`,
    lat: stop.lat,
    lng: stop.lng,
    coords: [stop.lat, stop.lng],
    category: stop.type,
  })),
]

function formatShortName(item) {
  if (item.name && item.name.trim()) {
    return item.name.trim()
  }
  const addr = item.address || {}
  const parts = [
    addr.road || addr.neighbourhood || addr.suburb || addr.commercial,
    addr.suburb || addr.city_district || addr.city,
  ].filter(Boolean)
  if (parts.length > 0) {
    return parts.slice(0, 2).join(', ')
  }
  return String(item.display_name || 'Bhopal Location').split(',')[0].trim()
}

function searchLocalFallback(query) {
  const normalized = query.trim().toLowerCase()
  const seen = new Set()
  const matches = []

  for (const place of LOCAL_BHOPAL_PLACES) {
    const haystack = `${place.name} ${place.displayName}`.toLowerCase()
    if (!haystack.includes(normalized)) continue
    const dedupeKey = `${place.lat.toFixed(4)}-${place.lng.toFixed(4)}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    matches.push({ ...place, isLocalFallback: true })
    if (matches.length >= 6) break
  }

  return matches
}

/**
 * Search streets, colonies, malls, colleges, and landmarks across Bhopal via
 * OpenStreetMap Nominatim (no API key required).
 */
export async function searchBhopalPlaces(query, { signal } = {}) {
  const trimmed = String(query || '').trim()
  if (trimmed.length < 2) {
    return { results: [], isFallback: false, warning: null }
  }

  const params = new URLSearchParams({
    q: trimmed,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '6',
    bounded: '1',
    viewbox: BHOPAL_VIEWBOX,
    countrycodes: 'in',
  })

  try {
    const response = await fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
      signal,
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'en',
      },
    })

    if (!response.ok) {
      throw new Error(`Nominatim returned HTTP ${response.status}`)
    }

    const data = await response.json()
    const results = (Array.isArray(data) ? data : []).map((item) => {
      const lat = Number(item.lat)
      const lng = Number(item.lon)
      const shortName = formatShortName(item)
      return {
        id: `osm-${item.place_id}`,
        name: shortName,
        shortName,
        displayName: item.display_name || shortName,
        lat,
        lng,
        coords: [lat, lng],
        category: item.type || item.category || 'place',
      }
    })

    if (results.length === 0) {
      const local = searchLocalFallback(trimmed)
      return {
        results: local,
        isFallback: local.length > 0,
        warning: null,
      }
    }

    return { results, isFallback: false, warning: null }
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error
    }
    const fallbackResults = searchLocalFallback(trimmed)
    return {
      results: fallbackResults,
      isFallback: true,
      warning:
        fallbackResults.length > 0
          ? 'Live search rate-limited — showing local Bhopal landmarks.'
          : 'Search temporarily unavailable. Try "Pick on Map" or a demo route.',
    }
  }
}

/**
 * Reverse geocode a clicked map point or GPS coordinate in Bhopal.
 */
export async function reverseGeocodeBhopal(lat, lng, { signal } = {}) {
  const fallbackLabel = `Pinned Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
    zoom: '17',
    addressdetails: '1',
  })

  try {
    const response = await fetch(`${NOMINATIM_REVERSE_URL}?${params.toString()}`, {
      signal,
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'en',
      },
    })

    if (!response.ok) {
      throw new Error(`Reverse geocode HTTP ${response.status}`)
    }

    const item = await response.json()
    const shortName = formatShortName(item)
    return {
      id: `pin-${lat.toFixed(5)}-${lng.toFixed(5)}`,
      name: shortName || fallbackLabel,
      shortName: shortName || fallbackLabel,
      displayName: item.display_name || fallbackLabel,
      lat,
      lng,
      coords: [lat, lng],
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error
    }
    return {
      id: `pin-${lat.toFixed(5)}-${lng.toFixed(5)}`,
      name: fallbackLabel,
      shortName: fallbackLabel,
      displayName: fallbackLabel,
      lat,
      lng,
      coords: [lat, lng],
    }
  }
}

export function isWithinBhopalBounds(lat, lng) {
  return lat >= 23.12 && lat <= 23.4 && lng >= 77.28 && lng <= 77.6
}

/**
 * Read current GPS position via browser Geolocation API.
 */
export function getBrowserLocation() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported in this browser.'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        })
      },
      (geoError) => {
        if (geoError.code === geoError.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Allow access or use "Pick on Map".'))
          return
        }
        if (geoError.code === geoError.TIMEOUT) {
          reject(new Error('Location request timed out. Try "Pick on Map" instead.'))
          return
        }
        reject(new Error('Could not determine your location. Try searching or "Pick on Map".'))
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 60_000,
      },
    )
  })
}
