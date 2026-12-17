export function SegmentedUrgency({ score = 0 }) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0))
  const filledCount = Math.max(1, Math.round((clamped / 100) * 5))

  return (
    <div className="urgency-segments" role="img" aria-label={`Urgency ${clamped} out of 100`}>
      {[0, 1, 2, 3, 4].map((index) => (
        <span
          key={index}
          className={`urgency-seg ${index < filledCount ? 'is-filled' : ''}`}
        />
      ))}
    </div>
  )
}

export function CompactUrgency({ score = 0 }) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0))
  const high = clamped >= 70
  return (
    <div className="compact-urgency">
      <div className="compact-track" aria-hidden="true">
        <div
          className={`compact-fill ${high ? 'is-high' : ''}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="compact-score">{clamped}</span>
    </div>
  )
}
