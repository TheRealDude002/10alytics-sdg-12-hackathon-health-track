import React, { useId, useState } from 'react';

export function RegionPicker({ label, regions, value, onChange, disabled }) {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const chosen = regions.find((region) => region.system_id === value);
  const search = query.trim().toLocaleLowerCase();
  const matches = regions.filter((region) => region !== chosen &&
    (region.system_name + ' ' + region.country_name).toLocaleLowerCase().includes(search),
  );
  return (
    <div className="analysisPicker">
      <label htmlFor={searchId}>Search {label.toLowerCase()}</label>
      <input
        id={searchId}
        type="search"
        value={query}
        placeholder="Region or country"
        onChange={(event) => setQuery(event.target.value)}
        disabled={disabled}
      />
      <select
        aria-label={label}
        value={value ?? ''}
        disabled={disabled || !matches.length}
        onChange={(event) => {
          onChange(event.target.value);
          setQuery('');
        }}
      >
        {!chosen && <option value="" disabled>{matches.length ? 'Choose a region' : 'No matching regions'}</option>}
        {[...(chosen ? [chosen] : []), ...matches].map((region) => (
          <option key={region.system_id} value={region.system_id}>{region.system_name}</option>
        ))}
      </select>
      {search && !matches.length && chosen && <small role="status">No other matching regions.</small>}
    </div>
  );
}

export function YearPicker({ years, value, onChange }) {
  return (
    <label className="analysisYear">
      Analysis year
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {years.map((year) => <option key={year}>{year}</option>)}
      </select>
    </label>
  );
}

export function AnalysisPanel({ title, children }) {
  return <section className="panel analysisPanel"><h2>{title}</h2>{children}</section>;
}
