import { BarChart, Bar, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import type { Point } from '../../../shared/reports.js'

export default function Chart({ series, hourly = false }: { series: Point[]; hourly?: boolean }) {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  const data = hourly
    ? series.map((p) => ({ ...p, label: (p.bucket % 12 || 12) + (p.bucket < 12 ? ' AM' : ' PM') }))
    : days.map((label, i) => ({
        label,
        ...(series.find((p) => p.bucket === i + 1) ?? { registered: 0, checkedIn: 0 }),
      }))
  return (
    <article className="card">
      <div className="section-head">
        <div>
          <h3>{hourly ? 'Attendance at a glance' : 'Registration activity'}</h3>
          <span>{hourly ? 'Registration compared with check-in' : 'New sign-ups this week'}</span>
        </div>
        <span className="pill">{hourly ? 'EVENT DAY' : 'THIS WEEK'}</span>
      </div>
      <div className="chart">
        {series.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barGap={4} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
              <defs>
                {[
                  ['coral', '#ff9a82', '#ff705b'],
                  ['lilac', '#dfd1ff', '#b99ce9'],
                ].map(([id, start, end]) => (
                  <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={start} />
                    <stop offset="100%" stopColor={end} />
                  </linearGradient>
                ))}
              </defs>
              <XAxis dataKey="label" hide />
              <Tooltip
                cursor={{ fill: '#fff1e966' }}
                contentStyle={{ borderRadius: 12, fontSize: 11 }}
              />
              <Bar
                dataKey="registered"
                name="Registrations"
                fill="url(#coral)"
                radius={[7, 7, 2, 2]}
                maxBarSize={45}
                isAnimationActive={false}
              />
              <Bar
                dataKey="checkedIn"
                name="Check-ins"
                fill="url(#lilac)"
                radius={[7, 7, 2, 2]}
                maxBarSize={45}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="fine">
            {hourly ? 'No activity on the event date.' : 'No activity this week.'}
          </p>
        )}
      </div>
      <div className="daylabels">
        {data.map(({ label }, i) => (
          <span key={label}>
            {hourly ? (i % Math.ceil(data.length / 6) === 0 ? label : '') : label[0]}
          </span>
        ))}
      </div>
      <div className="chart-key">
        <span>
          <i className="dot" style={{ display: 'inline-block' }} /> Registrations
        </span>
        <span>◌ Check-ins</span>
      </div>
    </article>
  )
}
