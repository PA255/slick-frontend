import React, { useState, useEffect, useRef, useCallback } from 'react'
import { createFence, updateFence, deleteFence } from './api'
import { usePermissions } from '../../hooks/usePermissions'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { client, getHeaders, friendlyError } from '../../lib/axios'

// Silent variants of ./api calls: these failures are shown inline on this screen
const fetchFences = () => client.get('/geofence', { headers: getHeaders(), silent: true })
const checkLocation = (lat, lon) => client.post('/geofence/validate-location', { latitude: lat, longitude: lon }, { headers: getHeaders(), silent: true })

// ── Leaflet setup ──────────────────────────────────────────────────────────────
let L = null
function getLeaflet() {
  if (L) return L
  if (typeof window !== 'undefined' && window.L) { L = window.L; return L }
  return null
}

// Load Leaflet from the CDN once per page; a failed load can be retried.
// (No SRI hash: it can't be computed offline here — see report.)
let leafletPromise = null
function loadLeaflet() {
  if (getLeaflet()) return Promise.resolve(true)
  if (leafletPromise) return leafletPromise
  leafletPromise = new Promise(resolve => {
    if (!document.querySelector('link[data-leaflet-css]')) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'; link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      link.setAttribute('data-leaflet-css', '')
      document.head.appendChild(link)
    }
    const script = document.createElement('script')
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    script.async = true
    script.onload  = () => { L = window.L; resolve(!!window.L) }
    script.onerror = () => { script.remove(); leafletPromise = null; resolve(false) }
    document.head.appendChild(script)
  })
  return leafletPromise
}

// Shared GPS guards: returns a user-facing reason when location can't be requested
function geoUnavailableReason() {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return 'Location access is blocked on insecure (HTTP) connections. Open Slick over HTTPS to use GPS.'
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'Your browser does not support location access.'
  }
  return null
}
function geoErrorMessage(err) {
  return err?.code === 1 ? 'Location permission denied. Allow location access in your browser settings.'
    : err?.code === 2 ? 'Your location is currently unavailable.'
    : err?.code === 3 ? 'Timed out while getting your location. Please try again.'
    : 'Could not get your location.'
}

// '' / null / non-numeric → null; keeps 0 as a valid coordinate
function toCoord(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const TILE_URL  = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_ATTR = '© <a href="https://openstreetmap.org">OpenStreetMap</a>'

// Haversine distance in metres
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000
  const d2r = Math.PI / 180
  const dLat = (lat2 - lat1) * d2r
  const dLon = (lon2 - lon1) * d2r
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*d2r)*Math.cos(lat2*d2r)*Math.sin(dLon/2)**2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
}

