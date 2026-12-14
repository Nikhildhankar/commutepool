export const VEHICLE_TYPE_OPTIONS = [
  { value: 'car', label: 'Car' },
  { value: 'suv', label: 'SUV' },
  { value: 'motorcycle', label: 'Motorcycle / Scooter' },
  { value: 'ev_2w', label: 'Electric 2W' },
  { value: 'ev_4w', label: 'Electric 4W' },
];

export const MOTORCYCLE_CC_TIERS = [
  { value: 125, label: '≤ 125 cc' },
  { value: 200, label: '150–250 cc' },
  { value: 350, label: '> 250 cc' },
];

export function getSuggestedAndMaxRatePaise(vehicleType = 'car', engineCc = null) {
  if (vehicleType === 'motorcycle') {
    const cc = engineCc || 125;
    if (cc <= 125) return { suggested: 150, maxCap: 250 };
    if (cc <= 250) return { suggested: 200, maxCap: 300 };
    return { suggested: 300, maxCap: 400 };
  }
  const table = {
    car: { suggested: 350, maxCap: 550 },
    suv: { suggested: 450, maxCap: 650 },
    ev_2w: { suggested: 100, maxCap: 180 },
    ev_4w: { suggested: 200, maxCap: 350 },
  };
  return table[vehicleType] || table.car;
}

export function formatRatePerKm(paisePerKm) {
  const rs = (paisePerKm || 0) / 100;
  return `₹${Number.isInteger(rs) ? rs : rs.toFixed(1)}/km`;
}

export function formatVehicleBadge(vehicleType, engineCc) {
  if (vehicleType === 'motorcycle') {
    return engineCc ? `${engineCc}cc Bike` : '2-Wheeler';
  }
  if (vehicleType === 'suv') return 'SUV';
  if (vehicleType === 'ev_2w') return 'EV 2W';
  if (vehicleType === 'ev_4w') return 'EV Car';
  return 'Car';
}

export function isTwoWheeler(vehicleType) {
  return vehicleType === 'motorcycle' || vehicleType === 'ev_2w';
}

export const TWO_WHEELER_OPTIONS = [
  { value: 'spare_helmet', label: 'Spare helmet available' },
  { value: 'light_bag', label: 'Light bag only' },
];

export const FOUR_WHEELER_OPTIONS = [
  { value: 'ac', label: 'AC available' },
  { value: 'luggage_ok', label: 'Luggage space ok' },
];

export function getVehicleExtraOptions(vehicleType) {
  return isTwoWheeler(vehicleType) ? TWO_WHEELER_OPTIONS : FOUR_WHEELER_OPTIONS;
}

export function formatVehicleOptionLabel(code) {
  const all = [...TWO_WHEELER_OPTIONS, ...FOUR_WHEELER_OPTIONS];
  return all.find((o) => o.value === code)?.label || code;
}
