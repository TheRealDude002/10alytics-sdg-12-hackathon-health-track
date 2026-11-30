// Test the same triangulation logic that world.js runs (copied verbatim from
// the current pushTriangles + decode path): per country, are triangles facing
// outward (visible from outside)? JSON is loaded via fs to avoid Node's
// import-attribute requirement (Vite inlines the same files in the browser).
import { feature } from 'topojson-client'
import earcut from 'earcut'
import { readFileSync } from 'node:fs'

const worldTopo = JSON.parse(readFileSync(new URL('../src/assets/world-110m.json', import.meta.url)))
const appData = JSON.parse(readFileSync(new URL('../src/data/app-data.json', import.meta.url)))

const DEG = Math.PI / 180
function latLonToVec3(lat, lon, r = 1) {
  const phi = (90 - lat) * DEG
  const theta = (lon + 180) * DEG
  return [-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)]
}
function stripClosingPoint(ring) {
  const n = ring.length
  if (n > 1) {
    const [x1, y1] = ring[0]
    const [x2, y2] = ring[n - 1]
    if (x1 === x2 && y1 === y2) return ring.slice(0, n - 1)
  }
  return ring
}
function signedArea(ring) {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]) / 2
  }
  return a
}
function unwrapRing(ring) {
  const out = new Array(ring.length)
  let offset = 0
  let prev = ring[0][0]
  for (let i = 0; i < ring.length; i++) {
    let lon = ring[i][0]
    if (i > 0) {
      const d = lon - prev
      if (d > 180) offset -= 360
      else if (d < -180) offset += 360
    }
    out[i] = [lon + offset, ring[i][1]]
    prev = lon
  }
  return out
}
function pushTriangles(polys, out) {
  for (const rawPoly of polys) {
    const poly = rawPoly.map(unwrapRing).filter((ring) => ring.length >= 3)
    if (poly.length === 0) continue
    if (signedArea(poly[0]) < 0) poly[0] = poly[0].slice().reverse()
    for (let h = 1; h < poly.length; h++) {
      if (signedArea(poly[h]) > 0) poly[h] = poly[h].slice().reverse()
    }
    const coords = []
    const holeIndices = []
    for (const ring of poly) {
      holeIndices.push(coords.length / 2)
      for (const [x, y] of ring) coords.push(x, y)
    }
    const tris = earcut(coords, holeIndices.slice(1), 2)
    for (let i = 0; i < tris.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const idx = tris[i + k] * 2
        const [x, y, z] = latLonToVec3(coords[idx + 1], coords[idx], 1.004)
        out.push(x, y, z)
      }
    }
  }
}

const geo = feature(worldTopo, worldTopo.objects.countries)
const byId = new Map()
for (const f of geo.features) {
  if (f.id == null || !f.geometry) continue
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []
  byId.set(Number(f.id), polys.map((p) => p.map(stripClosingPoint)))
}

function analyze(name, polys) {
  const out = []
  pushTriangles(polys, out)
  let facingOut = 0
  let facingIn = 0
  for (let i = 0; i < out.length; i += 9) {
    const a = out.slice(i, i + 3)
    const b = out.slice(i + 3, i + 6)
    const c = out.slice(i + 6, i + 9)
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const cx = (a[0] + b[0] + c[0]) / 3
    const cy = (a[1] + b[1] + c[1]) / 3
    const cz = (a[2] + b[2] + c[2]) / 3
    if (n[0] * cx + n[1] * cy + n[2] * cz > 0) facingOut++
    else facingIn++
  }
  console.log(`${name}: ${facingOut} tris OUT, ${facingIn} IN`)
}

const byIso3 = Object.fromEntries(appData.countries.map((c) => [c.iso3, c]))
for (const iso3 of ['USA', 'CAN', 'BRA', 'CHN', 'AUS', 'GBR', 'NOR', 'RWA', 'TUR', 'EGY']) {
  analyze(iso3, byId.get(byIso3[iso3].numericId))
}
for (const [id, name] of [[643, 'Russia'], [304, 'Greenland'], [12, 'Algeria'], [242, 'Fiji'], [10, 'Antarctica']]) {
  analyze(name, byId.get(id))
}
