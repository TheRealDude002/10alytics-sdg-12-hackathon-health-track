import { Gauge, Globe2, Pill, Scale, X } from 'lucide-react'

const ITEMS = [
  {
    id: 'globe',
    label: 'Where strain shows',
    hint: '32 countries, 212 regions',
    icon: Globe2,
  },
  {
    id: 'compare',
    label: 'Compare regions',
    hint: 'Side by side, any year',
    icon: Scale,
  },
  {
    id: 'benchmark',
    label: 'Benchmark intelligence',
    hint: 'Against peer medians',
    icon: Gauge,
  },
  {
    id: 'response',
    label: 'Medicine supply planning',
    hint: 'Forecasts and reorders',
    icon: Pill,
  },
]

// The sections rail. On wide screens it is docked structural navigation
// that collapses by width (pushing the content); on phones it overlays as
// a drawer under the breadcrumb bar.
export default function Sidebar({ open, view, onNavigate, onClose }) {
  const isActive = (id) =>
    id === 'globe' ? view !== 'compare' && view !== 'benchmark' && view !== 'response' : view === id

  return (
    <>
      <div
        className={`sidebar-backdrop ${open ? 'is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar ${open ? 'is-open' : ''}`} aria-label="Sections">
        <div className="sidebar-shell">
          <div className="sidebar-head">
            <span className="sidebar-title">Sections</span>
            <button className="sidebar-close" onClick={onClose} aria-label="Close the menu">
              <X size={16} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
          <nav className="sidebar-nav">
            {ITEMS.map(({ id, label, hint, icon: Icon }) => (
              <button
                key={id}
                className={`sidebar-item ${isActive(id) ? 'is-active' : ''}`}
                onClick={() => onNavigate(id)}
                tabIndex={open ? 0 : -1}
              >
                <Icon size={17} strokeWidth={2.1} aria-hidden="true" />
                <span className="sidebar-item-text">
                  <span className="sidebar-item-label">{label}</span>
                  <span className="sidebar-item-hint">{hint}</span>
                </span>
              </button>
            ))}
          </nav>
          <p className="sidebar-foot">Simulated data · 32 countries · 212 regions · 2019 to 2024</p>
        </div>
      </aside>
    </>
  )
}
