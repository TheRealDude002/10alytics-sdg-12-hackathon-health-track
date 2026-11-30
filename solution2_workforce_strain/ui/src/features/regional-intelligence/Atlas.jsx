import React, { useMemo, useState, useEffect, useRef } from 'react';
import Earth from './Earth.jsx';
import geography from './geography.json';
import { score } from '../../data.js';

const radians = Math.PI / 180;
const land = Object.values(geography).flatMap((country) => country.dots);

function clampPitch(pitch) {
  return Math.max(-89, Math.min(89, pitch));
}

function project([longitude, latitude], center, flat, tilt) {
  if (flat) return [30 + (longitude + 180) * 1.85, 16 + (85 - latitude) * 1.85];
  const lon = (longitude - center) * radians;
  const lat = latitude * radians;
  const depth =
    Math.sin(lat) * Math.sin(tilt) +
    Math.cos(lat) * Math.cos(tilt) * Math.cos(lon);
  if (depth < 0) return null;
  return [
    360 + 157 * Math.cos(lat) * Math.sin(lon),
    171 -
      157 *
        (Math.sin(lat) * Math.cos(tilt) -
          Math.cos(lat) * Math.sin(tilt) * Math.cos(lon)),
  ];
}

export function countryMeans(rows) {
  const totals = new Map();
  for (const row of rows) {
    const group = totals.get(row.country_name) || { total: 0, count: 0 };
    totals.set(row.country_name, {
      total: group.total + row[score],
      count: group.count + 1,
    });
  }
  return [...totals].map(([name, { total, count }]) => ({
    name,
    value: total / count,
    count,
  }));
}

