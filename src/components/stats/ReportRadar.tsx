'use client'

import { RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, ResponsiveContainer } from 'recharts'

export interface RadarPoint {
  area: string
  value: number   // Strokes Gained a round. Positive = better than the baseline.
}

/**
 * Spider chart of the four Strokes Gained areas. The dashed ring is zero: the
 * golfer's own level baseline. Outside it is gaining shots, inside is losing.
 */
export default function ReportRadar({ points }: { points: RadarPoint[] }) {
  const biggest = Math.max(...points.map(p => Math.abs(p.value)), 0)
  // Zero always sits halfway out, so the same distance in or out is the same number of shots
  const edge = Math.max(1, Math.ceil(biggest * 2) / 2)
  const data = points.map(p => ({ area: p.area, value: Number(p.value.toFixed(2)), zero: 0 }))

  return (
    <div style={{ width: '100%', height: 260 }} role="img" aria-label={`Strokes Gained by area. ${points.map(p => `${p.area} ${p.value >= 0 ? 'plus' : 'minus'} ${Math.abs(p.value).toFixed(1)}`).join(', ')}.`}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%" margin={{ top: 8, right: 24, bottom: 8, left: 24 }}>
          <PolarGrid stroke="#2E3247" />
          <PolarAngleAxis dataKey="area" tick={{ fill: '#9A9DB0', fontSize: 12 }} />
          <PolarRadiusAxis domain={[-edge, edge]} tick={false} axisLine={false} tickCount={5} />
          <Radar dataKey="zero" stroke="#9A9DB0" strokeDasharray="4 4" strokeWidth={1.5} fill="none" isAnimationActive={false} />
          <Radar dataKey="value" stroke="#CC2222" strokeWidth={2} fill="#CC2222" fillOpacity={0.25} isAnimationActive={false} dot={{ r: 3, fill: '#CC2222', stroke: '#CC2222' }} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  )
}
