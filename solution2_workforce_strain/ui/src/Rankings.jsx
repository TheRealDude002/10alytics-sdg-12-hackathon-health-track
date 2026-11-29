import React, { useState } from 'react';
import Details from './Details.jsx';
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
  const matches = data.regions
    .filter(
      (row) =>
        filters.every(([key]) => !choices[key] || row[key] === choices[key]) &&
        (row.system_name + ' ' + row.country_name)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      ascending ? a[meanScore] - b[meanScore] : b[meanScore] - a[meanScore],
    );
  const current =
    matches.find((row) => row.system_id === selected) || matches[page * 10];
  return (
    <>
      <header>
        <div className="eyebrow">WORKFORCE & CARE</div>
        <h1>Regional strain</h1>
        <p>Explore the rankings and see what drives each region’s score.</p>
      </header>
      <div className="metrics">
        {[
          ['Regions', data.regions.length],
          ['Countries', new Set(data.regions.map((r) => r.country_name)).size],
          ['First year', Math.min(...data.annual.map((r) => r.year))],
          ['Latest year', Math.max(...data.annual.map((r) => r.year))],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <div className="grid">
        <section className="panel">
          <h2>Region rankings</h2>
          <p>Higher average scores indicate greater strain.</p>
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
              {matches.slice(page * 10, page * 10 + 10).map((row) => (
                <tr
                  key={row.system_id}
                  className={row === current ? 'active' : ''}
                >
                  <td>{row.region_rank_1_is_worst}</td>
                  <td>
                    <button
                      className="link"
                      onClick={() => setSelected(row.system_id)}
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
          {!matches.length && <p>No regions match these filters.</p>}
          <div className="pager">
            <small>
              {matches.length
                ? page * 10 + 1 + '–' + Math.min(matches.length, page * 10 + 10)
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
        {current && <Details region={current} annual={data.annual} />}
      </div>
    </>
  );
}
