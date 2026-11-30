// World geometry for the globe: decode the vendored Natural Earth 110m
// TopoJSON, triangulate every country onto the sphere, and hit-test the
// 32 lit countries cheaply (lat/lon point-in-polygon, no scene raycasting
// against thousands of triangles).
import { feature } from 'topojson-client'
import earcut from 'earcut'
import * as THREE from 'three'
import worldTopo from '../assets/world-110m.json'
import appData from '../data/app-data.json'

export const GLOBE_RADIUS = 1
const LAND_RADIUS = 1.012 // lifted above the ocean so land never z-fights or dips under it
const DEG = Math.PI / 180

// lat/lon -> unit sphere position (standard equirectangular sphere mapping)
export function latLonToVec3(lat, lon, r = 1) {
  const phi = (90 - lat) * DEG
  const theta = (lon + 180) * DEG
  return [
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  ]
}

// inverse of latLonToVec3, for a (normalized) local point on the globe
export function vec3ToLatLon(x, y, z) {
  const lat = 90 - Math.acos(Math.min(1, Math.max(-1, y))) / DEG
  let lon = Math.atan2(z, -x) / DEG - 180
  lon = ((lon + 540) % 360) - 180
  return [lat, lon]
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

// Decode the TopoJSON once into flat country records with polygon rings.
const geo = feature(worldTopo, worldTopo.objects.countries)
const countries = [] // {id, name, polygons: [[ext, ...holes]], rings: [all rings flat], bbox}
for (const f of geo.features) {
  if (f.id == null) continue
  const g = f.geometry
  if (!g) continue
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
  const polygons = polys.map((p) => p.map(stripClosingPoint))
  const rings = []
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const poly of polygons) {
    for (const ring of poly) {
      rings.push(ring)
      for (const [x, y] of ring) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  if (rings.length === 0) continue
  countries.push({ id: Number(f.id), name: f.properties?.name ?? '', polygons, rings, bbox: [minX, minY, maxX, maxY] })
}
const byId = new Map(countries.map((c) => [c.id, c]))

// The 32 lit countries from the pre-processed app data.
const litIds = new Set(appData.countries.map((c) => c.numericId))
export const litCountries = appData.countries.map((c) => {
  const world = byId.get(c.numericId)
  if (!world) throw new Error(`country ${c.iso3} (id ${c.numericId}) missing from world map`)
  return { ...c, worldRings: world.rings, worldBbox: world.bbox }
})

// ---------------------------------------------------------------------------
// Triangulation: each country's rings (exterior + holes) are triangulated in
// lon/lat space with earcut, then every vertex is projected onto the sphere.
// Output is two merged non-indexed BufferGeometries (dim world + lit world)
// so the whole globe renders in 3 draw calls (ocean + dim + lit).
//
// Two fixes matter for spherical correctness:
//  - winding: a counterclockwise ring in lon/lat projects to front-facing
//    triangles; clockwise rings would be backface-culled and vanish.
//  - antimeridian: rings that cross the dateline (Russia, Fiji, Antarctica)
//    are unwrapped by shifting longitudes by +/-360 so the ring stays
//    contiguous in the plane; the sphere projection wraps naturally.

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

// A planar triangle projected onto the sphere is a flat chord plate: its
// middle dips below the surface, and for triangles larger than a few degrees
// the chord sinks under the ocean sphere and the interior vanishes (only the
// coastlines near vertices stay visible). So every triangle bigger than
// MAX_EDGE_DEG is subdivided until all edges are small enough that the chord
// stays above the ocean. The threshold also keeps T-junction gaps between
// differently-subdivided neighbors sub-pixel (the gap is the difference of
// the two chord sags, ~0.0008 of the radius at 5 degrees, about 0.2px), so
// no cracks are visible on the globe.
const MAX_EDGE_DEG = 5
const MAX_DEPTH = 8

function edgeLenDeg(a, b) {
  const dLon = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * DEG)
  const dLat = a[1] - b[1]
  return Math.hypot(dLon, dLat)
}

function emitTriangle(p0, p1, p2, out, r) {
  const v0 = latLonToVec3(p0[1], p0[0], r)
  const v1 = latLonToVec3(p1[1], p1[0], r)
  const v2 = latLonToVec3(p2[1], p2[0], r)
  out.push(v0[0], v0[1], v0[2], v1[0], v1[1], v1[2], v2[0], v2[1], v2[2])
}

function emitSubdivided(p0, p1, p2, out, r, depth) {
  const maxEdge = Math.max(edgeLenDeg(p0, p1), edgeLenDeg(p1, p2), edgeLenDeg(p2, p0))
  if (maxEdge <= MAX_EDGE_DEG || depth >= MAX_DEPTH) {
    emitTriangle(p0, p1, p2, out, r)
    return
  }
  const m01 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
  const m12 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
  const m20 = [(p2[0] + p0[0]) / 2, (p2[1] + p0[1]) / 2]
  emitSubdivided(p0, m01, m20, out, r, depth + 1)
  emitSubdivided(m01, p1, m12, out, r, depth + 1)
  emitSubdivided(m20, m12, p2, out, r, depth + 1)
  emitSubdivided(m01, m12, m20, out, r, depth + 1)
}

function pushTriangles(country, out, r) {
  const positions = out.positions
  for (const rawPoly of country.polygons) {
    const poly = rawPoly.map(unwrapRing).filter((ring) => ring.length >= 3)
    if (poly.length === 0) continue
    // enforce exterior CCW / holes CW in lon/lat (front faces outward)
    if (signedArea(poly[0]) < 0) poly[0] = poly[0].slice().reverse()
    for (let h = 1; h < poly.length; h++) {
      if (signedArea(poly[h]) > 0) poly[h] = poly[h].slice().reverse()
    }
    const coords = []
    const holeIndices = []
    for (const ring of poly) {
      holeIndices.push(coords.length / 2)
      for (const [x, y] of ring) {
        coords.push(x, y)
      }
    }
    const tris = earcut(coords, holeIndices.slice(1), 2)
    for (let i = 0; i < tris.length; i += 3) {
      const a = [coords[tris[i] * 2], coords[tris[i] * 2 + 1]]
      const b = [coords[tris[i + 1] * 2], coords[tris[i + 1] * 2 + 1]]
      const c = [coords[tris[i + 2] * 2], coords[tris[i + 2] * 2 + 1]]
      emitSubdivided(a, b, c, positions, r, 0)
    }
  }
}

export function buildWorldGeometries() {
  const dimOut = { positions: [] }
  const litOut = { positions: [] }
  const litRanges = new Map() // numericId -> [startTriangleVertex, vertexCount]
  for (const c of countries) {
    if (litIds.has(c.id)) {
      const start = litOut.positions.length / 3
      pushTriangles(c, litOut, LAND_RADIUS)
      litRanges.set(c.id, [start, litOut.positions.length / 3 - start])
    } else {
      pushTriangles(c, dimOut, LAND_RADIUS)
    }
  }
  const toGeometry = (positions) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.computeVertexNormals()
    return g
  }
  // One startup log: the whole world renders as 2 draw calls after merging.
  console.log(
    `[globe] ${dimOut.positions.length / 3} dim vertices + ${litOut.positions.length / 3} lit vertices ` +
      `(${(dimOut.positions.length + litOut.positions.length) / 9} triangles total)`,
  )
  return { dimGeometry: toGeometry(dimOut.positions), litGeometry: toGeometry(litOut.positions), litRanges }
}

// ---------------------------------------------------------------------------
// Hit testing for the 32 lit countries: even-odd crossing test across all of
// a country's rings (exterior + holes), bbox-checked first. Cheap enough to
// run on every pointer move.
function pointInRing(lat, lon, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

export function hitTestLitCountry(lat, lon) {
  for (const c of litCountries) {
    const [minX, minY, maxX, maxY] = c.worldBbox
    if (lon < minX || lon > maxX || lat < minY || lat > maxY) continue
    let crossings = 0
    for (const ring of c.worldRings) {
      if (pointInRing(lat, lon, ring)) crossings++
    }
    if (crossings % 2 === 1) return c
  }
  return null
}

// Centroid helpers (pre-computed at build time in app-data.json)
export function countryCentroid(c) {
  return c.centroid
}
