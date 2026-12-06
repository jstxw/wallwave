import type { ModelRun } from './types'

const whole = (v: number) => Math.round(v * 100)
/** Shorter column headings for narrow screens, where "conditions" doesn't fit a column. */
const SHORT: Record<string, string> = { test: 'Seen' }

/**
 * Per-activity recall for every test condition, from scratch → pretrained: a real table (its own
 * accessible view). Each cell prints both numbers and draws a pair of thin meters (gray, then accent).
 */
export default function ActivityTable({ scratch, pretrained }: { scratch: ModelRun; pretrained: ModelRun }) {
  const activities = scratch.splits[0].activities
  return <div className="activity-table-wrap">
    <table className="activity-table">
      <caption className="sr-only">Share of each activity recognised correctly, by test condition: {scratch.label.toLowerCase()}, then {pretrained.label.toLowerCase()}</caption>
      <thead>
        <tr><th scope="col">Activity</th>{scratch.splits.map(s => <th key={s.id} scope="col">
          {SHORT[s.id] ? <><span className="label-long">{s.label}</span><span className="label-short" aria-hidden="true">{SHORT[s.id]}</span></> : s.label}
        </th>)}</tr>
      </thead>
      <tbody>
        {activities.map(a => <tr key={a.id}>
          <th scope="row">{a.label}</th>
          {scratch.splits.map((s, i) => {
            const before = s.activities.find(c => c.id === a.id)!
            const after = pretrained.splits[i].activities.find(c => c.id === a.id)!
            const detail = `${scratch.label}: ${before.correct.toLocaleString('en-US')} of ${before.support.toLocaleString('en-US')}. `
              + `${pretrained.label}: ${after.correct.toLocaleString('en-US')} of ${after.support.toLocaleString('en-US')}.`
            return <td key={s.id} title={detail}>
              <span className="activity-change num" aria-hidden="true">
                <span className="activity-before">{whole(before.recall)}<span className="activity-arrow">→</span></span>
                <span className="activity-after">{whole(after.recall)}%</span>
              </span>
              <span className="activity-meters" aria-hidden="true">
                <i className="is-scratch"><b style={{ width: `${before.recall * 100}%` }}/></i>
                <i className="is-pretrained"><b style={{ width: `${after.recall * 100}%` }}/></i>
              </span>
              <span className="sr-only">{whole(before.recall)}% → {whole(after.recall)}% ({detail})</span>
            </td>
          })}
        </tr>)}
      </tbody>
    </table>
  </div>
}