export default function Atlas({ rows, country, onCountry, year }) {
  const [flat, setFlat] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState(geography[country]?.anchor[0] || 0);
  const [pitch, setPitch] = useState(22);
  const [countryCard, setCountryCard] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const camera = useRef({
    angle: geography[country]?.anchor[0] || 0,
    velocity: 0,
    pitch: 22,
    pitchVelocity: 0,
    idleAt: 0,
    pointer: null,
    focus: null,
  });
  const svgRef = useRef(null);
  const atlasRef = useRef(null);
  const reducedMotion = useRef(false);
  const focusedCountry = useRef(country);
  useEffect(() => {
    if (flat) return;
    const map = svgRef.current;
    function zoomWithWheel(event) {
      if (!event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      setZoom((value) =>
        Math.max(1, Math.min(1.5, value + Math.sign(-event.deltaY) * 0.1)),
      );
    }
    map.addEventListener('wheel', zoomWithWheel, { passive: false });
    return () => map.removeEventListener('wheel', zoomWithWheel);
  }, [flat]);
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => {
      reducedMotion.current = preference.matches;
      if (preference.matches) {
        camera.current.focus = null;
        camera.current.velocity = 0;
        camera.current.pitchVelocity = 0;
      }
    };
    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);
  useEffect(() => {
    if (focusedCountry.current === country) return;
    focusedCountry.current = country;
    const desired = geography[country]?.anchor[0];
    if (desired === undefined) return;
    const current = camera.current;
    const delta = ((((desired - current.angle + 540) % 360) + 360) % 360) - 180;
    current.velocity = 0;
    current.pitchVelocity = 0;
    current.idleAt = performance.now() + 1800;
    if (reducedMotion.current) {
      current.angle += delta;
      setCenter(current.angle);
    } else {
      current.focus = { start: current.angle, delta, from: performance.now() };
    }
  }, [country]);
  useEffect(() => {
    if (flat) return;
    let frame;
    let last = performance.now();
    let drawn = last;
    function animate(now) {
      const cameraState = camera.current;
      const frameTime = now - last;
      const elapsed = Math.min(frameTime / 1000, 0.05);
      last = now;
      if (!document.hidden && !reducedMotion.current && !cameraState.pointer) {
        if (cameraState.hoveringPin && cameraState.focus) {
          cameraState.focus.from += frameTime;
        } else if (cameraState.focus) {
          const { start, delta, from, startPitch, endPitch } = cameraState.focus;
          const progress = Math.min(1, (now - from) / 650);
          const eased = 1 - (1 - progress) ** 3;
          cameraState.angle = start + delta * eased;
          if (endPitch !== undefined) {
            cameraState.pitch = startPitch + (endPitch - startPitch) * eased;
          }
          if (progress === 1) cameraState.focus = null;
        } else if (!cameraState.hoveringPin) {
          cameraState.velocity *= Math.exp(-4 * elapsed);
          cameraState.pitchVelocity *= Math.exp(-4 * elapsed);
          cameraState.pitch = clampPitch(cameraState.pitch + cameraState.pitchVelocity * elapsed);
          const ramp = Math.min(
            1,
            Math.max(0, (now - cameraState.idleAt) / 1200),
          );
          cameraState.angle += (cameraState.velocity + 2.8 * ramp) * elapsed;
        }
      }
      // Limit canvas texture and coastline updates on ordinary laptops.
      if (now - drawn >= 33 && !document.hidden) {
        setCenter(cameraState.angle);
        setPitch(Math.round(cameraState.pitch * 2) / 2);
        drawn = now;
      }
      frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [flat]);
  function pointerDown(event) {
    if (flat || event.button !== 0 || !event.isPrimary) return;
    const state = camera.current;
    state.suppressClick = false;
    state.pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      moved: false,
    };
    state.focus = null;
    state.velocity = 0;
    state.pitchVelocity = 0;
  }
  function pointerMove(event) {
    const state = camera.current;
    const pointer = state.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const now = performance.now();
    const delta = event.clientX - pointer.x;
    const verticalDelta = event.clientY - pointer.y;
    if (!pointer.moved) {
      if (Math.hypot(delta, verticalDelta) < 4) return;
      pointer.moved = true;
      hideCountryCard();
      svgRef.current.setPointerCapture(event.pointerId);
    }
    const scale = 180 / Math.min(svgRef.current.clientWidth, svgRef.current.clientHeight);
    const degrees = -delta * scale;
    const pitchDelta = verticalDelta * scale;
    const elapsed = Math.max((now - pointer.time) / 1000, 0.016);
    state.angle += degrees;
    state.pitch = clampPitch(state.pitch + pitchDelta);
    state.velocity = Math.max(-100, Math.min(100, degrees / elapsed));
    state.pitchVelocity = Math.max(-100, Math.min(100, pitchDelta / elapsed));
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.time = now;
  }
  function pointerUp(event) {
    const state = camera.current;
    if (state.pointer?.id !== event.pointerId) return;
    if (state.pointer.moved) state.suppressClick = true;
    if (event.type !== 'pointerup' || performance.now() - state.pointer.time > 100) {
      state.velocity = 0;
      state.pitchVelocity = 0;
    }
    state.pointer = null;
    state.idleAt = performance.now() + 1800;
    if (svgRef.current.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
  }
  const coastline = useMemo(
    () =>
      land
        .map((p) => project(p, center, flat, pitch * radians))
        .filter(Boolean)
        .map(([x, y]) => 'M' + x.toFixed(1) + ',' + y.toFixed(1) + 'h0.1')
        .join(' '),
    [center, flat, pitch],
  );
  const countries = useMemo(
    () => countryMeans(rows).sort((a, b) => a.name.localeCompare(b.name)),
    [rows],
  );
  const activeCountry = countries.find((entry) => entry.name === country);
  const locationPoint = userLocation && project(userLocation, center, flat, pitch * radians);
  function showCountryCard(event, entry) {
    if (camera.current.pointer?.moved) return;
    const atlas = atlasRef.current.getBoundingClientRect();
    const marker = event.currentTarget.getBoundingClientRect();
    const inset = Math.min(100, atlas.width / 2);
    setCountryCard({
      ...entry,
      left: Math.max(inset, Math.min(atlas.width - inset, marker.left + marker.width / 2 - atlas.left)),
      top: marker.top - atlas.top - 8,
    });
    camera.current.hoveringPin = true;
  }
  function hideCountryCard() {
    camera.current.hoveringPin = false;
    setCountryCard(null);
  }
  function centerOnLocation([longitude, latitude]) {
    hideCountryCard();
    setZoom(1);
    if (svgRef.current?.classList.contains('flatMap')) return;
    const angle = camera.current.angle;
    const delta = ((((longitude - angle + 540) % 360) + 360) % 360) - 180;
    rotate(delta, clampPitch(latitude), 5000);
  }
  function locate() {
    if (userLocation) {
      centerOnLocation(userLocation);
      return;
    }
    if (!navigator.geolocation) {
      setLocationStatus('Location is unavailable here. Open Health Atlas on HTTPS or localhost.');
      return;
    }
    setLocating(true);
    setLocationStatus('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = [coords.longitude, coords.latitude];
        setUserLocation(point);
        setLocating(false);
        setLocationStatus('Your location is marked on the map.');
        centerOnLocation(point);
      },
      ({ code }) => {
        setLocating(false);
        setLocationStatus(code === 1 ? 'Location access was denied. Allow it in your browser to show your pin.' :
          'Could not find your location. Try again.');
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }
  function select(name) {
    onCountry(name);
  }
  function rotate(degrees, endPitch, idleDelay = 1800) {
    const state = camera.current;
    state.focus = reducedMotion.current
      ? null
      : { start: state.angle, delta: degrees, startPitch: state.pitch, endPitch, from: performance.now() };
    state.velocity = 0;
    state.pitchVelocity = 0;
    state.idleAt = performance.now() + idleDelay;
    if (reducedMotion.current) {
      state.angle += degrees;
      setCenter(state.angle);
      if (endPitch !== undefined) {
        state.pitch = endPitch;
        setPitch(endPitch);
      }
    }
  }
  return (
    <section className="atlas" ref={atlasRef}>
      <div className="atlasHead">
        <div>
          <div className="eyebrow">GEOGRAPHIC EXPLORER</div>
          <h2>Country strain atlas</h2>
        </div>
        <div className="switcher">
          {['Globe', 'Flat map'].map((name, i) => (
            <button
              key={name}
              aria-pressed={flat === Boolean(i)}
              onClick={() => {
                hideCountryCard();
                setFlat(Boolean(i));
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {activeCountry && (
        <div className="countryReadout">
          <small>{year} COUNTRY MEAN</small>
          <strong>{activeCountry.value.toFixed(2)}</strong>
          <span>{country}</span>
          <small>{activeCountry.count} matching regions</small>
        </div>
      )}
      <svg
        ref={svgRef}
        viewBox={flat ? '0 0 720 342' : '185 0 350 342'}
        aria-label={'Country average annual strain, ' + year}
        role="group"
        className={flat ? 'flatMap' : 'globeMap'}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        onLostPointerCapture={pointerUp}
        onPointerLeave={(event) => {
          hideCountryCard();
          if (!camera.current.pointer?.moved) pointerUp(event);
        }}
      >
        <defs>
          <radialGradient id="ocean" cx="34%" cy="29%" r="75%">
            <stop stopColor="#264b5a" />
            <stop offset=".75" stopColor="#112833" />
            <stop offset="1" stopColor="#07141b" />
          </radialGradient>
        </defs>
        <g
          transform={
            'translate(360 171) scale(' + zoom + ') translate(-360 -171)'
          }
        >
          {!flat && (
            <circle
              cx="360"
              cy="171"
              r="158"
              fill="url(#ocean)"
              stroke="var(--rim)"
            />
          )}
          <path d={coastline} className="land" />
          <Earth center={center} pitch={pitch} flat={flat} />
          {countries.map(({ name, value, count }) => {
            const geo = geography[name];
            const point = geo && project(geo.anchor, center, flat, pitch * radians);
            if (!point) return null;
            const [x, y] = point;
            return (
              <g
                className="pin"
                key={name}
                role="button"
                tabIndex={0}
                aria-label={`${name}, mean strain ${value.toFixed(2)} out of 100`}
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'touch') showCountryCard(event, { name, value, count });
                }}
                onPointerLeave={hideCountryCard}
                onFocus={(event) => showCountryCard(event, { name, value, count })}
                onBlur={hideCountryCard}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') hideCountryCard();
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    hideCountryCard();
                    select(name);
                  }
                }}
                onClick={() => {
                  if (camera.current.suppressClick && !flat) return;
                  hideCountryCard();
                  select(name);
                }}
              >
                <circle cx={x} cy={y} r="8" fill="transparent" />
                {name === country && (
                  <circle cx={x} cy={y} r="8" fill="none" stroke="#bf4819" />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r="3.5"
                  fill={
                    value < 35
                      ? 'var(--low)'
                      : value < 55
                        ? 'var(--mid)'
                        : 'var(--high)'
                  }
                />
              </g>
            );
          })}
          {locationPoint && <g className="atlasLocationPin" transform={`translate(${locationPoint.join(' ')})`}
            role="img" aria-label="Your location" pointerEvents="none">
            <ellipse cy="1" rx="5" ry="2" fill="#171b3b" opacity=".3" />
            <path d="M0 0C-2-4-7-7-7-12a7 7 0 0 1 14 0C7-7 2-4 0 0Z" />
            <circle cy="-12" r="2.6" fill="#fff" />
          </g>}
        </g>
      </svg>
      {countryCard && <div className="atlasCountryCard" role="tooltip"
        style={{ left: countryCard.left, top: countryCard.top }}>
        <strong>{countryCard.name}</strong>
        <small>{countryCard.value.toFixed(2)} / 100 · {countryCard.count} {countryCard.count === 1 ? 'region' : 'regions'}</small>
      </div>}
      <div className="mapTools">
        <button className="atlasLocate" type="button" disabled={locating} onClick={locate}
          aria-label={userLocation ? 'Center on my location' : 'Show my location'}
          title={userLocation ? 'Center on my location' : 'Show my location'}>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
            <path d="M12 3v3m0 12v3M3 12h3m12 0h3" strokeLinecap="round" />
          </svg>
        </button>
        {!flat && (
          <>
            <button
              aria-label="Rotate west"
              onClick={() => rotate(-30)}
            >
              ↶
            </button>
            <button
              aria-label="Rotate east"
              onClick={() => rotate(30)}
            >
              ↷
            </button>
          </>
        )}
        <button
          aria-label="Zoom in"
          disabled={zoom >= 1.5}
          onClick={() => setZoom(zoom + 0.25)}
        >
          +
        </button>
        <button
          aria-label="Zoom out"
          disabled={zoom <= 1}
          onClick={() => setZoom(zoom - 0.25)}
        >
          −
        </button>
      </div>
      {locationStatus && <small className="atlasLocationStatus" role="status">{locationStatus}</small>}
      <div className="atlasFoot">
        <label>
          Explore country
          <select
            value={country || ''}
            onChange={(e) => select(e.target.value)}
          >
            {!country && <option value="">Choose country</option>}
            {countries.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
        <div>
          <small>Mean annual strain · display bands</small>
          <div className="key">
            <span>● Below 35</span>
            <span>● 35–54.99</span>
            <span>● 55–100</span>
          </div>
        </div>
      </div>
    </section>
  );
}
