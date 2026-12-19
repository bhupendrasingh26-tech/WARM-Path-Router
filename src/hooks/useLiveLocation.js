import { useCallback, useEffect, useRef, useState } from 'react'
import { computeBearingDegrees, haversineMeters } from '../utils/navigationTrack.js'

const WATCH_HIGH_ACCURACY_OPTIONS = {
  enableHighAccuracy: true,
  maximumAge: 0,
  timeout: 10000,
}

const WATCH_LOW_ACCURACY_OPTIONS = {
  enableHighAccuracy: false,
  maximumAge: 0,
  timeout: 10000,
}

function getInitialPermissionStatus() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'unsupported'
  }
  return 'prompt'
}

/**
 * Custom React hook wrapping `navigator.geolocation.watchPosition` with
 * high-accuracy real-time tracking (`maximumAge: 0`), a periodic fallback poll
 * for browsers that throttle `watchPosition`, heading fallback from consecutive
 * coordinates, and clean watcher teardown.
 */
export function useLiveLocation({ enabled = false, pausePassiveWatch = false } = {}) {
  const [permissionStatus, setPermissionStatus] = useState(getInitialPermissionStatus)
  const [coords, setCoords] = useState(null)
  const [heading, setHeading] = useState(0)
  const [speed, setSpeed] = useState(null)
  const [accuracy, setAccuracy] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(() =>
    typeof navigator === 'undefined' || !navigator.geolocation ? 'unsupported' : 'idle',
  )
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null)
  const [manualTrigger, setManualTrigger] = useState(0)
  const [preferLowAccuracy, setPreferLowAccuracy] = useState(false)

  const prevPointRef = useRef(null)
  const lastFixTimeRef = useRef(0)

  // Observe browser geolocation permission changes when Permissions API is available
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return undefined
    }

    let active = true
    let permissionObj = null

    navigator.permissions
      .query({ name: 'geolocation' })
      .then((result) => {
        if (!active) return
        permissionObj = result
        setPermissionStatus(result.state)
        if (result.state === 'denied') {
          setStatus('denied')
          setError('Location access denied — enable GPS or use Simulate Mode.')
        }

        result.onchange = () => {
          if (!active) return
          setPermissionStatus(result.state)
          if (result.state === 'denied') {
            setStatus('denied')
            setError('Location access denied — enable GPS or use Simulate Mode.')
          } else if (result.state === 'granted') {
            setError('')
          }
        }
      })
      .catch(() => {
        // Permissions API may be restricted in some browsers; watchPosition handles it
      })

    return () => {
      active = false
      if (permissionObj) {
        permissionObj.onchange = null
      }
    }
  }, [])

  const applyPosition = useCallback((position) => {
    const lat = position.coords.latitude
    const lng = position.coords.longitude
    const rawHeading = position.coords.heading
    const nextAccuracy =
      typeof position.coords.accuracy === 'number' && !Number.isNaN(position.coords.accuracy)
        ? Math.round(position.coords.accuracy)
        : null
    const nextSpeed =
      typeof position.coords.speed === 'number' && !Number.isNaN(position.coords.speed)
        ? position.coords.speed
        : null

    let resolvedHeading = null
    if (typeof rawHeading === 'number' && !Number.isNaN(rawHeading) && rawHeading >= 0) {
      resolvedHeading = rawHeading
    } else if (prevPointRef.current) {
      const movedMeters = haversineMeters(
        prevPointRef.current.lat,
        prevPointRef.current.lng,
        lat,
        lng,
      )
      if (movedMeters >= 1.5) {
        resolvedHeading = computeBearingDegrees(
          prevPointRef.current.lat,
          prevPointRef.current.lng,
          lat,
          lng,
        )
      }
    }

    prevPointRef.current = { lat, lng }
    const now = Date.now()
    lastFixTimeRef.current = now

    setPermissionStatus('granted')
    setStatus('active')
    setError('')
    setCoords({ lat, lng })
    setAccuracy(nextAccuracy)
    setSpeed(nextSpeed)
    setLastUpdatedAt(now)
    if (resolvedHeading !== null) {
      setHeading(Number(resolvedHeading.toFixed(1)))
    }
  }, [])

  const applyError = useCallback((geoError) => {
    if (geoError?.code === 1) {
      setPermissionStatus('denied')
      setStatus('denied')
      setError('Location access denied — enable GPS or use Simulate Mode.')
      return
    }
    if (geoError?.code === 3) {
      setStatus('waiting')
      setError('Waiting for GPS signal...')
      return
    }
    setStatus('error')
    setError('GPS signal unavailable — enable GPS or use Simulate Mode.')
  }, [])

  const shouldWatch =
    enabled || (!pausePassiveWatch && permissionStatus === 'granted') || manualTrigger > 0

  useEffect(() => {
    if (!shouldWatch) {
      return undefined
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      Promise.resolve().then(() => {
        setPermissionStatus('unsupported')
        setStatus('unsupported')
        setError('Geolocation is not supported — use Simulate Mode.')
      })
      return undefined
    }

    let isMounted = true
    Promise.resolve().then(() => {
      if (!isMounted) return
      setStatus((prev) => (prev === 'active' ? 'active' : 'waiting'))
    })

    const watchOptions = preferLowAccuracy
      ? WATCH_LOW_ACCURACY_OPTIONS
      : WATCH_HIGH_ACCURACY_OPTIONS

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (!isMounted) return
        applyPosition(position)
      },
      (geoError) => {
        if (!isMounted) return
        if (!preferLowAccuracy && geoError?.code === 2) {
          setPreferLowAccuracy(true)
          return
        }
        applyError(geoError)
      },
      watchOptions,
    )

    // Periodic nudge poll for browsers that throttle watchPosition when moving slowly
    const pollInterval = setInterval(() => {
      if (!isMounted) return
      if (Date.now() - lastFixTimeRef.current < 2800) {
        return
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (isMounted) applyPosition(position)
        },
        () => {
          // watchPosition error handler manages persistent errors
        },
        watchOptions,
      )
    }, 3000)

    return () => {
      isMounted = false
      navigator.geolocation.clearWatch(watchId)
      clearInterval(pollInterval)
    }
  }, [shouldWatch, manualTrigger, preferLowAccuracy, applyPosition, applyError])

  /**
   * Immediately request a fresh GPS reading (tries high-accuracy GPS first,
   * then automatically falls back to Wi-Fi/network positioning indoors).
   */
  const requestCurrentLocation = useCallback(() => {
    setManualTrigger((count) => count + 1)
    setPreferLowAccuracy(false)
    setError('')
    setStatus((prev) => (prev === 'active' ? 'active' : 'waiting'))

    return new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        const msg = 'Geolocation is not supported — use Simulate Mode.'
        setPermissionStatus('unsupported')
        setStatus('unsupported')
        setError(msg)
        reject(new Error(msg))
        return
      }

      const handleSuccess = (position) => {
        applyPosition(position)
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        })
      }

      const handleFinalError = (geoError) => {
        applyError(geoError)
        const msg =
          geoError?.code === 1
            ? 'Location access denied — enable GPS or use Simulate Mode.'
            : 'GPS unavailable indoors — try Pick on Map or Simulate Walk.'
        reject(new Error(msg))
      }

      navigator.geolocation.getCurrentPosition(
        handleSuccess,
        (geoError) => {
          if (geoError?.code === 2 || geoError?.code === 3) {
            navigator.geolocation.getCurrentPosition(
              handleSuccess,
              handleFinalError,
              { enableHighAccuracy: false, maximumAge: 5000, timeout: 6000 },
            )
            return
          }
          handleFinalError(geoError)
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 },
      )
    })
  }, [applyPosition, applyError])

  return {
    coords,
    heading,
    speed,
    accuracy,
    error,
    status,
    lastUpdatedAt,
    permissionStatus,
    requestCurrentLocation,
  }
}

export default useLiveLocation
