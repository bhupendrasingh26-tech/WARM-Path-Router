const REQUEST_TIMEOUT_MS = 10_000

function getApiBase() {
  const base = String(import.meta.env.VITE_API_BASE || '')
    .trim()
    .replace(/\/+$/, '')
  if (!base) {
    throw new Error('VITE_API_BASE is not set. Configure it to enable live AWS API calls.')
  }
  return base
}

async function requestJson(path, options = {}) {
  const apiBase = getApiBase()
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    })

    if (!response.ok) {
      throw new Error(`AWS API ${path} returned HTTP ${response.status}`)
    }

    return await response.json()
  } finally {
    clearTimeout(timeoutId)
  }
}

function normalizeServerSpot(raw) {
  if (!raw || typeof raw !== 'object') return null

  const lat = Number(raw.lat)
  const lng = Number(raw.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null
  }

  return {
    id: String(raw.spot_id || raw.id || `server-${lat.toFixed(5)}-${lng.toFixed(5)}`),
    type: String(raw.spot_type || raw.type || 'indoor_shortcut'),
    warmthRating: Math.max(1, Math.min(5, Number(raw.warmth_rating ?? raw.warmthRating ?? 4) || 4)),
    lat,
    lng,
    coords: [lat, lng],
    name: String(raw.name || 'Community Warm Spot'),
    description: String(raw.description || ''),
    isUserAdded: true,
  }
}

/**
 * Request a friendly winter route explanation from Bedrock Claude Haiku via POST /explain.
 */
export async function fetchExplanation(warmRoute, fastestRoute, weather) {
  const data = await requestJson('/explain', {
    method: 'POST',
    body: JSON.stringify({
      warm_route: warmRoute,
      fastest_route: fastestRoute,
      weather,
    }),
  })

  if (!data || typeof data.explanation !== 'string' || !data.explanation.trim()) {
    throw new Error('Missing explanation in /explain response.')
  }

  return data.explanation.trim()
}

/**
 * Fetch crowdsourced warm spots stored in DynamoDB via GET /spots.
 */
export async function fetchServerSpots() {
  const data = await requestJson('/spots', { method: 'GET' })
  const items = Array.isArray(data?.spots) ? data.spots : []
  return items.map(normalizeServerSpot).filter(Boolean)
}

/**
 * Persist a newly submitted warm spot to DynamoDB via POST /spots.
 */
export async function submitSpotToServer(spot) {
  const data = await requestJson('/spots', {
    method: 'POST',
    body: JSON.stringify({
      name: spot.name,
      type: spot.type,
      warmthRating: spot.warmthRating,
      description: spot.description || '',
      lat: spot.lat,
      lng: spot.lng,
    }),
  })

  return data?.spot ? normalizeServerSpot(data.spot) : null
}
