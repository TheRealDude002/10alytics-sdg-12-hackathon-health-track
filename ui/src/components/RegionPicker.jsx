import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'

// Searchable region picker: typing filters by country, region name, or code,
// so a region at the bottom of a 212-entry list is two keystrokes away
// instead of a long scroll through a plain select. Enter or a click picks the
// highlighted match; Escape or an outside click closes it.
export default function RegionPicker({ label, value, catalog, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const wrapRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  const selected = value ? catalog.byCode[value] : null
  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return catalog.list
    return catalog.list.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.country.toLowerCase().includes(q) ||
        entry.code.toLowerCase().includes(q),
    )
  }, [query, catalog])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      // Let the popover mount before focusing, so the page does not jump.
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => {
    listRef.current
      ?.querySelector('.region-option.is-active')
      ?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const pick = (code) => {
    onChange(code)
    setOpen(false)
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault()
      pick(results[active].code)
    }
  }

  return (
    <div className={`region-picker ${open ? 'is-open' : ''}`} ref={wrapRef}>
      {label && <span className="inv-filter-label">{label}</span>}
      <button
        type="button"
        className="region-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={`region-picker-value ${selected ? '' : 'is-empty'}`}>
          {selected ? `${selected.country} · ${selected.name}` : 'Search country or region…'}
        </span>
        <ChevronDown size={15} strokeWidth={2.4} aria-hidden="true" />
      </button>
      {open && (
        <div className="region-picker-pop" role="dialog" aria-label={label || 'Choose a region'}>
          <div className="region-picker-search">
            <Search size={14} strokeWidth={2.4} aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Type a country, region, or code…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onKeyDown}
              aria-label="Search regions"
              autoComplete="off"
            />
          </div>
          <ul className="region-picker-list" role="listbox" ref={listRef}>
            {results.map((entry, index) => (
              <li key={entry.code} role="option" aria-selected={entry.code === value}>
                <button
                  type="button"
                  className={`region-option ${index === active ? 'is-active' : ''} ${
                    entry.code === value ? 'is-selected' : ''
                  }`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(entry.code)}
                >
                  <span className="region-option-country">{entry.country}</span>
                  <span className="region-option-name">{entry.name}</span>
                </button>
              </li>
            ))}
            {!results.length && <li className="region-picker-empty">No match for “{query}”</li>}
          </ul>
          <div className="region-picker-foot">
            {results.length} of {catalog.list.length} regions
          </div>
        </div>
      )}
    </div>
  )
}
