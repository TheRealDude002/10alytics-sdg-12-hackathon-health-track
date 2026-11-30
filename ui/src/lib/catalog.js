// The flat pick list shared by the comparative explorer and the benchmark
// view: every region with its country name, sorted for display.
export default function buildCatalog(countries, regionsByCountry) {
  const list = []
  const byCode = {}
  for (const country of countries) {
    for (const region of regionsByCountry[country.iso3] || []) {
      const entry = { code: region.code, name: region.name, country: country.name }
      byCode[region.code] = entry
      list.push(entry)
    }
  }
  list.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name))
  return { list, byCode }
}
