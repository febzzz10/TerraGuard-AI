import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'

const RISK_COLORS = {
  Low: '#4cc38a',
  Moderate: '#e5a93c',
  High: '#e07b39',
  'Very High': '#e5484d',
  Critical: '#e5484d',
  FAULT: '#7aa2f7',
}

// 1x1 transparent PNG so offline/rate-limited radar or satellite tiles fail silently
const TRANSPARENT_TILE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

function getLatestCompleteUtcDate() {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getWindColor(speedKmh) {
  if (speedKmh >= 30) return '#e5484d'
  if (speedKmh >= 20) return '#e07b39'
  if (speedKmh >= 12) return '#e5a93c'
  return '#60a5fa'
}

/**
 * Generates realistic multi-ring GeoJSON susceptibility polygons around a corridor center
 * (outer Low/Moderate buffer, mid High zone, inner Very High / Critical escarpment core).
 */
function buildCorridorZoneGeoJson(node) {
  const lat = node.latitude
  const lon = node.longitude
  const seed = node.node_id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)

  const makeRing = (radiusLat, radiusLon, rotationDeg, wobble) => {
    const pts = []
    const steps = 14
    const rot = (rotationDeg * Math.PI) / 180
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2
      const mod = 1 + wobble * Math.sin(a * 3 + seed) + wobble * 0.6 * Math.cos(a * 2 - seed)
      const dx = Math.cos(a) * radiusLon * mod
      const dy = Math.sin(a) * radiusLat * mod
      const rx = dx * Math.cos(rot) - dy * Math.sin(rot)
      const ry = dx * Math.sin(rot) + dy * Math.cos(rot)
      pts.push([Number((lon + rx).toFixed(5)), Number((lat + ry).toFixed(5))])
    }
    return [pts]
  }

  const gsiZone = node.gsi_nlsm_zone || 'High'
  const coreTier = gsiZone === 'Very High' ? 'Very High' : 'High'

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { zoneTier: 'Low', zoneLabel: 'Low Susceptibility Foothill Buffer' },
        geometry: {
          type: 'Polygon',
          coordinates: makeRing(0.28, 0.34, (seed % 50) - 25, 0.14),
        },
      },
      {
        type: 'Feature',
        properties: { zoneTier: 'Moderate', zoneLabel: 'Moderate Susceptibility Mid-Slope' },
        geometry: {
          type: 'Polygon',
          coordinates: makeRing(0.19, 0.23, (seed % 40) - 20, 0.16),
        },
      },
      {
        type: 'Feature',
        properties: { zoneTier: 'High', zoneLabel: 'High Susceptibility Corridor Escarpment' },
        geometry: {
          type: 'Polygon',
          coordinates: makeRing(0.11, 0.14, (seed % 35) - 15, 0.15),
        },
      },
      {
        type: 'Feature',
        properties: {
          zoneTier: coreTier,
          zoneLabel: `${coreTier} Susceptibility Core (GSI NLSM)`,
          isCore: true,
        },
        geometry: {
          type: 'Polygon',
          coordinates: makeRing(0.055, 0.072, (seed % 30) - 10, 0.18),
        },
      },
    ],
  }
}

/**
 * Generates procedural drainage streamlines (dendritic nallah channels) around a corridor.
 */
function buildDrainageLines(node) {
  const lat = node.latitude
  const lon = node.longitude
  const seed = node.node_id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  const branches = []
  const angles = [25, 115, 210, 315]
  angles.forEach((deg, idx) => {
    const rad = ((deg + (seed % 25)) * Math.PI) / 180
    const coords = []
    for (let s = 0; s <= 4; s++) {
      const dist = 0.02 + s * 0.042
      const wiggle = Math.sin(s * 1.4 + idx) * 0.012
      coords.push([
        lat + Math.sin(rad) * dist + wiggle,
        lon + Math.cos(rad) * dist - wiggle * 0.8,
      ])
    }
    branches.push(coords)
  })
  return branches
}

