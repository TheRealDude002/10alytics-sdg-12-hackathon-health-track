import React, { useEffect, useState } from 'react';
import { dollars, loadInventory } from './features/inventory/data.js';

const destinations = [
  ['#inventory', 'Pharmaceutical Inventory', 'inventory', 'medicines expiry waste stock'],
  ['#regional-intelligence', 'Healthcare Workforce', 'globe', 'workforce strain regional rankings'],
  ['#inventory?view=planning', 'Demand and Stock Planning', 'chart', 'forecast demand reorder overstock'],
  ['#inventory?view=redistribution', 'Stock Redistribution', 'transfer', 'transfer hospital medicines'],
  ['#comparative-explorer', 'Compare Regions', 'chart', 'workforce radar regions'],
  ['#resource-efficiency', 'Resource Efficiency Lab', 'chart', 'spending outcomes'],
  ['#key-findings', 'Key Findings and Methodology', 'document', 'research methods simulated data'],
];

const paths = {
  home: 'm3 10 9-7 9 7v10h-6v-6H9v6H3Z',
  inventory: 'M3 7h18v13H3zM2 3h20v4H2zm7 10h6m-3-3v6',
  globe: 'M2 12h20M12 2a16 16 0 0 1 0 20 16 16 0 0 1 0-20Zm10 10a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  chart: 'M3 3v18h18M7 16l5-6 4 2 5-7',
  transfer: 'M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4',
  document: 'M5 3h10l4 4v14H5zm4 7h6m-6 4h6m-6 4h4',
  search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
};

function Icon({ name }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

export default function Landing({ workforce }) {
  const [waste, setWaste] = useState(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    let mounted = true;
    loadInventory('rollup').then((rows) => {
      if (mounted) setWaste(rows.find((row) => row.dimension === 'total' && row.scope.startsWith('realized')));
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  const changed = workforce?.frontier.filter((row) => row.any_axis_disagrees.toLowerCase() === 'true').length;
  const search = query.trim().toLowerCase();
  const matches = search ? destinations.filter(([, label, , terms]) => (label + ' ' + terms).toLowerCase().includes(search)) : [];

  return <div className="portalHome">
    <header className="portalHeader">
      <a className="portalBrand" href="#home">
        <img src={import.meta.env.BASE_URL + 'health-atlas.svg'} width="29" height="29" alt="" />
        Health Atlas
      </a>
      <nav aria-label="Main portal links">
        <a href="#inventory">Inventory</a>
        <a href="#regional-intelligence">Workforce</a>
        <a href="#portal-about">About</a>
      </nav>
      <span className="portalStatus">Simulated data</span>
    </header>

    <section className="portalHero" aria-labelledby="portal-title">
      <h1 id="portal-title">Welcome to Health Atlas!</h1>
      <form className="portalSearch" role="search" onSubmit={(event) => {
        event.preventDefault();
        if (matches.length) location.hash = matches[0][0];
      }}>
        <Icon name="search" />
        <input aria-label="Find a workspace or tool" type="search" value={query}
          onChange={(event) => setQuery(event.target.value)} placeholder="Search workspaces, forecasts, regional rankings and more…" />
        {search && <ul className="portalResults">
          {matches.length ? matches.map(([url, label]) => <li key={url}><a href={url}>{label}</a></li>) :
            <li role="status">No tools match this search.</li>}
        </ul>}
      </form>
    </section>

    <div className="portalGrid">
      <nav className="portalPanel portalMenu" aria-label="Portal tools">
        <a href="#home" aria-current="page"><Icon name="home" />Home page</a>
        {destinations.map(([url, label, icon]) => <a key={url} href={url}><Icon name={icon} />{label}</a>)}
      </nav>

      <div className="portalMain">
        <nav className="portalChoices" aria-label="Choose a workspace">
          {destinations.slice(0, 2).map(([url, label, icon]) => <a className="portalPanel portalChoice" key={url} href={url}>
            <span className="portalTile"><Icon name={icon} /></span>
            <strong>{label}</strong>
          </a>)}
        </nav>
        <section className="portalPanel portalWorkspace">
          <h2>Explore the workspaces</h2>
          <div>
            <h3><a href="#inventory">Pharmaceutical Inventory Intelligence</a></h3>
            <p>Find medicines at risk of expiring, see what to order, and review suggested transfers between hospitals.</p>
          </div>
          <div>
            <h3><a href="#regional-intelligence">Healthcare Workforce Intelligence</a></h3>
            <p>See where staffing and care are under pressure, compare regions, and explore how spending relates to outcomes.</p>
          </div>
        </section>
      </div>

      <div className="portalSide">
        <section className="portalPanel">
          <h2>At a glance</h2>
          {waste && <div className="portalFact"><strong>{dollars(waste.value_usd)}</strong><small>Value lost to expiry across {waste.batches} simulated batches.</small></div>}
          {changed != null && <div className="portalFact"><strong>{changed.toLocaleString()} of {workforce.frontier.length.toLocaleString()}</strong><small>Annual region records change classification for at least one outcome when the comparison group changes.</small></div>}
          {!waste && changed == null && <small>Explore the workspaces for the source results.</small>}
        </section>
        <section className="portalPanel" id="portal-about">
          <h2>About the portal</h2>
          <p>Health Atlas supports SDG 12 by showing where medicine waste could be reduced and where staffing or spending deserves a closer look.</p>
          <small>Simulated records · Inventory 2024–2025 · Workforce 2019–2024</small>
        </section>
      </div>
    </div>
  </div>;
}

