
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { apiFetch } from '../api/client.js';
import { BlockSchema, NotificationSchema } from '../api/schemas.js';
import { ConfirmDialog, EmptyState, ErrorBanner } from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';
import { formatTimestampShort } from '../utils/format.js';
import {
  MOTORCYCLE_CC_TIERS,
  VEHICLE_TYPE_OPTIONS,
  formatRatePerKm,
  getSuggestedAndMaxRatePaise,
  isTwoWheeler,
} from '../utils/vehiclePricing.js';

/** S11: Notifications */
export function NotificationsPage() {
  const qc = useQueryClient();
  const notifsQ = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/notifications', { schema: z.array(NotificationSchema) }),
  });

  const markAll = useMutation({
    mutationFn: () => apiFetch('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const items = notifsQ.data || [];

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-[#0f172a]">{strings.notifications.title}</h1>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => markAll.mutate()}
            className="text-xs font-bold text-[#047857] hover:underline cursor-pointer"
          >
            {strings.notifications.markAllRead}
          </button>
        )}
      </div>

      {notifsQ.error && (
        <ErrorBanner message={notifsQ.error.message} onRetry={() => notifsQ.refetch()} />
      )}

      {notifsQ.isLoading ? (
        <p className="text-sm text-slate-500">Loading notifications…</p>
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} message={strings.notifications.empty} />
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-4 text-sm ${
                n.read_at
                  ? 'bg-white border-[#0f172a]/15'
                  : 'bg-emerald-50/70 border-[#047857]/35'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-[#0f172a] capitalize">{n.type.replace('_', ' ')}</p>
                  {n.type === 'match_available' && n.payload?.origin_label && (
                    <p className="text-xs text-[#0f172a] mt-0.5">
                      {n.payload.origin_label} → {n.payload.dest_label}
                      {n.payload.depart_local_time ? ` · ${n.payload.depart_local_time}` : ''}
                    </p>
                  )}
                  <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
                    {formatTimestampShort(n.created_at)}
                  </p>
                </div>
                {n.type === 'match_available' && n.payload?.request_id && n.payload?.commute_id && (
                  <Link
                    to={`/requests/${n.payload.request_id}/matches/${n.payload.commute_id}`}
                    className="text-xs font-bold text-[#047857] hover:underline whitespace-nowrap"
                  >
                    View match →
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** S12: Profile & Safety */
export function ProfilePage() {
  const { user, mode, logout, refreshMe } = useAuth();
  const qc = useQueryClient();
  const nameId = useId();
  const phoneId = useId();
  const makeId = useId();
  const colourId = useId();
  const plateId = useId();
  const seatsId = useId();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [upiId, setUpiId] = useState(user?.upi_id || '');
  const [trustedName, setTrustedName] = useState(user?.trusted_contact_name || '');
  const [trustedPhone, setTrustedPhone] = useState(user?.trusted_contact_phone || '');
  const [smokingOk, setSmokingOk] = useState(Boolean(user?.smoking_ok));

  const [make, setMake] = useState(user?.vehicle?.make || '');
  const [colour, setColour] = useState(user?.vehicle?.colour || '');
  const [plate, setPlate] = useState(user?.vehicle?.plate || '');
  const [seats, setSeats] = useState(user?.vehicle?.seats || 4);
  const [vehicleType, setVehicleType] = useState(user?.vehicle?.vehicle_type || 'car');
  const [engineCc, setEngineCc] = useState(user?.vehicle?.engine_cc || 125);

  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [showRiderVehicle, setShowRiderVehicle] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const blocksQ = useQuery({
    queryKey: ['blocks'],
    queryFn: () => apiFetch('/blocks', { schema: z.array(BlockSchema) }),
  });

  const statsQ = useQuery({
    queryKey: ['my-stats'],
    queryFn: () => apiFetch('/me/stats'),
  });

  const saveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    try {
      await apiFetch('/me', {
        method: 'PATCH',
        body: {
          name,
          phone: phone || null,
          upi_id: upiId.trim() || null,
          trusted_contact_name: trustedName.trim() || null,
          trusted_contact_phone: trustedPhone.trim() || null,
          smoking_ok: smokingOk,
        },
      });
      await refreshMe();
      setSavedMsg('Profile saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const saveVehicle = async (e) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    try {
      const twoW = isTwoWheeler(vehicleType);
      await apiFetch('/me/vehicle', {
        method: 'PUT',
        body: {
          make,
          colour,
          plate,
          seats: twoW ? 2 : Number(seats),
          vehicle_type: vehicleType,
          engine_cc: vehicleType === 'motorcycle' ? Number(engineCc) : null,
        },
      });
      await refreshMe();
      setSavedMsg('Vehicle saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const unblock = async (uid) => {
    setError('');
    try {
      await apiFetch(`/blocks/${uid}`, { method: 'DELETE' });
      qc.invalidateQueries({ queryKey: ['blocks'] });
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteAccount = async () => {
    setConfirmDelete(false);
    setError('');
    try {
      await apiFetch('/me', { method: 'DELETE' });
      await logout();
    } catch (err) {
      setError(err.message);
    }
  };

  const domain = user?.email?.split('@')[1] || '';

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0f172a]">{strings.profile.title}</h1>
          <div className="flex items-center gap-2 mt-1">
            {user?.phone_verified_at && (
              <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                Phone verified
              </span>
            )}
            {domain && (
              <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                Email verified
              </span>
            )}
            <span className="inline-block rounded-full bg-[#f3efe6] px-2.5 py-0.5 text-xs font-bold text-[#0f172a] capitalize">
              {mode} mode
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="rounded-xl border border-[#0f172a]/20 bg-white px-3.5 py-2 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer"
        >
          {strings.auth.logout}
        </button>
      </div>

      <ErrorBanner message={error} />
      {savedMsg && <p className="text-xs font-bold text-[#047857]">{savedMsg}</p>}

      {statsQ.data && (
        <div className="card-editorial p-4 grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-lg font-extrabold text-[#0f172a] tabular-nums">
              {statsQ.data.completed_rides}
            </p>
            <p className="text-[11px] font-semibold text-[#475569]">Shared rides</p>
          </div>
          <div>
            <p className="text-lg font-extrabold text-[#047857] tabular-nums">
              ₹{Math.round((statsQ.data.estimated_savings_paise || 0) / 100)}
            </p>
            <p className="text-[11px] font-semibold text-[#475569]">Est. saved</p>
          </div>
          <div>
            <p className="text-lg font-extrabold text-[#0f172a] tabular-nums">
              {statsQ.data.co2_saved_kg} kg
            </p>
            <p className="text-[11px] font-semibold text-[#475569]">CO₂ avoided</p>
          </div>
        </div>
      )}

      <form onSubmit={saveProfile} className="card-editorial p-5 space-y-3.5">
        <h2 className="text-base font-extrabold text-[#0f172a]">Your details</h2>
        <div>
          <label htmlFor={nameId} className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
            Name
          </label>
          <input
            id={nameId}
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2 text-sm bg-white"
          />
        </div>
        <div>
          <label htmlFor={phoneId} className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
            Phone
          </label>
          <input
            id={phoneId}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2 text-sm bg-white"
          />
          <p className="mt-1 text-xs text-[#475569]">{strings.profile.phoneNote}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="upi-id" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              UPI ID (optional, drivers)
            </label>
            <input
              id="upi-id"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2 text-sm bg-white"
            />
          </div>
          <div>
            <label htmlFor="trusted-name" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
              Trusted contact name
            </label>
            <input
              id="trusted-name"
              type="text"
              value={trustedName}
              onChange={(e) => setTrustedName(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2 text-sm bg-white"
            />
          </div>
        </div>
        <div>
          <label htmlFor="trusted-phone" className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
            Trusted contact phone (for live GPS share)
          </label>
          <input
            id="trusted-phone"
            type="tel"
            value={trustedPhone}
            onChange={(e) => setTrustedPhone(e.target.value)}
            className="w-full rounded-xl border border-[#0f172a]/20 px-3.5 py-2 text-sm bg-white"
          />
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-[#0f172a]">
          <input
            type="checkbox"
            checked={smokingOk}
            onChange={(e) => setSmokingOk(e.target.checked)}
            className="accent-[#047857]"
          />
          Smoking ok
        </label>
        <button
          type="submit"
          className="rounded-xl bg-[#047857] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#065f46] cursor-pointer"
        >
          {strings.profile.saveProfile}
        </button>
      </form>

      {mode === 'rider' && !showRiderVehicle ? (
        <div className="card-editorial p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#0f172a]">Want to offer seats too?</p>
            <p className="text-xs text-[#475569]">
              {user?.vehicle
                ? `${user.vehicle.colour} ${user.vehicle.make} (${user.vehicle.plate}) saved.`
                : 'Add a vehicle anytime to switch into Driver mode.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRiderVehicle(true)}
            className="rounded-xl border border-[#0f172a]/20 bg-white px-3.5 py-2 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer whitespace-nowrap"
          >
            {user?.vehicle ? 'Edit vehicle' : 'Add vehicle'}
          </button>
        </div>
      ) : (
        <form onSubmit={saveVehicle} className="card-editorial p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#0f172a]">
              {mode === 'driver' ? 'Your vehicle (required to post commutes)' : 'Vehicle (drivers)'}
            </h2>
            {mode === 'rider' && (
              <button
                type="button"
                onClick={() => setShowRiderVehicle(false)}
                className="text-xs font-semibold text-[#475569] hover:text-[#0f172a] cursor-pointer"
              >
                Hide
              </button>
            )}
          </div>
          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-[#475569]">
              Vehicle type
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Vehicle type">
              {VEHICLE_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setVehicleType(opt.value);
                    if (isTwoWheeler(opt.value)) setSeats(2);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${
                    vehicleType === opt.value
                      ? 'bg-[#0f172a] text-white border-[#0f172a]'
                      : 'bg-white text-[#0f172a] border-[#0f172a]/20 hover:bg-[#faf6ef]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {vehicleType === 'motorcycle' && (
              <div className="pt-1">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
                  Engine capacity (CC)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {MOTORCYCLE_CC_TIERS.map((tier) => (
                    <button
                      key={tier.value}
                      type="button"
                      onClick={() => setEngineCc(tier.value)}
                      className={`px-3 py-1 rounded-full text-xs font-bold border cursor-pointer ${
                        Number(engineCc) === tier.value
                          ? 'bg-[#047857] text-white border-[#047857]'
                          : 'bg-[#faf6ef] text-[#0f172a] border-[#0f172a]/15'
                      }`}
                    >
                      {tier.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-[#475569]">
              Suggested rider share:{' '}
              <strong className="text-[#047857]">
                {formatRatePerKm(
                  getSuggestedAndMaxRatePaise(
                    vehicleType,
                    vehicleType === 'motorcycle' ? Number(engineCc) : null
                  ).suggested
                )}
              </strong>{' '}
              (max{' '}
              {formatRatePerKm(
                getSuggestedAndMaxRatePaise(
                  vehicleType,
                  vehicleType === 'motorcycle' ? Number(engineCc) : null
                ).maxCap
              )}
              )
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={makeId} className="block text-xs font-medium text-slate-700 mb-1">
              Make & model
            </label>
            <input
              id={makeId}
              type="text"
              placeholder="e.g. Swift"
              required
              value={make}
              onChange={(e) => setMake(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={colourId} className="block text-xs font-medium text-slate-700 mb-1">
              Colour
            </label>
            <input
              id={colourId}
              type="text"
              placeholder="e.g. White"
              required
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={plateId} className="block text-xs font-medium text-slate-700 mb-1">
              Number plate
            </label>
            <input
              id={plateId}
              type="text"
              placeholder="CG 07 AB 1234"
              required
              value={plate}
              onChange={(e) => setPlate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={seatsId} className="block text-xs font-medium text-slate-700 mb-1">
              Total seats
            </label>
            <input
              id={seatsId}
              type="number"
              min={2}
              max={7}
              required
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          className="rounded-xl bg-[#0f172a] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
        >
          {strings.profile.saveVehicle}
        </button>
      </form>
      )}

      <section className="card-editorial p-5 space-y-3">
        <h2 className="text-base font-extrabold text-[#0f172a]">{strings.profile.blockedUsers}</h2>
        {(blocksQ.data || []).length === 0 ? (
          <p className="text-xs text-slate-500">No blocked users.</p>
        ) : (
          blocksQ.data.map((b) => (
            <div key={b.blocked_id} className="flex items-center justify-between text-sm">
              <span>{b.display_name}</span>
              <button
                type="button"
                onClick={() => unblock(b.blocked_id)}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                {strings.profile.unblock}
              </button>
            </div>
          ))
        )}
      </section>

      <button
        type="button"
        onClick={() => setConfirmDelete(true)}
        className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer"
      >
        {strings.profile.deleteAccount}
      </button>

      <ConfirmDialog
        open={confirmDelete}
        title={strings.profile.deleteAccount}
        message={strings.profile.deleteConfirm}
        confirmLabel={strings.profile.deleteAccount}
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={deleteAccount}
      />
    </div>
  );
}
