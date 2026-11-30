import { useEffect, useRef } from 'react'
import { fmt1 } from '../lib/regionText.js'

// The list of a country's health-system regions, most recent year per region
// (all data pre-processed from 06_fragility_ranking_full_1272.csv).
export default function RegionList({ country, regions, highlightCode, onHighlightDone, onSelectRegion }) {
  const listRef = useRef(null)

  useEffect(() => {
    if (!highlightCode) return
    const el = listRef.current?.querySelector(`[data-code="${highlightCode}"]`)
    if (el) {
      el.scrollIntoView({ block: 'center' })
      el.classList.add('is-flash')
      const t = setTimeout(() => el.classList.remove('is-flash'), 2400)
      const done = setTimeout(() => onHighlightDone?.(), 2600)
      return () => {
        clearTimeout(t)
        clearTimeout(done)
      }
    }
    onHighlightDone?.()
  }, [highlightCode, onHighlightDone])

  const year = regions.length ? regions[0].year : ''
  const sorted = [...regions].sort((a, b) => b.fragilityScore - a.fragilityScore)

  return (
    <section className="panel region-list" aria-label={`Regions of ${country.name}`}>
      <h2 className="panel-title">{country.name}</h2>
      <p className="panel-sub">
        {regions.length} health-system regions · most recent data {year}
      </p>
      <p className="panel-note">Strain score 0 to 100, from the fragility analysis. Higher means more strain.</p>
      <div className="region-rows" ref={listRef}>
        {sorted.map((r) => (
          <button
            key={r.code}
            data-code={r.code}
            className="region-row"
            onClick={() => onSelectRegion(r.code)}
          >
            <span className="region-row-name">{r.name}</span>
            <span className="region-row-code">{r.code}</span>
            <span className="region-row-score">{fmt1(r.fragilityScore)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