// ── Map picker (in FenceModal) ────────────────────────────────────────────────
function MapPicker({ lat, lng, radius, onChange }) {
  const divRef        = useRef(null)
  const mapRef        = useRef(null)
  const markerRef     = useRef(null)
  const circleRef     = useRef(null)
  const lastLatLngRef = useRef({ lat, lng })

  useEffect(() => {
    const Lx = getLeaflet()
    if (!Lx || !divRef.current || mapRef.current) return

    const initLat = lat ?? 28.6139
    const initLng = lng ?? 77.2090

    const map = Lx.map(divRef.current, { zoomControl: true }).setView([initLat, initLng], 15)
    Lx.tileLayer(TILE_URL, { attribution: TILE_ATTR }).addTo(map)

    // Custom icon from CDN (avoids Vite/Webpack bundling issue)
    const icon = Lx.icon({
      iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
      iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
      shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34],
    })

    const marker = Lx.marker([initLat, initLng], { draggable: true, icon }).addTo(map)
      .bindPopup('<b>Geofence Centre</b><br>Drag to reposition').openPopup()

    const circle = Lx.circle([initLat, initLng], {
      radius,
      color: '#3431cc', fillColor: '#3431cc', fillOpacity: 0.12, weight: 2.5,
    }).addTo(map)

    marker.on('dragend', () => {
      const pos = marker.getLatLng()
      circle.setLatLng(pos)
      lastLatLngRef.current = { lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6) }
      onChange(+pos.lat.toFixed(6), +pos.lng.toFixed(6))
    })

    map.on('click', (e) => {
      marker.setLatLng(e.latlng)
      circle.setLatLng(e.latlng)
      lastLatLngRef.current = { lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }
      onChange(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6))
    })

    mapRef.current    = map
    markerRef.current = marker
    circleRef.current = circle

    return () => { map.remove(); mapRef.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Sync lat/lng from external inputs → map
  useEffect(() => {
    if (!mapRef.current || lat == null || lng == null) return
    const cur = lastLatLngRef.current
    if (cur.lat === lat && cur.lng === lng) return
    const pos = [lat, lng]
    markerRef.current?.setLatLng(pos)
    circleRef.current?.setLatLng(pos)
    mapRef.current.setView(pos, mapRef.current.getZoom())
    lastLatLngRef.current = { lat, lng }
  }, [lat, lng])

  // Sync radius → circle
  useEffect(() => {
    circleRef.current?.setRadius(radius)
  }, [radius])

  if (!getLeaflet()) {
    return (
      <div role="note" style={{ marginBottom: 12, height: 120, borderRadius: 10, border: '1px dashed var(--border)', background: 'var(--surface-alt)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center' }}>
        <span className="material-icons" aria-hidden="true" style={{ color: 'var(--text-muted)' }}>map</span>
        The map couldn't be loaded. Enter the coordinates below instead.
      </div>
    )
  }

  return (
    <div style={{ position: 'relative', marginBottom: 12 }}>
      <div ref={divRef} aria-label="Map: click or drag the pin to set the geofence centre" role="application" style={{ height: 280, borderRadius: 10, border: '1px solid var(--border)', overflow: 'hidden' }} />
      <div aria-hidden="true" style={{ position: 'absolute', bottom: 8, left: 8, background: 'rgba(255,255,255,0.92)', borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 600, color: '#3431cc', backdropFilter: 'blur(4px)', zIndex: 1000, pointerEvents: 'none' }}>
        Click map or drag pin to set location
      </div>
    </div>
  )
}

// ── Static fence map (FenceCard) ──────────────────────────────────────────────
function StaticFenceMap({ fence, leafletReady }) {
  const divRef    = useRef(null)
  const mapRef    = useRef(null)

  useEffect(() => {
    const Lx = getLeaflet()
    if (!Lx || !divRef.current || mapRef.current) return

    const map = Lx.map(divRef.current, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false })
      .setView([fence.latitude, fence.longitude], 15)
    Lx.tileLayer(TILE_URL, { attribution: TILE_ATTR }).addTo(map)

    Lx.circle([fence.latitude, fence.longitude], {
      radius: fence.radius_meters,
      color: fence.enabled ? '#16a34a' : '#94a3b8',
      fillColor: fence.enabled ? '#16a34a' : '#94a3b8',
      fillOpacity: 0.15, weight: 2,
    }).addTo(map)

    Lx.circleMarker([fence.latitude, fence.longitude], {
      radius: 7, color: fence.enabled ? '#16a34a' : '#94a3b8',
      fillColor: fence.enabled ? '#16a34a' : '#94a3b8', fillOpacity: 1, weight: 2,
    }).addTo(map)

    mapRef.current = map
    return () => { map.remove(); mapRef.current = null }
  }, [fence.latitude, fence.longitude, fence.radius_meters, fence.enabled, leafletReady])

  return <div ref={divRef} aria-hidden="true" style={{ height: 160, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--surface-alt)' }} />
}

