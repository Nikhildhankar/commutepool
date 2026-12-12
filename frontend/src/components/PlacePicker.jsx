import { useId } from 'react';

const PILOT_LANDMARKS = [
  { label: 'NIT Raipur', lat: 21.2497, lng: 81.605 },
  { label: 'Raipur Railway Station', lat: 21.2566, lng: 81.6299 },
  { label: 'Telibandha, Raipur', lat: 21.2408, lng: 81.6626 },
  { label: 'Sector 6, Bhilai', lat: 21.1938, lng: 81.3509 },
  { label: 'Bhilai Steel Plant Gate', lat: 21.1865, lng: 81.3752 },
  { label: 'IIT Bhilai, Kutelabhata', lat: 21.2471, lng: 81.3186 },
  { label: 'Durg Junction', lat: 21.1904, lng: 81.2849 },
];

/** C1: PlacePicker with Raipur/Bhilai corridor presets + accessible coordinate inputs. */
export default function PlacePicker({ label, value, onChange }) {
  const selectId = useId();

  const handlePreset = (e) => {
    const found = PILOT_LANDMARKS.find((p) => p.label === e.target.value);
    if (found) onChange(found);
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-xs font-medium text-slate-700">
        {label}
      </label>
      <select
        id={selectId}
        onChange={handlePreset}
        value={PILOT_LANDMARKS.some((p) => p.label === value.label) ? value.label : ''}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
      >
        <option value="">Choose a Raipur / Bhilai landmark…</option>
        {PILOT_LANDMARKS.map((p) => (
          <option key={p.label} value={p.label}>
            {p.label}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-3 gap-2">
        <input
          type="text"
          aria-label={`${label} name`}
          placeholder="Label"
          value={value.label}
          onChange={(e) => onChange({ ...value, label: e.target.value })}
          className="col-span-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
        />
        <input
          type="number"
          step="0.0001"
          aria-label={`${label} latitude`}
          placeholder="Lat"
          value={value.lat}
          onChange={(e) => onChange({ ...value, lat: Number(e.target.value) })}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
        />
        <input
          type="number"
          step="0.0001"
          aria-label={`${label} longitude`}
          placeholder="Lng"
          value={value.lng}
          onChange={(e) => onChange({ ...value, lng: Number(e.target.value) })}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
        />
      </div>
    </div>
  );
}
