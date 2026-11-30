// Formatting + region-language helpers. Every number shown in the UI comes
// from the pre-processed app-data.json, which is read straight from the
// repo's output CSVs (see scripts/build_ui_data.py).

export function fmtInt(n) {
  return Math.round(n).toLocaleString('en-US')
}

export function fmt1(n) {
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

export function fmt2(n) {
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export const FACTOR_ORDER = ['burnout', 'vacancy', 'readmission', 'stay']

export const FACTOR_META = {
  burnout: {
    label: 'Staff burnout',
    unit: '0 to 100 survey index',
    chip: 'staff burnout',
  },
  vacancy: {
    label: 'Vacant clinical posts',
    unit: 'percent of funded posts',
    chip: 'unfilled posts',
  },
  readmission: {
    label: '30-day readmissions',
    unit: 'percent of discharged patients',
    chip: 'return visits',
  },
  stay: {
    label: 'Average length of stay',
    unit: 'days per admission',
    chip: 'long stays',
  },
}

// The worst-offending factor is the one furthest above its peer-group
// typical value, measured by the z-score columns already in the source CSV.
export function worstFactor(region) {
  let worst = FACTOR_ORDER[0]
  for (const k of FACTOR_ORDER) {
    if (region.factors[k].z > region.factors[worst].z) worst = k
  }
  return worst
}

export function factorRows(region) {
  const worst = worstFactor(region)
  const rest = FACTOR_ORDER.filter((k) => k !== worst)
  return [worst, ...rest].map((key) => ({
    key,
    worst: key === worst,
    ...region.factors[key],
  }))
}

function aboveWord(z) {
  if (z >= 1.5) return 'well above'
  if (z >= 0.5) return 'above'
  if (z > 0) return 'a touch above'
  return 'below'
}

// One plain-language sentence about the region, in human terms, built from
// the factor furthest above its peer-group typical value. All values and
// peer medians come from the source CSV; nothing here is recomputed.
export function regionSentence(region) {
  const worst = worstFactor(region)
  const f = region.factors[worst]
  const peer = fmt1(f.peer)
  const year = region.year
  if (f.z <= 0) {
    const phrasing = {
      burnout: `staff burnout, at ${fmt1(f.value)} on the 0 to 100 survey index against ${peer} typical`,
      vacancy: `unfilled posts, at ${fmt1(f.value)} percent against ${peer} typical`,
      readmission: `return visits within 30 days, at ${fmt1(f.value)} percent against ${peer} typical`,
      stay: `the average stay, at ${fmt1(f.value)} days against ${peer} typical`,
    }[worst]
    return `Nothing here runs hot against peer systems: this region sits at or below typical on all four measures, and the closest to the line is ${phrasing}.`
  }
  const phrasing = {
    burnout: `Staff burnout runs ${fmt1(f.value)} on the survey's 0 to 100 index, ${aboveWord(f.z)} the ${peer} at peer systems in the same income group in ${year}.`,
    vacancy: `${fmt1(f.value)} percent of funded clinical posts sit empty, ${aboveWord(f.z)} the ${peer} percent at peer systems in the same income group in ${year}.`,
    readmission: `${fmt1(f.value)} percent of discharged patients come back within 30 days, ${aboveWord(f.z)} the ${peer} percent at peer systems in the same income group in ${year}.`,
    stay: `The average admission runs ${fmt1(f.value)} days, ${aboveWord(f.z)} the ${fmt1(f.peer)}-day norm at peer systems in the same income group in ${year}.`,
  }[worst]
  return `The clearest strain here is ${FACTOR_META[worst].chip}. ${phrasing}`
}