// ── Fence card ────────────────────────────────────────────────────────────────
function FenceCard({ fence, onEdit, onDelete, onToggle, isAdmin, toggling, leafletReady }) {
  const [checking,     setChecking]     = useState(false)
  const [checkResult,  setCheckResult]  = useState(null)
  const [showMap,      setShowMap]      = useState(false)

  const testMyLocation = async () => {
    if (checking) return
    setCheckResult(null)
    const reason = geoUnavailableReason()
    if (reason) { setCheckResult({ allowed: null, message: reason }); return }
    setChecking(true)
    let pos
    try {
      pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 8000 }))
    } catch (e) {
      setCheckResult({ allowed: null, message: geoErrorMessage(e) })
      setChecking(false)
      return
    }
    try {
      const r = await checkLocation(pos.coords.latitude, pos.coords.longitude)
      setCheckResult({ ...r.data, myLat: pos.coords.latitude, myLng: pos.coords.longitude })
    } catch (e) {
      setCheckResult({ allowed: null, message: friendlyError(e, 'Could not validate your location.') })
    } finally { setChecking(false) }
  }

  return (
    <div style={{ background: 'var(--surface)', border: `2px solid ${fence.enabled ? '#16a34a' : 'var(--border)'}`, borderRadius: 12, overflow: 'hidden' }}>
      {/* Map preview */}
      <div style={{ position: 'relative' }}>
        <StaticFenceMap fence={fence} leafletReady={leafletReady} />
        <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6, zIndex: 1000 }}>
          {isAdmin && (
            <>
              <button className="btn btn-secondary btn-sm" style={{ background: 'var(--surface)', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} onClick={() => onEdit(fence)} aria-label={`Edit geofence ${fence.name}`} title="Edit">
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>edit</span>
              </button>
              <button className="btn btn-danger btn-sm" style={{ background: 'var(--surface)', color: 'var(--danger)', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} onClick={() => onDelete(fence)} aria-label={`Delete geofence ${fence.name}`} title="Delete">
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>delete</span>
              </button>
            </>
          )}
        </div>
        <div style={{ position: 'absolute', top: 8, left: 8, zIndex: 1000 }}>
          <span style={{ background: fence.enabled ? '#16a34a' : '#64748b', color: 'white', fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>{fence.enabled ? 'gps_fixed' : 'gps_off'}</span>
            {fence.enabled ? 'Active' : 'Disabled'}
          </span>
        </div>
      </div>

      {/* Info */}
      <div style={{ padding: '14px 16px' }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>{fence.name}</div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
          {[
            { icon: 'my_location', label: 'Latitude',  val: fence.latitude?.toFixed(6)  },
            { icon: 'my_location', label: 'Longitude', val: fence.longitude?.toFixed(6) },
            { icon: 'radar',       label: 'Radius',    val: `${fence.radius_meters} m`  },
            { icon: 'circle',      label: 'Coverage',  val: `~${(Math.PI*(fence.radius_meters/1000)**2).toFixed(3)} km²` },
          ].map(item => (
            <div key={item.label} style={{ background: 'var(--surface-alt)', borderRadius: 8, padding: '8px 12px' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2, display: 'flex', alignItems: 'center', gap: 3 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 11 }}>{item.icon}</span>{item.label}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{item.val}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isAdmin && (
            <button className={`btn btn-sm ${fence.enabled ? 'btn-secondary' : 'btn-primary'}`} onClick={() => onToggle(fence)} disabled={toggling} aria-busy={toggling || undefined}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>{toggling ? 'hourglass_empty' : fence.enabled ? 'toggle_off' : 'toggle_on'}</span>
              {toggling ? (fence.enabled ? 'Disabling…' : 'Enabling…') : fence.enabled ? 'Disable' : 'Enable'}
            </button>
          )}
          <button className="cmd-btn" onClick={testMyLocation} disabled={checking}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>{checking ? 'hourglass_empty' : 'gps_fixed'}</span>
            {checking ? 'Checking…' : 'Test My Location'}
          </button>
        </div>

        {checkResult && (
          <CheckResultBubble result={checkResult} fence={fence} />
        )}
      </div>
    </div>
  )
}

// ── Check result with mini map ────────────────────────────────────────────────
function CheckResultBubble({ result, fence }) {
  const divRef = useRef(null)
  const mapRef = useRef(null)
  const isInside = result.allowed === true
  const isOutside = result.allowed === false

  useEffect(() => {
    const Lx = getLeaflet()
    if (!Lx || !divRef.current || mapRef.current || !result.myLat) return

    const map = Lx.map(divRef.current, { zoomControl: false, dragging: true, scrollWheelZoom: false })
      .setView([fence.latitude, fence.longitude], 15)
    Lx.tileLayer(TILE_URL, { attribution: TILE_ATTR }).addTo(map)

    // Geofence circle
    Lx.circle([fence.latitude, fence.longitude], {
      radius: fence.radius_meters,
      color: '#3431cc', fillColor: '#3431cc', fillOpacity: 0.12, weight: 2,
      dashArray: '6 4',
    }).addTo(map)

    // Office centre
    Lx.circleMarker([fence.latitude, fence.longitude], {
      radius: 8, color: '#3431cc', fillColor: '#3431cc', fillOpacity: 0.9,
    }).addTo(map).bindPopup('Office')

    // User dot
    Lx.circleMarker([result.myLat, result.myLng], {
      radius: 10,
      color: isInside ? '#16a34a' : '#dc2626',
      fillColor: isInside ? '#16a34a' : '#dc2626',
      fillOpacity: 0.9, weight: 3,
    }).addTo(map).bindPopup(isInside ? 'You are inside' : 'You are outside').openPopup()

    // Fit both
    if (result.myLat && result.myLng) {
      try {
        map.fitBounds([[fence.latitude, fence.longitude], [result.myLat, result.myLng]], { padding: [40, 40], maxZoom: 16 })
      } catch (_) {}
    }

    mapRef.current = map
    return () => { map.remove(); mapRef.current = null }
  }, [result.myLat, result.myLng]) // eslint-disable-line react-hooks/exhaustive-deps

  const dist = result.myLat ? Math.round(haversine(result.myLat, result.myLng, fence.latitude, fence.longitude)) : null

  return (
    <div role="status" style={{ marginTop: 12, borderRadius: 10, overflow: 'hidden', border: `2px solid ${isInside ? '#16a34a' : isOutside ? '#dc2626' : 'var(--border)'}` }}>
      {/* Status bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: isInside ? 'var(--success-bg)' : isOutside ? 'var(--danger-bg)' : 'var(--surface-alt)' }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: isInside ? '#16a34a' : isOutside ? '#dc2626' : 'var(--text-muted)' }}>
          {isInside ? 'check_circle' : isOutside ? 'cancel' : 'info'}
        </span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: isInside ? '#16a34a' : isOutside ? '#dc2626' : 'var(--text-muted)' }}>{result.message}</div>
          {dist !== null && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Distance from centre: <b>{dist} m</b> (radius: {fence.radius_meters} m)</div>}
        </div>
      </div>
      {/* Mini map */}
      {result.myLat && getLeaflet() && <div ref={divRef} aria-hidden="true" style={{ height: 180 }} />}
    </div>
  )
}

// ── Fence modal with live map ─────────────────────────────────────────────────
const EMPTY_FORM = { name: 'Main Office', latitude: '', longitude: '', radius_meters: 200, enabled: true }

function FenceModal({ initial, onSave, onClose, saving }) {
  const [form,     setForm]     = useState(initial || EMPTY_FORM)
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState(null)

  const isHttp = typeof window !== 'undefined' && window.isSecureContext === false

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const useMyLocation = () => {
    setLocError(null)
    const reason = geoUnavailableReason()
    if (reason) {
      setLocError(`${reason} Use the map or type coordinates manually.`)
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        setForm(f => ({ ...f, latitude: +pos.coords.latitude.toFixed(6), longitude: +pos.coords.longitude.toFixed(6) }))
        setLocating(false)
        setLocError(null)
      },
      err => {
        const msg = err.code === 1 ? 'Location permission denied. Please type coordinates manually.'
          : err.code === 2 ? 'Location unavailable. Please type coordinates manually.'
          : 'Could not get location. Please type coordinates manually.'
        setLocError(msg)
        setLocating(false)
      },
      { timeout: 8000 }
    )
  }

  const latNum = toCoord(form.latitude)
  const lngNum = toCoord(form.longitude)
  const latOk  = latNum !== null && latNum >= -90 && latNum <= 90
  const lngOk  = lngNum !== null && lngNum >= -180 && lngNum <= 180
  const valid = !!form.name?.trim() && latOk && lngOk && form.radius_meters > 0
  const coordErr = (form.latitude !== '' && !latOk) ? 'Latitude must be between -90 and 90.'
    : (form.longitude !== '' && !lngOk) ? 'Longitude must be between -180 and 180.' : ''

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && !saving && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="fence-modal-title" style={{ maxWidth: 600, maxHeight: '92vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="material-icons" aria-hidden="true" style={{ color: 'var(--accent)' }}>add_location</span>
            <h3 id="fence-modal-title" style={{ margin: 0 }}>{initial?.id ? 'Edit Geofence' : 'New Geofence'}</h3>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close" disabled={saving}><span className="material-icons" aria-hidden="true">close</span></button>
        </div>

        <div className="modal-body">
          {/* HTTP warning banner */}
          {isHttp && (
            <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--warning-bg)', border: '1px solid var(--warning)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: 'var(--text-primary)' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, color: 'var(--warning)', flexShrink: 0, marginTop: 1 }}>info</span>
              <div>
                <strong>GPS not available on HTTP.</strong> Browsers block location access on insecure connections.
                <br />Use the map below to click your office location, or type the coordinates directly.
              </div>
            </div>
          )}

          {/* Location name */}
          <div className="form-group">
            <label className="form-label" htmlFor="fence-name">Location Name</label>
            <input id="fence-name" className="form-input" placeholder="e.g. Main Office, Delhi HQ" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          </div>

          {/* Live map picker */}
          <MapPicker
            lat={latOk ? latNum : null}
            lng={lngOk ? lngNum : null}
            radius={form.radius_meters}
            onChange={(lat, lng) => setForm(f => ({ ...f, latitude: lat, longitude: lng }))}
          />

          {/* Coordinate inputs */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label className="form-label" htmlFor="fence-lat">Latitude</label>
              <input id="fence-lat" aria-invalid={form.latitude !== '' && !latOk} min={-90} max={90} className="form-input" type="number" step="0.000001" placeholder="28.6139" value={form.latitude} onChange={e => setForm(f => ({ ...f, latitude: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="fence-lng">Longitude</label>
              <input id="fence-lng" aria-invalid={form.longitude !== '' && !lngOk} min={-180} max={180} className="form-input" type="number" step="0.000001" placeholder="77.2090" value={form.longitude} onChange={e => setForm(f => ({ ...f, longitude: e.target.value }))} />
            </div>
          </div>

          {coordErr && (
            <div className="field-error" role="alert" style={{ marginTop: -6, marginBottom: 12 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>error_outline</span>{coordErr}
            </div>
          )}

          {locError && (
            <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'center', background: 'var(--danger-bg)', border: '1px solid var(--danger)', borderRadius: 8, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: 'var(--danger)' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 15, flexShrink: 0 }}>location_off</span>
              {locError}
            </div>
          )}

          <button type="button" className="cmd-btn" style={{ marginBottom: 16, width: '100%', justifyContent: 'center', opacity: isHttp ? 0.5 : 1 }} onClick={useMyLocation} disabled={locating || isHttp}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>{locating ? 'hourglass_empty' : 'gps_fixed'}</span>
            {locating ? 'Detecting…' : isHttp ? 'GPS unavailable on HTTP' : 'Use My Current Location'}
          </button>

          {/* Radius with +/- controls */}
          <div className="form-group">
            <div className="form-label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <label htmlFor="fence-radius">Geofence Radius</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button type="button" aria-label="Decrease radius by 50 metres" onClick={() => setForm(f => ({ ...f, radius_meters: Math.max(50, f.radius_meters - 50) }))}
                  style={{ width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>−</button>
                <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 15, color: 'var(--accent)', minWidth: 60, textAlign: 'center' }}>{form.radius_meters} m</span>
                <button type="button" aria-label="Increase radius by 50 metres" onClick={() => setForm(f => ({ ...f, radius_meters: Math.min(5000, f.radius_meters + 50) }))}
                  style={{ width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>+</button>
              </div>
            </div>
            <input id="fence-radius" type="range" aria-valuetext={`${form.radius_meters} metres`} min={50} max={5000} step={50} value={form.radius_meters}
              onChange={e => setForm(f => ({ ...f, radius_meters: +e.target.value }))}
              style={{ width: '100%', accentColor: 'var(--accent)', height: 6 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              <span>50 m (tight)</span>
              <span style={{ color: 'var(--text-muted)' }}>{(Math.PI * (form.radius_meters / 1000) ** 2).toFixed(3)} km² area</span>
              <span>5 km (wide)</span>
            </div>
            {/* Quick presets */}
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {[100, 200, 500, 1000, 2000].map(r => (
                <button key={r} type="button" aria-pressed={form.radius_meters === r}
                  onClick={() => setForm(f => ({ ...f, radius_meters: r }))}
                  style={{ padding: '3px 10px', fontSize: 11, borderRadius: 6, border: `1px solid ${form.radius_meters === r ? 'var(--accent)' : 'var(--border)'}`, background: form.radius_meters === r ? 'var(--accent-light)' : 'var(--surface)', color: form.radius_meters === r ? 'var(--accent)' : 'var(--text-secondary)', cursor: 'pointer', fontWeight: form.radius_meters === r ? 700 : 400 }}>
                  {r < 1000 ? `${r}m` : `${r/1000}km`}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" id="fence-enabled" checked={form.enabled} onChange={e => setForm(f => ({ ...f, enabled: e.target.checked }))} style={{ accentColor: 'var(--accent)', width: 16, height: 16 }} />
            <label htmlFor="fence-enabled" className="form-label" style={{ margin: 0, cursor: 'pointer' }}>Enable this geofence immediately</label>
          </div>

          <div style={{ background: 'var(--accent-light)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: 'var(--text-secondary)' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, verticalAlign: 'middle', marginRight: 4 }}>info</span>
            Members must be within <strong>{form.radius_meters} m</strong> of the set coordinates to check in.
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => { if (!saving && valid) onSave(form) }} disabled={saving || !valid}>
            {saving ? 'Saving…' : (initial?.id ? 'Update Geofence' : 'Create Geofence')}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Geofence() {
  const perms   = usePermissions()
  const isAdmin = perms.isAdmin || perms.isCEO
  const confirm = useConfirm()
  const toast   = useToast()

  const [fences,  setFences]  = useState([])
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState('')
  const [modal,   setModal]   = useState(null)
  const [saving,  setSaving]  = useState(false)
  const [toggling, setToggling] = useState({})   // fence id → true while its enable/disable is pending
  const [leafletStatus, setLeafletStatus] = useState(getLeaflet() ? 'ready' : 'loading')
  const leafletReady = leafletStatus === 'ready'

  // Lazy-load Leaflet from CDN if not bundled
  useEffect(() => {
    if (getLeaflet()) { setLeafletStatus('ready'); return }
    let alive = true
    loadLeaflet().then(ok => { if (alive) setLeafletStatus(ok ? 'ready' : 'error') })
    return () => { alive = false }
  }, [])

  const retryLeaflet = () => {
    setLeafletStatus('loading')
    loadLeaflet().then(ok => setLeafletStatus(ok ? 'ready' : 'error'))
  }

  // background=true refreshes after a mutation without replacing the cards with a spinner
  const load = useCallback(async (background = false) => {
    if (!background) { setLoading(true); setLoadErr('') }
    try {
      const r = await fetchFences()
      setFences(r.data || [])
      setLoadErr('')
    } catch (e) {
      const msg = friendlyError(e, "Couldn't load geofences.")
      if (background) toast.error(msg)
      else setLoadErr(msg)
    } finally { if (!background) setLoading(false) }
  }, [toast])

  useEffect(() => { load() }, [load])

  const handleSave = async (form) => {
    if (saving) return
    setSaving(true)
    try {
      const payload = { ...form, latitude: Number(form.latitude), longitude: Number(form.longitude) }
      if (modal?.id) await updateFence(modal.id, payload)
      else await createFence(payload)
      toast.success(modal?.id ? 'Geofence updated' : 'Geofence created')
      setModal(null); load(true)
    } catch {
      // the client interceptor shows the error; keep the modal open so nothing is lost
    } finally { setSaving(false) }
  }

  const handleDelete = async (fence) => {
    const ok = await confirm({
      title: 'Remove geofence?',
      message: `"${fence.name}" will be removed. Check-ins will no longer be validated against this location.`,
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    try { await deleteFence(fence.id); toast.success('Geofence removed'); load(true) }
    catch { /* interceptor shows the error */ }
  }

  const handleToggle = async (fence) => {
    if (toggling[fence.id]) return
    setToggling(t => ({ ...t, [fence.id]: true }))
    try {
      await updateFence(fence.id, { enabled: !fence.enabled })
      setFences(list => list.map(f => f.id === fence.id ? { ...f, enabled: !fence.enabled } : f))
      load(true)
    } catch { /* interceptor shows the error */ }
    finally { setToggling(t => { const n = { ...t }; delete n[fence.id]; return n }) }
  }

  // Escape closes the "Loading map…" overlay
  useEffect(() => {
    if (modal === null || leafletStatus !== 'loading') return
    const onKey = e => { if (e.key === 'Escape') setModal(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [modal, leafletStatus])

  return (
    <div>
      <div className="cmd-bar">
        {isAdmin && (
          <button className="cmd-btn primary" onClick={() => setModal(EMPTY_FORM)}>
            <span className="material-icons" aria-hidden="true">add_location</span>New Geofence
          </button>
        )}
        <div className="cmd-separator" />
        <button className="cmd-btn" onClick={() => load()} disabled={loading}><span className="material-icons" aria-hidden="true">refresh</span>Refresh</button>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>{fences.length} fence{fences.length !== 1 ? 's' : ''}</span>
      </div>

      <div className="page-content">
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Location Geofence</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            {isAdmin ? 'Set the allowed check-in area. Members outside the radius will be blocked.' : 'Your organisation\'s allowed check-in locations.'}
          </p>
        </div>

        {leafletStatus === 'error' && (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', marginBottom: 16, borderRadius: 8, background: 'var(--warning-bg)', border: '1px solid var(--warning)', fontSize: 13, color: 'var(--text-primary)' }}>
            <span className="material-icons" aria-hidden="true" style={{ color: 'var(--warning)', fontSize: 18 }}>map</span>
            <span style={{ flex: 1 }}>Maps couldn't be loaded. You can still manage geofences by entering coordinates.</span>
            <button className="btn btn-secondary btn-sm" onClick={retryLeaflet}>Retry</button>
          </div>
        )}

        {loading ? (
          <div className="loading-spinner" role="status"><div className="spinner" /><span className="sr-only">Loading geofences…</span></div>
        ) : loadErr ? (
          <div className="empty-state" role="alert">
            <span className="material-icons" aria-hidden="true" style={{ color: 'var(--danger)' }}>cloud_off</span>
            <p>Couldn't load geofences</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{loadErr}</p>
            <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => load()}>
              <span className="material-icons" aria-hidden="true">refresh</span>Retry
            </button>
          </div>
        ) : fences.length === 0 ? (
          <div className="empty-state">
            <span className="material-icons" aria-hidden="true">location_off</span>
            <p>No geofence configured yet</p>
            {isAdmin && <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => setModal(EMPTY_FORM)}>Set up Geofence</button>}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
            {fences.map(f => (
              <FenceCard key={f.id} fence={f} isAdmin={isAdmin} onEdit={setModal} onDelete={handleDelete} onToggle={handleToggle} toggling={!!toggling[f.id]} leafletReady={leafletReady} />
            ))}
          </div>
        )}

        {!isAdmin && (
          <div style={{ marginTop: 16, padding: '14px 18px', background: 'var(--surface-alt)', borderRadius: 8, fontSize: 13, color: 'var(--text-secondary)', display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: 'var(--accent)' }}>info</span>
            Your organisation admin controls the geofence. When a fence is active, your GPS location is validated on every check-in.
          </div>
        )}
      </div>

      {/* If Leaflet failed to load, the modal still opens with manual coordinate entry */}
      {modal !== null && leafletStatus !== 'loading' && (
        <FenceModal initial={modal?.id ? modal : null} onSave={handleSave} onClose={() => setModal(null)} saving={saving} />
      )}
      {modal !== null && leafletStatus === 'loading' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div role="status" style={{ background: 'var(--surface)', color: 'var(--text-primary)', padding: 32, borderRadius: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="spinner" /><span>Loading map…</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setModal(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
