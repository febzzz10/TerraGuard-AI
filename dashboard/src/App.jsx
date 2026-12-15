import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Globe, Menu, Volume2, VolumeX, X } from 'lucide-react'
import NerMap from './components/NerMap.jsx'
import SlopeCrossSection from './components/SlopeCrossSection.jsx'
import TelemetryCharts from './components/TelemetryCharts.jsx'
import { playAckTick, playCriticalChime } from './utils/audioAlert.js'

const API_BASE = import.meta.env.VITE_API_URL || ''

const RISK_META = {
  Low: { dot: 'bg-[#4cc38a]', text: 'text-[#4cc38a]', hex: '#4cc38a' },
  Moderate: { dot: 'bg-[#e5a93c]', text: 'text-[#e5a93c]', hex: '#e5a93c' },
  High: { dot: 'bg-[#e07b39]', text: 'text-[#e07b39]', hex: '#e07b39' },
  Critical: { dot: 'bg-[#e5484d]', text: 'text-[#e5484d]', hex: '#e5484d' },
  FAULT: { dot: 'bg-[#7aa2f7]', text: 'text-[#7aa2f7]', hex: '#7aa2f7' },
}

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'as', label: 'অসমীয়া' },
  { code: 'mizo', label: 'Mizo' },
  { code: 'khasi', label: 'Khasi' },
]

const SCENARIOS = [
  { id: 'normal', label: 'Normal baseline' },
  { id: 'monsoon_ramp', label: 'Monsoon ramp' },
  { id: 'critical_tilt', label: 'Critical tilt' },
  { id: 'sensor_fault', label: 'Sensor fault' },
  { id: 'offline_recovery', label: 'Offline recovery' },
]

const SENSOR_LABELS = {
  rainfall_mm_hr: 'Rainfall gauge',
  soil_moisture_pct: 'Soil moisture probe',
  tilt_deg: 'Inclinometer (tilt)',
  vibration_g: 'Vibration sensor',
  temperature_c: 'Ambient temperature',
  humidity_pct: 'Relative humidity',
  battery_v: 'Battery monitor',
}

function formatNum(val, digits = 1) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—'
  return Number(val).toFixed(digits)
}

function AnimatedNumber({ value, digits = 1 }) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      setDisplay(null)
      prevRef.current = null
      return
    }
    const target = Number(value)
    const startVal = prevRef.current === null || prevRef.current === undefined ? target : Number(prevRef.current)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (reduced || Math.abs(target - startVal) < 0.001) {
      setDisplay(target)
      prevRef.current = target
      return
    }

    const duration = 320
    const startTime = performance.now()
    let rafId = 0

    const tick = (now) => {
      const p = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(startVal + (target - startVal) * eased)
      if (p < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        prevRef.current = target
      }
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [value])

  return <>{formatNum(display, digits)}</>
}

