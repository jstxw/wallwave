import type { SplitResult } from './types'

const whole = (v: number) => `${Math.round(v * 100)}%`
/** Shorter column headings for narrow screens, where "conditions" doesn't fit a column. */
const SHORT: Record<string, string> = { test: 'Seen' }

/**
 * Per-activity recall for every test condition: a real table (its own accessible view)
 * with a thin meter under each number.
 */
export default function ActivityTable({ splits }: { splits: SplitResult[] }) {
  const activities = splits[0].activities
  return <div className="activity-table-wrap">
    <table className="activity-table">
      <caption className="sr-only">Share of each activity recognised correctly, by test condition</caption>
      <thead>
        <tr><th scope="col">Activity</th>{splits.map(s => <th key={s.id} scope="col">
          {SHORT[s.id] ? <><span className="label-long">{s.label}</span><span className="label-short" aria-hidden="true">{SHORT[s.id]}</span></> : s.label}
        </th>)}</tr>
      </thead>
      <tbody>
        {activities.map(a => <tr key={a.id}>
          <th scope="row">{a.label}</th>
          {splits.map(s => {
            const cell = s.activities.find(c => c.id === a.id)!
            const detail = `${cell.correct.toLocaleString('en-US')} of ${cell.support.toLocaleString('en-US')} recognised`
            return <td key={s.id} title={detail}>
              <span className="activity-value num">{whole(cell.recall)}</span>
              <span className="activity-meter" aria-hidden="true"><i style={{ width: `${cell.recall * 100}%` }}/></span>
              <span className="sr-only">, {detail}</span>
            </td>
          })}
        </tr>)}
      </tbody>
    </table>
  </div>
}
