import React, { useEffect, useRef } from 'react'
import L from 'leaflet'

const RISK_COLORS = {
  Low: '#4cc38a',
  Moderate: '#e5a93c',
  High: '#e07b39',
  Critical: '#e5484d',
  FAULT: '#7aa2f7',
}

export default function NerMap({ nodes, selectedNodeId, onSelectNode }) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef({})

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: [25.45, 91.2],
      zoom: 6,
      zoomControl: true,
    })

    const darkEnglish = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri',
          maxZoom: 16,
        }
      ),
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 16,
        }
      ),
    ])

    const satelliteEnglish = L.layerGroup([
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri',
          maxZoom: 18,
        }
      ),
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
        }
      ),
    ])

    const topoEnglish = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 18,
      }
    )

    darkEnglish.addTo(map)
    L.control
      .layers(
        {
          'Dark minimal': darkEnglish,
          'Satellite': satelliteEnglish,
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
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    Object.values(markersRef.current).forEach((layer) => layer.remove())
    markersRef.current = {}

    nodes.forEach((node) => {
      const isFault = node.latest_health?.status === 'FAULT'
      const level = isFault ? 'FAULT' : node.latest_risk?.risk_level || 'Low'
      const color = RISK_COLORS[level] || RISK_COLORS.Low
      const isSelected = node.node_id === selectedNodeId

      const marker = L.circleMarker([node.latitude, node.longitude], {
        radius: isSelected ? 10 : 7,
        color: isSelected ? '#ededed' : color,
        weight: isSelected ? 2.5 : 1.5,
        fillColor: color,
        fillOpacity: 0.9,
      }).addTo(map)

      marker.bindTooltip(
        `<div style="font-size:12px;line-height:1.45;font-family:'IBM Plex Sans',sans-serif">
          <div style="font-weight:500">${node.name}</div>
          <div style="opacity:0.75;font-family:'IBM Plex Mono',monospace;font-size:11px">${node.node_id} &middot; ${node.elevation_m} m</div>
          <div style="margin-top:2px">${isFault ? 'Sensor fault' : level + ' risk'}</div>
        </div>`,
        { direction: 'top' }
      )

      marker.on('click', () => onSelectNode(node.node_id))
      markersRef.current[node.node_id] = marker
    })
  }, [nodes, selectedNodeId, onSelectNode])

  return (
    <div className="relative h-80 w-full overflow-hidden rounded-xl border border-[#ededed]/[0.08] bg-[#0f0f10]">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 rounded-lg border border-[#ededed]/[0.08] bg-[#141415]/90 px-3 py-1.5 text-xs text-[#a1a1a6] backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#4cc38a]" />
          Low
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#e5a93c]" />
          Moderate
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#e07b39]" />
          High
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" />
          Critical
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#7aa2f7]" />
          Fault
        </span>
      </div>
    </div>
  )
}
