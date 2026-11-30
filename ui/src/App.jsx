import { useState } from 'react'
import Globe from './globe/Globe.jsx'
import SearchBar from './components/SearchBar.jsx'
import RegionList from './components/RegionList.jsx'
import RegionPanel from './components/RegionPanel.jsx'
import InventoryView from './components/InventoryView.jsx'
import ExplorerView from './components/ExplorerView.jsx'
import BenchmarkView from './components/BenchmarkView.jsx'
import Sidebar from './components/Sidebar.jsx'
import { ChevronRight, PanelLeft } from 'lucide-react'
import appData from './data/app-data.json'

const isPhone = () => window.matchMedia('(max-width: 767px)').matches

const countryByIso3 = Object.fromEntries(appData.countries.map((c) => [c.iso3, c]))

export default function App() {
  const [view, setView] = useState('globe') // globe | country | region | compare | benchmark | response
  // Open by default on wide screens; on phones it would cover the globe,
  // so it starts closed there and the header icon opens it.
  const [sidebarOpen, setSidebarOpen] = useState(
    () => window.matchMedia('(min-width: 768px)').matches,
  )
  const [countryIso3, setCountryIso3] = useState(null)
  const [regionCode, setRegionCode] = useState(null)
  const [hasSelected, setHasSelected] = useState(false)
  const [highlightCode, setHighlightCode] = useState(null)

  // Click and search both land here, so the flight to a country is the same
  // animation either way.
  const selectCountry = (iso3, regionHint) => {
    setCountryIso3(iso3)
    setRegionCode(null)
    setView('country')
    setHasSelected(true)
    setHighlightCode(regionHint || null)
    if (isPhone()) setSidebarOpen(false)
  }
  const selectRegion = (code) => {
    setRegionCode(code)
    setView('region')
    if (isPhone()) setSidebarOpen(false)
  }
  const backToGlobe = () => {
    setView('globe')
    setCountryIso3(null)
    setRegionCode(null)
    setHighlightCode(null)
  }
  const backToList = () => {
    setView('country')
    setRegionCode(null)
  }
  const country = countryIso3 ? countryByIso3[countryIso3] : null
  const regions = countryIso3 ? appData.regionsByCountry[countryIso3] : []
  const region = regionCode ? regions.find((r) => r.code === regionCode) : null
  const globeFocused = view === 'country' || view === 'region'
  const sectionName = {
    compare: 'Compare regions',
    benchmark: 'Benchmark intelligence',
    response: 'Medicine planning',
  }[view]

  // Picking a section navigates and the sidebar retracts smoothly; the
  // toggle in the header brings it back.
  const navTo = (target) => {
    if (target === 'globe') backToGlobe()
    else setView(target)
    if (isPhone()) setSidebarOpen(false)
  }

  const globeMark = (
    <svg className="crumb-mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path
        d="M16 3c5 4.5 5 6 5 13s0 8.5-5 13c-5-4.5-5-6-5-13s0-8.5 5-13z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path d="M3.4 16h25.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  )

  return (
    <div className="app" data-view={view}>
      <Sidebar
        open={sidebarOpen}
        view={view}
        onNavigate={navTo}
        onClose={() => setSidebarOpen(false)}
      />
      <div className="app-main">
        <nav className="crumbs" aria-label="Where you are">
          {view === 'globe' ? (
            <h1 className="crumb-current crumb-current-home">
              {globeMark}
              Globe
            </h1>
          ) : (
            <>
              <button className="crumb" onClick={backToGlobe} title="Back to the globe">
                {globeMark}
                Globe
              </button>
              <ChevronRight className="crumb-sep" size={14} strokeWidth={2.4} aria-hidden="true" />
              {view === 'country' && country && <h1 className="crumb-current">{country.name}</h1>}
              {view === 'region' && country && (
                <>
                  <button className="crumb" onClick={backToList} title="Back to regions of this country">
                    {country.name}
                  </button>
                  <ChevronRight className="crumb-sep" size={14} strokeWidth={2.4} aria-hidden="true" />
                  <h1 className="crumb-current">{region ? region.name : 'Region'}</h1>
                </>
              )}
              {view !== 'country' && view !== 'region' && (
                <h1 className="crumb-current">{sectionName}</h1>
              )}
            </>
          )}
          <button
            className={`sidebar-toggle ${sidebarOpen ? 'is-open' : ''}`}
            onClick={() => setSidebarOpen((o) => !o)}
            aria-expanded={sidebarOpen}
            aria-label="Toggle the section menu"
          >
            <PanelLeft size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </nav>

        <main className="stage" data-view={view}>
          <Globe
            view={view}
            focusCountry={globeFocused ? countryIso3 : null}
            onSelect={selectCountry}
          />
          <div className="globe-veil" aria-hidden="true" />

          <div className="overlay-col">
            {(view === 'globe' || view === 'country') && <SearchBar onPick={selectCountry} />}
            {view === 'globe' && (
              <p className={`first-hint ${hasSelected ? 'is-hidden' : ''}`}>
                There is data for 32 countries here. Click one to see its regions.
              </p>
            )}
            {view === 'country' && country && (
              <RegionList
                key={country.iso3}
                country={country}
                regions={regions}
                highlightCode={highlightCode}
                onHighlightDone={() => setHighlightCode(null)}
                onSelectRegion={selectRegion}
              />
            )}
            {view === 'region' && region && country && (
              <RegionPanel
                region={region}
                country={country}
                honesty={appData.honesty}
                annual={appData.annual}
                peerMedians={appData.peerMedians}
              />
            )}
          </div>

          {view === 'compare' && (
            <ExplorerView appData={appData} />
          )}

          {view === 'benchmark' && (
            <BenchmarkView appData={appData} />
          )}

          {view === 'response' && <InventoryView pharma={appData.pharma} />}
        </main>
      </div>
    </div>
  )
}
