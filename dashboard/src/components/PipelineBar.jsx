import React from 'react'
import { Activity, ChevronRight, Cpu, Gauge, Radio } from 'lucide-react'

const STAGES = [
  { id: 'monitor', num: '01', title: 'MONITOR', icon: Radio },
  { id: 'analyze', num: '02', title: 'ANALYZE', icon: Cpu },
  { id: 'estimate', num: '03', title: 'ESTIMATE', icon: Gauge },
  { id: 'notify', num: '04', title: 'NOTIFY', icon: Activity },
]

const SEVERITY_ACCENT = {
  Low: {
    border: 'rgba(76, 195, 138, 0.34)',
    bg: 'rgba(76, 195, 138, 0.07)',
    iconBorder: 'rgba(76, 195, 138, 0.38)',
    iconBg: 'rgba(76, 195, 138, 0.14)',
    text: '#4cc38a',
  },
  Moderate: {
    border: 'rgba(229, 169, 60, 0.36)',
    bg: 'rgba(229, 169, 60, 0.08)',
    iconBorder: 'rgba(229, 169, 60, 0.4)',
    iconBg: 'rgba(229, 169, 60, 0.14)',
    text: '#e5a93c',
  },
  High: {
    border: 'rgba(224, 123, 57, 0.40)',
    bg: 'rgba(224, 123, 57, 0.09)',
    iconBorder: 'rgba(224, 123, 57, 0.44)',
    iconBg: 'rgba(224, 123, 57, 0.15)',
    text: '#e07b39',
  },
  Critical: {
    border: 'rgba(229, 72, 77, 0.45)',
    bg: 'rgba(229, 72, 77, 0.10)',
    iconBorder: 'rgba(229, 72, 77, 0.48)',
    iconBg: 'rgba(229, 72, 77, 0.16)',
    text: '#e5484d',
  },
  FAULT: {
    border: 'rgba(122, 162, 247, 0.42)',
    bg: 'rgba(122, 162, 247, 0.09)',
    iconBorder: 'rgba(122, 162, 247, 0.45)',
    iconBg: 'rgba(122, 162, 247, 0.15)',
    text: '#7aa2f7',
  },
}

