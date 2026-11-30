import React, { useEffect, useState } from 'react';
import Overview from './Overview.jsx';
import Planning from './Planning.jsx';
import Redistribution from './Redistribution.jsx';
import { inventoryViews, loadInventory } from './data.js';

const views = [
  ['overview', 'Inventory Overview'],
  ['planning', 'Demand and Stock Planning'],
  ['redistribution', 'Stock Redistribution'],
];

function InventoryView({ view }) {
  const [result, setResult] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    Promise.all(inventoryViews[view].map(async (key) => [key, await loadInventory(key)]))
      .then((entries) => { if (mounted) setResult({ data: Object.fromEntries(entries) }); })
      .catch((error) => { if (mounted) setResult({ error: error.message }); });
    return () => { mounted = false; };
  }, [view, attempt]);
  if (result.error) return <p role="alert">{result.error}. <button onClick={() => { setResult({}); setAttempt(attempt + 1); }}>Retry</button></p>;
  if (!result.data) return <p role="status">Loading inventory records…</p>;
  if (view === 'overview') return <Overview data={result.data} />;
  if (view === 'planning') return <Planning data={result.data} />;
  return <Redistribution rows={result.data.transfers} />;
}

export default function Inventory({ requestedView }) {
  const view = views.some(([key]) => key === requestedView) ? requestedView : 'overview';
  return <div className="analysisPage inventoryPage">
    <header>
      <h1>Pharmaceutical Inventory Intelligence</h1>
      <p>Find medicines at risk of going to waste, plan orders, and see where stock could be shared.</p>
      <small>Simulated hospitals · Records from 1 Jan 2024 to 31 Dec 2025 · Stock snapshot on 31 Dec 2025 · Forecasts for 1–30 Jan 2026</small>
    </header>
    <nav className="inventoryTabs" aria-label="Inventory views">
      {views.map(([key, label]) => <a key={key} href={'#inventory?view=' + key} aria-current={view === key ? 'page' : undefined}>{label}</a>)}
    </nav>
    <InventoryView key={view} view={view} />
    <details className="panel analysisPanel inventoryMethods"><summary>How the inventory analysis works</summary>
      <p><strong>Expiry and waste.</strong> Unused stock that expired is counted as realized waste, valued at batch unit cost. Stock due within 30 days or critical at the snapshot is shown separately as at risk.</p>
      <p><strong>Demand and ordering.</strong> The Python forecast estimates daily dispensing using recent demand, weekday patterns and seasonal patterns from the prior year when available. It adjusts the recent estimate where stockouts suppress dispensing. Reorder suggestions account for delivery lead time, safety stock, and stock on hand or already scheduled.</p>
      <p><strong>Excess and transfers.</strong> The excess-stock check compares supply with expected use through the next expiry wave. Beyond the 30-day forecast, it uses a constant daily rate. Transfers compare forecast stock coverage, near-expiry supply and receiving shortages. They are planning suggestions.</p>
      <p><strong>Validation and limits.</strong> The supplied validation report checked stock arithmetic across all 2,115 batches. The published 30-day holdout reported an average absolute forecast error of 14.20 units per day, versus 16.70 for a simple recent-demand baseline. The model did not outperform that baseline for every category. Results use simulated data.</p>
    </details>
  </div>;
}