export default function App() {
  const [nodes, setNodes] = useState([])
  const [selectedNodeId, setSelectedNodeId] = useState('NER-MZ-01')
  const [history, setHistory] = useState([])
  const [alerts, setAlerts] = useState([])
  const [safetyActions, setSafetyActions] = useState({})
  const [modelInfo, setModelInfo] = useState(null)
  const [lang, setLang] = useState('en')
  const [wsConnected, setWsConnected] = useState(false)
  const [busyScenario, setBusyScenario] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(false)
  const prevRiskRef = useRef({})

  const selectCorridor = useCallback((nextId) => {
    if (nextId === selectedNodeId) return
    const update = () => {
      setSelectedNodeId(nextId)
      setMobileMenuOpen(false)
    }
    if (typeof document !== 'undefined' && typeof document.startViewTransition === 'function') {
      document.startViewTransition(update)
    } else {
      update()
    }
  }, [selectedNodeId])

  const fetchAll = useCallback(async (activeNodeId) => {
    try {
      const [nodesRes, alertsRes] = await Promise.all([
        fetch(`${API_BASE}/api/nodes`),
        fetch(`${API_BASE}/api/alerts?limit=30`),
      ])
      if (!nodesRes.ok) throw new Error('Backend API unreachable')
      const nodesData = await nodesRes.json()
      const alertsData = await alertsRes.json()

      // Opt-in audio alert ONLY on transition into Critical
      if (soundEnabled) {
        nodesData.forEach((n) => {
          const prev = prevRiskRef.current[n.node_id]
          const curr = n.latest_risk?.risk_level
          if (prev && prev !== 'Critical' && curr === 'Critical') {
            playCriticalChime()
          }
          prevRiskRef.current[n.node_id] = curr
        })
      } else {
        nodesData.forEach((n) => {
          prevRiskRef.current[n.node_id] = n.latest_risk?.risk_level
        })
      }

      setNodes(nodesData)
      setAlerts(alertsData)
      setErrorMsg('')

      const targetId = activeNodeId || nodesData[0]?.node_id
      if (targetId) {
        const histRes = await fetch(`${API_BASE}/api/nodes/${targetId}/telemetry?limit=50`)
        if (histRes.ok) {
          setHistory(await histRes.json())
        }
      }
    } catch {
      setErrorMsg('Backend unreachable on port 8000 — start FastAPI with uvicorn')
    }
  }, [soundEnabled])

  useEffect(() => {
    fetchAll(selectedNodeId)
    fetch(`${API_BASE}/api/safety-actions`)
      .then((r) => (r.ok ? r.json() : {}))
      .then(setSafetyActions)
      .catch(() => {})
    fetch(`${API_BASE}/api/model/info`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setModelInfo)
      .catch(() => {})
  }, [fetchAll, selectedNodeId])

  useEffect(() => {
    const interval = setInterval(() => fetchAll(selectedNodeId), 4000)
    return () => clearInterval(interval)
  }, [fetchAll, selectedNodeId])

  const selectedNodeIdRef = useRef(selectedNodeId)
  const fetchAllRef = useRef(fetchAll)

  useEffect(() => {
    selectedNodeIdRef.current = selectedNodeId
  }, [selectedNodeId])

  useEffect(() => {
    fetchAllRef.current = fetchAll
  }, [fetchAll])

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const wsUrl = API_BASE
      ? API_BASE.replace(/^http/, 'ws') + '/ws/live'
      : `${proto}://${window.location.host}/ws/live`

    let ws
    let reconnectTimer = null
    let disposed = false

    const connect = () => {
      if (disposed) return
      try {
        ws = new WebSocket(wsUrl)
        ws.onopen = () => setWsConnected(true)
        ws.onclose = () => {
          setWsConnected(false)
          if (!disposed) {
            reconnectTimer = setTimeout(connect, 3000)
          }
        }
        ws.onerror = () => {
          setWsConnected(false)
        }
        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data)
            if (payload?.event === 'ping' || payload?.event === 'connected') return
          } catch {
            // Non-JSON payload: fall through to refresh
          }
          fetchAllRef.current(selectedNodeIdRef.current)
        }
      } catch {
        setWsConnected(false)
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 3000)
        }
      }
    }

    connect()

    return () => {
      disposed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (ws) ws.close()
    }
  }, [])

  // Keyboard shortcuts: 1 / 2 / 3 switch corridors, M toggles audio alert
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.metaKey || e.ctrlKey || e.altKey) {
        return
      }
      if (e.key === '1' && nodes[0]) selectCorridor(nodes[0].node_id)
      if (e.key === '2' && nodes[1]) selectCorridor(nodes[1].node_id)
      if (e.key === '3' && nodes[2]) selectCorridor(nodes[2].node_id)
      if (e.key.toLowerCase() === 'm') setSoundEnabled((v) => !v)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [nodes, selectCorridor])

  const selectedNode = useMemo(
    () => nodes.find((n) => n.node_id === selectedNodeId) || nodes[0] || null,
    [nodes, selectedNodeId]
  )

  const handleTriggerScenario = async (scenarioId) => {
    if (!selectedNode) return
    setBusyScenario(scenarioId)
    try {
      await fetch(`${API_BASE}/api/simulate/${selectedNode.node_id}/${scenarioId}`, {
        method: 'POST',
      })
      await fetchAll(selectedNode.node_id)
    } finally {
      setBusyScenario(null)
    }
  }

  const handleAcknowledge = async (alertId) => {
    if (soundEnabled) playAckTick()
    await fetch(`${API_BASE}/api/alerts/${alertId}/ack`, { method: 'POST' })
    await fetchAll(selectedNodeId)
  }

  const latest = selectedNode?.latest_telemetry
  const risk = selectedNode?.latest_risk
  const health = selectedNode?.latest_health
  const isFault = health?.status === 'FAULT'
  const riskLevel = risk?.risk_level || 'Low'
  const activeKey = isFault ? 'FAULT' : riskLevel
  const riskVisual = RISK_META[activeKey] || RISK_META.Low
  const currentSafety = safetyActions?.[lang]?.[riskLevel] || safetyActions?.en?.[riskLevel]

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        {/* Corridor navigation with keyboard keycaps */}
        <div>
          <p className="mb-2 px-2 text-xs text-[#85858b]">Monitored corridors</p>
          <div className="space-y-1">
            {nodes.map((node, idx) => {
              const nFault = node.latest_health?.status === 'FAULT'
              const nRisk = node.latest_risk?.risk_level || 'Low'
              const nMeta = RISK_META[nFault ? 'FAULT' : nRisk] || RISK_META.Low
              const selected = node.node_id === selectedNode?.node_id

              return (
                <button
                  key={node.node_id}
                  onClick={() => selectCorridor(node.node_id)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ededed]/40 ${
                    selected
                      ? 'active-row-highlight bg-[#232325] text-[#ededed]'
                      : 'text-[#a1a1a6] hover:bg-[#19191b] hover:text-[#ededed]'
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${nMeta.dot}`} />
                      <span className="truncate text-sm font-medium">{node.name.split(' — ')[0]}</span>
                    </div>
                    <div className="mt-0.5 pl-3.5 font-mono text-xs text-[#85858b]">
                      {node.node_id} &middot; {node.state}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`font-mono text-xs ${nMeta.text}`}>
                      {nFault ? 'Fault' : nRisk}
                    </span>
                    <kbd className="hidden rounded border border-[#ededed]/[0.08] bg-[#141415] px-1.5 py-0.5 font-mono text-[10px] text-[#85858b] lg:inline-block">
                      {idx + 1}
                    </kbd>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Scenario simulation controls */}
        <div>
          <p className="mb-2 px-2 text-xs text-[#85858b]">Virtual-sensor simulator</p>
          <div className="space-y-1">
            {SCENARIOS.map((sc) => {
              const running = busyScenario === sc.id
              return (
                <button
                  key={sc.id}
                  disabled={busyScenario !== null}
                  onClick={() => handleTriggerScenario(sc.id)}
                  className={`flex h-9 w-full items-center justify-between rounded-lg border px-3 text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ededed]/40 ${
                    running
                      ? 'border-[#ededed] bg-[#ededed] text-[#141415]'
                      : 'border-[#ededed]/[0.08] bg-[#19191b] text-[#ededed] hover:bg-[#232325]'
                  }`}
                >
                  <span>{sc.label}</span>
                  <span className="font-mono text-[11px] text-[#85858b]">
                    {running ? 'Running' : 'Run'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Model transparency footnote */}
      {modelInfo && (
        <div className="mt-6 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3">
          <p className="text-xs font-medium text-[#ededed]">Hybrid risk engine</p>
          <p className="mt-1 font-mono text-[11px] leading-relaxed text-[#85858b]">
            {modelInfo.sklearn_active ? 'Rules + RandomForest + IsolationForest' : 'Rules + Fallback scorer'}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[#85858b]">
            Decision-support prototype calibrated on synthetic geotechnical profiles; not an operational warning service.
          </p>
        </div>
      )}
    </div>
  )

  return (
    <div className="flex min-h-screen flex-col bg-[#141415] text-[#ededed]">
      {/* Top Bar (56px) */}
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between border-b border-[#ededed]/[0.08] bg-[#0f0f10]/95 px-4 backdrop-blur-sm lg:px-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] text-[#a1a1a6] lg:hidden"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Menu className="h-4 w-4" strokeWidth={1.5} />}
          </button>

          <div className="flex items-center gap-2.5">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M2 14.5L7.5 4.5L11 10.5L13 7.5L16 14.5H2Z" stroke="#ededed" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            <span className="text-base font-medium tracking-tight text-[#ededed]">TerraGuard AI</span>
            <span className="hidden text-xs text-[#85858b] sm:inline">Northeast India slope monitor</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Opt-in Critical Audio Alert Toggle */}
          <button
            onClick={() => setSoundEnabled((v) => !v)}
            title="Toggle opt-in critical alert chime (shortcut: M)"
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ededed]/40 ${
              soundEnabled
                ? 'border-[#ededed]/20 bg-[#232325] text-[#ededed]'
                : 'border-[#ededed]/[0.08] bg-[#19191b] text-[#85858b] hover:text-[#ededed]'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} /> : <VolumeX className="h-3.5 w-3.5" strokeWidth={1.5} />}
            <span className="hidden sm:inline">{soundEnabled ? 'Chime on' : 'Muted'}</span>
          </button>

          <div className="flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-2.5 text-xs text-[#a1a1a6]">
            <Globe className="h-3.5 w-3.5 text-[#85858b]" strokeWidth={1.5} />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="bg-transparent text-[#ededed] focus:outline-none"
              aria-label="Alert language"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} className="bg-[#19191b] text-[#ededed]">
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-3 text-xs text-[#a1a1a6]">
            <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-[#4cc38a]' : 'bg-[#e5a93c]'}`} />
            <span>{wsConnected ? 'Live stream' : 'Polling'}</span>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="border-b border-[#ededed]/[0.08] bg-[#0f0f10] lg:hidden">
          {sidebarContent}
        </div>
      )}

      {/* App Shell: Left Rail (272px) + Fluid Workspace */}
      <div className="flex flex-1">
        <aside className="hidden w-[272px] shrink-0 border-r border-[#ededed]/[0.08] bg-[#0f0f10] lg:block">
          <div className="sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto">
            {sidebarContent}
          </div>
        </aside>

        <main
          className="enter-once mx-auto w-full max-w-[1520px] flex-1 space-y-6 p-4 lg:p-6"
          style={{ viewTransitionName: 'corridor-stage' }}
        >
          {errorMsg && (
            <div className="rounded-xl border border-[#e5484d]/30 bg-[#19191b] px-4 py-3 text-sm text-[#e5484d]">
              {errorMsg}
            </div>
          )}

          {/* Selected Corridor Context Header */}
          {selectedNode && (
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className={`h-2 w-2 rounded-full ${riskVisual.dot}`} />
                  <h1 className="text-2xl font-medium text-[#ededed]">{selectedNode.name}</h1>
                  <span className="font-mono text-xs text-[#85858b]">{selectedNode.node_id}</span>
                </div>
                <p className="mt-1 text-sm text-[#a1a1a6]">
                  {selectedNode.corridor} &middot; {selectedNode.state} &middot; Elevation{' '}
                  <span className="font-mono tabular-nums">{selectedNode.elevation_m} m</span> &middot; GSI susceptibility:{' '}
                  {selectedNode.static_susceptibility}
                </p>
              </div>

              {latest?.edge_alarm_active && (
                <div className="flex items-center gap-2 rounded-lg border border-[#e5484d]/40 bg-[#19191b] px-3 py-1.5 text-xs font-medium text-[#e5484d]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" />
                  Local edge alarm active
                </div>
              )}
            </div>
          )}

          {/* 4 Primary Instrument Stat Cards with Animated Roll-Up & @property Threshold Gauge */}
          {latest && (
            <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <StatCard
                label="Rainfall intensity"
                value={latest.rainfall_mm_hr}
                digits={1}
                unit="mm/hr"
                meta="High threshold 40 mm/hr"
                pct={Math.min(100, ((latest.rainfall_mm_hr || 0) / 80) * 100)}
                color={latest.rainfall_mm_hr >= 40 ? '#e07b39' : '#60a5fa'}
                fault={health?.sensor_states?.rainfall_mm_hr === 'FAULT'}
              />
              <StatCard
                label="Soil moisture"
                value={latest.soil_moisture_pct}
                digits={1}
                unit="%"
                meta="Saturation 75%"
                pct={Math.min(100, Math.max(0, latest.soil_moisture_pct || 0))}
                color={latest.soil_moisture_pct >= 75 ? '#e07b39' : '#4cc38a'}
                fault={health?.sensor_states?.soil_moisture_pct === 'FAULT'}
              />
              <StatCard
                label="Slope inclination"
                value={latest.tilt_deg}
                digits={2}
                unit="°"
                meta="Critical 3.80°"
                pct={Math.min(100, ((latest.tilt_deg || 0) / 5) * 100)}
                color={latest.tilt_deg >= 3.8 ? '#e5484d' : latest.tilt_deg >= 2.2 ? '#e5a93c' : '#4cc38a'}
                fault={health?.sensor_states?.tilt_deg === 'FAULT'}
              />
              <StatCard
                label="Ground vibration"
                value={latest.vibration_g}
                digits={2}
                unit="g"
                meta="Critical 0.65 g"
                pct={Math.min(100, ((latest.vibration_g || 0) / 1.0) * 100)}
                color={latest.vibration_g >= 0.65 ? '#e5484d' : '#a1a1a6'}
                fault={health?.sensor_states?.vibration_g === 'FAULT'}
              />
            </section>
          )}

          {/* Spatial Row: Live Slope Cutaway + NER Map on Left, Explainable Risk & Safety on Right */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="space-y-6 xl:col-span-7">
              <SlopeCrossSection
                node={selectedNode}
                telemetry={latest}
                risk={risk}
                health={health}
              />

              <div className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="text-sm font-medium text-[#ededed]">Northeast India corridor map</h2>
                  <span className="font-mono text-xs text-[#85858b]">{nodes.length} active nodes</span>
                </div>
                <NerMap
                  nodes={nodes}
                  selectedNodeId={selectedNode?.node_id}
                  onSelectNode={selectCorridor}
                />
              </div>
            </div>

            <div className="flex flex-col gap-6 xl:col-span-5">
              {/* Explainable Risk Assessment (clean hairline, zero border-left ban) */}
              <div className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${riskVisual.dot}`} />
                    <h2 className={`text-lg font-medium ${riskVisual.text}`}>
                      {isFault ? 'Sensor fault — scoring paused' : `${riskLevel} landslide risk`}
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-2xl font-medium tabular-nums text-[#ededed]">
                      <AnimatedNumber value={risk?.risk_score ?? 0} digits={1} />
                    </span>
                    <span className="ml-1 font-mono text-xs text-[#85858b]">/ 100</span>
                  </div>
                </div>

                {/* Smooth @property risk score meter */}
                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[#232325]">
                  <div
                    className="gauge-bar h-full rounded-full"
                    style={{
                      '--gauge-pct': `${Math.min(100, risk?.risk_score ?? 0)}%`,
                      backgroundColor: riskVisual.hex,
                    }}
                  />
                </div>

                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-y border-[#ededed]/[0.08] py-2.5 font-mono text-xs text-[#a1a1a6]">
                  <span>Rule: {risk?.rule_level || 'Low'}</span>
                  <span>
                    ML: {risk?.ml_predicted_level || 'Low'} ({Math.round((risk?.ml_confidence || 0) * 100)}%)
                  </span>
                  <span>Anomaly: {risk?.anomaly_detected ? 'Detected' : 'None'}</span>
                </div>

                <ul className="mt-3 space-y-2 text-sm text-[#a1a1a6]">
                  {(risk?.reason_codes || ['Awaiting telemetry']).map((code, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#85858b]" />
                      <span>{code}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Multilingual Safety Actions */}
              <div className="flex-1 rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-medium text-[#ededed]">Recommended safety actions</h3>
                  <span className="font-mono text-xs text-[#85858b]">
                    {LANGUAGES.find((l) => l.code === lang)?.label}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#a1a1a6]">
                  {currentSafety?.label || 'Routine monitoring'}
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-[#a1a1a6]">
                  {(currentSafety?.actions || []).map((act, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#85858b]" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Primary Wide Chart (2/3) + Sensor Health Rail (1/3) */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <TelemetryCharts history={history} nodeName={selectedNode?.name || 'Corridor'} />
            </div>

            <div className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5 xl:col-span-4">
              <div className="mb-4 flex items-baseline justify-between">
                <h3 className="text-sm font-medium text-[#ededed]">Node &amp; sensor health</h3>
                <span className="font-mono text-xs text-[#85858b]">
                  {selectedNode?.connectivity || 'OFFLINE'}
                </span>
              </div>

              {latest && (
                <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3 font-mono text-xs">
                  <div>
                    <div className="text-[#85858b]">Temp / Humidity</div>
                    <div className="mt-0.5 tabular-nums text-[#ededed]">
                      {formatNum(latest.temperature_c, 1)}°C / {formatNum(latest.humidity_pct, 0)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[#85858b]">Battery / RSSI</div>
                    <div className="mt-0.5 tabular-nums text-[#ededed]">
                      {formatNum(latest.battery_v, 2)}V / {latest.rssi_dbm ?? '—'} dBm
                    </div>
                  </div>
                </div>
              )}

              <div className="divide-y divide-[#ededed]/[0.06]">
                {Object.entries(SENSOR_LABELS).map(([key, label]) => {
                  const st = health?.sensor_states?.[key] || 'OK'
                  const faulty = st === 'FAULT'
                  return (
                    <div key={key} className="flex h-9 items-center justify-between text-xs">
                      <span className="text-[#a1a1a6]">{label}</span>
                      <span className="flex items-center gap-1.5 font-mono">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            faulty ? 'bg-[#7aa2f7]' : 'bg-[#4cc38a]'
                          }`}
                        />
                        <span className={faulty ? 'text-[#7aa2f7]' : 'text-[#a1a1a6]'}>
                          {faulty ? 'Fault' : 'Normal'}
                        </span>
                      </span>
                    </div>
                  )
                })}
                <div className="flex h-9 items-center justify-between text-xs">
                  <span className="text-[#a1a1a6]">Offline buffer sync</span>
                  <span className="font-mono text-[#a1a1a6]">
                    {latest?.buffered_offline ? 'Synced batch' : 'Real-time'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Alert Dispatch Log */}
          <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
            <div className="mb-4 flex items-baseline justify-between">
              <h3 className="text-sm font-medium text-[#ededed]">Alert dispatch log</h3>
              <span className="font-mono text-xs text-[#85858b]">{alerts.length} recorded</span>
            </div>

            {alerts.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#85858b]">
                No alerts recorded. Run a scenario in the simulator rail to inspect alert generation.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#ededed]/[0.08] text-xs font-normal text-[#85858b]">
                    <tr>
                      <th className="pb-2.5 pr-4 font-normal">Time</th>
                      <th className="pb-2.5 pr-4 font-normal">Node</th>
                      <th className="pb-2.5 pr-4 font-normal">Severity</th>
                      <th className="pb-2.5 pr-4 font-normal">Summary</th>
                      <th className="pb-2.5 text-right font-normal">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ededed]/[0.06]">
                    {alerts.map((a) => {
                      const key = a.alert_type === 'SENSOR_FAULT' ? 'FAULT' : a.severity
                      const meta = RISK_META[key] || RISK_META.Moderate
                      return (
                        <tr key={a.id} className="hover:bg-[#232325]/50">
                          <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs tabular-nums text-[#85858b]">
                            {new Date(a.created_at).toLocaleTimeString([], { hour12: false })}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs text-[#ededed]">
                            {a.node_id}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 text-xs">
                            <span className="inline-flex items-center gap-1.5">
                              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                              <span className={meta.text}>
                                {a.alert_type === 'SENSOR_FAULT' ? 'Sensor fault' : a.severity}
                              </span>
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-xs text-[#a1a1a6]">{a.message}</td>
                          <td className="whitespace-nowrap py-3 text-right">
                            {a.acknowledged ? (
                              <span className="inline-flex items-center gap-1 font-mono text-xs text-[#85858b]">
                                <Check className="h-3.5 w-3.5 text-[#4cc38a]" strokeWidth={1.5} />
                                Acked
                              </span>
                            ) : (
                              <button
                                onClick={() => handleAcknowledge(a.id)}
                                className="rounded-md border border-[#ededed]/[0.08] bg-[#232325] px-2.5 py-1 text-xs text-[#ededed] transition-colors duration-150 hover:bg-[#2c2c2f] active:scale-[0.98]"
                              >
                                Acknowledge
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  )
}

function StatCard({ label, value, digits, unit, meta, pct, color, fault }) {
  return (
    <div className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-[#a1a1a6]">{label}</span>
        {fault && <span className="font-mono text-xs text-[#7aa2f7]">Fault</span>}
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="font-mono text-[28px] font-medium leading-none tabular-nums text-[#ededed]">
          <AnimatedNumber value={value} digits={digits} />
        </span>
        <span className="font-mono text-xs text-[#85858b]">{unit}</span>
      </div>
      <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[#232325]">
        <div
          className="gauge-bar h-full rounded-full"
          style={{
            '--gauge-pct': `${fault ? 0 : Math.min(100, Math.max(0, pct))}%`,
            backgroundColor: fault ? '#7aa2f7' : color,
          }}
        />
      </div>
      <div className="mt-2 font-mono text-xs text-[#85858b]">{meta}</div>
    </div>
  )
}
