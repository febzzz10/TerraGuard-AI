import React, { useEffect, useState } from 'react'
import { History, Pause, Play, RotateCcw, ShieldCheck, X } from 'lucide-react'

const TIER_COLORS = {
  Low: 'text-[#4cc38a] border-[#4cc38a]/30 bg-[#4cc38a]/10',
  Moderate: 'text-[#e5a93c] border-[#e5a93c]/30 bg-[#e5a93c]/10',
  High: 'text-[#e07b39] border-[#e07b39]/30 bg-[#e07b39]/10',
  Critical: 'text-[#e5484d] border-[#e5484d]/30 bg-[#e5484d]/10',
}

export default function BacktestPanel({ backtestData, onClose }) {
  const [stepIdx, setStepIdx] = useState(0)
  const [playing, setPlaying] = useState(true)

  const steps = backtestData?.steps || []
  const currentStep = steps[stepIdx] || steps[0]
  const summary = backtestData?.summary

  useEffect(() => {
    setStepIdx(0)
    setPlaying(true)
  }, [backtestData?.event_id])

  useEffect(() => {
    if (!playing || steps.length === 0) return
    if (stepIdx >= steps.length - 1) {
      setPlaying(false)
      return
    }
    const timer = setTimeout(() => {
      setStepIdx((prev) => Math.min(steps.length - 1, prev + 1))
    }, 1500)
    return () => clearTimeout(timer)
  }, [playing, stepIdx, steps.length])

  if (!backtestData || !currentStep) return null

  const risk = currentStep.risk
  const tel = currentStep.telemetry
  const tierStyle = TIER_COLORS[risk.risk_tier] || TIER_COLORS.Low

  return (
    <section className="rounded-2xl border border-[#ededed]/[0.12] bg-[#19191b] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ededed]/[0.08] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#e5a93c]" strokeWidth={1.6} />
            <span className="font-mono text-xs uppercase tracking-wider text-[#e5a93c]">
              Historical GSI / IMD Backtest Replay
            </span>
            <span className="rounded border border-[#ededed]/[0.08] bg-[#141415] px-2 py-0.5 font-mono text-[11px] text-[#a1a1a6]">
              {backtestData.node_id} &middot; {backtestData.state}
            </span>
          </div>
          <h2 className="mt-1.5 text-lg font-medium text-[#ededed]">{backtestData.title}</h2>
          <p className="mt-0.5 text-xs text-[#a1a1a6]">{backtestData.reference_context}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setPlaying((p) => !p)}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 text-xs text-[#ededed] hover:bg-[#2c2c2f]"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
          <button
            onClick={() => {
              setStepIdx(0)
              setPlaying(true)
            }}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-2.5 text-xs text-[#a1a1a6] hover:text-[#ededed]"
            title="Restart replay"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#ededed]/[0.08] bg-[#141415] text-[#85858b] hover:text-[#ededed]"
            aria-label="Close backtest panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive Timeline Stepper */}
      <div className="mt-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {steps.map((st, idx) => {
            const isCurrent = idx === stepIdx
            const isPast = idx < stepIdx
            const stTier = st.risk.risk_tier
            const dotColor =
              stTier === 'Critical'
                ? 'bg-[#e5484d]'
                : stTier === 'High'
                ? 'bg-[#e07b39]'
                : stTier === 'Moderate'
                ? 'bg-[#e5a93c]'
                : 'bg-[#4cc38a]'

            return (
              <button
                key={st.step_index}
                onClick={() => {
                  setPlaying(false)
                  setStepIdx(idx)
                }}
                className={`rounded-xl border p-2.5 text-left transition-colors ${
                  isCurrent
                    ? 'border-[#ededed]/35 bg-[#232325]'
                    : isPast
                    ? 'border-[#ededed]/[0.08] bg-[#141415]'
                    : 'border-[#ededed]/[0.05] bg-[#141415]/60 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#ededed]">{st.offset_label}</span>
                  <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                </div>
                <div className="mt-1 truncate text-[11px] text-[#a1a1a6]">{st.phase}</div>
                <div className="mt-1 font-mono text-[10px] text-[#85858b]">
                  {st.alert_issued ? 'ALERT ISSUED' : stTier}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Current Replay Frame + Prototype Validation Summary Card */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-xs text-[#85858b]">
                Step {stepIdx + 1}/{steps.length} &middot; {currentStep.offset_label}
              </span>
              <h3 className="text-sm font-medium text-[#ededed]">{currentStep.phase}</h3>
            </div>
            <span className={`rounded-md border px-2.5 py-1 font-mono text-xs ${tierStyle}`}>
              {risk.risk_tier} ({risk.risk_score}/100) &middot; {risk.ndma_advisory}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#ededed]/[0.06] bg-[#19191b] p-2.5">
              <div className="text-[11px] text-[#85858b]">Rain / 24h</div>
              <div className="mt-0.5 font-mono text-sm text-[#ededed]">
                {tel.rainfall_mm_hr} <span className="text-[11px] text-[#85858b]">mm/h</span>
              </div>
              <div className="font-mono text-[10px] text-[#85858b]">{tel.rainfall_24h_mm} mm/24h</div>
            </div>
            <div className="rounded-lg border border-[#ededed]/[0.06] bg-[#19191b] p-2.5">
              <div className="text-[11px] text-[#85858b]">Soil Moisture</div>
              <div className="mt-0.5 font-mono text-sm text-[#ededed]">{tel.soil_moisture_pct}%</div>
              <div className="font-mono text-[10px] text-[#85858b]">Tilt {tel.tilt_deg}°</div>
            </div>
            <div className="rounded-lg border border-[#ededed]/[0.06] bg-[#19191b] p-2.5">
              <div className="text-[11px] text-[#85858b]">Long-Term Susc.</div>
              <div className="mt-0.5 font-mono text-sm text-[#ededed]">
                {risk.long_term_susceptibility.score}/100
              </div>
              <div className="font-mono text-[10px] text-[#85858b]">
                {risk.long_term_susceptibility.classification}
              </div>
            </div>
            <div className="rounded-lg border border-[#ededed]/[0.06] bg-[#19191b] p-2.5">
              <div className="text-[11px] text-[#85858b]">Short-Term Prob.</div>
              <div className="mt-0.5 font-mono text-sm text-[#ededed]">
                {risk.short_term_probability.probability_pct}%
              </div>
              <div className="font-mono text-[10px] text-[#85858b]">
                IMD {(risk.short_term_probability.imd_threshold_ratio * 100).toFixed(0)}%
              </div>
            </div>
          </div>

          <ul className="mt-3 space-y-1 text-xs text-[#a1a1a6]">
            {risk.reason_codes.slice(0, 3).map((rc, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#85858b]" />
                <span>{rc}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Prototype Validation Summary Card */}
        {summary && (
          <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-4 lg:col-span-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#4cc38a]" strokeWidth={1.6} />
              <h3 className="text-sm font-medium text-[#ededed]">Prototype Validation Metrics</h3>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-[#ededed]/[0.06] bg-[#19191b] p-2.5 text-center">
                <div className="text-[11px] text-[#85858b]">Precision</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#4cc38a]">
                  {(summary.precision * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded-lg border border-[#ededed]/[0.06] bg-[#19191b] p-2.5 text-center">
                <div className="text-[11px] text-[#85858b]">Recall</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#4cc38a]">
                  {(summary.recall * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded-lg border border-[#ededed]/[0.06] bg-[#19191b] p-2.5 text-center">
                <div className="text-[11px] text-[#85858b]">Lead Time</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[#e5a93c]">
                  {summary.lead_time_before_failure_min}m
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2 border-t border-[#ededed]/[0.06] pt-2">
                <span className="text-[#85858b]">Lead time before threshold:</span>
                <span className="font-mono text-[#ededed]">
                  {summary.lead_time_before_threshold_min} min
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#85858b]">Predicted:</span>
                <span className="text-right font-mono text-[#ededed]">{summary.predicted_outcome}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#85858b]">Observed:</span>
                <span className="text-right text-[#a1a1a6]">{summary.observed_outcome}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="mt-3 rounded-lg border border-[#ededed]/[0.06] bg-[#141415] px-3 py-2 text-[11px] leading-relaxed text-[#85858b]">
        <strong className="font-medium text-[#a1a1a6]">Academic Calibration Disclaimer:</strong>{' '}
        {backtestData.academic_disclaimer}
      </p>
    </section>
  )
}