export default function NerMap({
  nodes,
  selectedNodeId,
  onSelectNode,
  windGrid = [],
  liveMode = false,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const zonesLayerRef = useRef(null)
  const drainageLayerRef = useRef(null)
  const markersLayerRef = useRef(null)
  const windLayerRef = useRef(null)
  const radarLayerRef = useRef(null)
  const imergLayerRef = useRef(null)
  const viirsLayerRef = useRef(null)

  const [showZones, setShowZones] = useState(true)
  const [showDrainage, setShowDrainage] = useState(true)
  const [showRadar, setShowRadar] = useState(false)
  const [showImerg, setShowImerg] = useState(false)
  const [showViirs, setShowViirs] = useState(false)
  const [showWind, setShowWind] = useState(false)
  const [radarStatus, setRadarStatus] = useState('')

  // Auto-enable Wind Vectors & Rain Radar when user switches to Live Weather mode
  useEffect(() => {
    if (liveMode) {
      setShowWind(true)
      setShowRadar(true)
    }
  }, [liveMode])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: [25.45, 90.85],
      zoom: 6,
      zoomControl: true,
    })

    const darkEnglish = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri · GSI NLSM / ISRO Bhuvan',
          maxZoom: 16,
          errorTileUrl: TRANSPARENT_TILE,
        }
      ),
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 16,
          errorTileUrl: TRANSPARENT_TILE,
        }
      ),
    ])

    const satelliteEnglish = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri',
          maxZoom: 18,
          errorTileUrl: TRANSPARENT_TILE,
        }
      ),
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
          errorTileUrl: TRANSPARENT_TILE,
        }
      ),
    ])

    const topoEnglish = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 18,
        errorTileUrl: TRANSPARENT_TILE,
      }
    )

    darkEnglish.addTo(map)

    // Pre-create NASA GIBS tile layers (mounted only when toggled on)
    const utcDate = getLatestCompleteUtcDate()
    const imergLayer = L.tileLayer(
      `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/${utcDate}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
      {
        attribution: 'NASA GIBS / GPM IMERG',
        opacity: 0.55,
        maxNativeZoom: 6,
        maxZoom: 16,
        errorTileUrl: TRANSPARENT_TILE,
      }
    )
    imergLayer.on('tileerror', () => {})

    const viirsLayer = L.tileLayer(
      `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/${utcDate}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
      {
        attribution: 'NASA GIBS / VIIRS SNPP',
        opacity: 0.75,
        maxNativeZoom: 9,
        maxZoom: 16,
        errorTileUrl: TRANSPARENT_TILE,
      }
    )
    viirsLayer.on('tileerror', () => {})

    imergLayerRef.current = imergLayer
    viirsLayerRef.current = viirsLayer

    const zonesLayer = L.layerGroup().addTo(map)
    const drainageLayer = L.layerGroup().addTo(map)
    const windLayer = L.layerGroup()
    const markersLayer = L.layerGroup().addTo(map)

    zonesLayerRef.current = zonesLayer
    drainageLayerRef.current = drainageLayer
    windLayerRef.current = windLayer
    markersLayerRef.current = markersLayer

    L.control
      .layers(
        {
          'Dark minimal': darkEnglish,
          Satellite: satelliteEnglish,
          'Terrain topo': topoEnglish,
        },
        {},
        { position: 'topright' }
      )
      .addTo(map)

    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      radarLayerRef.current = null
      imergLayerRef.current = null
      viirsLayerRef.current = null
    }
  }, [])

  // Toggle RainViewer Live Rain Radar layer
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    let cancelled = false

    const removeRadar = () => {
      if (radarLayerRef.current && map.hasLayer(radarLayerRef.current)) {
        map.removeLayer(radarLayerRef.current)
      }
    }

    if (!showRadar) {
      removeRadar()
      setRadarStatus('')
      return
    }

    const mountRadar = async () => {
      try {
        const res = await fetch('https://api.rainviewer.com/public/weather-maps.json')
        if (!res.ok) throw new Error('RainViewer unavailable')
        const json = await res.json()
        const past = json?.radar?.past || []
        const latestFrame = past[past.length - 1]
        if (!latestFrame?.path || cancelled) return

        const host = json.host || 'https://tilecache.rainviewer.com'
        removeRadar()
        const layer = L.tileLayer(`${host}${latestFrame.path}/256/{z}/{x}/{y}/2/1_1.png`, {
          opacity: 0.55,
          maxNativeZoom: 7,
          maxZoom: 16,
          attribution: 'Weather radar by RainViewer',
          errorTileUrl: TRANSPARENT_TILE,
        })
        layer.on('tileerror', () => {})
        layer.addTo(map)
        radarLayerRef.current = layer
        setRadarStatus('Live')
      } catch {
        if (!cancelled) setRadarStatus('Offline')
      }
    }

    mountRadar()
    return () => {
      cancelled = true
    }
  }, [showRadar])

  // Sync vector + NASA GIBS overlay visibility toggles
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const syncLayer = (layer, visible) => {
      if (!layer) return
      if (visible && !map.hasLayer(layer)) layer.addTo(map)
      else if (!visible && map.hasLayer(layer)) map.removeLayer(layer)
    }

    syncLayer(zonesLayerRef.current, showZones)
    syncLayer(drainageLayerRef.current, showDrainage)
    syncLayer(windLayerRef.current, showWind)
    syncLayer(imergLayerRef.current, showImerg)
    syncLayer(viirsLayerRef.current, showViirs)
  }, [showZones, showDrainage, showWind, showImerg, showViirs])

  // Render Live Wind Vector Arrows across the 5x5 NER grid
  useEffect(() => {
    const windLayer = windLayerRef.current
    if (!windLayer) return
    windLayer.clearLayers()

    if (!Array.isArray(windGrid) || windGrid.length === 0) return

    windGrid.forEach((pt) => {
      const spd = Number(pt.wind_speed_kmh || 0)
      const dir = Number(pt.wind_direction_deg || 0)
      // Meteorological wind direction is "blowing FROM"; arrow points toward flow direction (+180 deg)
      const flowDeg = (dir + 180) % 360
      const color = getWindColor(spd)

      const icon = L.divIcon({
        className: 'wind-vector-marker',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto" title="Wind ${spd.toFixed(1)} km/h ${pt.wind_compass || ''}">
            <svg width="20" height="20" viewBox="0 0 24 24" style="transform:rotate(${flowDeg}deg);filter:drop-shadow(0 1px 2px rgba(0,0,0,0.8))">
              <path d="M12 3L16.5 13.5L12 11L7.5 13.5L12 3Z" fill="${color}" stroke="#0f0f10" stroke-width="0.9"/>
              <line x1="12" y1="11" x2="12" y2="21" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
            </svg>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:${color};text-shadow:0 1px 2px #000;line-height:1">${Math.round(spd)}</span>
          </div>
        `,
        iconSize: [24, 28],
        iconAnchor: [12, 14],
      })

      const m = L.marker([pt.latitude, pt.longitude], { icon })
      m.bindTooltip(
        `<div style="font-family:'IBM Plex Mono',monospace;font-size:11px">
          Wind: <strong>${spd.toFixed(1)} km/h</strong> (${pt.wind_compass || ''}, ${Math.round(dir)}°)<br/>
          Gusts: ${Number(pt.wind_gusts_kmh || spd).toFixed(1)} km/h
        </div>`,
        { direction: 'top' }
      )
      m.addTo(windLayer)
    })
  }, [windGrid])

  // Render GeoJSON susceptibility polygons, drainage contours, and corridor nodes
  useEffect(() => {
    const map = mapRef.current
    const zonesLayer = zonesLayerRef.current
    const drainageLayer = drainageLayerRef.current
    const markersLayer = markersLayerRef.current
    if (!map || !zonesLayer || !drainageLayer || !markersLayer) return

    zonesLayer.clearLayers()
    drainageLayer.clearLayers()
    markersLayer.clearLayers()

    nodes.forEach((node) => {
      const isFault = node.latest_health?.status === 'FAULT'
      const risk = node.latest_risk
      const level = isFault ? 'FAULT' : risk?.risk_level || 'Low'
      const markerColor = RISK_COLORS[level] || RISK_COLORS.Low
      const isSelected = node.node_id === selectedNodeId

      const ltScore = risk?.long_term_susceptibility?.score ?? '—'
      const ltClass = risk?.long_term_susceptibility?.classification || node.gsi_nlsm_zone || 'High'
      const stProb = risk?.short_term_probability?.probability_pct ?? 0
      const escalated = !isFault && (stProb >= 60 || level === 'High' || level === 'Critical')

      const popupHtml = `
        <div style="font-family:'IBM Plex Sans',sans-serif;min-width:220px;color:#ededed">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <strong style="font-size:13px">${node.name.split(' — ')[0]}</strong>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:#a1a1a6">${node.node_id}</span>
          </div>
          <div style="font-size:11px;color:#a1a1a6;margin-bottom:8px">${node.corridor} · ${node.state}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-family:'IBM Plex Mono',monospace;font-size:11px">
            <div style="background:#141415;padding:5px 7px;border-radius:6px;border:1px solid rgba(237,237,237,0.08)">
              <div style="color:#85858b;font-size:9px">LONG-TERM SUSC.</div>
              <div style="color:#ededed;margin-top:2px">${ltScore}/100 (${ltClass})</div>
            </div>
            <div style="background:#141415;padding:5px 7px;border-radius:6px;border:1px solid rgba(237,237,237,0.08)">
              <div style="color:#85858b;font-size:9px">SHORT-TERM PROB.</div>
              <div style="color:${markerColor};margin-top:2px">${isFault ? 'Paused' : stProb + '%'}</div>
            </div>
          </div>
          <div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(237,237,237,0.08);font-size:11px;line-height:1.6;color:#a1a1a6">
            <div><span style="color:#85858b">DEM Slope:</span> <span style="font-family:'IBM Plex Mono',monospace;color:#ededed">${node.slope_angle_deg}°</span> · <span style="color:#85858b">Elev:</span> <span style="font-family:'IBM Plex Mono',monospace;color:#ededed">${node.dem_elevation_m || node.elevation_m} m</span></div>
            <div><span style="color:#85858b">Drainage Density:</span> <span style="font-family:'IBM Plex Mono',monospace;color:#ededed">${node.drainage_density_km_km2} km/km²</span></div>
            <div><span style="color:#85858b">Soil Type:</span> <span style="color:#ededed">${node.soil_composition}</span></div>
          </div>
        </div>
      `

      // 1. GeoJSON Susceptibility Zone Polygons
      const geojson = buildCorridorZoneGeoJson(node)
      const zoneGeoLayer = L.geoJSON(geojson, {
        style: (feature) => {
          const tier = feature.properties.zoneTier
          const isCore = Boolean(feature.properties.isCore)
          const baseColor = RISK_COLORS[tier] || '#e5a93c'
          const baseOpacity = isCore
            ? escalated
              ? 0.48
              : 0.28
            : tier === 'High'
            ? escalated
              ? 0.28
              : 0.16
            : tier === 'Moderate'
            ? 0.1
            : 0.06
          return {
            color: baseColor,
            weight: isCore ? (isSelected ? 2 : 1.3) : 0.9,
            opacity: isCore ? 0.85 : 0.45,
            fillColor: baseColor,
            fillOpacity: baseOpacity,
            className: isCore && escalated ? 'zone-escalated-pulse' : '',
          }
        },
        onEachFeature: (feature, layer) => {
          layer.bindPopup(popupHtml, { className: 'terraguard-popup' })
          layer.on('click', () => onSelectNode(node.node_id))
        },
      })
      zoneGeoLayer.addTo(zonesLayer)

      // 2. Drainage & Slope Contours overlay
      const drainageLines = buildDrainageLines(node)
      drainageLines.forEach((coords) => {
        L.polyline(coords, {
          color: '#60a5fa',
          weight: 1.2,
          opacity: 0.55,
          dashArray: '4 4',
        }).addTo(drainageLayer)
      })

      const slopeBadge = L.divIcon({
        className: 'slope-grade-badge',
        html: `<div style="background:rgba(15,15,16,0.88);border:1px solid rgba(96,165,250,0.35);color:#93c5fd;font-family:'IBM Plex Mono',monospace;font-size:10px;padding:1px 5px;border-radius:4px;white-space:nowrap">${node.slope_angle_deg}° · D:${node.drainage_density_km_km2}</div>`,
        iconSize: [78, 18],
        iconAnchor: [-10, -8],
      })
      L.marker([node.latitude, node.longitude], { icon: slopeBadge, interactive: false }).addTo(
        drainageLayer
      )

      // 3. Corridor sensor node marker
      const marker = L.circleMarker([node.latitude, node.longitude], {
        radius: isSelected ? 8.5 : 6,
        color: isSelected ? '#ededed' : markerColor,
        weight: isSelected ? 2.5 : 1.5,
        fillColor: markerColor,
        fillOpacity: 0.95,
      })

      marker.bindPopup(popupHtml, { className: 'terraguard-popup' })
      marker.bindTooltip(
        `<div style="font-size:12px;line-height:1.45;font-family:'IBM Plex Sans',sans-serif">
          <div style="font-weight:500">${node.name.split(' — ')[0]}</div>
          <div style="opacity:0.75;font-family:'IBM Plex Mono',monospace;font-size:11px">${node.node_id} &middot; Susc ${ltScore} &middot; Prob ${stProb}%</div>
        </div>`,
        { direction: 'top' }
      )
      marker.on('click', () => onSelectNode(node.node_id))
      marker.addTo(markersLayer)
    })
  }, [nodes, selectedNodeId, onSelectNode])

  const layerPill = (active, accentHex, label, onClick, suffix = '') => (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
        active
          ? 'border-[#ededed]/25 bg-[#232325] text-[#ededed]'
          : 'border-[#ededed]/[0.08] bg-[#141415] text-[#85858b] hover:text-[#ededed]'
      }`}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: active ? accentHex : '#85858b' }}
      />
      <span>{label}</span>
      {suffix && <span className="text-[10px] text-[#85858b]">({suffix})</span>}
    </button>
  )

  return (
    <div className="space-y-2.5">
      {/* Interactive Geospatial & Live Meteorological Layer Toggles */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {layerPill(showZones, '#e07b39', 'Susceptibility Zones', () => setShowZones((v) => !v))}
        {layerPill(showDrainage, '#60a5fa', 'Drainage & Slope', () => setShowDrainage((v) => !v))}
        {layerPill(
          showRadar,
          '#38bdf8',
          'Live Rain Radar',
          () => setShowRadar((v) => !v),
          radarStatus
        )}
        {layerPill(showImerg, '#a78bfa', 'NASA GPM Rain', () => setShowImerg((v) => !v))}
        {layerPill(showViirs, '#ededed', 'NASA VIIRS Clouds', () => setShowViirs((v) => !v))}
        {layerPill(showWind, '#4cc38a', 'Wind Vectors', () => setShowWind((v) => !v))}
      </div>

      <div className="relative h-80 w-full overflow-hidden rounded-xl border border-[#ededed]/[0.08] bg-[#0f0f10]">
        <div ref={containerRef} className="h-full w-full" />
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 rounded-lg border border-[#ededed]/[0.08] bg-[#141415]/90 px-3 py-1.5 text-xs text-[#a1a1a6] backdrop-blur-sm">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#4cc38a]" />
            Low
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#e5a93c]" />
            Moderate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#e07b39]" />
            High
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#e5484d]" />
            Very High / Critical
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7aa2f7]" />
            Fault
          </span>
        </div>
      </div>
    </div>
  )
}
