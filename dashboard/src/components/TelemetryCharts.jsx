import React from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

function formatShortTime(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  } catch {
    return ''
  }
}

export default function TelemetryCharts({ history, nodeName }) {
  const chartData = history.map((item) => ({
    time: formatShortTime(item.timestamp),
    rainfall: item.rainfall_mm_hr ?? 0,
    moisture: item.soil_moisture_pct <= 100 ? item.soil_moisture_pct : null,
    tilt: item.tilt_deg ?? 0,
    riskScore: item.risk?.risk_score ?? 0,
  }))

  return (
    <div className="flex h-full flex-col rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-[#ededed]">
            Hydro-mechanical telemetry
          </h3>
          <p className="text-xs text-[#85858b]">
            {nodeName} &middot; {chartData.length} readings
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#a1a1a6]">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#e5a93c]" />
            Slope tilt (°)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#4cc38a]" />
            Soil moisture (%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#60a5fa]" />
            Rainfall (mm/hr)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#e5484d]" />
            Risk score
          </span>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex h-72 items-center justify-center text-sm text-[#85858b]">
          Awaiting telemetry stream for this corridor
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(237,237,237,0.06)" vertical={false} />
              <XAxis
                dataKey="time"
                stroke="#85858b"
                tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono, monospace', fill: '#85858b' }}
                tickLine={false}
                axisLine={{ stroke: 'rgba(237,237,237,0.08)' }}
              />
              <YAxis
                yAxisId="left"
                stroke="#85858b"
                domain={[0, 100]}
                tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono, monospace', fill: '#85858b' }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                stroke="#85858b"
                tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono, monospace', fill: '#85858b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#141415',
                  border: '1px solid rgba(237,237,237,0.12)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'IBM Plex Mono, monospace',
                  color: '#ededed',
                }}
                labelStyle={{ color: '#a1a1a6', marginBottom: '4px' }}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="rainfall"
                name="Rainfall (mm/hr)"
                stroke="#60a5fa"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="moisture"
                name="Soil moisture (%)"
                stroke="#4cc38a"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="riskScore"
                name="Risk score"
                stroke="#e5484d"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="tilt"
                name="Slope tilt (°)"
                stroke="#e5a93c"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