export default function PipelineBar({
  activeStage,
  wsConnected,
  selectedNode,
  latestTelemetry,
  latestRisk,
  latestHealth,
  recentAlert,
  dataMode = 'simulator',
  backtestActive = false,
}) {
  const isFault = latestHealth?.status === 'FAULT'
  const isBuffered = Boolean(latestTelemetry?.buffered_offline)
  const riskLevel = latestRisk?.risk_level || 'Low'
  const severityKey = isFault ? 'FAULT' : riskLevel
  const accent = SEVERITY_ACCENT[severityKey] || SEVERITY_ACCENT.Low

  const slopeVal =
    selectedNode?.slope_angle_deg !== undefined && selectedNode?.slope_angle_deg !== null
      ? `${Number(selectedNode.slope_angle_deg).toFixed(1)}°`
      : '—'
  const ltScore = latestRisk?.long_term_susceptibility?.score
  const ltClass = latestRisk?.long_term_susceptibility?.classification || selectedNode?.gsi_nlsm_zone || 'High'
  const stProb = latestRisk?.short_term_probability?.probability_pct
  const ndmaAdvisory = latestRisk?.ndma_advisory || 'Green: Watch'

  // Concise scannable micro-copy designed to fit cleanly at 1280px+ with zero clipping
  const streamState = wsConnected ? 'WS Live' : 'Polling'
  const monitorShort = backtestActive
    ? 'Backtest · Replay'
    : isBuffered
    ? 'Edge Cache · Syncing'
    : dataMode === 'live'
    ? `Open-Meteo · ${streamState}`
    : `Simulator · ${streamState}`

  const analyzeShort = isFault
    ? 'Sensor Fault Guard'
    : latestRisk?.anomaly_detected
    ? `Slope ${slopeVal} · Anomaly`
    : `Slope ${slopeVal} · Nominal`

  const estimateShort = isFault
    ? 'Fault · Paused'
    : ltScore !== undefined && stProb !== undefined
    ? `Susc ${Number(ltScore).toFixed(1)} · Prob ${Number(stProb).toFixed(1)}%`
    : 'Dual-Component Score'

  const notifyShort = isFault
    ? 'Fault · Maint SMS'
    : riskLevel === 'Critical'
    ? recentAlert
      ? 'NDMA Red · SMS Sent'
      : 'NDMA Red · Evacuate'
    : riskLevel === 'High'
    ? recentAlert
      ? 'NDMA Orange · Alert'
      : 'NDMA Orange · Alert'
    : riskLevel === 'Moderate'
    ? recentAlert
      ? 'NDMA Yellow · Alert'
      : 'NDMA Yellow · Alert'
    : 'NDMA Watch · SMS Ready'

  const shortCopy = {
    monitor: monitorShort,
    analyze: analyzeShort,
    estimate: estimateShort,
    notify: notifyShort,
  }

  // Full untruncated hover tooltips
  const fullTooltips = {
    monitor: `01 MONITOR — ${
      backtestActive
        ? 'Historical GSI/IMD calibration replay active'
        : dataMode === 'live'
        ? 'Live Open-Meteo rainfall, soil moisture & regional wind feed'
        : 'Virtual-sensor node telemetry stream'
    } (${isBuffered ? 'Offline edge-cache batch synced' : streamState})`,
    analyze: isFault
      ? `02 ANALYZE — Sensor fault guard active (${(latestHealth?.faulty_sensors || []).join(', ')})`
      : `02 ANALYZE — DEM Slope ${slopeVal}, Drainage Density ${
          selectedNode?.drainage_density_km_km2 ?? '—'
        } km/km², IsolationForest: ${
          latestRisk?.anomaly_detected ? 'Multi-sensor anomaly detected' : 'Nominal baseline'
        }`,
    estimate: isFault
      ? '03 ESTIMATE — Landslide risk escalation paused due to hardware sensor fault'
      : `03 ESTIMATE — Long-Term Susceptibility ${ltScore ?? '—'}/100 (${ltClass}) · Short-Term Trigger Probability ${
          stProb ?? '—'
        }% · Combined Risk ${latestRisk?.risk_score ?? '—'}/100 (${riskLevel})`,
    notify: `04 NOTIFY — NDMA (2024) ${ndmaAdvisory} · Targets: SDMA Control Room, District Administration, Local Emergency Response Teams · ${
      recentAlert ? `Last SMS: ${recentAlert.sms_status || 'DISPATCHED (SIM-GSM)'}` : 'SMS Gateway Ready'
    }`,
  }

  return (
    <section
      aria-label="Operational pipeline status"
      className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-1.5"
    >
      <div className="pipeline-grid">
        {STAGES.map((stage, idx) => {
          const Icon = stage.icon
          const isActive = activeStage === stage.id
          const isLast = idx === STAGES.length - 1

          const cardStyle = isActive
            ? {
                borderColor: accent.border,
                backgroundColor: accent.bg,
                boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
              }
            : undefined

          const iconStyle = isActive
            ? {
                borderColor: accent.iconBorder,
                backgroundColor: accent.iconBg,
                color: accent.text,
              }
            : undefined

          return (
            <div
              key={stage.id}
              title={fullTooltips[stage.id]}
              style={cardStyle}
              className={`pipeline-stage-cell flex items-center gap-2.5 rounded-xl border transition-[border-color,background-color] duration-200 ${
                isActive
                  ? ''
                  : 'border-[#ededed]/[0.06] bg-[#141415] hover:border-[#ededed]/[0.11]'
              }`}
            >
              <div
                style={iconStyle}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                  isActive ? '' : 'border-[#ededed]/[0.08] bg-[#19191b] text-[#85858b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="shrink-0 font-mono text-[10px] text-[#85858b]">{stage.num}</span>
                  <span className="truncate font-mono text-xs font-medium tracking-wide text-[#ededed]">
                    {stage.title}
                  </span>
                  {isActive && (
                    <span
                      className="ml-auto h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
                      style={{ backgroundColor: accent.text }}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <span className="pipeline-sublabel mt-0.5 font-mono text-[11px] leading-snug text-[#85858b]">
                  {shortCopy[stage.id]}
                </span>
              </div>

              {!isLast && (
                <span className="pipeline-connector" aria-hidden="true">
                  <ChevronRight className="h-3.5 w-3.5 text-[#85858b]/60" strokeWidth={1.75} />
                </span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
