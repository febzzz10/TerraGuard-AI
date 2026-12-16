import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  BellOff,
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  CloudRain,
  Droplets,
  Globe,
  History,
  Menu,
  MessageSquare,
  Radio,
  RefreshCw,
  Thermometer,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react'
import NerMap from './components/NerMap.jsx'
import SlopeCrossSection from './components/SlopeCrossSection.jsx'
import TelemetryCharts from './components/TelemetryCharts.jsx'
import PipelineBar from './components/PipelineBar.jsx'
import BacktestPanel from './components/BacktestPanel.jsx'
import ProvenanceModal from './components/ProvenanceModal.jsx'
import { playAckTick, playCriticalChime } from './utils/audioAlert.js'

const API_BASE = import.meta.env.VITE_API_URL || ''

const RISK_META = {
  Low: { dot: 'bg-[#4cc38a]', text: 'text-[#4cc38a]', hex: '#4cc38a' },
  Moderate: { dot: 'bg-[#e5a93c]', text: 'text-[#e5a93c]', hex: '#e5a93c' },
  High: { dot: 'bg-[#e07b39]', text: 'text-[#e07b39]', hex: '#e07b39' },
  Critical: { dot: 'bg-[#e5484d]', text: 'text-[#e5484d]', hex: '#e5484d' },
  FAULT: { dot: 'bg-[#7aa2f7]', text: 'text-[#7aa2f7]', hex: '#7aa2f7' },
}

const NDMA_BADGE = {
  Green: 'border-[#4cc38a]/35 bg-[#4cc38a]/10 text-[#4cc38a]',
  Yellow: 'border-[#e5a93c]/35 bg-[#e5a93c]/10 text-[#e5a93c]',
  Orange: 'border-[#e07b39]/35 bg-[#e07b39]/10 text-[#e07b39]',
  Red: 'border-[#e5484d]/40 bg-[#e5484d]/15 text-[#e5484d]',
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

function getSidebarCorridorLabel(node) {
  if (node.node_id === 'NER-ML-04') return 'Shillong'
  return node.name.split(' — ')[0]
}

const ALERT_TIER_PILL = {
  Critical: {
    label: 'RED · Critical',
    cls: 'border-[#e5484d]/40 bg-[#e5484d]/15 text-[#e5484d]',
  },
  High: {
    label: 'ORANGE · High',
    cls: 'border-[#e07b39]/35 bg-[#e07b39]/12 text-[#e07b39]',
  },
  Moderate: {
    label: 'YELLOW · Moderate',
    cls: 'border-[#e5a93c]/35 bg-[#e5a93c]/12 text-[#e5a93c]',
  },
  FAULT: {
    label: 'BLUE · Sensor Fault',
    cls: 'border-[#7aa2f7]/35 bg-[#7aa2f7]/12 text-[#7aa2f7]',
  },
}

const ALERT_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'corridor', label: 'Current corridor' },
  { id: 'high_critical', label: 'High / Critical' },
  { id: 'unacked', label: 'Unacked' },
]

