import React, { useState } from 'react';

export const views = [
  ['regional-intelligence', 'Regional Intelligence', 'globe'],
  ['resource-efficiency', 'Resource Efficiency Lab', 'activity'],
  ['comparative-explorer', 'Comparative Explorer', 'chart'],
  ['regional-deep-dive', 'Regional Deep Dive', 'person'],
  ['fragility-anatomy', 'Fragility Anatomy', 'sliders'],
  ['benchmark-intelligence', 'Benchmark Intelligence', 'target'],
];

const sections = [
  ['Workspaces', [
    ['home', 'Portal home', 'home'],
    ['inventory', 'Inventory', 'inventory'],
    views[0], views[2], views[1], views[3],
  ]],
  ['Inventory tools', [
    ['inventory?view=overview', 'Inventory overview', 'inventory', 'expiry waste dispensing fefo'],
    ['inventory?view=planning', 'Demand and stock planning', 'chart', 'forecast reorder overstock'],
    ['inventory?view=redistribution', 'Stock redistribution', 'transfer', 'hospital transfers'],
  ]],
  ['Research tools', [views[4], views[5], ['key-findings', 'Key findings', 'note', 'methodology research']]],
];

const paths = {
  home: 'm3 10 9-7 9 7v10h-6v-6H9v6H3Z',
  inventory: 'M3 7h18v13H3zM2 3h20v4H2zm7 10h6m-3-3v6',
  globe: 'M2 12h20M12 2a16 16 0 0 1 0 20 16 16 0 0 1 0-20Zm10 10a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  activity: 'M3 12h4l3-7 4 14 3-7h4',
  chart: 'M4 20h16M6 16v-4m6 4V5m6 11V9',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  sliders: 'M3 6h18M3 12h18M3 18h18M8 3v6m7 0v6m-4 0v6',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-4 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-4 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  note: 'M5 3h10l4 4v14H5zm4 7h6m-6 4h6m-6 4h4',
  transfer: 'M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4',
  search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm5 5 14 14M19 5 5 19',
  alert: 'M12 3 2 20h20ZM12 9v4m0 3v.2',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  cost: 'M12 2v20m5-15H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H6',
};

export function WorkspaceIcon({ name }) {
  return <svg className="workspaceIcon" viewBox="0 0 24 24" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

export default function WorkspaceNavigation({ route, onNavigate }) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const isCurrent = (id) => {
    if (id === 'key-findings') return route.showFindings;
    if (id.startsWith('inventory?')) {
      return route.page === 'inventory' && id.endsWith('=' + (route.inventoryView || 'overview'));
    }
    return !route.showFindings && id === route.page;
  };
  const matching = sections.map(([section, items]) => [section, items.filter(([, label, , tags]) =>
    (label + ' ' + (tags ?? '')).toLowerCase().includes(search),
  )]);
  return <>
    <a className="workspaceBrand" href="#home" onClick={onNavigate}>
      <img src={import.meta.env.BASE_URL + 'health-atlas.svg'} width="29" height="29" alt="" />
      Health Atlas
    </a>
    <label className="workspaceSearch">
      <WorkspaceIcon name="search" />
      <input type="search" aria-label="Find a dashboard tool" placeholder="Find a tool…" value={query}
        onChange={(event) => setQuery(event.target.value)} />
    </label>
    <nav aria-label="Dashboard views" className="workspaceNav">
      {matching.map(([section, items]) => items.length ? <section key={section}>
        <h2>{section}</h2>
        <div className={section === 'Workspaces' && !search ? 'workspaceTiles' : 'workspaceLinks'}>
          {items.map(([id, label, icon]) => <a key={id} href={'#' + id}
            aria-current={isCurrent(id) ? (id === 'inventory' ? 'true' : 'page') : undefined}
            onClick={() => { setQuery(''); onNavigate?.(); }}>
            <WorkspaceIcon name={icon} /><span>{label}</span>
          </a>)}
        </div>
      </section> : null)}
      {matching.every(([, items]) => !items.length) && <p role="status">No tools match this search.</p>}
    </nav>
    <footer className="workspaceFooter"><span>12</span><div><strong>SDG 12</strong><small>Healthcare resource use</small></div></footer>
  </>;
}
