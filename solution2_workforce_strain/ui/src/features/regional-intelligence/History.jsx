import Trend from './Trend.jsx';
import React from 'react';
import { score } from '../../data.js';

export default function History({
  rows,
  regions,
  current,
  years,
  year,
  select,
}) {
  if (!current) return null;
  const lookup = new Map(
    rows.map((row) => [row.system_id + '/' + row.year, row]),
  );
  const get = (region, y) => lookup.get(region.system_id + '/' + y)?.[score];
  return (
    <div className="historyGrid">
      <section>
        <div className="eyebrow">ANNUAL STRAIN · 0–100</div>
        <h2>{current.system_name} over time</h2>
        <Trend region={current} years={years} year={year} get={get} select={select}/>
      </section>
      <section>
        <div className="eyebrow">ANNUAL STRAIN · LOWER TO HIGHER</div>
        <h2>Regional pressure matrix</h2>
        <table className="matrix">
          <thead>
            <tr>
              <th>Region</th>
              {years.map((y) => (
                <th key={y}>{y}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {regions.map((region) => (
              <tr key={region.system_id}>
                <th>{region.system_name}</th>
                {years.map((y) => {
                  const value = get(region, y);
                  return (
                    <td key={y}>
                      <button
                        disabled={value == null}
                        aria-label={
                          region.system_name + ', ' + y + ', score ' + value
                        }
                        aria-pressed={current === region && year === y}
                        data-tip={y + ' · ' + value?.toFixed(2)} style={{'--dot': 'hsl(20 92% '+(96-(value||0)*.5)+'%)'}}
                        onClick={() => select(region, y)}
                      >
                        <i aria-hidden="true"/>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table><small className="matrixKey">Lower <i/> Higher · annual strain</small>
      </section>
    </div>
  );
}