function parseAlertMeta(alert) {
  const msg = alert.message || ''
  const sms = alert.sms_preview || ''
  const scoreMatch =
    msg.match(/(\d+(?:\.\d+)?)\s*\/\s*100/) || sms.match(/(\d+(?:\.\d+)?)\s*\/\s*100/)
  const suscMatch = msg.match(/Susc(?:eptibility)?\s+(\d+(?:\.\d+)?)/i)
  const probMatch =
    msg.match(/Prob\s+(\d+(?:\.\d+)?)%/i) || sms.match(/Prob:(\d+(?:\.\d+)?)%/i)

  const score = scoreMatch ? Math.round(Number(scoreMatch[1])) : null
  const susc = suscMatch ? Number(suscMatch[1]).toFixed(1) : null
  const prob = probMatch ? Number(probMatch[1]).toFixed(1) : null

  const primaryTrigger =
    (Array.isArray(alert.reason_codes) && alert.reason_codes[0]) ||
    msg.replace(/^\[[^\]]+\]\s*/, '').split('Primary trigger:').pop()?.trim() ||
    msg

  return { score, susc, prob, primaryTrigger }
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
    const startVal =
      prevRef.current === null || prevRef.current === undefined ? target : Number(prevRef.current)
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
  const [backtestProfiles, setBacktestProfiles] = useState([])
  const [activeBacktest, setActiveBacktest] = useState(null)
  const [busyBacktestId, setBusyBacktestId] = useState(null)
  const [provenanceOpen, setProvenanceOpen] = useState(false)
  const [dataMode, setDataMode] = useState('simulator')
  const [liveWeather, setLiveWeather] = useState(null)
  const [syncingWeather, setSyncingWeather] = useState(false)
  const [lang, setLang] = useState('en')
  const [wsConnected, setWsConnected] = useState(false)
  const [busyScenario, setBusyScenario] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [activePipelineStage, setActivePipelineStage] = useState('monitor')
  const [alertFilter, setAlertFilter] = useState('all')
  const [showAllAlerts, setShowAllAlerts] = useState(false)
  const [expandedAlertIds, setExpandedAlertIds] = useState(() => new Set())
  const alertAutoExpandedRef = useRef(false)
  const prevRiskRef = useRef({})
  const pipelineTimersRef = useRef([])

  const triggerPipelinePulse = useCallback((hasAlert = false) => {
    pipelineTimersRef.current.forEach((t) => clearTimeout(t))
    pipelineTimersRef.current = []
    setActivePipelineStage('monitor')
    pipelineTimersRef.current.push(setTimeout(() => setActivePipelineStage('analyze'), 260))
    pipelineTimersRef.current.push(setTimeout(() => setActivePipelineStage('estimate'), 520))
    if (hasAlert) {
      pipelineTimersRef.current.push(setTimeout(() => setActivePipelineStage('notify'), 780))
    }
  }, [])

  const togglePushNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return
    }
    if (pushEnabled) {
      setPushEnabled(false)
      return
    }
    if (Notification.permission === 'granted') {
      setPushEnabled(true)
      return
    }
    if (Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission()
      if (permission === 'granted') {
        setPushEnabled(true)
      }
    }
  }, [pushEnabled])

  const selectCorridor = useCallback(
    (nextId) => {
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
    },
    [selectedNodeId]
  )

  const fetchAll = useCallback(
    async (activeNodeId) => {
      try {
        const [nodesRes, alertsRes] = await Promise.all([
          fetch(`${API_BASE}/api/nodes`),
          fetch(`${API_BASE}/api/alerts?limit=30`),
        ])
        if (!nodesRes.ok) throw new Error('Backend API unreachable')
        const nodesData = await nodesRes.json()
        const alertsData = await alertsRes.json()

        // Opt-in audio chime & browser push ONLY on transition into Critical
        nodesData.forEach((n) => {
          const prev = prevRiskRef.current[n.node_id]
          const curr = n.latest_risk?.risk_level
          if (prev && prev !== 'Critical' && curr === 'Critical') {
            if (soundEnabled) playCriticalChime()
            if (
              pushEnabled &&
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              const prob = n.latest_risk?.short_term_probability?.probability_pct ?? 0
              new Notification(`TerraGuard AI — RED ALERT (${n.node_id})`, {
                body: `${n.name} reached CRITICAL risk (${n.latest_risk?.risk_score}/100 · Prob ${prob}%). NDMA Red: Take Action - Evacuate.`,
                tag: `terraguard-critical-${n.node_id}`,
              })
            }
          }
          prevRiskRef.current[n.node_id] = curr
        })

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
    },
    [soundEnabled, pushEnabled]
  )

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
    fetch(`${API_BASE}/api/validation/backtests`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setBacktestProfiles)
      .catch(() => {})
    fetch(`${API_BASE}/api/live-weather`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setLiveWeather(data)
      })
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
          let payload = null
          try {
            payload = JSON.parse(evt.data)
            if (payload?.event === 'ping' || payload?.event === 'connected') return
          } catch {
            // Non-JSON payload: fall through to refresh
          }
          triggerPipelinePulse(Boolean(payload?.alert))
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
  }, [triggerPipelinePulse])

  // Keyboard shortcuts: 1 / 2 / 3 / 4 switch corridors, M toggles audio alert
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase()
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return
      }
      if (e.key === '1' && nodes[0]) selectCorridor(nodes[0].node_id)
      if (e.key === '2' && nodes[1]) selectCorridor(nodes[1].node_id)
      if (e.key === '3' && nodes[2]) selectCorridor(nodes[2].node_id)
      if (e.key === '4' && nodes[3]) selectCorridor(nodes[3].node_id)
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
    setDataMode('simulator')
    setBusyScenario(scenarioId)
    triggerPipelinePulse(scenarioId !== 'normal')
    try {
      await fetch(`${API_BASE}/api/simulate/${selectedNode.node_id}/${scenarioId}`, {
        method: 'POST',
      })
      await fetchAll(selectedNode.node_id)
    } finally {
      setBusyScenario(null)
    }
  }

  const handleSyncLiveWeather = useCallback(
    async (refresh = true) => {
      setSyncingWeather(true)
      triggerPipelinePulse(false)
      try {
        const res = await fetch(
          `${API_BASE}/api/live-weather/sync?refresh=${refresh ? 'true' : 'false'}`,
          { method: 'POST' }
        )
        if (res.ok) {
          const data = await res.json()
          if (data.weather) setLiveWeather(data.weather)
          await fetchAll(selectedNodeId)
        }
      } finally {
        setSyncingWeather(false)
      }
    },
    [fetchAll, selectedNodeId, triggerPipelinePulse]
  )

  const handleSwitchMode = async (nextMode) => {
    setDataMode(nextMode)
    if (nextMode === 'live') {
      await handleSyncLiveWeather(true)
    }
  }

  const handleRunBacktest = async (eventId, targetNodeId) => {
    setBusyBacktestId(eventId)
    triggerPipelinePulse(true)
    try {
      if (targetNodeId) selectCorridor(targetNodeId)
      const res = await fetch(`${API_BASE}/api/validation/backtest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_id: eventId, ingest_to_live: false }),
      })
      if (res.ok) {
        const data = await res.json()
        setActiveBacktest(data)
        setMobileMenuOpen(false)
      }
    } finally {
      setBusyBacktestId(null)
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
  const ltSusc = risk?.long_term_susceptibility
  const stProb = risk?.short_term_probability
  const ndmaColor = risk?.ndma_color || 'Green'
  const ndmaAdvisory = risk?.ndma_advisory || 'Green: Watch'
  const recentNodeAlert = useMemo(
    () => alerts.find((a) => a.node_id === selectedNode?.node_id) || null,
    [alerts, selectedNode?.node_id]
  )
  const nodeShortNameById = useMemo(() => {
    const map = {}
    nodes.forEach((n) => {
      map[n.node_id] = getSidebarCorridorLabel(n)
    })
    return map
  }, [nodes])

  // Auto-expand ONLY the single most recent unacknowledged Critical alert on initial load
  useEffect(() => {
    if (alertAutoExpandedRef.current || alerts.length === 0) return
    const latestUnackedCritical = alerts.find(
      (a) => a.alert_type !== 'SENSOR_FAULT' && a.severity === 'Critical' && !a.acknowledged
    )
    if (latestUnackedCritical) {
      setExpandedAlertIds(new Set([latestUnackedCritical.id]))
      alertAutoExpandedRef.current = true
    }
  }, [alerts])

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (alertFilter === 'corridor') return a.node_id === selectedNode?.node_id
      if (alertFilter === 'high_critical') {
        return a.alert_type !== 'SENSOR_FAULT' && (a.severity === 'High' || a.severity === 'Critical')
      }
      if (alertFilter === 'unacked') return !a.acknowledged
      return true
    })
  }, [alerts, alertFilter, selectedNode?.node_id])

  const visibleAlerts = useMemo(
    () => (showAllAlerts ? filteredAlerts : filteredAlerts.slice(0, 5)),
    [filteredAlerts, showAllAlerts]
  )

  const toggleAlertRow = useCallback((id) => {
    alertAutoExpandedRef.current = true
    setExpandedAlertIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  const corridorWeather = selectedNode?.node_id
    ? liveWeather?.corridors?.[selectedNode.node_id] || null
    : null

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        {/* Corridor navigation with keyboard keycaps */}
        <div>
          <p className="mb-2 px-2 text-xs text-[#85858b]">Pilot corridors ({nodes.length})</p>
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
                      <span className="truncate text-sm font-medium">
                        {getSidebarCorridorLabel(node)}
                      </span>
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

        {/* Data Feed Mode Toggle: Live Weather vs Simulator */}
        <div>
          <p className="mb-2 px-2 text-xs text-[#85858b]">Telemetry source mode</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-1">
            <button
              type="button"
              onClick={() => handleSwitchMode('live')}
              disabled={syncingWeather}
              className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
                dataMode === 'live'
                  ? 'bg-[#232325] text-[#4cc38a] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              <Radio className="h-3 w-3" />
              <span>Live Weather</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('simulator')}
              className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
                dataMode === 'simulator'
                  ? 'bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              <span>Simulator</span>
            </button>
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

        {/* Historical GSI Backtest Replay */}
        <div>
          <div className="mb-2 flex items-center gap-1.5 px-2 text-xs text-[#85858b]">
            <History className="h-3.5 w-3.5 text-[#e5a93c]" strokeWidth={1.6} />
            <span>Historical GSI backtest</span>
          </div>
          <div className="space-y-1.5">
            {backtestProfiles.map((ev) => {
              const running = busyBacktestId === ev.event_id
              const isSelected = activeBacktest?.event_id === ev.event_id
              return (
                <button
                  key={ev.event_id}
                  disabled={busyBacktestId !== null}
                  onClick={() => handleRunBacktest(ev.event_id, ev.node_id)}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-[#e5a93c]/45 bg-[#232325] text-[#ededed]'
                      : 'border-[#ededed]/[0.08] bg-[#19191b] text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-[#ededed]">
                      {ev.short_label}
                    </span>
                    <span className="font-mono text-[10px] text-[#e5a93c]">
                      {running ? '...' : 'Replay'}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#85858b]">
                    {ev.node_id} &middot; {ev.event_date}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Model transparency footnote */}
      {modelInfo && (
        <div className="mt-6 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3">
          <p className="text-xs font-medium text-[#ededed]">Dual-component AI engine</p>
          <p className="mt-1 font-mono text-[11px] leading-relaxed text-[#85858b]">
            {modelInfo.sklearn_active
              ? 'GSI Susceptibility + Rules + RF + IsolationForest'
              : 'GSI Susceptibility + Rules + Fallback'}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[#85858b]">
            Decision-support prototype calibrated on GSI/IMD profiles; not an operational warning
            service.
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
            {mobileMenuOpen ? (
              <X className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Menu className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>

          <div className="flex items-center gap-2.5">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path
                d="M2 14.5L7.5 4.5L11 10.5L13 7.5L16 14.5H2Z"
                stroke="#ededed"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-base font-medium tracking-tight text-[#ededed]">
              TerraGuard AI
            </span>
            <span className="hidden text-xs text-[#85858b] md:inline">
              Northeast India slope monitor
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Mode Toggle Pill in Header */}
          <div className="hidden h-8 items-center rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] p-0.5 text-[11px] sm:flex">
            <button
              type="button"
              onClick={() => handleSwitchMode('live')}
              disabled={syncingWeather}
              className={`flex h-full items-center gap-1 rounded-md px-2 font-mono transition-colors ${
                dataMode === 'live'
                  ? 'bg-[#4cc38a]/15 text-[#4cc38a]'
                  : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  dataMode === 'live' ? 'animate-pulse bg-[#4cc38a]' : 'bg-[#85858b]'
                }`}
              />
              Live Weather
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('simulator')}
              className={`h-full rounded-md px-2 font-mono transition-colors ${
                dataMode === 'simulator'
                  ? 'bg-[#232325] text-[#ededed]'
                  : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              Simulator
            </button>
          </div>

          {/* Datasets & Methodology provenance drawer button */}
          <button
            onClick={() => setProvenanceOpen(true)}
            title="View scientific sources (GSI, IMD, ISRO Bhuvan, NDMA 2024)"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-2.5 text-xs text-[#a1a1a6] transition-colors hover:bg-[#232325] hover:text-[#ededed]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#4cc38a]" strokeWidth={1.5} />
            <span className="hidden md:inline">Datasets &amp; Methodology</span>
          </button>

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
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <VolumeX className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            <span className="hidden sm:inline">{soundEnabled ? 'Chime on' : 'Muted'}</span>
          </button>

          {/* Opt-in Native Browser Push Notification Toggle */}
          <button
            onClick={togglePushNotifications}
            title="Toggle OS-level Browser Push Notifications for Critical alerts"
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ededed]/40 ${
              pushEnabled
                ? 'border-[#4cc38a]/35 bg-[#4cc38a]/15 text-[#4cc38a]'
                : 'border-[#ededed]/[0.08] bg-[#19191b] text-[#85858b] hover:text-[#ededed]'
            }`}
          >
            {pushEnabled ? (
              <Bell className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <BellOff className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            <span className="hidden sm:inline">{pushEnabled ? 'Push on' : 'Push off'}</span>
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
            <span
              className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-[#4cc38a]' : 'bg-[#e5a93c]'}`}
            />
            <span className="hidden sm:inline">{wsConnected ? 'Live stream' : 'Polling'}</span>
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
          {/* Live Operational Pipeline Bar (01 MONITOR -> 02 ANALYZE -> 03 ESTIMATE -> 04 NOTIFY) */}
          <PipelineBar
            activeStage={activePipelineStage}
            wsConnected={wsConnected}
            selectedNode={selectedNode}
            latestTelemetry={latest}
            latestRisk={risk}
            latestHealth={health}
            recentAlert={recentNodeAlert}
            dataMode={dataMode}
            backtestActive={Boolean(activeBacktest)}
          />

          {errorMsg && (
            <div className="rounded-xl border border-[#e5484d]/30 bg-[#19191b] px-4 py-3 text-sm text-[#e5484d]">
              {errorMsg}
            </div>
          )}

          {/* Historical GSI Backtest Replay Panel (when active) */}
          {activeBacktest && (
            <BacktestPanel
              backtestData={activeBacktest}
              onClose={() => setActiveBacktest(null)}
            />
          )}

          {/* Selected Corridor Context Header */}
          {selectedNode && (
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className={`h-2 w-2 rounded-full ${riskVisual.dot}`} />
                  <h1 className="text-2xl font-medium text-[#ededed]">{selectedNode.name}</h1>
                  <span className="font-mono text-xs text-[#85858b]">{selectedNode.node_id}</span>
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                      NDMA_BADGE[ndmaColor] || NDMA_BADGE.Green
                    }`}
                  >
                    NDMA {ndmaAdvisory}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#a1a1a6]">
                  {selectedNode.corridor} &middot; {selectedNode.state} &middot; DEM{' '}
                  <span className="font-mono tabular-nums">
                    {selectedNode.dem_elevation_m || selectedNode.elevation_m} m
                  </span>{' '}
                  &middot; Slope{' '}
                  <span className="font-mono tabular-nums">{selectedNode.slope_angle_deg}°</span>{' '}
                  &middot; Drainage{' '}
                  <span className="font-mono tabular-nums">
                    {selectedNode.drainage_density_km_km2} km/km²
                  </span>{' '}
                  &middot; GSI NLSM: {selectedNode.gsi_nlsm_zone}
                </p>
              </div>

              {latest?.edge_alarm_active && (
                <div className="flex items-center gap-2 rounded-lg border border-[#e5484d]/40 bg-[#19191b] px-3 py-1.5 text-xs font-medium text-[#e5484d]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#e5484d]" />
                  Local edge alarm active
                </div>
              )}
            </div>
          )}

          {/* Compact Live Atmosphere Strip (Open-Meteo Real-Time Feed) */}
          {corridorWeather && (
            <section
              className={`rounded-2xl border px-4 py-3 transition-colors ${
                dataMode === 'live'
                  ? 'border-[#ededed]/[0.08] bg-[#19191b]'
                  : 'border-[#ededed]/[0.06] bg-[#141415]/90'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className={`flex flex-wrap items-center gap-x-5 gap-y-2 text-xs transition-opacity ${
                    dataMode === 'live' ? 'opacity-100' : 'opacity-65'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        dataMode !== 'live'
                          ? 'bg-[#85858b]'
                          : liveWeather?.is_live
                          ? 'bg-[#4cc38a]'
                          : 'bg-[#e5a93c]'
                      }`}
                    />
                    <span
                      className={`font-mono text-[11px] uppercase tracking-wider ${
                        dataMode === 'live' ? 'text-[#ededed]' : 'text-[#85858b]'
                      }`}
                    >
                      {dataMode !== 'live'
                        ? 'LIVE WEATHER REFERENCE (PAUSED — SIMULATOR ACTIVE)'
                        : liveWeather?.is_live
                        ? 'Live Open-Meteo'
                        : 'Offline Fallback'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono text-[#a1a1a6]">
                    <Wind className="h-3.5 w-3.5 text-[#60a5fa]" />
                    <span className="text-[#ededed]">
                      {formatNum(corridorWeather.wind_speed_kmh, 1)} km/h
                    </span>
                    <span className="text-[#85858b]">
                      {corridorWeather.wind_compass} ({Math.round(corridorWeather.wind_direction_deg)}°)
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono text-[#a1a1a6]">
                    <Droplets className="h-3.5 w-3.5 text-[#4cc38a]" />
                    <span>Hum</span>
                    <span className="text-[#ededed]">{formatNum(corridorWeather.humidity_pct, 0)}%</span>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono text-[#a1a1a6]">
                    <Cloud className="h-3.5 w-3.5 text-[#a1a1a6]" />
                    <span>Cloud</span>
                    <span className="text-[#ededed]">
                      {formatNum(corridorWeather.cloud_cover_pct, 0)}%
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono text-[#a1a1a6]">
                    <Thermometer className="h-3.5 w-3.5 text-[#e5a93c]" />
                    <span className="text-[#ededed]">
                      {formatNum(corridorWeather.temperature_c, 1)}°C
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono text-[#a1a1a6]">
                    <CloudRain className="h-3.5 w-3.5 text-[#38bdf8]" />
                    <span className="text-[#ededed]">
                      {formatNum(corridorWeather.rainfall_mm_hr, 1)} mm/h
                    </span>
                    <span className="text-[#85858b]">
                      (24h: {formatNum(corridorWeather.rainfall_24h_mm, 1)} mm)
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {liveWeather?.fetched_at && (
                    <span className="font-mono text-[10px] text-[#85858b]">
                      Updated{' '}
                      {new Date(liveWeather.fetched_at).toLocaleTimeString([], { hour12: false })}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={syncingWeather}
                    onClick={() => {
                      setDataMode('live')
                      handleSyncLiveWeather(true)
                    }}
                    className={`flex h-7 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] transition-colors disabled:opacity-50 ${
                      dataMode === 'live'
                        ? 'border-[#4cc38a]/30 bg-[#4cc38a]/10 text-[#4cc38a] hover:bg-[#4cc38a]/20'
                        : 'border-[#ededed]/[0.12] bg-[#232325] text-[#ededed] hover:bg-[#2c2c2f]'
                    }`}
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${syncingWeather ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {syncingWeather
                        ? 'Syncing...'
                        : dataMode === 'live'
                        ? 'Sync Live Weather'
                        : 'Switch & Sync Live'}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 4 Primary Instrument Stat Cards */}
          {latest && (
            <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <StatCard
                label="Rainfall intensity"
                value={latest.rainfall_mm_hr}
                digits={1}
                unit="mm/hr"
                meta={`IMD 24h limit ${selectedNode?.imd_rainfall_threshold_mm_24h ?? 120} mm`}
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
                color={
                  latest.tilt_deg >= 3.8
                    ? '#e5484d'
                    : latest.tilt_deg >= 2.2
                    ? '#e5a93c'
                    : '#4cc38a'
                }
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

          {/* Spatial Row: Live 3D Slope Cutaway + NER Susceptibility Map on Left, Dual Risk & Safety on Right */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="space-y-6 xl:col-span-7">
              <SlopeCrossSection
                node={selectedNode}
                telemetry={latest}
                risk={risk}
                health={health}
                windSpeed={dataMode === 'live' ? corridorWeather?.wind_speed_kmh ?? null : null}
                windDirection={
                  dataMode === 'live' ? corridorWeather?.wind_direction_deg ?? null : null
                }
              />

              <div className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="text-sm font-medium text-[#ededed]">
                    Northeast India geospatial susceptibility &amp; live weather map
                  </h2>
                  <span className="font-mono text-xs text-[#85858b]">
                    {nodes.length} pilot corridors
                  </span>
                </div>
                <NerMap
                  nodes={nodes}
                  selectedNodeId={selectedNode?.node_id}
                  onSelectNode={selectCorridor}
                  windGrid={liveWeather?.wind_grid || []}
                  liveMode={dataMode === 'live'}
                />
              </div>
            </div>

            <div className="flex flex-col gap-6 xl:col-span-5">
              {/* Dual-Component Explainable Risk Assessment */}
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

                {/* Combined Risk Score Meter */}
                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[#232325]">
                  <div
                    className="gauge-bar h-full rounded-full"
                    style={{
                      '--gauge-pct': `${Math.min(100, risk?.risk_score ?? 0)}%`,
                      backgroundColor: riskVisual.hex,
                    }}
                  />
                </div>

                {/* Dual-Component Breakdown: Long-Term Susceptibility vs Short-Term Probability */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#85858b]">Long-term susceptibility</span>
                      <span className="font-mono text-[#e07b39]">
                        {ltSusc?.classification || selectedNode?.gsi_nlsm_zone || 'High'}
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline gap-1 font-mono">
                      <span className="text-xl font-medium text-[#ededed]">
                        <AnimatedNumber value={ltSusc?.score ?? 0} digits={1} />
                      </span>
                      <span className="text-xs text-[#85858b]">/ 100</span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#232325]">
                      <div
                        className="gauge-bar h-full rounded-full bg-[#e07b39]"
                        style={{ '--gauge-pct': `${Math.min(100, ltSusc?.score ?? 0)}%` }}
                      />
                    </div>
                    <div className="mt-2 font-mono text-[10px] leading-relaxed text-[#85858b]">
                      Slope 35% · GSI 25% · Drain 20% · Soil 20%
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#85858b]">Short-term trigger prob.</span>
                      <span className={`font-mono ${riskVisual.text}`}>
                        IMD {Math.round((stProb?.imd_threshold_ratio || 0) * 100)}%
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline gap-1 font-mono">
                      <span className="text-xl font-medium text-[#ededed]">
                        <AnimatedNumber value={stProb?.probability_pct ?? 0} digits={1} />
                      </span>
                      <span className="text-xs text-[#85858b]">%</span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#232325]">
                      <div
                        className="gauge-bar h-full rounded-full"
                        style={{
                          '--gauge-pct': `${Math.min(100, stProb?.probability_pct ?? 0)}%`,
                          backgroundColor: riskVisual.hex,
                        }}
                      />
                    </div>
                    <div className="mt-2 font-mono text-[10px] leading-relaxed text-[#85858b]">
                      24h Rain: {formatNum(stProb?.rainfall_24h_mm, 0)} /{' '}
                      {formatNum(stProb?.imd_threshold_mm_24h, 0)} mm
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-y border-[#ededed]/[0.08] py-2.5 font-mono text-xs text-[#a1a1a6]">
                  <span>Rule: {risk?.rule_level || 'Low'}</span>
                  <span>
                    ML: {risk?.ml_predicted_level || 'Low'} (
                    {Math.round((risk?.ml_confidence || 0) * 100)}%)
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
                  <h3 className="text-sm font-medium text-[#ededed]">
                    NDMA / SDMA recommended safety actions
                  </h3>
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

          {/* Primary Wide Chart (2/3) + Sensor Health & Geotech Rail (1/3) */}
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
                  {selectedNode && (
                    <div className="col-span-2 border-t border-[#ededed]/[0.06] pt-2">
                      <div className="text-[#85858b]">Soil / Lithology</div>
                      <div className="mt-0.5 truncate text-[11px] text-[#a1a1a6]">
                        {selectedNode.soil_composition} · {selectedNode.lithology}
                      </div>
                    </div>
                  )}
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

          {/* SDMA / NDMA Multi-Channel Alert Dispatch & Simulated SMS Gateway Log */}
          <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h3 className="text-sm font-medium text-[#ededed]">
                    SDMA / NDMA multi-channel alert &amp; SMS gateway dispatch log
                  </h3>
                  <span className="font-mono text-xs text-[#85858b]">
                    {filteredAlerts.length === alerts.length
                      ? `${alerts.length} recorded`
                      : `${filteredAlerts.length} of ${alerts.length}`}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#85858b]">
                  Click any row for full 160-char GSM SMS payload, NDMA (2024) advisory &amp;
                  authority routing.
                </p>
              </div>

              {/* Segmented Filter Pills */}
              <div
                className="flex flex-wrap items-center gap-1 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-1"
                role="group"
                aria-label="Filter alerts"
              >
                {ALERT_FILTERS.map((f) => {
                  const active = alertFilter === f.id
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setAlertFilter(f.id)
                        setShowAllAlerts(false)
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                          : 'text-[#85858b] hover:text-[#ededed]'
                      }`}
                    >
                      {f.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {filteredAlerts.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#85858b]">
                {alerts.length === 0
                  ? 'No alerts recorded. Run a scenario in the simulator rail to inspect NDMA & SMS dispatch generation.'
                  : 'No alerts match the selected filter.'}
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] table-fixed text-left text-xs">
                    <thead className="border-b border-[#ededed]/[0.08] text-[11px] font-normal text-[#85858b]">
                      <tr>
                        <th className="w-[78px] pb-2.5 pr-3 font-normal">Time</th>
                        <th className="w-[280px] pb-2.5 pr-3 font-normal">Corridor &amp; NDMA Tier</th>
                        <th className="pb-2.5 pr-3 font-normal">Primary Trigger</th>
                        <th className="w-[195px] pb-2.5 pr-3 font-normal">Delivery</th>
                        <th className="w-[126px] pb-2.5 text-right font-normal">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ededed]/[0.06]">
                      {visibleAlerts.map((a) => {
                        const isFaultAlert = a.alert_type === 'SENSOR_FAULT'
                        const tierKey = isFaultAlert ? 'FAULT' : a.severity
                        const tierPill = ALERT_TIER_PILL[tierKey] || ALERT_TIER_PILL.Moderate
                        const badgeStyle = NDMA_BADGE[a.ndma_color] || NDMA_BADGE.Yellow
                        const recipients = a.recipients || []
                        const isExpanded = expandedAlertIds.has(a.id)
                        const parsed = parseAlertMeta(a)
                        const shortCorridor = nodeShortNameById[a.node_id]

                        return (
                          <React.Fragment key={a.id}>
                            <tr
                              onClick={() => toggleAlertRow(a.id)}
                              className={`cursor-pointer transition-colors ${
                                isExpanded ? 'bg-[#232325]/60' : 'hover:bg-[#232325]/40'
                              }`}
                            >
                              {/* Time */}
                              <td className="whitespace-nowrap py-2.5 pr-3 font-mono tabular-nums text-[#85858b]">
                                {new Date(a.created_at).toLocaleTimeString([], { hour12: false })}
                              </td>

                              {/* Corridor & single clean NDMA tier pill */}
                              <td className="whitespace-nowrap py-2.5 pr-3">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[#ededed]">
                                    {a.node_id}
                                    {shortCorridor ? (
                                      <span className="text-[#85858b]"> · {shortCorridor}</span>
                                    ) : null}
                                  </span>
                                  <span
                                    className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium ${tierPill.cls}`}
                                  >
                                    {tierPill.label}
                                  </span>
                                </div>
                              </td>

                              {/* Primary Trigger (1 concise line, truncated with ellipsis) */}
                              <td className="py-2.5 pr-3">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  {!isFaultAlert && parsed.score !== null && (
                                    <span className="shrink-0 rounded border border-[#ededed]/[0.08] bg-[#141415] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#ededed]">
                                      {parsed.score}/100
                                    </span>
                                  )}
                                  <span className="truncate text-[#a1a1a6]">
                                    {parsed.primaryTrigger}
                                  </span>
                                </div>
                              </td>

                              {/* Compact Delivery Summary pills */}
                              <td className="whitespace-nowrap py-2.5 pr-3">
                                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                  <span className="rounded border border-[#4cc38a]/25 bg-[#4cc38a]/10 px-1.5 py-0.5 text-[#4cc38a]">
                                    SMS ✓
                                  </span>
                                  {a.telegram_dispatched && (
                                    <span className="rounded border border-[#60a5fa]/30 bg-[#60a5fa]/10 px-1.5 py-0.5 text-[#60a5fa]">
                                      TG ✓
                                    </span>
                                  )}
                                  {recipients.length > 0 && (
                                    <span className="rounded border border-[#ededed]/[0.08] bg-[#141415] px-1.5 py-0.5 text-[#85858b]">
                                      {recipients.length}{' '}
                                      {recipients.length === 1 ? 'agency' : 'agencies'}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Actions + Expand chevron */}
                              <td className="whitespace-nowrap py-2.5 text-right">
                                <div className="inline-flex items-center justify-end gap-2">
                                  {a.acknowledged ? (
                                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#85858b]">
                                      <Check
                                        className="h-3.5 w-3.5 text-[#4cc38a]"
                                        strokeWidth={1.6}
                                      />
                                      Acked
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        handleAcknowledge(a.id)
                                      }}
                                      className="rounded-md border border-[#ededed]/[0.1] bg-[#232325] px-2 py-1 text-[11px] font-medium text-[#ededed] transition-colors duration-150 hover:bg-[#2c2c2f] active:scale-[0.98]"
                                    >
                                      Acknowledge
                                    </button>
                                  )}
                                  <ChevronDown
                                    className={`h-3.5 w-3.5 text-[#85858b] transition-transform duration-150 ${
                                      isExpanded ? 'rotate-180 text-[#ededed]' : ''
                                    }`}
                                    strokeWidth={1.6}
                                  />
                                </div>
                              </td>
                            </tr>

                            {/* Recessed Matte-Graphite Detail Drawer */}
                            {isExpanded && (
                              <tr className="bg-[#141415]">
                                <td colSpan={5} className="px-4 py-3.5">
                                  <div className="space-y-3 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3.5">
                                    {/* Top row: NDMA Advisory + Dual-Component Breakdown + Cooldown */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ededed]/[0.06] pb-2.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        {a.ndma_advisory && (
                                          <span
                                            className={`rounded border px-2 py-0.5 font-mono text-[10px] ${badgeStyle}`}
                                          >
                                            NDMA (2024) · {a.ndma_advisory}
                                          </span>
                                        )}
                                        {!isFaultAlert && (parsed.susc || parsed.prob) && (
                                          <span className="font-mono text-[11px] text-[#a1a1a6]">
                                            Long-Term Susceptibility{' '}
                                            <span className="text-[#ededed]">
                                              {parsed.susc ?? '—'}
                                            </span>{' '}
                                            · Short-Term Prob{' '}
                                            <span className="text-[#ededed]">
                                              {parsed.prob ? `${parsed.prob}%` : '—'}
                                            </span>
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2 font-mono text-[10px] text-[#85858b]">
                                        <span className="rounded border border-[#4cc38a]/25 bg-[#4cc38a]/10 px-1.5 py-0.5 text-[#4cc38a]">
                                          {a.sms_status || 'DISPATCHED (SIM-GSM)'}
                                        </span>
                                        {a.telegram_dispatched && (
                                          <span className="rounded border border-[#60a5fa]/30 bg-[#60a5fa]/10 px-1.5 py-0.5 text-[#60a5fa]">
                                            Telegram OK
                                          </span>
                                        )}
                                        <span>Cooldown {a.cooldown_seconds ?? 60}s</span>
                                      </div>
                                    </div>

                                    {/* Full 160-char GSM SMS Payload Box */}
                                    {a.sms_preview && (
                                      <div className="rounded-lg border border-[#ededed]/[0.08] bg-[#0f0f10] px-3 py-2 font-mono text-[11px]">
                                        <div className="mb-1 flex items-center justify-between text-[10px] text-[#85858b]">
                                          <span className="flex items-center gap-1.5">
                                            <MessageSquare className="h-3 w-3" />
                                            Low-Connectivity GSM SMS Payload
                                          </span>
                                          <span>{a.sms_preview.length}/160 chars</span>
                                        </div>
                                        <code className="block break-words text-[#ededed]">
                                          {a.sms_preview}
                                        </code>
                                      </div>
                                    )}

                                    {/* Authority Routing Tags */}
                                    {recipients.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-[#85858b]">
                                          Authority routing:
                                        </span>
                                        {recipients.map((rec) => (
                                          <span
                                            key={rec}
                                            className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 font-mono text-[10px] text-[#ededed]"
                                          >
                                            {rec}
                                          </span>
                                        ))}
                                      </div>
                                    )}

                                    {/* Full Reason Codes (when > 1) */}
                                    {Array.isArray(a.reason_codes) && a.reason_codes.length > 1 && (
                                      <ul className="space-y-1 border-t border-[#ededed]/[0.06] pt-2 text-[11px] text-[#a1a1a6]">
                                        {a.reason_codes.map((rc, idx) => (
                                          <li key={idx} className="flex items-start gap-2">
                                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#85858b]" />
                                            <span>{rc}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Show All / Show Less Row Limit Toggle */}
                {filteredAlerts.length > 5 && (
                  <div className="mt-3 flex justify-center border-t border-[#ededed]/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() => setShowAllAlerts((v) => !v)}
                      className="rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 py-1.5 font-mono text-[11px] text-[#a1a1a6] transition-colors hover:bg-[#232325] hover:text-[#ededed]"
                    >
                      {showAllAlerts
                        ? 'Show less (top 5)'
                        : `Show all (${filteredAlerts.length})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Compact Scientific Foundation Footer */}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ededed]/[0.08] pt-4 text-xs text-[#85858b]">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span>Sources:</span>
              <span className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 text-[#a1a1a6]">
                GSI (NLSM)
              </span>
              <span className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 text-[#a1a1a6]">
                IMD (Rainfall Thresholds)
              </span>
              <span className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 text-[#a1a1a6]">
                ISRO NRSC (Bhuvan)
              </span>
              <span className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 text-[#a1a1a6]">
                NDMA Guidelines (2024)
              </span>
              <span className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 text-[#a1a1a6]">
                Open-Meteo (CC BY 4.0)
              </span>
              <span className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 text-[#a1a1a6]">
                NASA GIBS / GPM IMERG
              </span>
              <span className="rounded border border-[#ededed]/[0.08] bg-[#19191b] px-2 py-0.5 text-[#a1a1a6]">
                RainViewer
              </span>
            </div>
            <button
              onClick={() => setProvenanceOpen(true)}
              className="font-mono text-[11px] text-[#a1a1a6] underline-offset-4 hover:text-[#ededed] hover:underline"
            >
              Prototype calibration &amp; methodology &rarr;
            </button>
          </footer>
        </main>
      </div>

      <ProvenanceModal
        open={provenanceOpen}
        onClose={() => setProvenanceOpen(false)}
        modelInfo={modelInfo}
      />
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
