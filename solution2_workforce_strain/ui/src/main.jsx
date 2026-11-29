import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadDashboard, outcomes } from './data.js';
import Rankings from './Rankings.jsx';
import Spending from './Spending.jsx';
import './style.css';
const views = ['Region rankings', 'Spending comparison', 'Reading guide'];
function Guide({ models }) {
  return (
    <>
      <header>
        <div className="eyebrow">METHODOLOGY</div>
        <h1>Reading guide</h1>
      </header>
      <section className="panel guide">
        <h2>How to read the scores</h2>
        <p>
          Rank 1 has the highest mean strain across the years shown. Annual
          scores lie on a common 0–100 scale. Higher scores indicate greater
          combined pressure from burnout, vacancies, readmissions and length of
          stay.
        </p>
        <h3>Why the benchmark matters</h3>
        <p>
          The same region can have different spending and outcome
          classifications when compared worldwide or within its income group.
          Switch benchmarks in Spending comparison to explore the difference.
        </p>
        <h3>How well the models fit</h3>
        <p>
          The full-sample models explain much less variation in readmissions
          than in hospital stays or emergency care. These percentages describe
          model fit.
        </p>
        {models
          .filter((r) => r.view === 'full sample')
          .map((r) => (
            <div className="factor" key={r.outcome}>
              <span>
                {outcomes[r.outcome] ||
                  (r.outcome === 'avg_length_of_stay_days'
                    ? 'Length of stay'
                    : r.outcome)}
              </span>
              <strong>{(100 * r.r_squared).toFixed(1)}%</strong>
            </div>
          ))}
      </section>
    </>
  );
}
function Dashboard() {
  const [view, setView] = useState(views[0]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    loadDashboard()
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <div className="layout">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <aside>
        <div className="brand">
          <b>H</b> Health Track
        </div>
        <nav aria-label="Dashboard views">
          {views.map((label, i) => (
            <button
              key={label}
              aria-current={label === view ? 'page' : undefined}
              onClick={() => setView(label)}
            >
              <span aria-hidden="true">{['▦', '◉', '≡'][i]}</span>
              {label}
            </button>
          ))}
        </nav>
        <small>SDG 12 · Health systems</small>
      </aside>
      <main id="content">
        <div className="top">
          Health systems dashboard <span>Synthetic data</span>
        </div>
        <article>
          {error ? (
            <p role="alert">
              {error} <button onClick={() => location.reload()}>Retry</button>
            </p>
          ) : !data ? (
            <p role="status">Loading regional results…</p>
          ) : view === views[0] ? (
            <Rankings data={data} />
          ) : view === views[1] ? (
            <Spending rows={data.frontier} />
          ) : (
            <Guide models={data.models} />
          )}
        </article>
      </main>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Dashboard />);
