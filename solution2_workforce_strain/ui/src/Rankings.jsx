import React, { useEffect, useState } from 'react';
import History from './features/regional-intelligence/History.jsx';
import Details from './Details.jsx';
import Atlas from './features/regional-intelligence/Atlas.jsx';
import AnnualProfile from './features/regional-intelligence/AnnualProfile.jsx';
import { profileHref } from './features/analysis/data.js';
import Methodology from './features/analysis/Methodology.jsx';
import { meanScore } from './data.js';

const filters = [
  ['income_group', 'Income group'],
  ['healthcare_model', 'Healthcare model'],
  ['who_region', 'WHO region'],
];
export default function Rankings({ data }) {
  const [query, setQuery] = useState('');
  const [choices, setChoices] = useState({});
  const [ascending, setAscending] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  function openProfile(id) {
    setSelected(id);
    setProfileOpen(true);
    if (window.matchMedia('(max-width: 1050px)').matches) {
      requestAnimationFrame(() => document.querySelector('.back').focus());
    }
  }
  const years = [...new Set(data.annual.map((row) => row.year))].sort();
  const [year, setYear] = useState(years.at(-1));
  const [playing, setPlaying] = useState(false);
  const [countryFilter, setCountryFilter] = useState('');
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (document.hidden) {
        setPlaying(false);
        return;
      }
      setYear(years[(years.indexOf(year) + 1) % years.length]);
    }, 1500);
    return () => clearTimeout(timer);
  }, [playing, year]);
  const eligible = data.regions.filter(
    (row) =>
      filters.every(([key]) => !choices[key] || row[key] === choices[key]) &&
      (row.system_name + ' ' + row.country_name)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const matches = eligible
    .filter((row) => !countryFilter || row.country_name === countryFilter)
    .sort((a, b) =>
      ascending ? a[meanScore] - b[meanScore] : b[meanScore] - a[meanScore],
    );
  const current =
    (expanded ? matches : matches.slice(page * 10, page * 10 + 10)).find(
      (row) => row.system_id === selected,
    ) || matches[page * 10];
  const regionIds = new Set(eligible.map((row) => row.system_id));
  const annual = data.annual.filter(
    (row) => row.year === year && regionIds.has(row.system_id),
  );
  const selectedAnnual = annual.find(
    (row) => row.system_id === current?.system_id,
  );
  return (
    <>
      <header>
        <div className="eyebrow">WORKFORCE & CARE</div>
        <h1>Regional intelligence</h1>
        <p>Explore the rankings and see what drives each region's score. <a className="link" href="#key-findings">Key findings</a></p>
      </header>
      <div className={'workspace' + (profileOpen ? ' viewing' : '')}>
        <div className="timeline">
          <strong>Historical timeline</strong>
          <button
            aria-label={playing ? 'Pause playback' : 'Play history'}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? 'Ⅱ Pause' : '▷ Play'}
          </button>
          {years.map((y) => (
            <button
              key={y}
              aria-pressed={y === year}
              onClick={() => {
                setYear(y);
                setPlaying(false);
              }}
            >
              {y}
            </button>
          ))}
        </div>
        <div className="metricStrip">
          <div><small>Regions in view</small><strong>{matches.length}</strong></div>
          <div><small>Countries represented</small><strong>{new Set(matches.map((row) => row.country_name)).size}</strong></div>
        </div>
        <div className={'command' + (expanded ? ' wideRank' : '')}>

          <Atlas
            rows={annual}
            year={year}
            country={current?.country_name}
            onCountry={(name) => {
              setCountryFilter(name);
              setPage(0);
              setSelected(null);
            }}
          />
          <AnnualProfile
            row={selectedAnnual}
            average={current?.[meanScore]}
            profileLink={current && profileHref(current.system_id, year)}
          />
        </div>
        <History
          rows={data.annual}
          regions={matches.slice(page * 10, page * 10 + 5)}
          current={current}
          year={year}
          years={years}
          select={(region, y) => {
            setSelected(region.system_id);
            setYear(y);
            setPlaying(false);
          }}
        />
          <section className="panel rankingList">
            <h2>
              Ranked regions <em>{matches.length}</em>
            </h2>
            <p>2019–2024 average · Higher scores indicate greater strain.</p>
            <label>
              Search regions
              <input
                type="search"
                value={query}
                placeholder="Region or country"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <details>
              <summary>Filter rankings</summary>
              <div className="filters">
                {filters.map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <select
                      value={choices[key] || ''}
                      onChange={(e) => {
                        setChoices({ ...choices, [key]: e.target.value });
                        setPage(0);
                      }}
                    >
                      <option value="">All</option>
                      {[...new Set(data.regions.map((r) => r[key]))]
                        .sort()
                        .map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
            {(countryFilter ||
              query ||
              Object.values(choices).some(Boolean)) && (
              <div className="activeFilters">
                <small>
                  {[countryFilter, query, ...Object.values(choices)]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                <button
                  onClick={() => {
                    setCountryFilter('');
                    setChoices({});
                    setQuery('');
                    setPage(0);
                  }}
                >
                  Reset filters
                </button>
              </div>
            )}
            <button
              className="expandRank"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? 'Compact rankings' : 'Expand rankings'}
            </button>
            <div className="rankScroll">
              <table>
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Region / country</th>
                    <th aria-sort={ascending ? 'ascending' : 'descending'}>
                      <button
                        onClick={() => {
                          setAscending(!ascending);
                          setPage(0);
                        }}
                      >
                        Avg. score {ascending ? '↑' : '↓'}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(expanded
                    ? matches
                    : matches.slice(page * 10, page * 10 + 10)
                  ).map((row) => (
                    <tr
                      key={row.system_id}
                      className={row === current ? 'active' : ''}
                    >
                      <td>{row.region_rank_1_is_worst}</td>
                      <td>
                        <button
                          className="link"
                          id={'region-' + row.system_id}
                          onClick={() => openProfile(row.system_id)}
                        >
                          {row.system_name}
                        </button>
                        <small>{row.country_name}</small>
                      </td>
                      <td>{row[meanScore].toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!matches.length && <p>No regions match these filters.</p>}
            <div
              className="pager"
              style={{ display: expanded ? 'none' : undefined }}
            >
              <small>
                {matches.length
                  ? page * 10 +
                    1 +
                    '–' +
                    Math.min(matches.length, page * 10 + 10)
                  : '0'}{' '}
                of {matches.length}
              </small>
              <button disabled={!page} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <button
                disabled={(page + 1) * 10 >= matches.length}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </section>
        <div className="grid">
          {current && (
            <div className="profile">
              <button
                className="back"
                onClick={() => {
                  setProfileOpen(false);
                  requestAnimationFrame(() =>
                    document
                      .getElementById('region-' + current.system_id)
                      ?.focus(),
                  );
                }}
              >
                ← Back to rankings
              </button>
              <details className="fullProfile" open={profileOpen || undefined}>
                <summary>Full regional profile and exact annual values</summary>
                <Details region={current} annual={data.annual} />
              </details>
            </div>
          )}
        </div>
      </div>
      <Methodology data={data} />
    </>
  );
}
