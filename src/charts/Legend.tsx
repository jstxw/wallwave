/** Series key above a chart: a short line for line charts, a small bar for bar charts. Text stays in text colours. */
export type LegendItem = { label: string; detail?: string; className: string }

export default function Legend({ items, mark }: { items: LegendItem[]; mark: 'line' | 'bar' }) {
  return <div className="chart-legend" aria-hidden="true">
    {items.map(item => <span key={item.label} className={`chart-legend-item ${item.className}`}>
      <i className={mark === 'bar' ? 'key-bar' : 'key-line'}/>
      <span>{item.label}{item.detail && <span className="chart-legend-detail"> · {item.detail}</span>}</span>
    </span>)}
  </div>
}
