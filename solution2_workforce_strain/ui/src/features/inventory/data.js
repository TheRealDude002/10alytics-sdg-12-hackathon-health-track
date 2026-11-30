import { parseRows } from '../../data.js';

export const snapshot = '2025-12-31';
const schema = {
  history: ['demand_daily.csv', 'location_id medicine_id date', 'quantity_dispensed'],
  alerts: ['feature1_tiered_expiry_alerts.csv', 'batch_id location_id medicine_id location_name medicine_name expiry_date alert_tier', 'quantity_on_hand days_to_expiry'],
  forecast: ['feature2_forward_forecast_30d.csv', 'location_id medicine_id date', 'forecast_quantity_dispensed'],
  reorder: ['feature3_reorder_recommendations.csv', 'location_id medicine_id location_name medicine_name data_confidence forecast_reliability_note safety_stock_rule', 'current_stock_units incoming_already_scheduled_units reorder_point_units recommended_order_qty_rounded_to_pack lead_time_days'],
  fefo: ['feature4_fefo_ranking.csv', 'batch_id location_id medicine_id location_name medicine_name expiry_date', 'quantity_on_hand fefo_rank'],
  excess: ['feature5_overstock_detection.csv', 'location_id medicine_id location_name medicine_name next_expiry_wave_date overstocked note', 'excess_units'],
  waste: ['feature6_waste_value_by_batch.csv', 'batch_id location_id medicine_id location_name medicine_name expiry_date waste_class', 'quantity value_usd'],
  rollup: ['feature6_waste_value_rollup.csv', 'scope dimension dimension_value', 'batches units value_usd'],
  transfers: ['feature7_transfer_suggestions_current.csv', 'medicine_id medicine_name from_location_id from_location_name to_location_id to_location_name as_of_date trigger use_by_date use_by_note shortfall_arithmetic', 'suggested_transfer_units suggested_transfer_whole_packs pack_multiple donor_days_of_stock_forecast receiver_days_of_stock_forecast'],
};

export const inventoryViews = {
  overview: ['alerts', 'fefo', 'waste', 'rollup'],
  planning: ['history', 'forecast', 'reorder', 'excess'],
  redistribution: ['transfers'],
};

export function readInventory(kind, csv) {
  const [filename, textFields, numberFields] = schema[kind];
  const [headers, ...lines] = parseRows(csv);
  const numeric = numberFields.split(' ');
  if (!headers || [...textFields.split(' '), ...numeric].some((field) => !headers.includes(field))) {
    throw Error('Missing columns in ' + filename);
  }
  return lines.filter((cells) => cells.some((cell) => cell.trim())).map((cells) => {
    if (cells.length !== headers.length) throw Error('Invalid record in ' + filename);
    const row = Object.fromEntries(headers.map((field, index) => [field, cells[index].trim()]));
    for (const field of numeric) {
      const value = Number(row[field]);
      if (!row[field] || !Number.isFinite(value)) throw Error('Invalid ' + field + ' in ' + filename);
      row[field] = value;
    }
    return row;
  });
}

const cache = new Map();
export function loadInventory(kind) {
  if (!cache.has(kind)) {
    const filename = schema[kind][0];
    cache.set(kind, fetch(import.meta.env.BASE_URL + 'data/inventory/' + filename)
      .then((res) => {
        if (!res.ok) throw Error('Could not load ' + filename);
        return res.text();
      })
      .then((csv) => readInventory(kind, csv))
      .catch((error) => { cache.delete(kind); throw error; }));
  }
  return cache.get(kind);
}

export const isRealized = (row) => row.waste_class.startsWith('realized');
export const count = (value, digits = 0) => value.toLocaleString('en-US', { maximumFractionDigits: digits });
export const dollars = (value) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
export const matches = (row, selection) => (!selection.hospital || row.location_id === selection.hospital)
  && (!selection.medicine || row.medicine_id === selection.medicine);
export const optionsFor = (rows, id, name) => [...new Map(rows.map((row) => [row[id], row[name]]))]
  .sort((a, b) => a[1].localeCompare(b[1]));
