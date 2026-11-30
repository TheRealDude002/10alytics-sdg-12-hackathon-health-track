import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { buildWorldGeometries, hitTestLitCountry, vec3ToLatLon } from './world.js'
import appData from '../data/app-data.json'

const DEG = Math.PI / 180
const EASE_IN_OUT_CUBIC = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

// Camera sits slightly above the equator at ~4 globe radii, so the globe
// fills about three quarters of the frame. A country faces the camera when
// the globe tilts by (latitude - camera elevation).
const CAM = { x: 0, y: 1.44, z: 3.74 }
const CAM_ELEV = Math.atan2(CAM.y, Math.hypot(CAM.x, CAM.z))

// Build the merged world geometries once at module scope, before the first
// paint, so the globe is already rotating on load (~30ms for 110m data).
const WORLD = buildWorldGeometries()
const litByIso3 = new Map(appData.countries.map((c) => [c.iso3, c]))

// ---------------------------------------------------------------------------
export default function Globe({ view, focusCountry, onSelect }) {
  const hostRef = useRef(null)
  const tipRef = useRef(null)
  const fpsRef = useRef(null)
  const stateRef = useRef(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    let pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(pixelRatio)
    renderer.setClearColor(0x000000, 0)
    host.appendChild(renderer.domElement)
    renderer.domElement.className = 'globe-canvas-el'

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20)
    camera.position.set(CAM.x, CAM.y, CAM.z)
    camera.lookAt(0, 0, 0)

    // Lights are calibrated for three.js physical lighting units (irradiance
    // is scaled by 1/pi), so an unlit material color lands close to its
    // palette value on the camera-facing side, with a soft warm gradient.
    scene.add(new THREE.AmbientLight(0xffffff, 2.8))
    const key = new THREE.DirectionalLight(0xfff3e2, 0.45)
    key.position.set(-2.2, 1.7, 2.6)
    scene.add(key)

    const globeGroup = new THREE.Group()
    scene.add(globeGroup)

    const ocean = new THREE.Mesh(
      new THREE.SphereGeometry(1, 64, 48),
      new THREE.MeshLambertMaterial({ color: 0xd3e2dc }),
    )
    globeGroup.add(ocean)

    const dimLand = new THREE.Mesh(
      WORLD.dimGeometry,
      new THREE.MeshLambertMaterial({ color: 0xc7c2af }),
    )
    globeGroup.add(dimLand)

    const litLand = new THREE.Mesh(
      WORLD.litGeometry,
      new THREE.MeshLambertMaterial({ color: 0x1e7a6d }),
    )
    globeGroup.add(litLand)

    // Hover + selected highlights: separate BufferGeometry objects that
    // share the lit position attribute, each with its own draw range (the
    // draw range is per-geometry state, so the meshes cannot share one).
    const hoverGeometry = new THREE.BufferGeometry()
    hoverGeometry.setAttribute('position', WORLD.litGeometry.getAttribute('position'))
    const selectGeometry = new THREE.BufferGeometry()
    selectGeometry.setAttribute('position', WORLD.litGeometry.getAttribute('position'))
    const hoverMesh = new THREE.Mesh(hoverGeometry, new THREE.MeshLambertMaterial({ color: 0x37a68f }))
    const selectMesh = new THREE.Mesh(selectGeometry, new THREE.MeshLambertMaterial({ color: 0x2a8d7b }))
    hoverMesh.frustumCulled = false
    selectMesh.frustumCulled = false
    hoverMesh.visible = false
    selectMesh.visible = false
    globeGroup.add(hoverMesh)
    globeGroup.add(selectMesh)

    const st = {
      renderer,
      camera,
      globeGroup,
      ocean,
      hoverMesh,
      selectMesh,
      rx: 0.32,
      ry: -0.65,
      zoom: 1,
      flight: null, // {t0, dur, from:{rx,ry,zoom}, to:{rx,ry,zoom}}
      dragging: false,
      resumeAt: location.hash === '#freeze' ? Infinity : 0, // test mode: hold the initial view
      hovered: null,
      selected: null,
      pointer: { x: 0, y: 0, inside: false, clientX: 0, clientY: 0 },
      raf: 0,
      last: performance.now(),
      fpsFrames: 0,
      fpsAcc: 0,
      perfAcc: 0,
      perfFrames: 0,
      perfRenderMs: 0,
      perfTotalMs: 0,
      autoSpeed: prefersReduced ? 0.007 : 0.045,
      flightDur: prefersReduced ? 300 : 680,
      disposed: false,
    }
    stateRef.current = st

    const showCountry = (mesh, numericId) => {
      const r = WORLD.litRanges.get(numericId)
      if (!r) {
        mesh.visible = false
        return
      }
      mesh.geometry.setDrawRange(r[0], r[1])
      mesh.visible = true
    }

    // ----- sizing -----------------------------------------------------------
    // Resizing the drawing buffer clears the canvas, and ResizeObserver
    // callbacks run AFTER this frame's rAF render and BEFORE the paint - so
    // a resize applied inside the observer would paint a blank globe for a
    // frame (and for a whole sidebar animation, which fires the observer
    // every frame). The observer only records the size; the render loop
    // applies it at the top of the next tick, so the clear and the redraw
    // land in the same frame, before the browser paints. The canvas element
    // is CSS-sized to the host, so the buffer trailing one frame behind is
    // invisible.
    const applySize = (w, h) => {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      // On a phone the sphere would overflow the narrow viewport, so zoom
      // out and lift it above the bottom sheets. Zoom and the view offset
      // live in the projection matrix, so picking stays exact.
      if (w / h < 0.95) {
        camera.zoom = 0.5
        camera.setViewOffset(w, h, 0, h * 0.09, w, h)
      } else {
        camera.zoom = 1
        camera.clearViewOffset()
      }
      camera.updateProjectionMatrix()
    }
    const hostSize = () => ({ w: host.clientWidth || 1, h: host.clientHeight || 1 })
    const resize = () => {
      const { w, h } = hostSize()
      applySize(w, h)
    }
    let pendingSize = null
    resize()
    const ro = new ResizeObserver(() => {
      pendingSize = hostSize()
    })
    ro.observe(host)

    // ----- picking ----------------------------------------------------------
    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const pick = (ndcX, ndcY) => {
      ndc.set(ndcX, ndcY)
      raycaster.setFromCamera(ndc, camera)
      const hit = raycaster.intersectObject(ocean, false)[0]
      if (!hit) return null
      const p = globeGroup.worldToLocal(hit.point.clone()).normalize()
      const [lat, lon] = vec3ToLatLon(p.x, p.y, p.z)
      return hitTestLitCountry(lat, lon)
    }

    const tip = tipRef.current
    const setHovered = (country) => {
      if (st.hovered === country) return
      st.hovered = country
      if (country) {
        tip.textContent = country.name
        tip.style.opacity = '1'
        showCountry(hoverMesh, country.numericId)
      } else {
        tip.style.opacity = '0'
        hoverMesh.visible = false
      }
    }

    const ndcFrom = (e) => {
      const rect = renderer.domElement.getBoundingClientRect()
      return {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
      }
    }

    // ----- pointer interaction ----------------------------------------------
    let downPos = null
    let moved = false
    const onPointerDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      downPos = { x: e.clientX, y: e.clientY }
      moved = false
      st.dragging = true
      st.flight = null // grabbing cancels any flight; the viewer stays in control
      st.resumeAt = performance.now() + 2200
      renderer.domElement.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e) => {
      const n = ndcFrom(e)
      st.pointer.x = n.x
      st.pointer.y = n.y
      st.pointer.inside = true
      st.pointer.clientX = e.clientX
      st.pointer.clientY = e.clientY
      if (st.dragging && downPos) {
        const dx = e.clientX - downPos.x
        const dy = e.clientY - downPos.y
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true
        if (moved) {
          const mx = e.movementX || 0
          const my = e.movementY || 0
          st.ry += mx * 0.0042
          st.rx = Math.max(-1.15, Math.min(1.15, st.rx + my * 0.0031))
          st.resumeAt = performance.now() + 2200
          setHovered(null)
          renderer.domElement.style.cursor = 'grabbing'
        }
        return
      }
      // hover picking + tooltip position update in the frame loop (below)
    }
    const onPointerUp = (e) => {
      const wasDrag = moved
      st.dragging = false
      renderer.domElement.style.cursor = 'grab'
      if (downPos && !wasDrag) {
        const n = ndcFrom(e)
        const country = pick(n.x, n.y)
        if (country) onSelectRef.current(country.iso3)
      }
      downPos = null
    }
    const onPointerLeave = () => {
      st.pointer.inside = false
      st.dragging = false
      downPos = null
      setHovered(null)
    }
    const el = renderer.domElement
    el.style.cursor = 'grab'
    el.style.touchAction = 'none'
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointerleave', onPointerLeave)

    // Read-only test hook (used by the visual verification harness; safe to
    // ship): screen point -> lat/lon on the globe, plus freeze/unfreeze of
    // the auto-rotation so a screenshot can be matched to the frame.
    window.__globe = {
      freeze() {
        st.resumeAt = Infinity
      },
      unfreeze() {
        st.resumeAt = 0
      },
      latLonAt(clientX, clientY) {
        const rect = el.getBoundingClientRect()
        ndc.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1,
        )
        raycaster.setFromCamera(ndc, camera)
        const hit = raycaster.intersectObject(ocean, false)[0]
        if (!hit) return null
        const p = globeGroup.worldToLocal(hit.point.clone()).normalize()
        const [lat, lon] = vec3ToLatLon(p.x, p.y, p.z)
        return { lat, lon }
      },
      perf() {
        return {
          renderMs: st.perfRenderMs ? +st.perfRenderMs.toFixed(2) : 0,
          frameMs: st.perfTotalMs ? +st.perfTotalMs.toFixed(2) : 0,
          pixelRatio,
        }
      },
      // Test hook: skip the GL draw to separate scene cost from the
      // environment's frame-rate cap.
      setRenderEnabled(on) {
        st.renderEnabled = on
      },
    }

    // ----- fps badge (toggle with F) -----------------------------------------
    let fpsVisible = false
    const onKey = (e) => {
      if (e.key === 'f' || e.key === 'F') {
        fpsVisible = !fpsVisible
        fpsRef.current.style.display = fpsVisible ? 'block' : 'none'
      }
    }
    window.addEventListener('keydown', onKey)

    // ----- render loop --------------------------------------------------------
    const tick = (now) => {
      if (st.disposed) return
      st.raf = requestAnimationFrame(tick)
      const dt = Math.min(now - st.last, 50)
      st.last = now

      // apply a resize recorded by the observer, then redraw below in the
      // same frame - never a cleared canvas at paint time
      if (pendingSize) {
        applySize(pendingSize.w, pendingSize.h)
        pendingSize = null
      }

      if (['response', 'compare', 'benchmark'].includes(viewRef.current) || document.hidden) return // paused: nothing to draw

      if (st.flight) {
        const f = st.flight
        const t = Math.min(1, (now - f.t0) / f.dur)
        const k = EASE_IN_OUT_CUBIC(t)
        st.rx = f.from.rx + (f.to.rx - f.from.rx) * k
        st.ry = f.from.ry + (f.to.ry - f.from.ry) * k
        st.zoom = f.from.zoom + (f.to.zoom - f.from.zoom) * k
        if (t >= 1) st.flight = null
      } else if (viewRef.current === 'globe' && !st.dragging && now > st.resumeAt) {
        st.ry += st.autoSpeed * (dt / 1000)
      }
      globeGroup.rotation.set(st.rx, st.ry, 0)
      globeGroup.scale.setScalar(st.zoom)

      // hover pick at most once per frame; tooltip follows the cursor
      if (st.pointer.inside && !st.dragging) {
        const country = pick(st.pointer.x, st.pointer.y)
        setHovered(country)
        if (country) {
          const rect = host.getBoundingClientRect()
          tip.style.transform = `translate(${st.pointer.clientX - rect.left + 14}px, ${st.pointer.clientY - rect.top - 34}px)`
        }
        el.style.cursor = country ? 'pointer' : 'grab'
      }

      // perf instrumentation for the F-key badge + adaptive quality
      if (st.renderEnabled !== false) {
        const tRender = performance.now()
        renderer.render(scene, camera)
        st.perfRenderMs = st.perfRenderMs * 0.9 + (performance.now() - tRender) * 0.1
      } else {
        st.perfRenderMs = 0
      }
      st.perfTotalMs = st.perfTotalMs * 0.9 + dt * 0.1

      // fps accounting (badge only measures; nothing re-renders React here)
      st.fpsFrames++
      st.fpsAcc += dt
      if (st.fpsAcc >= 500 && fpsRef.current) {
        fpsRef.current.textContent = `${Math.round((st.fpsFrames * 1000) / st.fpsAcc)} fps`
        st.fpsFrames = 0
        st.fpsAcc = 0
      }
      // adaptive quality: if sustained frame time slips past ~17.5ms, step
      // the pixel ratio down (min 1) so an ordinary laptop holds 60fps.
      st.perfFrames++
      st.perfAcc += dt
      if (st.perfFrames >= 90) {
        if (st.perfAcc / st.perfFrames > 17.5 && pixelRatio > 1.05) {
          pixelRatio = Math.max(1, pixelRatio - 0.5)
          renderer.setPixelRatio(pixelRatio)
          resize()
        }
        st.perfFrames = 0
        st.perfAcc = 0
      }
    }
    st.raf = requestAnimationFrame(tick)

    return () => {
      st.disposed = true
      cancelAnimationFrame(st.raf)
      ro.disconnect()
      window.removeEventListener('keydown', onKey)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointerleave', onPointerLeave)
      renderer.dispose()
      ocean.geometry.dispose()
      if (el.parentNode === host) host.removeChild(el)
      stateRef.current = null
    }
  }, [])

  // Fly to the focused country. Click and search both land in this effect,
  // so the flight is literally the same code path; never a teleport.
  useEffect(() => {
    const st = stateRef.current
    if (!st) return
    const now = performance.now()
    if (focusCountry) {
      const c = litByIso3.get(focusCountry)
      if (!c) return
      const toRy0 = (-90 - c.centroid.lon) * DEG
      let delta = (toRy0 - st.ry) % (Math.PI * 2)
      if (delta > Math.PI) delta -= Math.PI * 2
      if (delta < -Math.PI) delta += Math.PI * 2
      st.flight = {
        t0: now,
        dur: st.flightDur,
        from: { rx: st.rx, ry: st.ry, zoom: st.zoom },
        to: {
          rx: Math.max(-1.1, Math.min(1.1, c.centroid.lat * DEG - CAM_ELEV)),
          ry: st.ry + delta,
          zoom: 1.14,
        },
      }
      st.selected = c.numericId
      const r = WORLD.litRanges.get(c.numericId)
      if (r) {
        st.selectMesh.geometry.setDrawRange(r[0], r[1])
        st.selectMesh.visible = true
      }
    } else {
      st.selected = null
      st.selectMesh.visible = false
      if (st.zoom !== 1) {
        st.flight = {
          t0: now,
          dur: 460,
          from: { rx: st.rx, ry: st.ry, zoom: st.zoom },
          to: { rx: st.rx, ry: st.ry, zoom: 1 },
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusCountry])

  return (
    <div className="globe-wrap">
      <div className="globe-shadow" aria-hidden="true" />
      <div
        className="globe-canvas"
        ref={hostRef}
        role="application"
        aria-label="Rotating globe. 32 countries have strain data; click one to see its regions."
      />
      <div className="globe-tip" ref={tipRef} aria-hidden="true" />
      <div className="fps-badge" ref={fpsRef} style={{ display: 'none' }} aria-hidden="true">
        -- fps
      </div>
    </div>
  )
}
