import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadDashboard } from './data.js';
import Rankings from './Rankings.jsx';
import Spending from './Spending.jsx';
import ComparativeExplorer from './features/analysis/ComparativeExplorer.jsx';
import RegionalDeepDive from './features/analysis/RegionalDeepDive.jsx';
import FragilityAnatomy from './features/analysis/FragilityAnatomy.jsx';
import BenchmarkIntelligence from './features/analysis/BenchmarkIntelligence.jsx';
import Inventory from './features/inventory/Inventory.jsx';
import Landing from './Landing.jsx';
import WorkspaceNavigation, { views, WorkspaceIcon } from './WorkspaceNavigation.jsx';
import './style.css';
import './dashboard.css';
import './styles/intelligence.css';
const destinations = [['home', 'Health Atlas home'], ['inventory', 'Pharmaceutical Inventory Intelligence'], ...views];

function readRoute() {
  const [page, query] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  return {
    page: destinations.some(([id]) => id === page) ? page :
      page === 'key-findings' || page === 'methodology' ? 'regional-intelligence' : 'home',
    showFindings: page === 'key-findings' || page === 'methodology',
    regionId: params.get('region'),
    requestedYear: Number(params.get('year')),
    inventoryView: params.get('view'),
  };
}
function Dashboard() {
  const [route, setRoute] = useState(readRoute);
  const { page } = route;
  const menu = useRef(null);
  const workspaceName = page === 'inventory' ? 'Inventory' : views.find(([id]) => id === page)?.[1];
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const updateRoute = () => setRoute(readRoute());
    window.addEventListener('hashchange', updateRoute);
    return () => window.removeEventListener('hashchange', updateRoute);
  }, []);
  useEffect(() => {
    const desktop = matchMedia('(min-width: 901px)');
    const closeDrawer = (event) => {
      if (event.matches && menu.current?.open) menu.current.close();
    };
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);
  useEffect(() => {
    if (!route.showFindings) window.scrollTo(0, 0);
  }, [page, route.showFindings]);
  useEffect(() => {
    if (!route.showFindings || !data) return;
    const section = document.getElementById('key-findings');
    section?.focus({ preventScroll: true });
    section?.scrollIntoView();
  }, [route, data]);
  useEffect(() => {
    loadDashboard()
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <div className={'layout rail' + (page === 'home' ? ' portalLayout' : ' appShell')}>
      <a className="skip" href="#content" onClick={(event) => {
        event.preventDefault();
        document.getElementById('content').focus();
      }}>
        Skip to content
      </a>
      {page !== 'home' && <>
        <aside className="workspaceSidebar" aria-label="Health Atlas navigation">
          <WorkspaceNavigation route={route} />
        </aside>
        <dialog className="workspaceDrawer" ref={menu} aria-label="Health Atlas navigation">
          <button className="workspaceClose" type="button" aria-label="Close navigation"
            onClick={() => menu.current.close()}><WorkspaceIcon name="close" /></button>
          <WorkspaceNavigation route={route} onNavigate={() => menu.current.close()} />
        </dialog>
      </>}
      <main id="content" tabIndex={-1}>
        {page !== 'home' && <div className="workspaceTop">
          <button className="workspaceToggle" type="button" aria-label="Open navigation" aria-haspopup="dialog"
            onClick={() => menu.current.showModal()}><WorkspaceIcon name="menu" /></button>
          <div><a href="#home">Health Atlas</a><span aria-hidden="true"> / </span>{workspaceName}</div>
          <span className="workspaceData">Simulated data</span>
        </div>}
        <article key={page}>
          {page === 'home' ? (
            <Landing workforce={data} />
          ) : page === 'inventory' ? (
            <Inventory requestedView={route.inventoryView} />
          ) : error ? (
            <p role="alert">
              {error} <button onClick={() => location.reload()}>Retry</button>
            </p>
          ) : !data ? (
            <p role="status">Loading regional results…</p>
          ) : page === 'regional-intelligence' ? (
            <Rankings data={data} />
          ) : page === 'resource-efficiency' ? (
            <Spending rows={data.frontier} />
          ) : page === 'comparative-explorer' ? (
            <ComparativeExplorer data={data} />
          ) : page === 'regional-deep-dive' ? (
            <RegionalDeepDive data={data} regionId={route.regionId} requestedYear={route.requestedYear} />
          ) : page === 'fragility-anatomy' ? (
            <FragilityAnatomy data={data} />
          ) : (
            <BenchmarkIntelligence rows={data.frontier} />
          )}
        </article>
      </main>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Dashboard />);
import './styles/command.css';

import './styles/workbench.css';
import './features/analysis/analysis.css';
import './features/analysis/labs.css';
import './features/inventory/inventory.css';
import './styles/portal.css';
import './styles/workspace.css';
