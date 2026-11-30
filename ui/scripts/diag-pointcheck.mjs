// Definitive point-in-polygon check using the standard topojson-client
// decoder + proper per-polygon even-odd containment (exterior + holes).
import { feature } from 'topojson-client'
import { readFileSync } from 'node:fs'

const topo = JSON.parse(readFileSync(new URL('../src/assets/world-110m.json', import.meta.url)))
const geo = feature(topo, topo.objects.countries)

const polysByCountry = new Map()
for (const f of geo.features) {
  if (f.id == null) continue
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []
  polysByCountry.set(Number(f.id), { name: f.properties?.name, polys })
}

function inRing(lon, lat, ring) {
  let inside = false
  const n = ring.length
  for (let i = 0; i < n; i++) {
    const x1 = ring[i][0]
    const y1 = ring[i][1]
    const x2 = ring[(i + 1) % n][0]
    const y2 = ring[(i + 1) % n][1]
    if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside
  }
  return inside
}

function classify(lon, lat) {
  for (const [id, c] of polysByCountry) {
    for (const poly of c.polys) {
      let hits = 0
      for (const ring of poly) if (inRing(lon, lat, ring)) hits++
      if (hits % 2 === 1) return `${c.name} (id ${id})`
    }
  }
  return 'ocean'
}

const tests = [
  [73.6, -101.3], // arctic: between islands or land?
  [47.8, -122.5], // Seattle coast
  [68.0, 50.2], // White Sea
  [68.4, 10.7], // Nordkapp coast
  [60.4, 29.7], // near St. Petersburg
  [68.3, -66.2], // Baffin
  [57.5, -93.1], // Hudson Bay west
  [41.5, -70.6], // off Cape Cod
  [38.9, -6.3], // Spain point that read dim
  [-11.3, -43.9], // Brazil interior
  [68.0, -162.6], // Alaska
  [63.3, -103.3], // Canada mainland
  [76.5, -39.7], // Greenland
  [43.7, 0.2], // France interior
  [47.5, -72.3], // Quebec
]
for (const [lat, lon] of tests) {
  console.log(`(${lat}, ${lon}) -> ${classify(lon, lat)}`)
}
