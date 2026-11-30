import React, { useState } from 'react';
export default function Trend({ region, years, year, get, select }) {
  const [hover, setHover] = useState(null);
  const points = years.map((t,i) => [34 + i * 380 / Math.max(1, years.length-1), 112-get(region,t)]);
  const line = points.filter(p=>Number.isFinite(p[1])).map(p=>p.join(',')).join(' ');
  return <><svg className="trend" viewBox="0 0 438 138" aria-label="Annual strain, zero to one hundred">
    <defs><linearGradient id="areaInk" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#ffb58d"/><stop offset="1" stopColor="#fff7f0"/></linearGradient></defs>
    {[0,50,100].map(v=><g key={v}><line x1="34" x2="414" y1={112-v} y2={112-v} stroke="#eee"/><text x="2" y={116-v}>{v}</text></g>)}
    <polygon points={'34,112 '+line+' 414,112'} fill="url(#areaInk)"/><polyline points={line} fill="none" stroke="#d95a20" strokeWidth="2"/>
    {years.map((t,i)=><g key={t} role="button" tabIndex="0" aria-label={t+', strain '+get(region,t)} onFocus={()=>setHover(t)} onBlur={()=>setHover(null)} onMouseEnter={()=>setHover(t)} onMouseLeave={()=>setHover(null)} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();select(region,t)}}} onClick={()=>select(region,t)}>
      <rect x={points[i][0]-16} width="32" height="130" fill="transparent"/><circle cx={points[i][0]} cy={points[i][1]} r={year===t?5:3} fill="white" stroke="#db5c21" strokeWidth="2"/><text x={points[i][0]} y="133" textAnchor="middle">{t}</text></g>)}
    </svg><small>{hover??year} annual score · <b>{get(region,hover??year)?.toFixed(2)}</b></small></>;
}
