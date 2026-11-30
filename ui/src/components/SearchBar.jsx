import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import appData from '../data/app-data.json'

function normalize(s) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function initials(s) {
  return s
    .split(' ')
    .map((w) => w[0])
    .join('')
}

function scoreText(text, query) {
  if (!query || !text) return 0
  if (text === query) return 1000
  if (text.startsWith(query)) return 800
  if (text.split(' ').some((w) => w.startsWith(query))) return 700
  if (initials(text) === query) return 650
  if (text.includes(query)) return 500
  if (query.split(' ').every((t) => t && text.includes(t))) return 450
  // subsequence: every query char appears in order (typo tolerance)
  let i = 0
  for (const ch of text) {
    if (ch === query[i]) i++
  }
  return i === query.length && query.length >= 3 ? 200 : 0
}

// Candidates: the 32 countries (name, ISO code), every health-system region
// code (like CHN-R04), and the six WHO regions (opening the alphabetically
// first covered country). All case-insensitive and fuzzy-tolerant.
const CANDIDATES = []
for (const c of appData.countries) {
  CANDIDATES.push({
    kind: 'country',
    label: c.name,
    sub: c.iso3,
    iso3: c.iso3,
    regionCode: null,
    texts: [normalize(c.name), c.iso3.toLowerCase()],
  })
}
{
  const firstByWho = {}
  for (const c of appData.countries) {
    const w = normalize(c.whoRegion)
    if (!firstByWho[w] || c.name < firstByWho[w].name) firstByWho[w] = c
  }
  for (const c of Object.values(firstByWho)) {
    CANDIDATES.push({
      kind: 'WHO region',
      label: c.whoRegion,
      sub: `opens ${c.name}`,
      iso3: c.iso3,
      regionCode: null,
      texts: [normalize(c.whoRegion)],
    })
  }
}
for (const [iso3, regions] of Object.entries(appData.regionsByCountry)) {
  for (const r of regions) {
    CANDIDATES.push({
      kind: 'region code',
      label: r.code,
      sub: r.name,
      iso3,
      regionCode: r.code,
      texts: [normalize(r.code)],
    })
  }
}

export default function SearchBar({ onPick }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const q = normalize(query)

  const matches = useMemo(() => {
    if (!q) return []
    const out = []
    for (const cand of CANDIDATES) {
      const score = Math.max(...cand.texts.map((t) => scoreText(t, q)))
      if (score > 0) out.push({ cand, score })
    }
    out.sort((a, b) => b.score - a.score || a.cand.label.localeCompare(b.cand.label))
    return out.slice(0, 6).map((m) => m.cand)
  }, [q])

  useEffect(() => setActive(0), [q])

  const pick = (m) => {
    if (!m) return
    onPick(m.iso3, m.regionCode)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(a + 1, matches.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (matches.length > 0) pick(matches[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <div className={`search ${open && q ? 'search-open' : ''}`}>
      <div className="search-box">
        <Search size={16} strokeWidth={2.2} aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder="Search a country or region code"
          aria-label="Search a country or region code"
          spellCheck="false"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </div>
      {open && q && (
        <div className="search-drop" ref={listRef} role="listbox">
          {matches.length === 0 && (
            <div className="search-empty">
              No match. Try a country name, a code like KEN, or a region code like CHN-R04.
            </div>
          )}
          {matches.map((m, i) => (
            <button
              key={`${m.kind}-${m.label}-${m.regionCode ?? ''}`}
              className={`search-item ${i === active ? 'is-active' : ''}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(m)}
            >
              <span className="search-item-label">{m.label}</span>
              <span className="search-item-sub">{m.sub}</span>
              <span className="search-item-kind">{m.kind}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
