// Diagnostic: check earcut coverage + projected winding for big countries.
import { feature } from 'topojson-client'
import earcut from 'earcut'
import { readFileSync } from 'node:fs'

const topo = JSON.parse(readFileSync(new URL('../src/assets/world-110m.json', import.meta.url)))
const geo = feature(topo, topo.objects.countries)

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

// Small CCW triangle in lon/lat: does it face outward after projection?
const tri = [
  [0, 0],
  [10, 0],
  [0, 10],
]
const p = tri.map(([lon, lat]) => latLonToVec3(lat, lon))
const a = p[0]
const b = p[1]
const c = p[2]
const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
const centroid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]
const dot = n[0] * centroid[0] + n[1] * centroid[1] + n[2] * centroid[2]
console.log('CCW-in-lon/lat triangle: normal.centroid =', dot.toFixed(3), dot > 0 ? '(faces OUT)' : '(faces IN -> would be culled)')

for (const f of geo.features) {
  const id = Number(f.id)
  if (![840, 76, 124, 643, 156, 826, 392].includes(id)) continue
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  let triArea = 0
  let ringArea = 0
  let tris = 0
  for (const poly of polys) {
    const rings = poly.map(stripClosingPoint)
    const coords = []
    const holes = []
    for (const ring of rings) {
      if (ring.length < 3) continue
      holes.push(coords.length / 2)
      for (const [x, y] of ring) coords.push(x, y)
    }
    const t = earcut(coords, holes.slice(1), 2)
    tris += t.length / 3
    for (let i = 0; i < t.length; i += 3) {
      const p1 = [coords[t[i] * 2], coords[t[i] * 2 + 1]]
      const p2 = [coords[t[i + 1] * 2], coords[t[i + 1] * 2 + 1]]
      const p3 = [coords[t[i + 2] * 2], coords[t[i + 2] * 2 + 1]]
      triArea += Math.abs((p1[0] * (p2[1] - p3[1]) + p2[0] * (p3[1] - p1[1]) + p3[0] * (p1[1] - p2[1])) / 2)
    }
    ringArea += signedArea(rings[0])
    for (let h = 1; h < rings.length; h++) ringArea -= signedArea(rings[h])
  }
  const name = f.properties?.name ?? id
  console.log(
    `${name} (id ${id}): polys=${polys.length} tris=${tris} | earcut area=${triArea.toFixed(0)} | net ring area=${Math.abs(ringArea).toFixed(0)} | ratio=${(triArea / Math.abs(ringArea)).toFixed(3)}`,
  )
}
