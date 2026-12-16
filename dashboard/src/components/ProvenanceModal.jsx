import React from 'react'
import { BookOpen, Database, Layers, ShieldAlert, X } from 'lucide-react'

const SOURCES = [
  {
    code: 'GSI (NLSM)',
    title: 'Geological Survey of India — National Landslide Susceptibility Mapping',
    role: 'Static Long-Term Susceptibility baseline (High / Very High NER susceptibility polygons, lithology, and historical landslide inventory context).',
    scope: 'Aizawl (NH-54), Cherrapunji (NH-40), Gangtok (NH-10), Shillong Peripherals (NH-6).',
  },
  {
    code: 'IMD (Rainfall Thresholds)',
    title: 'India Meteorological Department — NER Rainfall Thresholds',
    role: 'Short-Term Trigger Probability calibration using 24-hour cumulative rainfall budgets (110–180 mm/24h corridor thresholds) and hourly monsoon intensity.',
    scope: 'Used alongside soil moisture saturation and slope tilt/vibration sensors.',
  },
  {
    code: 'ISRO NRSC (Bhuvan)',
    title: 'ISRO National Remote Sensing Centre — Bhuvan Geospatial & DEM',
    role: 'Cartosat Digital Elevation Model (DEM) elevation, terrain slope angles (34°–41°), and vector drainage density (3.2–4.1 km/km²) for spatial corridor characterization.',
    scope: 'Rendered via keyless Esri/Leaflet geospatial overlays & Three.js cutaway.',
  },
  {
    code: 'NDMA Guidelines (2024)',
    title: 'National Disaster Management Authority — Landslide Management Guidelines (2024)',
    role: 'Color-coded advisory tiers (Green: Watch, Yellow: Be Aware, Orange: Be Prepared, Red: Take Action - Evacuate) and structured authority routing.',
    scope: 'SDMA Control Room, District Administration (DDMA), and Local Emergency Response Teams.',
  },
  {
    code: 'Open-Meteo (CC BY 4.0)',
    title: 'Open-Meteo Free Meteorological API — Live NER Weather & Soil Moisture',
    role: 'Zero-API-key live hourly precipitation, 24h cumulative rainfall, volumetric soil moisture (0–9 cm), temperature, humidity, cloud cover, and 5×5 regional NER wind vectors.',
    scope: '5-minute TTL cache with automatic offline seasonal fallback.',
  },
  {
    code: 'NASA GIBS / GPM IMERG',
    title: 'NASA Global Imagery Browse Services — GPM IMERG Rain & VIIRS True-Color Clouds',
    role: 'Satellite precipitation rate (IMERG) and VIIRS SNPP true-color cloud reflectance map overlays for regional monsoon storm context.',
    scope: 'Keyless WMTS tile layers over Northeast India.',
  },
  {
    code: 'RainViewer',
    title: 'RainViewer Public Weather Radar Tile Feed',
    role: 'Near-real-time precipitation radar mosaic overlay on the Leaflet corridor map.',
    scope: 'Keyless public radar frames with graceful offline tile fallback.',
  },
]

export default function ProvenanceModal({ open, onClose, modelInfo }) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Datasets and Methodology"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#ededed]/[0.12] bg-[#141415] p-6 text-[#ededed] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#ededed]/[0.08] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-[#a1a1a6]">
              <BookOpen className="h-3.5 w-3.5 text-[#4cc38a]" />
              <span>SCIENTIFIC FOUNDATION &amp; DATA PROVENANCE</span>
            </div>
            <h2 className="mt-1 text-lg font-medium text-[#ededed]">
              TerraGuard AI — Datasets &amp; Dual-Component Methodology
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] text-[#a1a1a6] hover:text-[#ededed]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {SOURCES.map((src) => (
            <div
              key={src.code}
              className="rounded-xl border border-[#ededed]/[0.08] bg-[#19191b] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded border border-[#ededed]/[0.1] bg-[#232325] px-2 py-0.5 font-mono text-xs text-[#ededed]">
                  {src.code}
                </span>
                <span className="font-mono text-[11px] text-[#85858b]">{src.scope}</span>
              </div>
              <h3 className="mt-2 text-sm font-medium text-[#ededed]">{src.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#a1a1a6]">{src.role}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#19191b] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#ededed]">
              <Layers className="h-3.5 w-3.5 text-[#60a5fa]" />
              <span>Dual-Component AI Architecture</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1a6]">
              Combines static <strong>Long-Term Susceptibility</strong> (slope, drainage density,
              soil/lithology, GSI NLSM) with dynamic <strong>Short-Term Trigger Probability</strong>{' '}
              (rainfall intensity, 24h IMD ratio, soil saturation, tilt/vibration, RandomForest +
              IsolationForest anomaly detection).
            </p>
          </div>

          <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#19191b] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#ededed]">
              <Database className="h-3.5 w-3.5 text-[#4cc38a]" />
              <span>Zero-API-Key Local Operation</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1a6]">
              Runs 100% locally with FastAPI + SQLite, scikit-learn, Esri/Leaflet keyless map tiles,
              Three.js WebGL slope cutaway, Web Audio chime, native Web Push notifications, and
              simulated GSM SMS dispatch.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-[#e5a93c]/30 bg-[#19191b] p-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#e5a93c]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Prototype Calibration Boundaries &amp; Academic Disclaimer</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1a6]">
            {modelInfo?.calibration_disclaimer ||
              'TerraGuard AI is an undergraduate Design Engineering decision-support prototype calibrated on deterministic, physics-informed geotechnical profiles and historical NER threshold replays. It is not a certified operational disaster-warning system and does not predict the exact time or location of landslides.'}
          </p>
        </div>
      </div>
    </div>
  )
}
